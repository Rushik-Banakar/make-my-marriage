import { z } from "zod";
import { invitationToken } from "@/modules/guests/invitation-schema";

export const mediaId = z.string().regex(/^[a-f0-9]{24}$/i, "Choose a valid record.").transform(value => value.toLowerCase());
const uniqueIds = z.array(mediaId).max(100).refine(values => new Set(values).size === values.length, "Choose each entry once.");
export const albumFields = z.strictObject({
  eventId: mediaId, title: z.string().trim().min(1).max(120),
  description: z.string().trim().max(1000).default(""),
  accessPolicy: z.enum(["organizersOnly", "eventInvitees", "explicitGrants"]),
  guestIds: uniqueIds.default([]), uploaderIds: uniqueIds.default([]),
  published: z.boolean().default(false),
});
export const albumEdit = albumFields.extend({ expectedVersion: z.number().int().positive() });
export const imageType = z.enum(["image/jpeg", "image/png", "image/webp"]);
export const uploadBytes = 4 * 1024 * 1024;
export const uploadInput = z.strictObject({
  albumId: mediaId, fileName: z.string().trim().min(1).max(120).regex(/^[^\p{Cc}\\/]+$/u),
  mimeType: imageType, sizeBytes: z.number().int().positive().max(uploadBytes),
});
export const completeInput = z.strictObject({ uploadIntentId: mediaId });
export const challengeInput = z.strictObject({ invitationToken, guestId: mediaId, channel: z.literal("email").default("email") });
export const verifyInput = z.strictObject({ challengeId: mediaId, otp: z.string().regex(/^\d{6}$/) });
export const policyLabels = { organizersOnly: "Private to organizers", eventInvitees: "Invited ceremony guests", explicitGrants: "Selected ceremony guests" } as const;

export type AlbumView = {
  id: string; eventId: string; title: string; description: string; accessPolicy: keyof typeof policyLabels;
  published: boolean; version: number; guestIds: string[]; uploaderIds: string[];
};
export type AssetView = { id: string; albumId: string; title: string; width: number; height: number };
