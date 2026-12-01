import "server-only";
import { ObjectId, type Db, type ClientSession, type WithId } from "mongodb";
import { getDatabase } from "@/lib/db/mongodb";
import { findWeddingAdmin } from "@/lib/permissions/wedding-access";
import { createGuest, createGroup, editGuest, editGroup, inviteesInput, type Guest, type GuestGroup } from "@/modules/guests/schema";

export class DirectoryError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
const missing = () => new DirectoryError(404, "Wedding or directory record unavailable.");
function objectId(id: string) {
  if (!ObjectId.isValid(id)) throw missing();
  return new ObjectId(id);
}
type StoredGuest = Omit<Guest, "id" | "eventIds" | "groupId" | "possibleDuplicate"> & {
  weddingId: ObjectId; groupId: ObjectId | null; nameNormalized: string; updatedAt: Date;
};
type StoredGroup = Omit<GuestGroup, "id" | "primaryGuestId"> & { weddingId: ObjectId; primaryGuestId: ObjectId | null; updatedAt: Date };
type Eligibility = {
  weddingId: ObjectId; eventId: ObjectId; guestId: ObjectId; status: "invited" | "revoked";
  invitedAt: Date; invitedByAuthUserId: string;
};
function toGuest(guest: WithId<StoredGuest>, eventIds: string[], possibleDuplicate: boolean): Guest {
  return { id: guest._id.toHexString(), version: guest.version, fullName: guest.fullName,
    emailNormalized: guest.emailNormalized, phoneE164: guest.phoneE164, groupId: guest.groupId?.toHexString() ?? null,
    notes: guest.notes, status: guest.status, eventIds, possibleDuplicate };
}
function toGroup(group: WithId<StoredGroup>): GuestGroup {
  return { id: group._id.toHexString(), version: group.version, name: group.name, notes: group.notes, status: group.status,
    primaryGuestId: group.primaryGuestId?.toHexString() ?? null };
}
async function write<T>(weddingId: ObjectId, actor: string, work: (db: Db, session: ClientSession) => Promise<T>) {
  const db = await getDatabase();
  return db.client.withSession(session => session.withTransaction(async () => {
    if (!await findWeddingAdmin(db, weddingId, actor, session)) throw missing();
    // Serialize against other directory edits, ceremony cancellation and wedding deletion.
    const wedding = await db.collection("weddings").updateOne({ _id: weddingId, deletedAt: { $exists: false } },
      { $inc: { directoryRevision: 1 } }, { session });
    if (!wedding.matchedCount) throw missing();
    return work(db, session);
  }));
}
export async function readDirectory(id: string, actor: string) {
  const weddingId = objectId(id);
  const db = await getDatabase();
  const { guests, groups, invitees } = await db.client.withSession(session => session.withTransaction(async () => {
    const options = { session };
    if (!await findWeddingAdmin(db, weddingId, actor, session) ||
      !await db.collection("weddings").findOne({ _id: weddingId, deletedAt: { $exists: false } }, { session, projection: { _id: 1 } }))
      throw missing();
    const guests = await db.collection<StoredGuest>("guests").find({ weddingId, status: "active" }, options).sort({ fullName: 1, _id: 1 }).toArray();
    const groups = await db.collection<StoredGroup>("guestGroups").find({ weddingId, status: "active" }, options).sort({ name: 1, _id: 1 }).toArray();
    const invitees = await db.collection<Eligibility>("eventGuests").find({ weddingId, status: "invited" }, options).toArray();
    return { guests, groups, invitees };
  }, { readConcern: { level: "snapshot" } }));
  const eventsByGuest = new Map<string, string[]>();
  for (const row of invitees) {
    const guestId = row.guestId.toHexString();
    const events = eventsByGuest.get(guestId) ?? [];
    events.push(row.eventId.toHexString());
    eventsByGuest.set(guestId, events);
  }
  const duplicateKeys = (guest: StoredGuest) => [
    "name:" + guest.nameNormalized,
    ...(guest.emailNormalized ? ["email:" + guest.emailNormalized] : []),
    ...(guest.phoneE164 ? ["phone:" + guest.phoneE164] : []),
  ];
  const counts = new Map<string, number>();
  for (const guest of guests) for (const key of duplicateKeys(guest)) counts.set(key, (counts.get(key) ?? 0) + 1);
  return { groups: groups.map(toGroup), guests: guests.map(guest => toGuest(guest, eventsByGuest.get(guest._id.toHexString()) ?? [],
    duplicateKeys(guest).some(key => (counts.get(key) ?? 0) > 1))) };
}
export async function saveGuest(id: string, actor: string, input: unknown, recordId?: string) {
  const weddingId = objectId(id), _id = recordId ? objectId(recordId) : new ObjectId();
  return write(weddingId, actor, async (db, session) => {
    const guests = db.collection<StoredGuest>("guests");
    const groups = db.collection<StoredGroup>("guestGroups");
    const eligibility = db.collection<Eligibility>("eventGuests");
    const previous = recordId ? await guests.findOne({ weddingId, _id, status: "active" }, { session }) : null;
    if (recordId && !previous) throw missing();
    const options = { session };
    const oldEvents = previous ? (await eligibility.find({ weddingId, guestId: _id, status: "invited" }, options).toArray())
      .map(row => row.eventId.toHexString()) : [];
    let values;
    if (previous) {
      const patch = editGuest.parse(input);
      if (patch.expectedVersion !== previous.version) throw new DirectoryError(409, "This guest changed. Refresh before saving.");
      values = { ...toGuest(previous, oldEvents, false), ...patch };
    } else values = createGuest.parse(input);
    const { fullName, emailNormalized, phoneE164, groupId, notes, status, eventIds } = values;
    const group = groupId ? objectId(groupId) : null;
    if (group && !await groups.findOne({ weddingId, _id: group, status: "active" }, options))
      throw new DirectoryError(422, "Choose a family from this wedding.");
    const selected = status === "active" ? eventIds : [];
    const newEvents = selected.filter(eventId => !oldEvents.includes(eventId)).map(objectId);
    if (newEvents.length && await db.collection("events").countDocuments({ weddingId, _id: { $in: newEvents }, status: { $ne: "cancelled" } }, options) !== newEvents.length)
      throw new DirectoryError(422, "Choose active ceremonies from this wedding.");
    const now = new Date();
    const record = { _id, weddingId, fullName, nameNormalized: fullName.toLowerCase().replace(/\s+/g, " "),
      emailNormalized, phoneE164, groupId: group, notes, status, version: (previous?.version ?? 0) + 1, updatedAt: now };
    if (previous) await guests.replaceOne({ weddingId, _id }, record, options);
    else await guests.insertOne(record, options);
    if (previous?.groupId && (status === "removed" || !previous.groupId.equals(group))) {
      await groups.updateOne({ weddingId, _id: previous.groupId, primaryGuestId: _id }, {
        $set: { primaryGuestId: null, updatedAt: now }, $inc: { version: 1 },
      }, options);
    }
    await eligibility.updateMany({ weddingId, guestId: _id, status: "invited", eventId: { $nin: selected.map(objectId) } },
      { $set: { status: "revoked" } }, options);
    for (const eventId of newEvents) await eligibility.updateOne({ weddingId, eventId, guestId: _id }, {
      $set: { status: "invited", invitedAt: now, invitedByAuthUserId: actor },
    }, { ...options, upsert: true });
    const duplicate = status === "active" && await guests.findOne({
      weddingId, _id: { $ne: _id }, status: "active", $or: [
        { nameNormalized: record.nameNormalized },
        ...(emailNormalized ? [{ emailNormalized }] : []),
        ...(phoneE164 ? [{ phoneE164 }] : []),
      ],
    }, { session, projection: { _id: 1 } });
    return toGuest(record, selected, Boolean(duplicate));
  });
}
export async function saveGroup(id: string, actor: string, input: unknown, recordId?: string) {
  const weddingId = objectId(id), _id = recordId ? objectId(recordId) : new ObjectId();
  return write(weddingId, actor, async (db, session) => {
    const groups = db.collection<StoredGroup>("guestGroups");
    const previous = recordId ? await groups.findOne({ weddingId, _id, status: "active" }, { session }) : null;
    if (recordId && !previous) throw missing();
    let values;
    if (previous) {
      const patch = editGroup.parse(input);
      if (patch.expectedVersion !== previous.version) throw new DirectoryError(409, "This family changed. Refresh before saving.");
      values = { ...toGroup(previous), ...patch };
    } else values = createGroup.parse(input);
    const { name, notes, status, primaryGuestId } = values;
    const primary = primaryGuestId ? objectId(primaryGuestId) : null;
    const guests = db.collection<StoredGuest>("guests");
    if (primary && !await guests.findOne({ weddingId, groupId: _id, _id: primary, status: "active" }, { session }))
      throw new DirectoryError(422, "Choose a primary contact who belongs to this family.");
    const now = new Date();
    if (status === "archived") {
      await guests.updateMany({ weddingId, groupId: _id, status: "active" },
        { $set: { groupId: null, updatedAt: now }, $inc: { version: 1 } }, { session });
    }
    const record = { _id, weddingId, name, notes, status, primaryGuestId: status === "active" ? primary : null,
      version: (previous?.version ?? 0) + 1, updatedAt: now };
    if (previous) await groups.replaceOne({ weddingId, _id }, record, { session });
    else await groups.insertOne(record, { session });
    return toGroup(record);
  });
}

