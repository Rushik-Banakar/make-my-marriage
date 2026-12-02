import "server-only";
import { ObjectId, type ClientSession, type Db, type Filter, type WithId } from "mongodb";
import { getDatabase } from "@/lib/db/mongodb";
import { mayOpenAlbum, mediaMember } from "@/lib/permissions/media-access";
import { MediaError, mediaMissing } from "@/modules/media/errors";
import { albumEdit, albumFields, type AlbumView, type AssetView } from "@/modules/media/schema";
import { mediaStorageConfig, signPhotoRead } from "@/modules/media/storage";

export type Album = { weddingId: ObjectId; eventId: ObjectId; title: string; description: string; accessPolicy: AlbumView["accessPolicy"];
  status: "draft" | "published"; uploaderIds: ObjectId[]; version: number; createdAt: Date; updatedAt: Date };
export type Asset = { weddingId: ObjectId; albumId: ObjectId; eventId: ObjectId; title: string; width: number; height: number;
  originalKey: string; thumbnailKey: string; originalBytes: number; thumbnailBytes: number; status: "ready" | "deleted";
  createdAt: Date; storageDeletedAt?: Date; deletedAt?: Date };
type Grant = { weddingId: ObjectId; albumId: ObjectId; guestId: ObjectId };
export type MediaContext = { db: Db; session: ClientSession; weddingId: ObjectId; actor: string;
  member: NonNullable<Awaited<ReturnType<typeof mediaMember>>> };
export const activeWedding = { deletedAt: { $exists: false } } as const;
export const guestCeremony = { status: { $in: ["scheduled", "completed"] }, visibility: { $in: ["public", "invitedOnly"] } };
export const galleryPageSize = 24;

export function mediaObjectId(value: string) {
  if (!ObjectId.isValid(value)) throw mediaMissing();
  return new ObjectId(value);
}

export async function withMediaMember<T>(wid: string, actor: string, write: boolean, work: (context: MediaContext) => Promise<T>) {
  const weddingId = mediaObjectId(wid);
  const db = await getDatabase();
  return db.client.withSession(session => session.withTransaction(async () => {
    const member = await mediaMember(db, session, weddingId, actor);
    if (!member) throw mediaMissing();
    const weddings = db.collection("weddings");
    const filter = { _id: weddingId, ...activeWedding };
    const exists = write
      ? await weddings.findOneAndUpdate(filter, { $inc: { mediaRevision: 1 } }, { session, projection: { _id: 1 } })
      : await weddings.findOne(filter, { session, projection: { _id: 1 } });
    if (!exists) throw mediaMissing();
    return work({ db, session, weddingId, actor, member });
  }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } }));
}

export async function requireAlbum({ db, session, weddingId, member }: MediaContext, albumId: ObjectId) {
  const album = await db.collection<Album>("albums").findOne({ weddingId, _id: albumId }, { session });
  if (!album || !mayOpenAlbum(member, album)) throw mediaMissing();
  return album;
}

export function assetView(asset: WithId<Asset>): AssetView {
  return { id: asset._id.toHexString(), albumId: asset.albumId.toHexString(), title: asset.title, width: asset.width, height: asset.height };
}

async function albumView({ db, session, weddingId, member }: MediaContext, row: WithId<Album>): Promise<AlbumView> {
  const guests = member.role === "admin"
    ? await db.collection<Grant>("albumGrants").find({ weddingId, albumId: row._id }, { session, projection: { guestId: 1 } }).toArray()
    : [];
  return { id: row._id.toHexString(), eventId: row.eventId.toHexString(), title: row.title, description: row.description,
    published: row.status === "published", accessPolicy: row.accessPolicy, version: row.version,
    guestIds: guests.map(grant => grant.guestId.toHexString()), uploaderIds: member.role === "admin" ? row.uploaderIds.map(id => id.toHexString()) : [] };
}

export async function mediaAudit({ db, session, weddingId }: Pick<MediaContext, "db" | "session" | "weddingId">,
  actor: string, action: string, entityType: string, id: ObjectId) {
  const now = new Date();
  await db.collection("auditEvents").insertOne({ weddingId, actorAuthUserId: actor, action, entityType,
    entityId: id.toHexString(), occurredAt: now, createdAt: now, outcome: "success" }, { session });
}

