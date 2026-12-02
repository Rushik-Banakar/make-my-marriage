import "server-only";
import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { MongoServerError, ObjectId, type ClientSession, type Db, type WithId } from "mongodb";
import { getVerificationDelivery, sendAuthEmail } from "@/lib/auth/verification-email";
import { readAuthEnvironment } from "@/lib/auth/config";
import { getDatabase } from "@/lib/db/mongodb";
import { invitationTokenDigest } from "@/modules/guests/invitations";
import { activeWedding, guestCeremony, mediaObjectId, photoPage, type Album, type Asset } from "@/modules/media/albums";
import { MediaError, mediaMissing } from "@/modules/media/errors";
import { challengeInput, verifyInput } from "@/modules/media/schema";
import { signPhotoRead } from "@/modules/media/storage";

type Invitation = { weddingId: ObjectId; expiresAt: Date; scopeEventIds: ObjectId[] };
type Recipient = { guestId: ObjectId; eventIds: ObjectId[] };
type Person = { emailNormalized?: string };
type Challenge = { weddingId: ObjectId; invitationId: ObjectId; guestId: ObjectId; emailHash: string;
  otpHash: string; attempts: number; expiresAt: Date; sent: boolean; usedAt?: Date };
type Access = { weddingId: ObjectId; invitationId: ObjectId; guestId: ObjectId; emailHash: string; tokenHash: string; expiresAt: Date };
const otpMinutes = 10, sessionMinutes = 120, attempts = 5;
const verificationMissing = () => new MediaError(401, "GALLERY_VERIFICATION_REQUIRED", "Verify your invitation by email to open the gallery.");

function digest(namespace: string, data: string) {
  const auth = readAuthEnvironment();
  if (!auth) throw new Error("Gallery verification is unavailable.");
  return createHmac("sha256", auth.BETTER_AUTH_SECRET).update("gallery:" + namespace + ":" + data).digest("hex");
}

async function invitationAudience(db: Db, session: ClientSession, invite: WithId<Invitation>, guestId: ObjectId) {
  const { weddingId } = invite;
  const wedding = await db.collection("weddings").findOne({ _id: weddingId, ...activeWedding }, { session, projection: { _id: 1 } });
  if (!wedding) return null;
  const guest = await db.collection<Person>("guests").findOne({ weddingId, _id: guestId, status: "active" },
    { session, projection: { emailNormalized: 1 } });
  if (!guest?.emailNormalized) return null;
  const row = await db.collection<Recipient>("invitationRecipients").findOne({ weddingId, invitationId: invite._id, guestId }, { session });
  if (!row) return null;
  const allowed = new Set(invite.scopeEventIds.map(id => id.toHexString()));
  const intersect = row.eventIds.filter(id => allowed.has(id.toHexString()));
  if (!intersect.length) return null;
  const pairs = await db.collection<{ eventId: ObjectId }>("eventGuests").find({
    weddingId, guestId, eventId: { $in: intersect }, status: "invited",
  }, { session, projection: { eventId: 1 } }).toArray();
  if (!pairs.length) return null;
  const eventIds = await db.collection("events").distinct("_id", { weddingId, _id: { $in: pairs.map(pair => pair.eventId) }, ...guestCeremony }, { session });
  if (!eventIds.length) return null;
  return { email: guest.emailNormalized, eventIds, weddingId, invitationId: invite._id, guestId };
}

async function visibleAlbums(db: Db, session: ClientSession, audience: NonNullable<Awaited<ReturnType<typeof invitationAudience>>>, albumId?: ObjectId) {
  const { weddingId, guestId, eventIds } = audience;
  const grants = await db.collection<{ albumId: ObjectId }>("albumGrants").distinct("albumId", { weddingId, guestId }, { session });
  const query = db.collection<Album>("albums").find({
    weddingId, eventId: { $in: eventIds }, status: "published", ...(albumId ? { _id: albumId } : {}),
    $or: [{ accessPolicy: "eventInvitees" }, { accessPolicy: "explicitGrants", _id: { $in: grants } }],
  }, { session, projection: { title: 1, description: 1 } }).sort({ createdAt: -1, _id: -1 });
  return query.toArray();
}