export async function setEventInvitees(id: string, actor: string, event: string, input: unknown) {
  const weddingId = objectId(id), eventId = objectId(event);
  return write(weddingId, actor, async (db, session) => {
    if (!await db.collection("events").findOne({ weddingId, _id: eventId, status: { $ne: "cancelled" } }, { session })) throw missing();
    const { guestIds, mode } = inviteesInput.parse(input);
    const ids = guestIds.map(objectId);
    const options = { session };
    if (ids.length && await db.collection("guests").countDocuments({ weddingId, _id: { $in: ids }, status: "active" }, options) !== ids.length)
      throw new DirectoryError(422, "Choose active guests from this wedding.");
    const eligibility = db.collection<Eligibility>("eventGuests");
    const active = await eligibility.find({ weddingId, eventId, status: "invited" }, options).toArray();
    const activeIds = new Set(active.map(({ guestId }) => guestId.toHexString()));
    if (mode === "set") await eligibility.updateMany({ weddingId, eventId, status: "invited", guestId: { $nin: ids } },
      { $set: { status: "revoked" } }, options);
    const additions = ids.filter(guestId => !activeIds.has(guestId.toHexString()));
    const selected = new Set(guestIds);
    const removed = mode === "set" ? active.filter(row => !selected.has(row.guestId.toHexString())).map(row => row.guestId) : [];
    if (additions.length) await eligibility.bulkWrite(additions.map(guestId => ({ updateOne: {
      filter: { weddingId, eventId, guestId }, update: { $set: { status: "invited", invitedAt: new Date(), invitedByAuthUserId: actor } },
      upsert: true,
    } })), options);
    if (additions.length || removed.length) await db.collection<StoredGuest>("guests").updateMany(
      { weddingId, _id: { $in: [...additions, ...removed] } },
      { $inc: { version: 1 }, $set: { updatedAt: new Date() } }, options,
    );
    return { guestIds: mode === "set" ? guestIds : [...new Set([...activeIds, ...guestIds])] };
  });
}
