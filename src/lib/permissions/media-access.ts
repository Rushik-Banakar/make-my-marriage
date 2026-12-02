import "server-only";
import type { ClientSession, Db, ObjectId } from "mongodb";
import { activeMembershipFilter } from "@/lib/permissions/memberships";

export async function mediaMember(db: Db, session: ClientSession, weddingId: ObjectId, actor: string) {
  return db.collection<{ weddingId: ObjectId; authUserId: string; role: "admin" | "manager"; status: string }>("weddingMembers")
    .findOne({ weddingId, ...activeMembershipFilter(actor), role: { $in: ["admin", "manager"] } },
      { session, projection: { role: 1 } });
}

export function mayOpenAlbum(member: NonNullable<Awaited<ReturnType<typeof mediaMember>>>, album: { uploaderIds?: ObjectId[] }) {
  return member.role === "admin" || album.uploaderIds?.some(id => id.equals(member._id)) === true;
}