export async function galleryLimit(bucket: string, identity: string, max: number, interval: number) {
  const now = Date.now(), window = Math.floor(now / interval);
  const db = await getDatabase();
  const collection = db.collection<{ _id: string; count: number; expiresAt: Date }>("galleryRateLimits");
  const _id = digest(bucket, identity) + ":" + window;
  const update = () => collection.findOneAndUpdate({ _id }, [
    { $set: { count: { $min: [{ $add: [{ $ifNull: ["$count", 0] }, 1] }, max + 1] }, expiresAt: new Date((window + 1) * interval) } },
  ], { upsert: true, returnDocument: "after" });
  let row;
  try { row = await update(); }
  catch (error) {
    if (!(error instanceof MongoServerError) || error.code !== 11000) throw error;
    row = await update();
  }
  if (!row || row.count > max) throw new MediaError(429, "RATE_LIMITED", "Wait before requesting another code.");
}

export async function requestGalleryCode(raw: unknown) {
  const data = challengeInput.parse(raw);
  if (!getVerificationDelivery()) throw new MediaError(503, "EMAIL_UNAVAILABLE", "Gallery email delivery has not been configured.");
  await galleryLimit("link", data.invitationToken, 6, 15 * 60_000);
  const db = await getDatabase();
  const _id = new ObjectId(), otp = String(randomInt(1_000_000)).padStart(6, "0");
  const generic = { challengeId: _id.toHexString(), message: "If this guest can access an album, a code was sent to their invitation email." };
  const audience = await db.client.withSession(session => session.withTransaction(async () => {
    const invite = await db.collection<Invitation>("invitations").findOne({
      tokenHash: invitationTokenDigest(data.invitationToken), status: "active", expiresAt: { $gt: new Date() },
    }, { session, projection: { weddingId: 1, expiresAt: 1, scopeEventIds: 1 } });
    if (!invite) return null;
    const eligible = await invitationAudience(db, session, invite, mediaObjectId(data.guestId));
    return eligible && (await visibleAlbums(db, session, eligible)).length ? eligible : null;
  }, { readConcern: { level: "snapshot" } }));
  if (!audience) return generic;
  try { await galleryLimit("email", audience.email, 3, 15 * 60_000); }
  catch (error) {
    if (error instanceof MediaError && error.status === 429) return generic;
    throw error;
  }
  const challenges = db.collection<Challenge>("guestVerificationChallenges");
  await challenges.insertOne({ _id, weddingId: audience.weddingId, invitationId: audience.invitationId, guestId: audience.guestId,
    emailHash: digest("email-address", audience.email), otpHash: digest("otp", _id.toHexString() + ":" + otp),
    attempts: 0, sent: false, expiresAt: new Date(Date.now() + otpMinutes * 60_000) });
  try {
    await sendAuthEmail(audience.email, "Your wedding gallery verification code",
      `Your code is ${otp}. It expires in ${otpMinutes} minutes. If you did not request it, ignore this email.`);
    await challenges.updateOne({ _id }, { $set: { sent: true } });
  } catch {
    // Keep provider failures indistinguishable from targets that are ineligible or have no email.
    await challenges.deleteOne({ _id }).catch(() => undefined);
  }
  return generic;
}

