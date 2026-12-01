import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import { ObjectId, type ClientSession, type Db } from "mongodb";
import { getDatabase } from "@/lib/db/mongodb";
import { readAuthEnvironment } from "@/lib/auth/config";
import { sendAuthEmail } from "@/lib/auth/verification-email";
import { findWeddingAdmin, findWeddingMemberByEmail } from "@/lib/permissions/wedding-access";
import { type PermissionGrant } from "@/lib/permissions/grants";
import { managerInviteSchema, replacePermissionsSchema } from "@/modules/weddings/team-schema";

type Actor = { id: string; email: string; name: string; emailVerified: boolean };
export class TeamError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
const missing = () => new TeamError(404, "Wedding or team member unavailable.");
function oid(value: string) {
  if (!/^[a-f0-9]{24}$/i.test(value)) throw missing();
  return new ObjectId(value);
}
function hash(value: string) {
  const config = readAuthEnvironment();
  if (!config) throw new Error("Missing authentication configuration");
  return createHmac("sha256", config.BETTER_AUTH_SECRET).update(value).digest("hex");
}
async function transaction<T>(work: (db: Db, session: ClientSession) => Promise<T>) {
  const db = await getDatabase();
  return db.client.withSession(session => session.withTransaction(() => work(db, session)));
}
async function lockWedding(db: Db, session: ClientSession, weddingId: ObjectId, actor: string) {
  if (!await findWeddingAdmin(db, weddingId, actor, session)) throw missing();
  const result = await db.collection("weddings").findOneAndUpdate({ _id: weddingId, deletedAt: { $exists: false } },
    { $inc: { teamRevision: 1 } }, { session, returnDocument: "after" });
  if (!result) throw missing();
  return result;
}
async function validateEvents(db: Db, session: ClientSession, weddingId: ObjectId, grants: PermissionGrant[]) {
  const ids = [...new Set(grants.flatMap(g => g.scopeType === "event" ? [g.scopeEventId] : []))];
  if (ids.length && await db.collection("events").countDocuments({ weddingId, _id: { $in: ids.map(v => oid(v)) } }, { session }) !== ids.length)
    throw new TeamError(422, "Choose ceremonies from this wedding.");
}
async function writeGrants(db: Db, session: ClientSession, weddingId: ObjectId, memberId: ObjectId, actor: string, grants: PermissionGrant[]) {
  await validateEvents(db, session, weddingId, grants);
  await db.collection("memberPermissions").deleteMany({ weddingId, memberId }, { session });
  if (grants.length) await db.collection("memberPermissions").insertMany(grants.map(g => ({ ...g, weddingId, memberId,
    ...(g.scopeType === "event" ? { scopeEventId: oid(g.scopeEventId) } : {}), grantedByAuthUserId: actor, grantedAt: new Date(),
  })), { session });
}
async function audit(db: Db, session: ClientSession, weddingId: ObjectId, actor: string, action: string, entityId: ObjectId) {
  const now = new Date();
  await db.collection("auditEvents").insertOne({ weddingId, actorAuthUserId: actor, action, entityId: entityId.toHexString(),
    entityType: action.startsWith("memberInvite.") ? "memberInvites" : "weddingMembers", occurredAt: now, createdAt: now, outcome: "success" }, { session });
}

export async function teamPanel(wid: string, actor: string) {
  const weddingId = oid(wid);
  return transaction(async (db, session) => {
    if (!await findWeddingAdmin(db, weddingId, actor, session) ||
      !await db.collection("weddings").findOne({ _id: weddingId, deletedAt: { $exists: false } }, { session })) throw missing();
    const members = await db.collection("weddingMembers").find({ weddingId, status: "active" }, { session }).sort({ createdAt: 1, _id: 1 }).toArray();
    const grants = await db.collection("memberPermissions").find({ weddingId }, { session }).toArray();
    const users = await db.collection<{ _id: ObjectId | string; name: string; email: string }>("user").find({ _id: {
      $in: members.flatMap(m => [String(m.authUserId), ...(ObjectId.isValid(m.authUserId) ? [new ObjectId(m.authUserId)] : [])]),
    } },
      { session, projection: { name: 1, email: 1 } }).toArray();
    const invitations = await db.collection("memberInvites").find({ weddingId, role: "manager", status: "pending", expiresAt: { $gt: new Date() } }, { session }).sort({ createdAt: -1 }).toArray();
    return {
      members: members.map(m => {
        const user = users.find(u => String(u._id) === m.authUserId);
        return { id: m._id.toHexString(), role: m.role as "admin" | "manager", ownerSeat: m.ownerSeat as string | undefined,
          name: String(user?.name || m.displayName || "Wedding member"), email: String(user?.email || m.email || ""), title: String(m.title || ""),
          version: Number(m.permissionsVersion || 0), grants: grants.filter(g => g.memberId.equals(m._id)).map(g => ({
            permissionKey: g.permissionKey, scopeType: g.scopeType,
            ...(g.scopeType === "event" ? { scopeEventId: g.scopeEventId.toHexString() } : {}),
          } as PermissionGrant)) };
      }),
      invitations: invitations.map(i => ({ id: i._id.toHexString(), name: String(i.invitedName), email: String(i.invitedEmailNormalized),
        title: String(i.title || ""), grants: i.permissionDraft as PermissionGrant[], failed: i.delivery === "failed", expiresAt: (i.expiresAt as Date).toISOString() })),
      activity: (await db.collection("auditEvents").find({ weddingId, action: { $in: ["members.permissionsChanged", "members.revoked", "memberInvite.sent", "memberInvite.accepted", "memberInvite.revoked"] } }, { session })
        .sort({ occurredAt: -1, _id: -1 }).limit(15).toArray()).map(a => ({ id: a._id.toHexString(), action: String(a.action), at: (a.occurredAt as Date).toISOString() })),
    };
  });
}

