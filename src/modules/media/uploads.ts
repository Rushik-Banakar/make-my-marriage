import "server-only";
import { randomUUID } from "node:crypto";
import { ObjectId } from "mongodb";
import { getDatabase } from "@/lib/db/mongodb";
import { assetView, mediaAudit, mediaObjectId, requireAlbum, withMediaMember, type Asset } from "@/modules/media/albums";
import { MediaError, mediaMissing } from "@/modules/media/errors";
import { completeInput, uploadInput } from "@/modules/media/schema";
import { mediaStorageConfig, preparePhoto, previewAllowance, readStagedPhoto, removeObject, signPhotoUpload,
  storePhoto, uploadSeconds } from "@/modules/media/storage";

type Intent = {
  weddingId: ObjectId; albumId: ObjectId; eventId: ObjectId; actor: string; title: string; mime: string; size: number;
  key: string; reservedBytes: number; stagingKey: string; status: "pending" | "processing" | "complete" | "rejected";
  expiresAt: Date; purgeAt: Date; leaseUntil?: Date; attempt?: string;
};
const maxPhotos = 40, maxBytes = 100 * 1024 * 1024;
const expired = () => new MediaError(409, "UPLOAD_EXPIRED", "This upload expired. Start a new upload.");
const notConfigured = () => new MediaError(503, "STORAGE_UNAVAILABLE", "Private photo storage has not been configured.");

export async function issuePhotoUpload(wid: string, actor: string, raw: unknown, key: string | null) {
  const data = uploadInput.parse(raw);
  if (!key || !/^[a-zA-Z0-9._:-]{1,128}$/.test(key)) throw new MediaError(422, "INVALID_REQUEST_KEY", "Provide a valid upload request key.");
  if (!mediaStorageConfig()) throw notConfigured();
  const intent = await withMediaMember(wid, actor, true, async context => {
    const { db, session, weddingId } = context;
    const album = await requireAlbum(context, mediaObjectId(data.albumId));
    const intents = db.collection<Intent>("mediaUploadIntents");
    const now = new Date();
    const prior = await intents.findOne({ weddingId, actor, key }, { session });
    if (prior) {
      if (!prior.albumId.equals(album._id) || prior.title !== data.fileName || prior.mime !== data.mimeType || prior.size !== data.sizeBytes)
        throw new MediaError(409, "REQUEST_KEY_REUSED", "This request key belongs to another upload.");
      if (prior.status !== "pending" || prior.expiresAt <= now) throw expired();
      return prior;
    }
    const [stored] = await db.collection<Asset>("photoAssets").aggregate<{ count: number; bytes: number }>([
      { $match: { weddingId, storageDeletedAt: { $exists: false } } },
      { $group: { _id: null, count: { $sum: 1 }, bytes: { $sum: { $add: ["$originalBytes", "$thumbnailBytes"] } } } },
    ], { session }).toArray();
    const [reserved] = await intents.aggregate<{ count: number; bytes: number }>([
      { $match: { weddingId, $or: [{ status: "pending", expiresAt: { $gt: now } },
        { status: "processing", $or: [{ expiresAt: { $gt: now } }, { leaseUntil: { $gt: now } }] }] } },
      { $group: { _id: null, count: { $sum: 1 }, bytes: { $sum: "$reservedBytes" } } },
    ], { session }).toArray();
    const reservedBytes = data.sizeBytes + previewAllowance;
    if ((stored?.count ?? 0) + (reserved?.count ?? 0) >= maxPhotos ||
      (stored?.bytes ?? 0) + (reserved?.bytes ?? 0) + reservedBytes > maxBytes)
      throw new MediaError(409, "PHOTO_QUOTA_REACHED", "This wedding has reached its private photo storage limit.");
    const _id = new ObjectId();
    const row = { _id, weddingId, albumId: album._id, eventId: album.eventId, actor, title: data.fileName, mime: data.mimeType,
      size: data.sizeBytes, key, reservedBytes, stagingKey: `staging/weddings/${weddingId}/${randomUUID()}`,
      status: "pending" as const, expiresAt: new Date(+now + uploadSeconds * 1000), purgeAt: new Date(+now + 86_400_000) };
    await intents.insertOne(row, { session });
    return row;
  });
  const seconds = Math.floor((+intent.expiresAt - Date.now()) / 1000);
  if (seconds < 1) throw expired();
  return { uploadIntentId: intent._id.toHexString(), method: "PUT" as const, expiresAt: intent.expiresAt.toISOString(),
    uploadUrl: await signPhotoUpload(intent.stagingKey, intent.mime, intent.size, seconds),
    requiredHeaders: { "Content-Type": intent.mime } };
}

