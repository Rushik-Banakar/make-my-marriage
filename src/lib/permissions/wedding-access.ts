import "server-only";
import { ObjectId, type ClientSession, type Db } from "mongodb";
import { getDatabase } from "@/lib/db/mongodb";
import { activeMembershipFilter } from "@/lib/permissions/memberships";

export async function findActiveWeddingMember(weddingId: ObjectId, authUserId: string) {
  const db = await getDatabase();
  if (!await db.collection("weddings").findOne({ _id: weddingId, deletedAt: { $exists: false } }, { projection: { _id: 1 } })) return null;
  return db.collection("weddingMembers").findOne({
    weddingId, ...activeMembershipFilter(authUserId),
  }, { projection: { role: 1, ownerSeat: 1 } });
}

export async function findWeddingAdmin(db: Db, weddingId: ObjectId, authUserId: string, session: ClientSession) {
  return db.collection("weddingMembers").findOne({ weddingId, ...activeMembershipFilter(authUserId), role: "admin" }, { session });
}

export async function findWeddingMemberByEmail(db: Db, weddingId: ObjectId, email: string, session: ClientSession, activeOnly: boolean) {
  const user = await db.collection("user").findOne({ email }, { session, projection: { _id: 1 } });
  return db.collection("weddingMembers").findOne({ weddingId, ...(activeOnly ? { status: "active" } : {}),
    $or: [{ email }, ...(user ? [{ authUserId: String(user._id) }] : [])],
  }, { session, projection: { _id: 1 } });
}