export async function sendManagerInvite(wid: string, actor: Actor, input: unknown) {
  const values = managerInviteSchema.parse(input);
  if (!actor.emailVerified || values.email === actor.email.toLowerCase()) throw new TeamError(422, "Choose another person’s email address.");
  const weddingId = oid(wid), inviteId = new ObjectId(), token = randomBytes(32).toString("hex");
  const now = new Date(), expiresAt = new Date(now.getTime() + 7 * 86400000);
  await transaction(async (db, session) => {
    await lockWedding(db, session, weddingId, actor.id);
    await validateEvents(db, session, weddingId, values.grants);
    if (await findWeddingMemberByEmail(db, weddingId, values.email, session, true))
      throw new TeamError(409, "This person is already a member.");
    const invites = db.collection("memberInvites");
    if (await invites.findOne({ weddingId, role: "admin", invitedEmailNormalized: values.email, status: "pending", expiresAt: { $gt: now } }, { session }))
      throw new TeamError(409, "A partner invitation is already pending for this email. Cancel it first to invite this person as an organizer.");
    const pending = await invites.findOne({ weddingId, role: "manager", invitedEmailNormalized: values.email, status: "pending", expiresAt: { $gt: now } }, { session });
    if (values.replaceId) {
      const previous = await invites.findOne({ _id: oid(values.replaceId), weddingId, role: "manager", status: "pending" }, { session });
      if (!previous || pending && !pending._id.equals(previous._id)) throw new TeamError(409, "The invitation changed. Refresh this page.");
      if (now.getTime() - (previous.createdAt as Date).getTime() < 60000) throw new TeamError(429, "Wait one minute before resending.");
      await invites.updateOne({ _id: previous._id }, { $set: { status: "revoked" } }, { session });
      await audit(db, session, weddingId, actor.id, "memberInvite.revoked", previous._id);
    } else if (pending) throw new TeamError(409, "An invitation is already pending for this email.");
    const counters = db.collection<{ _id: string; count: number; expiresAt: Date }>("partnerInviteSendLimits");
    const hour = Math.floor(now.getTime() / 3600000);
    for (const [scope, identity, limit] of [["actor", actor.id, 10], ["recipient", values.email, 5]] as const) {
      const counter = await counters.findOneAndUpdate({ _id: hash("manager:" + scope + ":" + hour + ":" + identity) },
        { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((hour + 1) * 3600000) } }, { upsert: true, returnDocument: "after", session });
      if (!counter || counter.count > limit) throw new TeamError(429, "Invitation limit reached. Try again later.");
    }
    await invites.insertOne({ _id: inviteId, weddingId, role: "manager", invitedEmailNormalized: values.email, invitedName: values.name, title: values.title,
      permissionDraft: values.grants, tokenHash: hash(token), invitedByAuthUserId: actor.id, inviterName: actor.name, status: "pending", createdAt: now, expiresAt }, { session });
    await audit(db, session, weddingId, actor.id, "memberInvite.sent", inviteId);
  });
  const url = new URL("/partner-invitation", readAuthEnvironment()!.BETTER_AUTH_URL);
  url.hash = token;
  try { await sendAuthEmail(values.email, "You’re invited to help plan a wedding", actor.name + " invited you as an organizer. Sign in with this email and review your access within seven days.\n\n" + url.href); }
  catch {
    const db = await getDatabase();
    await db.collection("memberInvites").updateOne({ _id: inviteId, status: "pending" }, { $set: { delivery: "failed" } });
    throw new TeamError(503, "Invitation email could not be sent. Refresh to retry or cancel it.");
  }
  return { inviteId: inviteId.toHexString(), status: "pending", expiresAt: expiresAt.toISOString() };
}

