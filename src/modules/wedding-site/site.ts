import "server-only";

import { MongoServerError, ObjectId, type ClientSession, type Db } from "mongodb";
import { getDatabase } from "@/lib/db/mongodb";
import { findWeddingAdmin } from "@/lib/permissions/wedding-access";
import { releaseLegacyWeddingSlug } from "@/modules/weddings/slug-repository";
import { weddingSlugSchema } from "@/modules/weddings/schema";
import { publishSiteInput, saveSiteInput, type SiteCeremony, type SiteContent, type SiteDraft } from "@/modules/wedding-site/schema";

type Wedding = { slug: string; brideName: string; groomName: string; startAt: Date; timezone: string };
type StoredDraft = Omit<SiteDraft, "publicEventIds"> & { publicEventIds: ObjectId[] };
type Site = { weddingId: ObjectId; isPublished: boolean; version?: number; publicEventIds: ObjectId[];
  draft?: StoredDraft; published?: Omit<StoredDraft, "publicEventIds">; updatedAt: Date; publishedAt?: Date };
type Event = { weddingId: ObjectId; name: string; startAt: Date; endAt: Date; visibility: string; status: string;
  venue?: { displayName?: string; address?: string } };
type Context = { db: Db; session: ClientSession; wedding: Wedding; weddingId: ObjectId; actor: string };
const active = { deletedAt: { $exists: false } } as const;
const weddingProjection = { slug: 1, brideName: 1, groomName: 1, startAt: 1, timezone: 1 };
const publicCeremonies = { visibility: "public", status: { $in: ["scheduled", "completed"] } };
const ceremonyProjection = { name: 1, startAt: 1, endAt: 1, "venue.displayName": 1, "venue.address": 1 };

export class SiteError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
const unavailable = () => new SiteError(404, "SITE_NOT_FOUND", "Wedding website unavailable.");
const slugTaken = () => new SiteError(409, "WEDDING_SLUG_TAKEN", "That wedding address is already in use. Choose another.");

async function withSiteAdmin<T>(id: string, actor: string, writing: boolean, work: (context: Context) => Promise<T>) {
  if (!ObjectId.isValid(id)) throw unavailable();
  const weddingId = new ObjectId(id);
  const db = await getDatabase();
  return db.client.withSession(session => session.withTransaction(async () => {
    if (!await findWeddingAdmin(db, weddingId, actor, session)) throw unavailable();
    const weddings = db.collection<Wedding>("weddings");
    const filter = { _id: weddingId, ...active };
    const wedding = writing
      // Use the same parent document as ceremony and wedding lifecycle writes to serialize publication safely.
      ? await weddings.findOneAndUpdate(filter, { $inc: { siteRevision: 1 } }, { session, projection: weddingProjection })
      : await weddings.findOne(filter, { session, projection: weddingProjection });
    if (!wedding) throw unavailable();
    return work({ db, session, weddingId, wedding, actor });
  }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } }));
}

function draftFor(wedding: Wedding, stored?: StoredDraft): SiteDraft {
  if (stored) return { ...stored, publicEventIds: stored.publicEventIds.map(id => id.toHexString()) };
  return { slug: wedding.slug, headline: `${wedding.brideName} & ${wedding.groomName}`.slice(0, 160),
    tagline: "", welcome: "", location: "", travel: "", coverUrl: "", coverAlt: "", publicEventIds: [] };
}

function metadataFor(wedding: Wedding, site: Pick<Site, "version" | "isPublished" | "publishedAt"> | null) {
  const isPublished = site?.isPublished === true;
  return { version: site?.version ?? 0, isPublished,
    liveSlug: isPublished ? wedding.slug : null, publishedAt: isPublished ? site?.publishedAt?.toISOString() ?? null : null };
}

function toCeremony(event: Event): SiteCeremony {
  return { name: event.name, startAt: event.startAt.toISOString(), endAt: event.endAt.toISOString(),
    venue: event.venue?.displayName ?? "", address: event.venue?.address ?? "" };
}

async function approvedCeremonies({ db, session, weddingId }: Pick<Context, "db" | "session" | "weddingId">, ids?: ObjectId[]) {
  if (ids?.length === 0) return [];
  return db.collection<Event>("events").find({
    weddingId, ...publicCeremonies, ...(ids ? { _id: { $in: ids } } : {}),
  }, { session, projection: ceremonyProjection }).sort({ startAt: 1, _id: 1 }).toArray();
}

export function readSiteEditor(id: string, actor: string) {
  return withSiteAdmin(id, actor, false, async context => {
    const { db, session, wedding, weddingId } = context;
    const site = await db.collection<Site>("weddingSites").findOne({ weddingId }, { session });
    const events = await approvedCeremonies(context);
    const draft = draftFor(wedding, site?.draft);
    return { ...metadataFor(wedding, site), draft,
      startAt: wedding.startAt.toISOString(), timezone: wedding.timezone,
      ceremonies: events.map(event => ({ id: event._id.toHexString(), ...toCeremony(event) })),
    };
  });
}

export function readSiteStatus(id: string, actor: string) {
  return withSiteAdmin(id, actor, false, async ({ db, session, wedding, weddingId }) => {
    const site = await db.collection<Site>("weddingSites").findOne({ weddingId }, {
      session, projection: { isPublished: 1, publishedAt: 1 },
    });
    const { isPublished, liveSlug } = metadataFor(wedding, site);
    return { isPublished, liveSlug };
  });
}

