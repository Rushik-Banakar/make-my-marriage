import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { ObjectId } from "mongodb";
import { expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

it.skipIf(process.env.RUN_DATABASE_TESTS !== "true")("reports active eligibility and current answers only for a wedding co-owner", async () => {
  const local = parseEnv(readFileSync(".env.local", "utf8"));
  const name = process.env.DATABASE_NAME ?? local.DATABASE_NAME;
  expect(name).toMatch(/(?:dev|local|test)$/i);
  for (const [key, value] of Object.entries(local)) if (!process.env[key]) vi.stubEnv(key, value);
  const { getDatabase } = await import("@/lib/db/mongodb");
  const { readRsvpAnalytics, readRsvpSummary, readRsvpDashboard } = await import("@/modules/guests/rsvp-analytics");
  const db = await getDatabase();
  const weddingId = new ObjectId(), eventId = new ObjectId(), cancelled = new ObjectId(),
    internal = new ObjectId(), empty = new ObjectId(), groupId = new ObjectId();
  const owner = "qa-rsvp-analytics-" + weddingId;
  const ids = Array.from({ length: 32 }, () => new ObjectId());
  const ceremony = { weddingId, startAt: new Date(), status: "scheduled", visibility: "invitedOnly" };
  const [attending, declined, undecided, pending, revoked, removed, ...other] = ids;
  const valid = [attending, declined, undecided, pending];
  const pairs = ids.map(guestId => ({ _id: new ObjectId(), weddingId, eventId, guestId,
    status: guestId.equals(revoked) ? "revoked" : "invited" }));
  try {
    await Promise.all([
      db.collection("weddings").insertOne({ _id: weddingId, slug: owner, timezone: "Asia/Kolkata" }),
      db.collection("weddingMembers").insertMany([
        { weddingId, authUserId: owner, status: "active", role: "admin", ownerSeat: "bride" },
        { weddingId, authUserId: owner + "-manager", status: "active", role: "manager" },
      ]),
      db.collection("events").insertMany([
        { ...ceremony, _id: eventId, name: "Mehendi" },
        { ...ceremony, _id: cancelled, name: "Cancelled", status: "cancelled" },
        { ...ceremony, _id: internal, name: "Internal", visibility: "managersOnly" },
        { ...ceremony, _id: empty, name: "Wedding", status: "completed" },
      ]),
      db.collection("guestGroups").insertOne({ _id: groupId, weddingId, name: "Sharma [Family]", status: "active", notes: "Private notes" }),
      db.collection("guests").insertMany(ids.map((_id, index) => ({
        _id, weddingId, fullName: "Guest " + String(index).padStart(2, "0"), groupId: valid.some(id => id.equals(_id)) ? groupId : null,
        status: _id.equals(removed) ? "removed" : "active", emailNormalized: "private@example.test",
      }))),
      db.collection("eventGuests").insertMany(pairs),
      db.collection("rsvpResponses").insertMany([0, 1, 2, 4, 5].map(index => ({
        weddingId, eventId, guestId: ids[index], eventGuestId: pairs[index]._id, respondedAt: new Date(),
        status: ["attending", "declined", "undecided"][index] ?? "attending", version: 2,
      }))),
    ]);
    const event = eventId.toHexString();
    const counts = { eventId: event, invited: 4 + other.length, attending: 1, declined: 1, undecided: 1, pending: 1 + other.length };
    expect(await readRsvpSummary(weddingId.toHexString(), owner, event)).toEqual(counts);
    expect(await readRsvpSummary(weddingId.toHexString(), owner, empty.toHexString())).toMatchObject({ invited: 0, pending: 0 });
    for (const excluded of [cancelled, internal, new ObjectId()])
      expect(await readRsvpSummary(weddingId.toHexString(), owner, excluded.toHexString())).toBeNull();
    expect(await readRsvpSummary(weddingId.toHexString(), owner + "-manager", event)).toBeNull();
    expect(await readRsvpSummary(weddingId.toHexString(), "unrelated", event)).toBeNull();
    expect(await readRsvpDashboard(weddingId.toHexString(), owner, [event])).toEqual([expect.objectContaining(counts)]);
    const report = await readRsvpAnalytics(weddingId.toHexString(), owner, { eventId: event, page: 99, search: "" });
    expect(report?.roster).toMatchObject({ total: counts.invited, page: 2, pages: 2 });
    const matching = await readRsvpAnalytics(weddingId.toHexString(), owner, { eventId: event, status: "pending", page: 1, search: "[Family]" });
    expect(matching?.roster?.entries).toEqual([{ guestId: pending.toHexString(), guestName: "Guest 03", household: "Sharma [Family]",
      status: "pending", respondedAt: null }]);
    expect(JSON.stringify(report)).not.toMatch(/private@example\.test|Private notes/);
    await db.collection("rsvpResponses").updateOne({ weddingId, eventGuestId: pairs[2]._id }, { $set: { status: "attending", version: 3 } });
    expect(await readRsvpSummary(weddingId.toHexString(), owner, event)).toMatchObject({ invited: counts.invited, attending: 2, undecided: 0 });
    await db.collection("eventGuests").updateOne({ weddingId, _id: pairs[0]._id }, { $set: { status: "revoked" } });
    expect(await readRsvpSummary(weddingId.toHexString(), owner, event)).toMatchObject({ invited: counts.invited - 1, attending: 1 });
  } finally {
    await Promise.all(["rsvpResponses", "eventGuests", "guests", "guestGroups", "events", "weddingMembers"]
      .map(collection => db.collection(collection).deleteMany({ weddingId })));
    await db.collection("weddings").deleteOne({ _id: weddingId, slug: owner });
    vi.unstubAllEnvs();
  }
}, 60_000);