export async function verifyGalleryCode(raw: unknown) {
  const { challengeId, otp } = verifyInput.parse(raw);
  const _id = mediaObjectId(challengeId);
  const token = randomBytes(32).toString("hex");
  const db = await getDatabase();
  const verified = await db.client.withSession(session => session.withTransaction(async () => {
    const now = new Date();
    const challenges = db.collection<Challenge>("guestVerificationChallenges");
    const challenge = await challenges.findOneAndUpdate({ _id, expiresAt: { $gt: now }, sent: true,
      usedAt: { $exists: false }, attempts: { $lt: attempts },
    }, { $inc: { attempts: 1 } }, { session });
    if (!challenge || !timingSafeEqual(Buffer.from(challenge.otpHash, "hex"), Buffer.from(digest("otp", challengeId + ":" + otp), "hex")))
      return null;
    const { weddingId, guestId, invitationId, emailHash } = challenge;
    const invite = await db.collection<Invitation>("invitations").findOne({ weddingId, _id: invitationId, status: "active",
      expiresAt: { $gt: now },
    }, { session });
    const audience = invite && await invitationAudience(db, session, invite, guestId);
    if (!invite || !audience || digest("email-address", audience.email) !== emailHash ||
      !(await visibleAlbums(db, session, audience)).length) return null;
    const expiresAt = new Date(Math.min(+invite.expiresAt, +now + sessionMinutes * 60_000));
    await challenges.updateOne({ _id }, { $set: { usedAt: now } }, { session });
    await db.collection<Access>("galleryAccessSessions").insertOne({
      weddingId, invitationId, guestId, emailHash, tokenHash: digest("access", token), expiresAt,
    }, { session });
    return expiresAt;
  }, { readConcern: { level: "snapshot" } }));
  if (!verified) throw new MediaError(422, "CODE_INVALID", "That code is invalid or expired. Check it or request a new one.");
  return { token, expiresAt: verified };
}

async function withGallery<T>(token: string | undefined, work: (db: Db, session: ClientSession,
  audience: NonNullable<Awaited<ReturnType<typeof invitationAudience>>>) => Promise<T>) {
  if (!token || !/^[a-f0-9]{64}$/.test(token)) throw verificationMissing();
  const db = await getDatabase();
  return db.client.withSession(session => session.withTransaction(async () => {
    const now = new Date();
    const access = await db.collection<Access>("galleryAccessSessions").findOne({
      tokenHash: digest("access", token), expiresAt: { $gt: now },
    }, { session });
    if (!access) throw verificationMissing();
    const invite = await db.collection<Invitation>("invitations").findOne({
      _id: access.invitationId, weddingId: access.weddingId, status: "active", expiresAt: { $gt: now },
    }, { session });
    const audience = invite && await invitationAudience(db, session, invite, access.guestId);
    if (!audience || digest("email-address", audience.email) !== access.emailHash) throw verificationMissing();
    return work(db, session, audience);
  }, { readConcern: { level: "snapshot" } }));
}

export const guestAlbums = (token?: string) => withGallery(token, async (db, session, audience) => {
  const rows = await visibleAlbums(db, session, audience);
  return { invitationId: audience.invitationId.toHexString(),
    albums: rows.map(row => ({ id: row._id.toHexString(), title: row.title, description: row.description })) };
});

export const guestAssets = (token: string | undefined, id: string, after?: string) => withGallery(token, async (db, session, audience) => {
  const albumId = mediaObjectId(id);
  if (!(await visibleAlbums(db, session, audience, albumId)).length) throw mediaMissing();
  return photoPage(db, session, audience.weddingId, albumId, after);
});

export async function guestPhoto(token: string | undefined, id: string, thumb: boolean) {
  const key = await withGallery(token, async (db, session, audience) => {
    const row = await db.collection<Asset>("photoAssets").findOne({
      weddingId: audience.weddingId, _id: mediaObjectId(id), status: "ready",
    }, { session, projection: { albumId: 1, originalKey: 1, thumbnailKey: 1 } });
    if (!row || !(await visibleAlbums(db, session, audience, row.albumId)).length) throw mediaMissing();
    return thumb ? row.thumbnailKey : row.originalKey;
  });
  return signPhotoRead(key);
}

export async function revokeGallerySession(token?: string) {
  if (token && /^[a-f0-9]{64}$/.test(token)) {
    const db = await getDatabase();
    await db.collection<Access>("galleryAccessSessions").deleteOne({ tokenHash: digest("access", token) });
  }
}
