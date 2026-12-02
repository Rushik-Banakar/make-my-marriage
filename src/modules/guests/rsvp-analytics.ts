import "server-only";
import { ObjectId, type ClientSession, type Db, type Document, type Filter, type WithId } from "mongodb";
import { getDatabase } from "@/lib/db/mongodb";
import { findWeddingAdmin } from "@/lib/permissions/wedding-access";
import { rsvpStatus, type RsvpStatus } from "@/modules/guests/invitation-schema";

type AttendanceStatus = RsvpStatus | "pending";
type CeremonyRecord = {
  weddingId: ObjectId; name: string; startAt: Date; status: string; visibility: string;
};
type Counts = Record<AttendanceStatus | "invited", number>;
type RosterEntry = {
  guestId: string; guestName: string; household: string | null; status: AttendanceStatus; respondedAt: Date | null;
};
type RosterFilter = { eventId?: string; status?: AttendanceStatus; search: string; page: number };

export const rsvpPageSize = 25;
const eligibleCeremony = { status: { $in: ["scheduled", "completed"] }, visibility: { $in: ["public", "invitedOnly"] } };

async function withRsvpAccess<T>(id: string, actor: string, read: (
  db: Db, session: ClientSession, weddingId: ObjectId, timezone: string,
) => Promise<T>) {
  if (!ObjectId.isValid(id)) return null;
  const weddingId = new ObjectId(id);
  const db = await getDatabase();
  return db.client.withSession(session => session.withTransaction(async () => {
    if (!await findWeddingAdmin(db, weddingId, actor, session)) return null;
    const wedding = await db.collection<{ timezone: string }>("weddings").findOne({
      _id: weddingId, deletedAt: { $exists: false },
    }, { session, projection: { timezone: 1 } });
    return wedding ? read(db, session, weddingId, wedding.timezone) : null;
  }, { readConcern: { level: "snapshot" } }));
}

function attendanceRows(weddingId: ObjectId, eventIds: ObjectId[]): Document[] {
  return [
    { $match: { weddingId, eventId: { $in: eventIds }, status: "invited" } },
    { $lookup: {
      from: "guests", localField: "guestId", foreignField: "_id", as: "guest",
      pipeline: [{ $match: { weddingId, status: "active" } }, { $project: { fullName: 1, groupId: 1 } }],
    } },
    { $unwind: "$guest" },
    { $lookup: {
      from: "rsvpResponses", localField: "_id", foreignField: "eventGuestId", as: "answer",
      let: { guestId: "$guestId", eventId: "$eventId" },
      pipeline: [
        { $match: { weddingId, status: { $in: rsvpStatus.options }, $expr: { $and: [
          { $eq: ["$guestId", "$$guestId"] }, { $eq: ["$eventId", "$$eventId"] },
        ] } } },
        { $sort: { version: -1, _id: -1 } }, { $limit: 1 },
        { $project: { status: 1, respondedAt: 1 } },
      ],
    } },
    { $unwind: { path: "$answer", preserveNullAndEmptyArrays: true } },
    { $set: { response: { $ifNull: ["$answer.status", "pending"] } } },
  ];
}

async function summarize(db: Db, session: ClientSession, weddingId: ObjectId, events: WithId<CeremonyRecord>[]) {
  const counts = new Map(events.map(event => [event._id.toHexString(),
    { invited: 0, attending: 0, declined: 0, undecided: 0, pending: 0 } satisfies Counts]));
  if (events.length) {
    const rows = await db.collection("eventGuests").aggregate<{
      _id: { eventId: ObjectId; status: AttendanceStatus }; total: number;
    }>([
      ...attendanceRows(weddingId, events.map(event => event._id)),
      { $group: { _id: { eventId: "$eventId", status: "$response" }, total: { $sum: 1 } } },
    ], { session }).toArray();
    for (const { _id: { eventId, status }, total } of rows) {
      const count = counts.get(eventId.toHexString())!;
      count[status] = total;
      count.invited += total;
    }
  }
  return events.map(event => {
    const eventId = event._id.toHexString();
    return { eventId, name: event.name, startAt: event.startAt.toISOString(), ...counts.get(eventId)! };
  });
}

