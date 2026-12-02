import "server-only";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { ObjectId, type ClientSession, type Db, type WithId } from "mongodb";
import { readAuthEnvironment } from "@/lib/auth/config";
import { getDatabase } from "@/lib/db/mongodb";
import { findWeddingAdmin, findActiveWeddingMember } from "@/lib/permissions/wedding-access";
import { invitationInput, invitationToken, rsvpPairKey, rsvpResponses,
  type invitationKinds, type GuestInvitationView, type RsvpResult, type RsvpStatus } from "@/modules/guests/invitation-schema";

export class InvitationError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
const unavailable = () => new InvitationError(404, "This invitation is unavailable.");
function parseId(value: string) {
  if (!ObjectId.isValid(value)) throw unavailable();
  return new ObjectId(value);
}
export function invitationTokenDigest(token: string) {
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
  dressCode?: string; status: string; rsvpCutoffAt?: Date };
type Eligibility = { guestId: ObjectId; eventId: ObjectId; status: string };
type SavedRsvp = Pick<Eligibility, "guestId" | "eventId"> & {
  weddingId: ObjectId; eventGuestId: ObjectId; status: RsvpStatus; version: number;
  respondedAt: Date; updatedViaInvitationId: ObjectId;
};
const visibleCeremonies = {
  status: { $in: ["scheduled", "completed"] },
  visibility: { $in: ["invitedOnly", "public"] },
};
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
      ...visibleCeremonies }, options);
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
      tokenHash: invitationTokenDigest(token), status: "active", expiresAt, createdAt: now, createdByAuthUserId: actor,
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

async function withGuestInvitation<T>(rawToken: string, mutate: boolean, work: (context: {
  db: Db; session: ClientSession; invitation: WithId<Invitation>; view: GuestInvitationView;
  pairs: Map<string, WithId<Eligibility>>;
}) => Promise<T> | T) {
  const token = invitationToken.safeParse(rawToken);
  if (!token.success) throw unavailable();
  const db = await getDatabase();
  return db.client.withSession(session => session.withTransaction(async () => {
    const options = { session };
    const invitation = await db.collection<Invitation>("invitations").findOne({
      tokenHash: invitationTokenDigest(token.data), status: "active", expiresAt: { $gt: new Date() },
    }, options);
    if (!invitation) throw unavailable();
    const { weddingId, scopeEventIds } = invitation;
    if (mutate) {
      // Serialize with ceremony, eligibility, invitation and wedding lifecycle changes.
      const locked = await db.collection("weddings").updateOne({ _id: weddingId, deletedAt: { $exists: false } },
        { $inc: { invitationRevision: 1 } }, options);
      if (!locked.matchedCount) throw unavailable();
    }
    const wedding = await db.collection("weddings").findOne({ _id: weddingId, deletedAt: { $exists: false } },
      { session, projection: { title: 1, brideName: 1, groomName: 1, timezone: 1 } });
    if (!wedding) throw unavailable();
    const rows = await db.collection<InvitationRecipient>("invitationRecipients").find({ weddingId, invitationId: invitation._id }, options).toArray();
    const guests = await db.collection<Guest>("guests").find({ weddingId, status: "active", _id: { $in: rows.map(row => row.guestId) } },
      { session, projection: { fullName: 1 } }).sort({ fullName: 1, _id: 1 }).toArray();
    const events = await db.collection<Event>("events").find({ weddingId, _id: { $in: scopeEventIds },
      ...visibleCeremonies }, { session,
      projection: { name: 1, startAt: 1, endAt: 1, "venue.displayName": 1, "venue.address": 1, dressCode: 1,
        status: 1, rsvpCutoffAt: 1 },
    }).sort({ startAt: 1, _id: 1 }).toArray();
    const pairs = await db.collection<Eligibility>("eventGuests").find({ weddingId, status: "invited",
      guestId: { $in: guests.map(guest => guest._id) }, eventId: { $in: events.map(event => event._id) } }, options).toArray();
    const original = new Map(rows.map(row => [row.guestId.toHexString(), new Set(row.eventIds.map(event => event.toHexString()))]));
    const eligiblePairs = new Map<string, WithId<Eligibility>>();
    const eventsByGuest = new Map<string, string[]>();
    for (const pair of pairs) {
      const guestId = pair.guestId.toHexString(), eventId = pair.eventId.toHexString();
      if (!original.get(guestId)?.has(eventId)) continue;
      eligiblePairs.set(rsvpPairKey({ guestId, eventId }), pair);
      const eventIds = eventsByGuest.get(guestId) ?? [];
      eventIds.push(eventId);
      eventsByGuest.set(guestId, eventIds);
    }
    const recipients = guests.flatMap(guest => {
      const guestId = guest._id.toHexString();
      const eventIds = eventsByGuest.get(guestId);
      return eventIds ? [{ guestId, displayName: guest.fullName, eventIds }] : [];
    });
    if (!recipients.length) throw unavailable();
    const permitted = new Set(recipients.flatMap(guest => guest.eventIds));
    const saved = await db.collection<SavedRsvp>("rsvpResponses").find({
      weddingId, eventGuestId: { $in: [...eligiblePairs.values()].map(pair => pair._id) },
    }, options).toArray();
    const savedByPair = new Map(saved.map(row => [row.eventGuestId.toHexString(), row]));
    const view: GuestInvitationView = {
      invitationId: invitation._id.toHexString(),
      weddingTitle: (wedding.title || wedding.brideName + " & " + wedding.groomName) as string,
      timezone: wedding.timezone as string, headline: invitation.headline, message: invitation.message, recipients,
      expiresAt: invitation.expiresAt.toISOString(),
      events: events.filter(event => permitted.has(event._id.toHexString())).map(event => {
        const closesAt = new Date(Math.min(+invitation.expiresAt, +event.startAt, +(event.rsvpCutoffAt ?? event.startAt)));
        return { eventId: event._id.toHexString(), name: event.name, startAt: event.startAt.toISOString(), endAt: event.endAt.toISOString(),
          venue: event.venue?.displayName, address: event.venue?.address, dressCode: event.dressCode,
          rsvpOpen: event.status === "scheduled" && +closesAt > Date.now(), rsvpClosesAt: closesAt.toISOString() };
      }),
      responses: [...eligiblePairs.values()].map(pair => {
        const current = savedByPair.get(pair._id.toHexString());
        return { guestId: pair.guestId.toHexString(), eventId: pair.eventId.toHexString(),
          status: current?.status ?? "pending", version: current?.version ?? 0 };
      }),
    };
    return work({ db, session, invitation, view, pairs: eligiblePairs });
  }, { readConcern: { level: "snapshot" } }));
}