export function saveAlbum(wid: string, actor: string, input: unknown, id?: string) {
  const data = id ? albumEdit.parse(input) : albumFields.parse(input);
  return withMediaMember(wid, actor, true, async context => {
    const { db, session, weddingId, member } = context;
    if (member.role !== "admin") throw mediaMissing();
    const albums = db.collection<Album>("albums");
    const existing = id ? await requireAlbum(context, mediaObjectId(id)) : null;
    if (existing && (!("expectedVersion" in data) || existing.version !== data.expectedVersion))
      throw new MediaError(409, "VERSION_CONFLICT", "This album changed. Reopen it before saving.");
    const _id = existing?._id ?? new ObjectId(), eventId = mediaObjectId(data.eventId);
    if (existing && !existing.eventId.equals(eventId)) throw new MediaError(422, "INVALID_CEREMONY", "An album stays with its original ceremony.");
    const event = await db.collection("events").findOne({ weddingId, _id: eventId }, { session });
    if (!event || !existing && event.status === "cancelled")
      throw new MediaError(422, "INVALID_CEREMONY", "Choose a ceremony from this wedding.");
    if (data.published && (data.accessPolicy === "organizersOnly" || !["public", "invitedOnly"].includes(event.visibility) ||
      !["scheduled", "completed"].includes(event.status)))
      throw new MediaError(422, "ALBUM_NOT_GUEST_VISIBLE", "Choose a guest-visible ceremony and audience before publishing.");
    const guestIds = data.accessPolicy === "explicitGrants" ? data.guestIds.map(mediaObjectId) : [];
    if (guestIds.length) {
      const filter = { weddingId, _id: { $in: guestIds }, status: "active" };
      if (await db.collection("guests").countDocuments(filter, { session }) !== guestIds.length ||
        await db.collection("eventGuests").countDocuments({ weddingId, eventId, guestId: { $in: guestIds }, status: "invited" }, { session }) !== guestIds.length)
        throw new MediaError(422, "INVALID_GUESTS", "Choose active guests invited to this ceremony.");
    }
    if (data.published && data.accessPolicy === "explicitGrants" && !guestIds.length)
      throw new MediaError(422, "GUESTS_REQUIRED", "Select at least one guest to publish this album.");
    const uploaderIds = data.uploaderIds.map(mediaObjectId);
    if (uploaderIds.length && await db.collection("weddingMembers").countDocuments({
      weddingId, _id: { $in: uploaderIds }, role: "manager", status: "active",
    }, { session }) !== uploaderIds.length) throw new MediaError(422, "INVALID_UPLOADERS", "Choose active organizers from this wedding.");
    const now = new Date();
    const row: WithId<Album> = { _id, weddingId, eventId, title: data.title, description: data.description,
      accessPolicy: data.accessPolicy, status: data.published ? "published" : "draft", uploaderIds,
      version: (existing?.version ?? 0) + 1, createdAt: existing?.createdAt ?? now, updatedAt: now };
    if (existing) await albums.replaceOne({ _id, weddingId }, row, { session });
    else await albums.insertOne(row, { session });
    const grants = db.collection<Grant>("albumGrants");
    await grants.deleteMany({ weddingId, albumId: _id }, { session });
    if (guestIds.length) await grants.insertMany(guestIds.map(guestId => ({ weddingId, albumId: _id, guestId })), { session });
    await mediaAudit(context, actor, existing ? "album.updated" : "album.created", "albums", _id);
    return albumView(context, row);
  });
}

export function listAlbums(wid: string, actor: string) {
  return withMediaMember(wid, actor, false, async context => {
    const { db, session, weddingId, member } = context;
    const filter: Filter<Album> = { weddingId, ...(member.role === "admin" ? {} : { uploaderIds: member._id }) };
    const rows = await db.collection<Album>("albums").find(filter, { session }).sort({ createdAt: -1, _id: -1 }).toArray();
    const albums = [];
    for (const row of rows) albums.push(await albumView(context, row));
    return { albums, canManage: member.role === "admin", storageConfigured: Boolean(mediaStorageConfig()) };
  });
}

export async function photoPage(db: Db, session: ClientSession, weddingId: ObjectId, albumId: ObjectId, after?: string) {
  const assets = await db.collection<Asset>("photoAssets").find({ weddingId, albumId, status: "ready",
    ...(after ? { _id: { $lt: mediaObjectId(after) } } : {}),
  }, { session }).sort({ _id: -1 }).limit(galleryPageSize + 1).toArray();
  const rows = assets.slice(0, galleryPageSize).map(assetView);
  return { rows, next: assets.length > galleryPageSize ? rows.at(-1)!.id : null };
}

export function readAlbum(wid: string, actor: string, id: string, after?: string) {
  return withMediaMember(wid, actor, false, async context => {
    const { db, session, weddingId } = context;
    const album = await requireAlbum(context, mediaObjectId(id));
    return { album: await albumView(context, album), photos: await photoPage(db, session, weddingId, album._id, after),
      canManage: context.member.role === "admin", storageConfigured: Boolean(mediaStorageConfig()) };
  });
}

export async function organizerPhoto(wid: string, actor: string, id: string, thumb: boolean) {
  const key = await withMediaMember(wid, actor, false, async context => {
    const { db, session, weddingId } = context;
    const asset = await db.collection<Asset>("photoAssets").findOne({ _id: mediaObjectId(id), weddingId, status: "ready" }, { session });
    if (!asset) throw mediaMissing();
    await requireAlbum(context, asset.albumId);
    return thumb ? asset.thumbnailKey : asset.originalKey;
  });
  return signPhotoRead(key);
}
