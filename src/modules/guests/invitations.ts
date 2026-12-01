import "server-only";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { ObjectId, type ClientSession, type Db } from "mongodb";
import { readAuthEnvironment } from "@/lib/auth/config";
import { getDatabase } from "@/lib/db/mongodb";
import { findWeddingAdmin, findActiveWeddingMember } from "@/lib/permissions/wedding-access";
import { invitationInput, invitationToken, type invitationKinds, type GuestInvitationView } from "@/modules/guests/invitation-schema";

export class InvitationError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
const unavailable = () => new InvitationError(404, "This invitation is unavailable.");
function parseId(value: string) {
  if (!ObjectId.isValid(value)) throw unavailable();
  return new ObjectId(value);
}
function digest(token: string) {
  const config = readAuthEnvironment();
  if (!config) throw new Error("Invitation configuration unavailable.");
  return createHmac("sha256", config.BETTER_AUTH_SECRET).update("guest-invitation:" + token).digest("hex");
}
type Invitation = {
  weddingId: ObjectId; kind: keyof typeof invitationKinds;
  guestGroupId?: ObjectId; scopeEventIds: ObjectId[]; tokenHash: string; status: "active" | "revoked";
  expiresAt: Date; createdAt: Date; createdByAuthUserId: string; headline: string; message: string;
  recipientLabel: string; recipientCount: number; idempotencyKey?: string; fingerprint?: string;
};
type InvitationRecipient = { weddingId: ObjectId; invitationId: ObjectId; guestId: ObjectId; eventIds: ObjectId[]; addedAt: Date };
type Guest = { fullName: string; groupId: ObjectId | null; status: string };
type Event = { name: string; startAt: Date; endAt: Date; venue?: { displayName?: string; address?: string };
  dressCode?: string; status: string };
type Eligibility = { guestId: ObjectId; eventId: ObjectId; status: string };
async function write<T>(weddingId: ObjectId, actor: string, work: (db: Db, session: ClientSession) => Promise<T>) {
  const db = await getDatabase();
  return db.client.withSession(session => session.withTransaction(async () => {
    if (!await findWeddingAdmin(db, weddingId, actor, session)) throw unavailable();
    const wedding = await db.collection("weddings").updateOne({ _id: weddingId, deletedAt: { $exists: false } },
      { $inc: { invitationRevision: 1 } }, { session });
    if (!wedding.matchedCount) throw unavailable();
    return work(db, session);
  }));
}
export async function listGuestInvitations(id: string, actor: string) {
  const weddingId = parseId(id);
  if ((await findActiveWeddingMember(weddingId, actor))?.role !== "admin") throw unavailable();
  const db = await getDatabase();
  const now = new Date();
  const records = await db.collection<Invitation>("invitations").find({ weddingId }).sort({ createdAt: -1, _id: -1 }).toArray();
  return records.map(record => ({
    id: record._id.toHexString(), kind: record.kind, recipientLabel: record.recipientLabel,
    recipientCount: record.recipientCount, scopeEventIds: record.scopeEventIds.map(event => event.toHexString()),
    status: record.status === "revoked" ? "revoked" : record.expiresAt <= now ? "expired" : "active",
    createdAt: record.createdAt.toISOString(), expiresAt: record.expiresAt.toISOString(),
  }));
}
export async function createGuestInvitation(id: string, actor: string, input: unknown, key?: string | null) {
  const weddingId = parseId(id);
  if (key != null && !/^[a-zA-Z0-9._:-]{1,128}$/.test(key)) throw new InvitationError(422, "Invalid Idempotency-Key.");
  const config = readAuthEnvironment();
  if (!config) throw new Error("Invitation configuration unavailable.");
  return write(weddingId, actor, async (db, session) => {
    const data = invitationInput.parse(input);
    const invitations = db.collection<Invitation>("invitations");
    const options = { session };
    const fingerprint = createHash("sha256").update(JSON.stringify(data)).digest("hex");
    if (key) {
      const previous = await invitations.findOne({ weddingId, createdByAuthUserId: actor, idempotencyKey: key }, options);
      if (previous) {
        if (previous.fingerprint !== fingerprint) throw new InvitationError(409, "This request key was used for another invitation.");
        const status = previous.status === "revoked" ? "revoked" : previous.expiresAt <= new Date() ? "expired" : "active";
        return { invitationId: previous._id.toHexString(), status, alreadyCreated: true };
      }
    }
    const now = new Date();
    const expiresAt = new Date(data.expiresAt);
    if (!(expiresAt > now && expiresAt.getTime() - now.getTime() <= 365 * 86_400_000))
      throw new InvitationError(422, "Choose an expiry within the next year.");
    const guestGroupId = data.guestGroupId ? parseId(data.guestGroupId) : undefined;
    const group = guestGroupId && await db.collection("guestGroups").findOne({ weddingId, _id: guestGroupId, status: "active" }, options);
    if (guestGroupId && !group) throw unavailable();
    const recipients = await db.collection<Guest>("guests").find({ weddingId, status: "active",
      _id: { $in: data.recipientGuestIds.map(parseId) }, ...(guestGroupId ? { groupId: guestGroupId } : {}) }, options).toArray();
    const scopeEventIds = data.scopeEventIds.map(parseId);
    const liveEvents = await db.collection<Event>("events").countDocuments({ weddingId, _id: { $in: scopeEventIds },
      status: { $in: ["scheduled", "completed"] } }, options);
    if (recipients.length !== data.recipientGuestIds.length || liveEvents !== scopeEventIds.length)
      throw new InvitationError(422, "Choose active recipients and scheduled ceremonies from this wedding.");
    const pairs = await db.collection<Eligibility>("eventGuests").find({ weddingId, status: "invited",
      guestId: { $in: recipients.map(guest => guest._id) }, eventId: { $in: scopeEventIds } }, options).toArray();
    const invitationId = new ObjectId();
    const rows = recipients.map(guest => ({ weddingId, invitationId, guestId: guest._id, addedAt: now,
      eventIds: pairs.filter(pair => pair.guestId.equals(guest._id)).map(pair => pair.eventId) }));
    if (rows.some(row => !row.eventIds.length) || new Set(pairs.map(pair => pair.eventId.toHexString())).size !== scopeEventIds.length)
      throw new InvitationError(422, "Every selected guest and ceremony needs at least one eligible match.");
    const token = randomBytes(32).toString("hex");
    await invitations.insertOne({ _id: invitationId, weddingId, kind: data.kind, guestGroupId, scopeEventIds,
      tokenHash: digest(token), status: "active", expiresAt, createdAt: now, createdByAuthUserId: actor,
      headline: data.headline, message: data.message, recipientCount: rows.length,
      recipientLabel: group ? String(group.name) : recipients[0].fullName,
      ...(key ? { idempotencyKey: key, fingerprint } : {}),
    }, options);
    await db.collection<InvitationRecipient>("invitationRecipients").insertMany(rows, options);
    await db.collection("auditEvents").insertOne({ weddingId, actorAuthUserId: actor, action: "guestInvitation.created",
      entityType: "invitations", entityId: invitationId.toHexString(), occurredAt: now, createdAt: now, outcome: "success",
    }, options);
    const link = new URL("/invite", config.BETTER_AUTH_URL);
    link.hash = token;
    return { invitationId: invitationId.toHexString(), status: "active", shareUrl: link.href, alreadyCreated: false };
  });
}