function checkVersion(expectedVersion: number, site: Site | null) {
  if (expectedVersion !== (site?.version ?? 0))
    throw new SiteError(409, "VERSION_CONFLICT", "The website changed in another session. Reload the editor before saving.");
}

async function requireEligibleEvents(context: Context, ids: ObjectId[]) {
  if ((await approvedCeremonies(context, ids)).length !== ids.length)
    throw new SiteError(422, "CEREMONIES_NOT_PUBLIC", "Only select scheduled or completed ceremonies that are marked Public. Reload the editor to review the list.");
}

function audit({ db, session, weddingId, actor }: Context, action: string, now: Date) {
  return db.collection("auditEvents").insertOne({ weddingId, actorAuthUserId: actor, action,
    entityType: "weddingSites", entityId: weddingId.toHexString(), occurredAt: now, createdAt: now, outcome: "success" }, { session });
}

export function saveSiteDraft(id: string, actor: string, input: unknown) {
  const { expectedVersion, ...draft } = saveSiteInput.parse(input);
  const stored = { ...draft, publicEventIds: draft.publicEventIds.map(id => new ObjectId(id)) };
  return withSiteAdmin(id, actor, true, async context => {
    const { db, session, wedding, weddingId } = context;
    const sites = db.collection<Site>("weddingSites");
    const site = await sites.findOne({ weddingId }, { session });
    checkVersion(expectedVersion, site);
    await requireEligibleEvents(context, stored.publicEventIds);
    const now = new Date();
    await sites.updateOne({ weddingId }, { $set: { draft: stored, version: expectedVersion + 1, updatedAt: now, updatedByAuthUserId: actor },
      $setOnInsert: { isPublished: false, publicEventIds: [], createdAt: now } }, { session, upsert: true });
    await audit(context, "weddingSite.draftSaved", now);
    return { ...metadataFor(wedding, site), version: expectedVersion + 1, draft };
  });
}

export async function changeSitePublication(id: string, actor: string, input: unknown) {
  const { action, expectedVersion } = publishSiteInput.parse(input);
  try {
    return await withSiteAdmin(id, actor, true, async context => {
      const { db, session, wedding, weddingId } = context;
      const sites = db.collection<Site>("weddingSites");
      const previous = await sites.findOne({ weddingId }, { session });
      checkVersion(expectedVersion, previous);
      const now = new Date();
      const version = expectedVersion + 1;
      if (action === "unpublish") {
        if (!previous?.isPublished) return metadataFor(wedding, previous);
        await sites.updateOne({ weddingId }, {
          $set: { isPublished: false, publicEventIds: [], version, updatedAt: now, updatedByAuthUserId: actor },
          $unset: { published: "", publishedAt: "" },
        }, { session });
        await audit(context, "weddingSite.unpublished", now);
        return { version, isPublished: false, liveSlug: null, publishedAt: null };
      }
      const { publicEventIds: selected, ...published } = draftFor(wedding, previous?.draft);
      const publicEventIds = selected.map(id => new ObjectId(id));
      await requireEligibleEvents(context, publicEventIds);
      if (published.slug !== wedding.slug) {
        await releaseLegacyWeddingSlug(db, published.slug, session);
        await db.collection("weddings").updateOne({ _id: weddingId, ...active }, { $set: { slug: published.slug, updatedAt: now } }, { session });
      }
      await sites.updateOne({ weddingId }, {
        $set: { draft: { ...published, publicEventIds }, published, isPublished: true, publicEventIds,
          publishedAt: now, version, updatedAt: now, updatedByAuthUserId: actor },
        $setOnInsert: { createdAt: now },
      }, { session, upsert: true });
      await audit(context, "weddingSite.published", now);
      return { version, isPublished: true, liveSlug: published.slug, publishedAt: now.toISOString() };
    });
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 11000 && error.keyPattern?.slug) throw slugTaken();
    throw error;
  }
}

export async function readPublishedSite(value: string): Promise<SiteContent | null> {
  const slug = weddingSlugSchema.safeParse(value);
  if (!slug.success || slug.data !== value) return null;
  const db = await getDatabase();
  return db.client.withSession(session => session.withTransaction(async () => {
    const wedding = await db.collection<Wedding>("weddings").findOne({ slug: slug.data, ...active }, {
      session, projection: { slug: 1, startAt: 1, timezone: 1 },
    });
    if (!wedding) return null;
    const site = await db.collection<Site>("weddingSites").findOne({ weddingId: wedding._id, isPublished: true }, {
      session, projection: { published: 1, publicEventIds: 1 },
    });
    if (!site?.published || site.published.slug !== wedding.slug) return null;
    const { headline, tagline, welcome, location, travel, coverUrl, coverAlt } = site.published;
    const events = await approvedCeremonies({ db, session, weddingId: wedding._id }, site.publicEventIds);
    return { slug: wedding.slug, headline, tagline, welcome, location, travel, coverUrl, coverAlt,
      startAt: wedding.startAt.toISOString(), timezone: wedding.timezone, ceremonies: events.map(toCeremony) };
  }, { readConcern: { level: "snapshot" } }));
}
