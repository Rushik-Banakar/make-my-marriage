import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { ObjectId } from "mongodb";
import sharp from "sharp";
import { expect, it, vi } from "vitest";

const { sendEmail, objects } = vi.hoisted(() => ({
  sendEmail: vi.fn<(to: string, subject: string, body: string) => Promise<void>>(),
  objects: new Map<string, Buffer>(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/verification-email", () => ({ getVerificationDelivery: () => "gmail", sendAuthEmail: sendEmail }));
vi.mock("@/modules/media/storage", async importOriginal => ({
  ...await importOriginal<typeof import("@/modules/media/storage")>(),
  mediaStorageConfig: () => ({}),
  signPhotoUpload: async (key: string) => "https://storage.example.test/" + key,
  signPhotoRead: async (key: string) => "https://storage.example.test/" + key,
  readStagedPhoto: async (key: string) => objects.get(key),
  storePhoto: async (key: string, image: Buffer) => { objects.set(key, image); },
  removeObject: async (key: string) => { objects.delete(key); },
}));

it.skipIf(process.env.RUN_DATABASE_TESTS !== "true")("isolates albums, requires a single-use OTP and removes photo access immediately", async () => {
  const local = parseEnv(readFileSync(".env.local", "utf8"));
  expect(process.env.DATABASE_NAME ?? local.DATABASE_NAME).toMatch(/(?:dev|local|test)$/i);
  for (const [key, value] of Object.entries(local)) if (!process.env[key]) vi.stubEnv(key, value);
  const { getDatabase } = await import("@/lib/db/mongodb");
  const { invitationTokenDigest } = await import("@/modules/guests/invitations");
  const { listAlbums, saveAlbum } = await import("@/modules/media/albums");
  const { completePhotoUpload, deletePhoto, issuePhotoUpload } = await import("@/modules/media/uploads");
  const { guestAlbums, guestAssets, guestPhoto, requestGalleryCode, verifyGalleryCode } = await import("@/modules/media/gallery");
  const db = await getDatabase();
  const [weddingId, eventId, otherEventId, guestId, managerId, invitationId] = Array.from({ length: 6 }, () => new ObjectId());
  const wid = weddingId.toHexString(), owner = "qa-media-" + wid, manager = owner + "-manager", outsider = owner + "-unassigned";
  const email = owner + "@example.test", invitationToken = randomBytes(32).toString("hex");
  const invitation = { invitationToken, guestId: guestId.toHexString() };
  try {
    await db.collection("weddings").insertOne({ _id: weddingId, slug: owner });
    await db.collection("weddingMembers").insertMany([
      { weddingId, authUserId: owner, role: "admin", status: "active" },
      { _id: managerId, weddingId, authUserId: manager, role: "manager", status: "active" },
      { weddingId, authUserId: outsider, role: "manager", status: "active" },
    ]);
    await db.collection("events").insertMany([eventId, otherEventId].map(_id => ({
      _id, weddingId, status: "scheduled", visibility: "invitedOnly",
    })));
    await db.collection("guests").insertOne({ _id: guestId, weddingId, status: "active", emailNormalized: email });
    await db.collection("eventGuests").insertMany([eventId, otherEventId].map(id => ({
      weddingId, eventId: id, guestId, status: "invited",
    })));
    await db.collection("invitations").insertOne({ _id: invitationId, weddingId, status: "active",
      tokenHash: invitationTokenDigest(invitationToken), scopeEventIds: [eventId, otherEventId], expiresAt: new Date(Date.now() + 3600_000) });
    await db.collection("invitationRecipients").insertOne({ weddingId, invitationId, guestId, eventIds: [eventId] });
    const fields = { title: "Mehendi", accessPolicy: "explicitGrants", published: true, eventId: eventId.toHexString(),
      guestIds: [guestId.toHexString()], uploaderIds: [managerId.toHexString()] };
    const album = await saveAlbum(wid, owner, fields);
    const other = await saveAlbum(wid, owner, { eventId: otherEventId.toHexString(), title: "Private ceremony",
      accessPolicy: "eventInvitees", published: true });
    expect((await listAlbums(wid, manager)).albums.map(row => row.id)).toEqual([album.id]);
    expect((await listAlbums(wid, outsider)).albums).toEqual([]);
    const input = await sharp({ create: { width: 32, height: 24, channels: 3, background: "orange" } }).jpeg().toBuffer();
    const upload = { albumId: album.id, fileName: "mehendi.jpg", mimeType: "image/jpeg", sizeBytes: input.length };
    await expect(issuePhotoUpload(wid, outsider, upload, "photo")).rejects.toMatchObject({ status: 404 });
    const intent = await issuePhotoUpload(wid, manager, upload, "photo");
    expect((await issuePhotoUpload(wid, manager, upload, "photo")).uploadIntentId).toBe(intent.uploadIntentId);
    objects.set(new URL(intent.uploadUrl).pathname.slice(1), input);
    const completed = await completePhotoUpload(wid, manager, { uploadIntentId: intent.uploadIntentId });
    expect(completed).toMatchObject({ title: upload.fileName, width: 32, height: 24 });
    expect(await completePhotoUpload(wid, manager, { uploadIntentId: intent.uploadIntentId })).toEqual(completed);
    expect(objects.size).toBe(2);

    await expect(guestAlbums()).rejects.toMatchObject({ status: 401 });
    await requestGalleryCode({ ...invitation, guestId: new ObjectId().toHexString() });
    expect(sendEmail).not.toHaveBeenCalled();
    const { challengeId } = await requestGalleryCode(invitation);
    expect(sendEmail).toHaveBeenCalledExactlyOnceWith(email, expect.stringContaining("verification code"), expect.any(String));
    const otp = /Your code is (\d{6})/.exec(sendEmail.mock.calls[0][2])![1];
    await expect(verifyGalleryCode({ challengeId, otp: otp === "000000" ? "111111" : "000000" })).rejects.toMatchObject({ status: 422 });
    const { token } = await verifyGalleryCode({ challengeId, otp });
    await expect(verifyGalleryCode({ challengeId, otp })).rejects.toMatchObject({ status: 422 });
    expect((await guestAlbums(token)).albums.map(row => row.id)).toEqual([album.id]);
    await expect(guestAssets(token, other.id)).rejects.toMatchObject({ status: 404 });
    expect((await guestAssets(token, album.id)).rows).toEqual([completed]);
    expect(await guestPhoto(token, completed.id, true)).toMatch(/preview\.jpg$/);
    await expect(deletePhoto(wid, manager, completed.id)).rejects.toMatchObject({ status: 404 });
    expect(await deletePhoto(wid, owner, completed.id)).toEqual({ deleted: true, cleanupPending: false });
    expect(objects.size).toBe(0);
    await expect(guestPhoto(token, completed.id, true)).rejects.toMatchObject({ status: 404 });
    await db.collection("invitations").updateOne({ _id: invitationId }, { $set: { status: "revoked" } });
    await expect(guestAlbums(token)).rejects.toMatchObject({ status: 401 });
  } finally {
    await Promise.all(["weddingMembers", "events", "guests", "eventGuests", "invitations", "invitationRecipients",
      "albums", "albumGrants", "mediaUploadIntents", "photoAssets", "auditEvents", "guestVerificationChallenges", "galleryAccessSessions"]
      .map(collection => db.collection(collection).deleteMany({ weddingId })));
    await db.collection("weddings").deleteOne({ _id: weddingId });
    vi.unstubAllEnvs();
  }
}, 120_000);