export async function revokeGuestInvitation(id: string, actor: string, invitation: string) {
  const weddingId = parseId(id), _id = parseId(invitation);
  return write(weddingId, actor, async (db, session) => {
    const result = await db.collection<Invitation>("invitations").updateOne({ weddingId, _id },
      { $set: { status: "revoked" } }, { session });
    if (!result.matchedCount) throw unavailable();
    if (result.modifiedCount) {
      const now = new Date();
      await db.collection("auditEvents").insertOne({ weddingId, actorAuthUserId: actor, action: "guestInvitation.revoked",
        entityType: "invitations", entityId: _id.toHexString(), occurredAt: now, createdAt: now, outcome: "success",
      }, { session });
    }
    return { invitationId: invitation, status: "revoked" };
  });
}

export async function readGuestInvitation(rawToken: string): Promise<GuestInvitationView> {
  const token = invitationToken.safeParse(rawToken);
  if (!token.success) throw unavailable();
  const db = await getDatabase();
  return db.client.withSession(session => session.withTransaction(async () => {
    const options = { session };
    const invitation = await db.collection<Invitation>("invitations").findOne({
      tokenHash: digest(token.data), status: "active", expiresAt: { $gt: new Date() },
    }, options);
    if (!invitation) throw unavailable();
    const { weddingId, scopeEventIds } = invitation;
    const wedding = await db.collection("weddings").findOne({ _id: weddingId, deletedAt: { $exists: false } },
      { session, projection: { title: 1, brideName: 1, groomName: 1, timezone: 1 } });
    if (!wedding) throw unavailable();
    const rows = await db.collection<InvitationRecipient>("invitationRecipients").find({ weddingId, invitationId: invitation._id }, options).toArray();
    const guests = await db.collection<Guest>("guests").find({ weddingId, status: "active", _id: { $in: rows.map(row => row.guestId) } },
      { session, projection: { fullName: 1 } }).sort({ fullName: 1, _id: 1 }).toArray();
    const events = await db.collection<Event>("events").find({ weddingId, _id: { $in: scopeEventIds },
      status: { $in: ["scheduled", "completed"] } }, { session,
      projection: { name: 1, startAt: 1, endAt: 1, "venue.displayName": 1, "venue.address": 1, dressCode: 1 },
    }).sort({ startAt: 1, _id: 1 }).toArray();
    const pairs = await db.collection<Eligibility>("eventGuests").find({ weddingId, status: "invited",
      guestId: { $in: guests.map(guest => guest._id) }, eventId: { $in: events.map(event => event._id) } }, options).toArray();
    const recipients = guests.map(guest => {
      const original = rows.find(row => row.guestId.equals(guest._id))?.eventIds;
      const eventIds = pairs.filter(pair => pair.guestId.equals(guest._id) &&
        original?.some(eventId => eventId.equals(pair.eventId))).map(pair => pair.eventId.toHexString());
      return { guestId: guest._id.toHexString(), displayName: guest.fullName, eventIds };
    }).filter(guest => guest.eventIds.length);
    if (!recipients.length) throw unavailable();
    const permitted = new Set(recipients.flatMap(guest => guest.eventIds));
    return {
      invitationId: invitation._id.toHexString(),
      weddingTitle: (wedding.title || wedding.brideName + " & " + wedding.groomName) as string,
      timezone: wedding.timezone as string, headline: invitation.headline, message: invitation.message, recipients,
      events: events.filter(event => permitted.has(event._id.toHexString())).map(event => ({
        eventId: event._id.toHexString(), name: event.name, startAt: event.startAt.toISOString(), endAt: event.endAt.toISOString(),
        venue: event.venue?.displayName, address: event.venue?.address, dressCode: event.dressCode,
      })),
    };
  }, { readConcern: { level: "snapshot" } }));
}
