import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { ObjectId } from "mongodb";
import { expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

it.skipIf(process.env.RUN_DATABASE_TESTS !== "true")("publishes only approved content and withdraws the old address through the wedding lifecycle", async () => {
  const local = parseEnv(readFileSync(".env.local", "utf8"));
  expect(process.env.DATABASE_NAME ?? local.DATABASE_NAME).toMatch(/(?:dev|local|test)$/i);
  for (const [key, value] of Object.entries(local)) if (!process.env[key]) vi.stubEnv(key, value);
  const { getDatabase } = await import("@/lib/db/mongodb");
  const { changeWeddingLifecycle } = await import("@/modules/weddings/lifecycle");
  const { readSiteEditor, saveSiteDraft, changeSitePublication, readPublishedSite } = await import("@/modules/wedding-site/site");
  const db = await getDatabase();
  const weddingId = new ObjectId(), other = new ObjectId();
  const wid = weddingId.toHexString(), owner = "qa-site-" + wid;
  const initialSlug = "qa-site-" + wid, liveSlug = initialSlug + "-live", occupied = initialSlug + "-taken", restored = initialSlug + "-restored";
  const [publicEvent, privateEvent, cancelledEvent, foreignEvent, unselectedEvent] = Array.from({ length: 5 }, () => new ObjectId());
  const startAt = new Date("2026-12-03T04:00:00Z"), endAt = new Date("2026-12-03T06:00:00Z");
  try {
    const wedding = { timezone: "Asia/Kolkata", brideName: "Asha", groomName: "Neel", startAt, description: "Private wedding note", location: "Private location" };
    await db.collection("weddings").insertMany([
      { ...wedding, _id: weddingId, slug: initialSlug }, { ...wedding, _id: other, slug: occupied },
    ]);
    await db.collection("weddingMembers").insertMany([
      { weddingId, authUserId: owner, role: "admin", status: "active", ownerSeat: "bride" },
      { weddingId, authUserId: owner + "-manager", role: "manager", status: "active" },
    ]);
    const ceremony = { weddingId, startAt, endAt, visibility: "public", status: "scheduled",
      instructions: "Private coordinator instructions", venue: { displayName: "Garden", address: "Garden Road", mapUrl: "https://example.com/private" } };
    await db.collection("events").insertMany([
      { ...ceremony, _id: publicEvent, name: "Mehendi" },
      { ...ceremony, _id: privateEvent, name: "Family ritual", visibility: "invitedOnly" },
      { ...ceremony, _id: cancelledEvent, name: "Cancelled public", status: "cancelled" },
      { ...ceremony, _id: unselectedEvent, name: "Unselected public" },
      { ...ceremony, _id: foreignEvent, weddingId: other, name: "Foreign ceremony" },
    ]);
    const initial = await readSiteEditor(wid, owner);
    expect(initial).toMatchObject({ version: 0, isPublished: false, draft: { headline: "Asha & Neel", slug: initialSlug, location: "" } });
    expect(initial.ceremonies.map(event => event.name)).toEqual(["Mehendi", "Unselected public"]);
    expect(await readPublishedSite(initialSlug)).toBeNull();
    for (const actor of [owner + "-manager", "unrelated"]) {
      await expect(readSiteEditor(wid, actor)).rejects.toMatchObject({ status: 404 });
      await expect(changeSitePublication(wid, actor, { expectedVersion: 0 })).rejects.toMatchObject({ status: 404 });
    }
    const draft = { ...initial.draft, headline: "Asha and Neel’s wedding", welcome: "<b>Join us</b>",
      coverUrl: "https://images.example.com/approved.jpg", location: "Public Udaipur", slug: liveSlug };
    for (const hidden of [privateEvent, cancelledEvent, foreignEvent]) {
      await expect(saveSiteDraft(wid, owner, { ...draft, expectedVersion: 0, publicEventIds: [hidden.toHexString()] }))
        .rejects.toMatchObject({ status: 422 });
    }
    const selected = { ...draft, publicEventIds: [publicEvent.toHexString()] };
    expect(await saveSiteDraft(wid, owner, { ...selected, expectedVersion: 0 })).toMatchObject({ version: 1 });
    expect(await readPublishedSite(liveSlug)).toBeNull();
    await expect(changeSitePublication(wid, owner, { expectedVersion: 0 })).rejects.toMatchObject({ status: 409 });
    expect(await changeSitePublication(wid, owner, { expectedVersion: 1 })).toMatchObject({ version: 2, liveSlug, isPublished: true });
    const published = await readPublishedSite(liveSlug);
    expect(published?.ceremonies).toEqual([{ name: "Mehendi", venue: "Garden", address: "Garden Road",
      startAt: startAt.toISOString(), endAt: endAt.toISOString() }]);
    expect(published).toMatchObject({ welcome: "<b>Join us</b>", location: "Public Udaipur", coverUrl: draft.coverUrl });
    expect(JSON.stringify(published)).not.toMatch(/Private|Unselected|Foreign|publicEventIds|weddingId|mapUrl/i);
    expect(await readPublishedSite(initialSlug)).toBeNull();
    await saveSiteDraft(wid, owner, { ...selected, headline: "A private revision", slug: occupied, expectedVersion: 2 });
    expect((await readPublishedSite(liveSlug))?.headline).toBe(draft.headline);
    await expect(changeSitePublication(wid, owner, { expectedVersion: 3 })).rejects.toMatchObject({ code: "WEDDING_SLUG_TAKEN" });
    expect((await readPublishedSite(liveSlug))?.headline).toBe(draft.headline);
    await db.collection("events").updateOne({ _id: publicEvent, weddingId }, { $set: { visibility: "managersOnly" } });
    expect((await readPublishedSite(liveSlug))?.ceremonies).toEqual([]);
    expect(await changeSitePublication(wid, owner, { action: "unpublish", expectedVersion: 3 })).toMatchObject({ version: 4, isPublished: false });
    expect(await readPublishedSite(liveSlug)).toBeNull();
    await saveSiteDraft(wid, owner, { ...draft, publicEventIds: [], expectedVersion: 4 });
    await changeSitePublication(wid, owner, { expectedVersion: 5 });
    await changeWeddingLifecycle(wid, owner, liveSlug);
    expect(await readPublishedSite(liveSlug)).toBeNull();
    await changeWeddingLifecycle(wid, owner, liveSlug, true, restored);
    expect(await readPublishedSite(restored)).toBeNull();
    expect(await readSiteEditor(wid, owner)).toMatchObject({ version: 8, isPublished: false, draft: { slug: restored } });
    await changeSitePublication(wid, owner, { expectedVersion: 8 });
    expect(await readPublishedSite(restored)).toMatchObject({ slug: restored, headline: draft.headline });
  } finally {
    await Promise.all(["weddingMembers", "events", "weddingSites", "auditEvents"]
      .map(name => db.collection(name).deleteMany({ weddingId: { $in: [weddingId, other] } })));
    await db.collection("weddings").deleteMany({ _id: { $in: [weddingId, other] } });
    vi.unstubAllEnvs();
  }
}, 120_000);