export async function completePhotoUpload(wid: string, actor: string, raw: unknown) {
  const { uploadIntentId } = completeInput.parse(raw);
  if (!mediaStorageConfig()) throw notConfigured();
  const id = mediaObjectId(uploadIntentId);
  const attempt = randomUUID();
  const claim = await withMediaMember(wid, actor, true, async context => {
    const { db, session, weddingId } = context;
    const intents = db.collection<Intent>("mediaUploadIntents");
    const intent = await intents.findOne({ _id: id, weddingId, actor }, { session });
    if (!intent) throw mediaMissing();
    await requireAlbum(context, intent.albumId);
    if (intent.status === "complete") {
      const asset = await db.collection<Asset>("photoAssets").findOne({ _id: id, weddingId, status: "ready" }, { session });
      if (!asset) throw mediaMissing();
      return { existing: assetView(asset) } as const;
    }
    const now = new Date();
    if (intent.status === "rejected" || intent.expiresAt <= now) throw expired();
    if (intent.status === "processing" && intent.leaseUntil && intent.leaseUntil > now)
      throw new MediaError(409, "UPLOAD_PROCESSING", "This photo is still processing. Try again shortly.");
    await intents.updateOne({ _id: id, weddingId, actor }, {
      $set: { status: "processing", attempt, leaseUntil: new Date(+now + 120_000) },
    }, { session });
    return { intent } as const;
  });
  if ("existing" in claim) return claim.existing!;
  const { intent } = claim;
  const base = `weddings/${intent.weddingId}/albums/${intent.albumId}/${attempt}`;
  const originalKey = base + "/photo.jpg", thumbnailKey = base + "/preview.jpg";
  let prepared: Awaited<ReturnType<typeof preparePhoto>>;
  try {
    const input = await readStagedPhoto(intent.stagingKey, intent.size, intent.mime);
    prepared = await preparePhoto(input, intent.mime, intent.reservedBytes);
    await storePhoto(originalKey, prepared.original);
    await storePhoto(thumbnailKey, prepared.thumbnail);
  } catch (error) {
    const reject = error instanceof MediaError && error.status === 422;
    await Promise.allSettled([removeObject(originalKey), removeObject(thumbnailKey), ...(reject ? [removeObject(intent.stagingKey)] : [])]);
    const db = await getDatabase();
    await db.collection<Intent>("mediaUploadIntents").updateOne({ _id: id, weddingId: intent.weddingId, actor, attempt, status: "processing" },
      { $set: { status: reject ? "rejected" : "pending" }, $unset: { leaseUntil: "", attempt: "" } });
    throw error;
  }
  const asset = await withMediaMember(wid, actor, true, async context => {
    const { db, session, weddingId } = context;
    await requireAlbum(context, intent.albumId);
    const intents = db.collection<Intent>("mediaUploadIntents");
    const result = await intents.updateOne({ _id: id, weddingId, actor, attempt, status: "processing", leaseUntil: { $gt: new Date() } },
      { $set: { status: "complete" }, $unset: { leaseUntil: "" } }, { session });
    if (!result.matchedCount) throw expired();
    const row = { _id: id, weddingId, albumId: intent.albumId, eventId: intent.eventId, title: intent.title,
      width: prepared.width, height: prepared.height, originalKey, thumbnailKey, originalBytes: prepared.original.length,
      thumbnailBytes: prepared.thumbnail.length, status: "ready" as const, createdAt: new Date() };
    await db.collection<Asset>("photoAssets").insertOne(row, { session });
    await mediaAudit(context, actor, "photo.ready", "photoAssets", id);
    return assetView(row);
  }).catch(async (error: unknown) => {
    // A lost commit acknowledgement must never cause deletion of a photo that may be live.
    if (error instanceof MediaError) await Promise.allSettled([removeObject(originalKey), removeObject(thumbnailKey)]);
    throw error;
  });
  await removeObject(intent.stagingKey).catch(() => undefined);
  return asset;
}

export async function deletePhoto(wid: string, actor: string, photoId: string) {
  const id = mediaObjectId(photoId);
  const row = await withMediaMember(wid, actor, true, async context => {
    const { db, session, weddingId, member } = context;
    if (member.role !== "admin") throw mediaMissing();
    const assets = db.collection<Asset>("photoAssets");
    const asset = await assets.findOne({ _id: id, weddingId }, { session });
    if (!asset) throw mediaMissing();
    if (asset.status === "ready") {
      await assets.updateOne({ _id: id, weddingId }, { $set: { deletedAt: new Date(), status: "deleted" } }, { session });
      await mediaAudit(context, actor, "photo.deleted", "photoAssets", id);
    }
    return asset;
  });
  if (row.storageDeletedAt) return { deleted: true, cleanupPending: false };
  const removed = await Promise.allSettled([removeObject(row.originalKey), removeObject(row.thumbnailKey)]);
  const cleanupPending = removed.some(result => result.status === "rejected");
  if (!cleanupPending) {
    const db = await getDatabase();
    await db.collection<Asset>("photoAssets").updateOne({ _id: id, weddingId: row.weddingId, status: "deleted" },
      { $set: { storageDeletedAt: new Date() } });
  }
  return { deleted: true, cleanupPending };
}
