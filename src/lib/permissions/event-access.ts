import "server-only";
import { ObjectId, type ClientSession, type Db } from "mongodb";
import { getDatabase } from "@/lib/db/mongodb";
import { grantsAllow, type PermissionGrant, type PermissionKey } from "@/lib/permissions/grants";

export async function eventAccess(weddingId: ObjectId, actor: string, database?: Db, session?: ClientSession) {
  const db = database ?? await getDatabase();
  const wedding = await db.collection("weddings").findOne({ _id: weddingId, deletedAt: { $exists: false } }, { session, projection: { _id: 1 } });
  if (!wedding) return null;
  const member = await db.collection("weddingMembers").findOne({ weddingId, authUserId: actor, status: "active" }, { session });
  if (!member || !["admin", "manager"].includes(member.role)) return null;
  const rows = member.role === "admin" ? [] : await db.collection("memberPermissions").find({ weddingId, memberId: member._id }, { session }).toArray();
  const grants: PermissionGrant[] = rows.flatMap(row => {
    if (row.permissionKey !== "events.view" && row.permissionKey !== "events.edit") return [];
    if (row.scopeType === "wedding") return [{ permissionKey: row.permissionKey, scopeType: "wedding" } as PermissionGrant];
    return row.scopeType === "event" && row.scopeEventId instanceof ObjectId
      ? [{ permissionKey: row.permissionKey, scopeType: "event", scopeEventId: row.scopeEventId.toHexString() } as PermissionGrant] : [];
  });
  const allows = (action: PermissionKey, eventId?: string) => member.role === "admin" || grantsAllow(grants, action, eventId);
  return {
    allows,
    eventIds: (action: PermissionKey) => allows(action) ? null : grants.flatMap(g =>
      g.permissionKey === action && g.scopeType === "event" ? [new ObjectId(g.scopeEventId)] : []),
  };
}