export function readGuestInvitation(token: string) {
  return withGuestInvitation(token, false, ({ view }) => view);
}

export function saveGuestRsvp(token: string, input: unknown) {
  const requested = rsvpResponses.parse(input);
  return withGuestInvitation(token, true, async ({ db, session, invitation, view, pairs }) => {
    const now = new Date();
    if (invitation.expiresAt <= now) throw unavailable();
    const closesAt = new Map(view.events.filter(event => event.rsvpOpen).map(event => [event.eventId, Date.parse(event.rsvpClosesAt)]));
    const currentByPair = new Map(view.responses.map(response => [rsvpPairKey(response), response]));
    const changes = [];
    const history = [];
    const results: RsvpResult[] = [];
    const { weddingId } = invitation;
    for (const { guestId, eventId, status, expectedVersion } of requested) {
      const key = rsvpPairKey({ guestId, eventId });
      const pair = pairs.get(key);
      const current = currentByPair.get(key);
      if (!pair || !current) throw new InvitationError(403, "One or more guests are no longer invited to a selected ceremony.");
      if ((closesAt.get(eventId) ?? 0) <= +now) throw new InvitationError(409, "RSVP has closed for a selected ceremony.");
      if (current.status === status) {
        results.push({ guestId, eventId, status, version: current.version });
        continue;
      }
      if (current.version !== expectedVersion) throw new InvitationError(409, "These responses changed. Review the latest answers before submitting again.");
      const version = current.version + 1;
      const eventGuestId = pair._id;
      changes.push({ updateOne: { filter: { weddingId, eventGuestId, version: expectedVersion },
        update: { $set: { status, version, respondedAt: now, updatedViaInvitationId: invitation._id },
          $setOnInsert: { weddingId, eventGuestId, guestId: pair.guestId, eventId: pair.eventId } },
        upsert: expectedVersion === 0 } });
      history.push({ weddingId, eventGuestId, oldStatus: current.status, newStatus: status,
        changedAt: now, sourceInvitationId: invitation._id, actorType: "guestLink" });
      results.push({ guestId, eventId, status, version });
    }
    if (changes.length) {
      const written = await db.collection<SavedRsvp>("rsvpResponses").bulkWrite(changes, { session });
      if (written.matchedCount + written.upsertedCount !== changes.length)
        throw new InvitationError(409, "These responses changed. Review the latest answers before submitting again.");
      await db.collection("rsvpHistory").insertMany(history, { session });
    }
    return { results };
  });
}