async function readRoster(db: Db, session: ClientSession, weddingId: ObjectId, eventId: ObjectId, filter: RosterFilter) {
  const pattern = filter.search && new RegExp(filter.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
  const roster = db.collection("eventGuests");
  const selection: Document[] = [
    ...attendanceRows(weddingId, [eventId]),
    ...(filter.status ? [{ $match: { response: filter.status } }] : []),
    { $lookup: {
      from: "guestGroups", localField: "guest.groupId", foreignField: "_id", as: "household",
      pipeline: [{ $match: { weddingId, status: "active" } }, { $project: { name: 1 } }],
    } },
    { $unwind: { path: "$household", preserveNullAndEmptyArrays: true } },
    ...(pattern ? [{ $match: { $or: [{ "guest.fullName": pattern }, { "household.name": pattern }] } }] : []),
  ];
  const [count] = await roster.aggregate<{ total: number }>([...selection, { $count: "total" }], { session }).toArray();
  const total = count?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / rsvpPageSize));
  const page = Math.min(filter.page, pages);
  const entries = !total ? [] : await roster.aggregate<RosterEntry>([
    ...selection,
    { $sort: { "guest.fullName": 1, guestId: 1 } }, { $skip: (page - 1) * rsvpPageSize }, { $limit: rsvpPageSize },
    { $project: { _id: 0, guestId: { $toString: "$guestId" }, guestName: "$guest.fullName",
      household: { $ifNull: ["$household.name", null] }, status: "$response",
      respondedAt: { $ifNull: ["$answer.respondedAt", null] },
    } },
  ], { session }).toArray();
  return { entries, total, pages, page };
}

export function readRsvpAnalytics(weddingId: string, actor: string, filter: RosterFilter) {
  return withRsvpAccess(weddingId, actor, async (db, session, id, timezone) => {
    const events = await readCeremonies(db, session, id);
    const selected = filter.eventId ? events.find(event => event._id.toHexString() === filter.eventId) : events[0];
    if (filter.eventId && !selected) return null;
    return {
      timezone,
      events: await summarize(db, session, id, events),
      selectedEventId: selected?._id.toHexString(),
      roster: selected ? await readRoster(db, session, id, selected._id, filter) : null,
    };
  });
}

export function readRsvpSummary(weddingId: string, actor: string, eventId: string) {
  if (!ObjectId.isValid(eventId)) return Promise.resolve(null);
  return withRsvpAccess(weddingId, actor, async (db, session, id) => {
    const events = await readCeremonies(db, session, id, { _id: new ObjectId(eventId) });
    const [result] = await summarize(db, session, id, events);
    if (!result) return null;
    const { eventId: ceremony, invited, attending, declined, undecided, pending } = result;
    return { eventId: ceremony, invited, attending, declined, undecided, pending };
  });
}

export function readRsvpDashboard(weddingId: string, actor: string, eventIds: string[]) {
  if (!eventIds.length) return Promise.resolve([]);
  return withRsvpAccess(weddingId, actor, async (db, session, id) => {
    const events = await readCeremonies(db, session, id, { _id: { $in: eventIds.map(eventId => new ObjectId(eventId)) } });
    return summarize(db, session, id, events);
  });
}

function readCeremonies(db: Db, session: ClientSession, weddingId: ObjectId, selection?: Filter<CeremonyRecord>) {
  return db.collection<CeremonyRecord>("events").find({ ...selection, weddingId, ...eligibleCeremony },
    { session, projection: { name: 1, startAt: 1 } }).sort({ startAt: 1, _id: 1 }).toArray();
}
