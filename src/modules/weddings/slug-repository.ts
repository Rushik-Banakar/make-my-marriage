import "server-only";
import type { ClientSession, Db } from "mongodb";

export function releasedWeddingSlug(weddingId: string) {
  // The prefix cannot be entered as a public address.
  return `~deleted:${weddingId}`;
}

export async function releaseLegacyWeddingSlug(db: Db, slug: string, session: ClientSession) {
  const weddings = db.collection("weddings");
  const filter = { slug, deletedAt: { $exists: true }, previousSlug: { $exists: false } };
  const legacy = await weddings.findOne(filter, { session, projection: { _id: 1 } });
  if (legacy) {
    await weddings.updateOne({ _id: legacy._id, ...filter }, {
      $set: { slug: releasedWeddingSlug(legacy._id.toHexString()), previousSlug: slug },
    }, { session });
  }
}
