import { expect, it, vi } from "vitest";
import { ObjectId, type Document } from "mongodb";

const fixture = vi.hoisted(() => ({
  tables: new Map<string, Document[]>(),
  audienceFilter: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/config", () => ({ readAuthEnvironment: () => ({ BETTER_AUTH_SECRET: "fixture-signing-secret" }) }));
vi.mock("@/lib/db/mongodb", () => ({
  getDatabase: async () => ({
    client: { withSession: (work: (session: object) => unknown) => work({
      withTransaction: (transaction: () => unknown) => transaction(),
    }) },
    collection: (name: string) => ({
      findOne: async (filter: Document) => {
        if (name === "invitations") fixture.audienceFilter(filter);
        return fixture.tables.get(name)?.[0];
      },
      find: () => {
        const cursor = { sort: () => cursor, toArray: async () => fixture.tables.get(name) ?? [] };
        return cursor;
      },
    }),
  }),
}));

import { readGuestInvitation } from "@/modules/guests/invitations";

it("returns only original pairs that still have live eligibility and exposes no private fields", async () => {
  const weddingId = new ObjectId(), invitationId = new ObjectId();
  const first = new ObjectId(), second = new ObjectId(), haldi = new ObjectId(), reception = new ObjectId();
  const startAt = new Date("2027-02-12T10:00:00Z");
  const endAt = new Date("2027-02-12T11:00:00Z");
  fixture.tables = new Map<string, Document[]>([
    ["invitations", [{ _id: invitationId, weddingId, scopeEventIds: [haldi, reception], expiresAt: endAt }]],
    ["weddings", [{ title: "Our Wedding", timezone: "Asia/Kolkata" }]],
    ["invitationRecipients", [{ guestId: first, eventIds: [reception] }, { guestId: second, eventIds: [haldi, reception] }]],
    ["guests", [{ _id: first, fullName: "First", emailNormalized: "private@example.test" }, { _id: second, fullName: "Second" }]],
    ["events", [{ _id: haldi, name: "Haldi", startAt, endAt }, { _id: reception, name: "Reception", startAt, endAt, instructions: "Private note" }]],
    ["eventGuests", [first, first, second].map((guestId, index) => ({
      _id: new ObjectId(), guestId, eventId: index === 0 ? haldi : reception,
    }))],
  ]);
  const token = "a".repeat(64);
  const result = await readGuestInvitation(token);
  expect(result.recipients.map(guest => guest.eventIds)).toEqual([[reception.toHexString()], [reception.toHexString()]]);
  expect(result.events.map(event => event.name)).toEqual(["Reception"]);
  expect(result.responses).toEqual([first, second].map(guestId => ({
    guestId: guestId.toHexString(), eventId: reception.toHexString(), status: "pending", version: 0,
  })));
  const serialized = JSON.stringify(result);
  expect(serialized).not.toMatch(/private@example\.test|Private note/);
  expect(fixture.audienceFilter).toHaveBeenCalledWith({
    status: "active", expiresAt: { $gt: expect.any(Date) }, tokenHash: expect.not.stringContaining(token),
  });
  await expect(readGuestInvitation("invalid")).rejects.toMatchObject({ status: 404 });
});
