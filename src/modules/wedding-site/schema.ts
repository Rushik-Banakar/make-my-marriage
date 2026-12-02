import { z } from "zod";
import { weddingSlugSchema } from "@/modules/weddings/schema";

const eventId = z.string().regex(/^[a-f0-9]{24}$/i, "Choose a valid ceremony.").transform(value => value.toLowerCase());
const version = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER - 1);
const singleLine = (max: number) => z.string().trim().max(max).regex(/^[^\p{Cc}]*$/u, "Enter a single line.");
const imageUrl = z.string().trim().max(1000).refine(value => {
  if (value === "") return true;
  if (!/^https:\/\//i.test(value) || !URL.canParse(value)) return false;
  const url = new URL(value);
  const host = url.hostname.toLowerCase();
  return url.protocol === "https:" && !url.username && !url.password && !/[?#]/.test(value)
    && /\.[a-z]{2,}$/i.test(host) && !/\.(?:local|localhost|internal|lan|test)$/i.test(host);
}, "Enter a direct public HTTPS image address without query parameters or fragments.");

export const siteDraftSchema = z.strictObject({
  slug: weddingSlugSchema,
  headline: singleLine(160).min(1, "Enter a headline."),
  tagline: singleLine(180),
  welcome: z.string().trim().max(2000),
  location: singleLine(200),
  travel: z.string().trim().max(1500),
  coverUrl: imageUrl,
  coverAlt: singleLine(160),
  publicEventIds: z.array(eventId).max(100).refine(ids => new Set(ids).size === ids.length, "Select each ceremony once."),
});

export const saveSiteInput = siteDraftSchema.extend({ expectedVersion: version });
export const publishSiteInput = z.strictObject({ action: z.enum(["publish", "unpublish"]).default("publish"), expectedVersion: version });
export type SiteDraft = z.infer<typeof siteDraftSchema>;
export type SiteCeremony = { name: string; startAt: string; endAt: string; venue: string; address: string };
export type SiteContent = Omit<SiteDraft, "publicEventIds"> & {
  startAt: string; timezone: string; ceremonies: SiteCeremony[];
};

export function publicSitePath(slug: string) {
  return "/w/" + encodeURIComponent(slug);
}