export async function cancelManagerInvite(wid: string, actor: string, invite: string) {
  const weddingId = oid(wid), inviteId = oid(invite);
  return transaction(async (db, session) => {
    await lockWedding(db, session, weddingId, actor);
    const result = await db.collection("memberInvites").updateOne({ _id: inviteId, weddingId, role: "manager", status: "pending" }, { $set: { status: "revoked" } }, { session });
    if (!result.modifiedCount) throw missing();
    await audit(db, session, weddingId, actor, "memberInvite.revoked", inviteId);
    return { status: "revoked" };
  });
}

export async function changeManager(wid: string, actor: string, member: string, input: unknown, revoke = false) {
  const weddingId = oid(wid), memberId = oid(member);
  const { grants, expectedVersion } = replacePermissionsSchema.parse(input);
  return transaction(async (db, session) => {
    await lockWedding(db, session, weddingId, actor);
    const existing = await db.collection("weddingMembers").findOne({ _id: memberId, weddingId, role: "manager", status: "active" }, { session });
    if (!existing) throw missing();
    if (Number(existing.permissionsVersion || 0) !== expectedVersion) throw new TeamError(409, "Permissions changed. Refresh before saving.");
    await writeGrants(db, session, weddingId, memberId, actor, revoke ? [] : grants);
    await db.collection("weddingMembers").updateOne({ _id: memberId, weddingId }, {
      $inc: { permissionsVersion: 1 }, $set: { updatedAt: new Date(), ...(revoke ? { status: "removed", revokedAt: new Date() } : {}) },
    }, { session });
    await audit(db, session, weddingId, actor, revoke ? "members.revoked" : "members.permissionsChanged", memberId);
    return { status: revoke ? "removed" : "active" };
  });
}

export async function recipientManagerInvite(token: string, actor: Actor, accept: boolean) {
  if (!/^[a-f0-9]{64}$/.test(token)) throw missing();
  return transaction(async (db, session) => {
    const invite = await db.collection("memberInvites").findOne({ tokenHash: hash(token), role: "manager", status: "pending", expiresAt: { $gt: new Date() } }, { session });
    if (!invite) throw new TeamError(404, "This invitation expired or is no longer available.");
    if (!actor.emailVerified || actor.email.toLowerCase() !== invite.invitedEmailNormalized) throw new TeamError(403, "Sign in with the verified email address that received this invitation.");
    const weddingId = invite.weddingId as ObjectId;
    const wedding = await db.collection("weddings").findOne({ _id: weddingId, deletedAt: { $exists: false } }, { session });
    if (!wedding || !await findWeddingAdmin(db, weddingId, invite.invitedByAuthUserId, session)) throw missing();
    const grants = managerInviteSchema.shape.grants.parse(invite.permissionDraft);
    if (accept) {
      await lockWedding(db, session, weddingId, invite.invitedByAuthUserId);
      const members = db.collection("weddingMembers");
      const previous = await members.findOne({ weddingId, authUserId: actor.id }, { session });
      if (previous && (previous.role !== "manager" || previous.status === "active")) throw new TeamError(409, "This account is already a member.");
      const memberId = previous?._id ?? new ObjectId(), now = new Date();
      await writeGrants(db, session, weddingId, memberId, invite.invitedByAuthUserId, grants);
      await members.updateOne({ _id: memberId, weddingId }, { $set: { weddingId, authUserId: actor.id, role: "manager", status: "active", displayName: actor.name,
        email: actor.email.toLowerCase(), title: invite.title || "", joinedAt: now, updatedAt: now, permissionsVersion: Number(previous?.permissionsVersion || 0) + 1 },
        $unset: { revokedAt: "" }, $setOnInsert: { createdAt: now } }, { session, upsert: true });
      await db.collection("memberInvites").updateOne({ _id: invite._id, status: "pending" }, { $set: { status: "accepted", acceptedAt: now, acceptedByAuthUserId: actor.id } }, { session });
      await audit(db, session, weddingId, actor.id, "memberInvite.accepted", invite._id);
    }
    return { role: "manager" as const, grants, weddingId: weddingId.toHexString(), weddingTitle: String(wedding.title || wedding.brideName + " & " + wedding.groomName),
      weddingDetails: new Intl.DateTimeFormat("en-IN", { dateStyle: "long", timeZone: wedding.timezone }).format(wedding.startAt),
      inviterName: String(invite.inviterName), recipientEmail: actor.email };
  });
}
