import { loadEnvFile } from "node:process";
import { existsSync } from "node:fs";
import { MongoClient } from "mongodb";

for (const file of [".env.local", ".env"]) {
  if (existsSync(file)) loadEnvFile(file);
}

const { DATABASE_URL, DATABASE_NAME } = process.env;
if (!DATABASE_URL || !DATABASE_NAME) {
  console.error("Set DATABASE_URL and DATABASE_NAME before running database setup.");
  process.exit(1);
}

const client = new MongoClient(DATABASE_URL, {
  serverSelectionTimeoutMS: 5000,
  connectTimeoutMS: 10000,
  socketTimeoutMS: 30000,
});

try {
  const db = client.db(DATABASE_NAME);
  await db.collection("weddings").createIndex({ slug: 1 }, { unique: true });
  const invites = db.collection("memberInvites");
  await db.collection("events").createIndex({ weddingId: 1, startAt: 1 });
  await db.collection("expenseCategories").createIndex({ weddingId: 1, nameNormalized: 1 }, { unique: true });
  await db.collection("expensePayers").createIndex({ weddingId: 1, displayName: 1 });
  const expenses = db.collection("expenses");
  await expenses.createIndex({ weddingId: 1, expenseDate: -1, _id: -1 });
  await expenses.createIndex({ weddingId: 1, createdByAuthUserId: 1, clientRequestId: 1 },
    { unique: true, partialFilterExpression: { clientRequestId: { $exists: true } } });
  await db.collection("tasks").createIndex({ weddingId: 1, eventId: 1, status: 1, dueAt: 1 });
  await db.collection("tasks").createIndex({ weddingId: 1, assigneeMemberIds: 1 });
  await db.collection("tasks").createIndex({ weddingId: 1, dueAt: 1 });
  await db.collection("taskComments").createIndex({ weddingId: 1, taskId: 1, createdAt: 1 });
  await db.collection("guestGroups").createIndex({ weddingId: 1, name: 1 });
  await db.collection("guests").createIndex({ weddingId: 1, groupId: 1 });
  await db.collection("eventGuests").createIndex({ weddingId: 1, eventId: 1, guestId: 1 }, { unique: true });
  await db.collection("eventGuests").createIndex({ weddingId: 1, guestId: 1, status: 1 });
  await db.collection("invitations").createIndex({ tokenHash: 1 }, { unique: true });
  await db.collection("invitations").createIndex({ weddingId: 1, status: 1 });
  await db.collection("invitations").createIndex({ weddingId: 1, createdByAuthUserId: 1, idempotencyKey: 1 },
    { unique: true, partialFilterExpression: { idempotencyKey: { $exists: true } } });
  await db.collection("invitationRecipients").createIndex({ weddingId: 1, invitationId: 1, guestId: 1 }, { unique: true });
  await db.collection("rsvpResponses").createIndex({ eventGuestId: 1 }, { unique: true });
  await db.collection("rsvpResponses").createIndex({ weddingId: 1, eventId: 1, status: 1 });
  await db.collection("rsvpHistory").createIndex({ weddingId: 1, eventGuestId: 1, changedAt: -1 });
  await db.collection("guestInvitationLimits").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  await db.collection("albums").createIndex({ weddingId: 1, eventId: 1, status: 1 });
  await db.collection("albumGrants").createIndex({ weddingId: 1, albumId: 1, guestId: 1 }, { unique: true });
  await db.collection("albumGrants").createIndex({ weddingId: 1, guestId: 1 });
  await db.collection("photoAssets").createIndex({ weddingId: 1, albumId: 1, status: 1, _id: -1 });
  await db.collection("mediaUploadIntents").createIndex({ weddingId: 1, actor: 1, key: 1 }, { unique: true });
  await db.collection("mediaUploadIntents").createIndex({ purgeAt: 1 }, { expireAfterSeconds: 0 });
  await db.collection("guestVerificationChallenges").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  await db.collection("galleryAccessSessions").createIndex({ tokenHash: 1 }, { unique: true });
  await db.collection("galleryAccessSessions").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  await db.collection("galleryRateLimits").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  await db.collection("taskTemplates").createIndex({ weddingId: 1, scope: 1, isActive: 1 });
  const applications = db.collection("taskTemplateApplications");
  await applications.createIndex({ weddingId: 1, actorAuthUserId: 1, key: 1 }, { unique: true });
  // Replace the early development index that incorrectly shared request keys between co-owners.
  const legacyIndex = (await applications.listIndexes().toArray()).find(index =>
    index.name === "weddingId_1_key_1" && index.unique &&
    JSON.stringify(index.key) === JSON.stringify({ weddingId: 1, key: 1 }));
  if (legacyIndex) await applications.dropIndex(legacyIndex.name);
  await db.collection("tasks").createIndex(
    { weddingId: 1, "sourceTemplate.eventId": 1, "sourceTemplate.templateId": 1, "sourceTemplate.itemKey": 1 },
    { unique: true, partialFilterExpression: { "sourceTemplate.itemKey": { $exists: true } } },
  );
  await invites.createIndex({ tokenHash: 1 }, { unique: true });
  await invites.createIndex({ weddingId: 1, status: 1 });
  await db.collection("partnerInviteSendLimits").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  const members = db.collection("weddingMembers");
  await members.createIndex({ weddingId: 1, authUserId: 1 }, { unique: true });
  await members.createIndex({ authUserId: 1, status: 1 });
  await db.collection("memberPermissions").createIndex({ weddingId: 1, memberId: 1, permissionKey: 1, scopeType: 1, scopeEventId: 1 }, { unique: true });
  await members.createIndex({ weddingId: 1, ownerSeat: 1 }, {
    unique: true, partialFilterExpression: { role: "admin", status: "active" },
  });
  for (const name of ["weddingSites", "weddingBudgets", "weddingPlans", "storageUsage"]) {
    await db.collection(name).createIndex({ weddingId: 1 }, { unique: true });
  }
  await db.collection("auditEvents").createIndex({ weddingId: 1, occurredAt: -1 });
  await db.collection("requestLogs").createIndex({ occurredAt: 1 }, { expireAfterSeconds: 2592000 });
  console.log("Wedding indexes and request log retention are ready.");
} catch (error) {
  const code = typeof error?.code === "number" ? " MongoDB code " + error.code + "." : "";
  console.error("Database setup failed. Check connectivity, index permissions, and existing index definitions." + code);
  process.exitCode = 1;
} finally {
  await client.close();
}
