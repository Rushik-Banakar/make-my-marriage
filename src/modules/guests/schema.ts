import { z } from "zod";
import { emailSchema, phoneSchema } from "@/lib/auth/credentials";

const id = z.string().regex(/^[a-f0-9]{24}$/i, "Choose a valid record.").transform(value => value.toLowerCase());
const eventIds = z.array(id).max(100).transform(ids => [...new Set(ids)]);
const guestFields = z.strictObject({
  fullName: z.string().trim().min(1, "Enter the guest’s name.").max(120),
  emailNormalized: z.union([z.literal(""), emailSchema]).transform(value => value.toLowerCase()),
  phoneE164: z.string().refine(value => value === "" || phoneSchema.safeParse(value).success,
    "Enter a valid phone number with the country code, or leave it blank."),
  groupId: id.nullable(), notes: z.string().trim().max(2000),
  status: z.enum(["active", "removed"]), eventIds,
});
const groupFields = z.strictObject({
  name: z.string().trim().min(1, "Enter a family name.").max(120),
  notes: z.string().trim().max(2000), status: z.enum(["active", "archived"]),
  primaryGuestId: id.nullable(),
});
const version = z.number().int().positive();
export const createGuest = guestFields.extend({ emailNormalized: guestFields.shape.emailNormalized.default(""),
  phoneE164: guestFields.shape.phoneE164.default(""), groupId: guestFields.shape.groupId.default(null),
  notes: guestFields.shape.notes.default(""), status: guestFields.shape.status.default("active"), eventIds: eventIds.default([]) });
export const editGuest = guestFields.partial().extend({ expectedVersion: version });
export const createGroup = groupFields.extend({ notes: groupFields.shape.notes.default(""), status: groupFields.shape.status.default("active"),
  primaryGuestId: groupFields.shape.primaryGuestId.default(null) });
export const editGroup = groupFields.partial().extend({ expectedVersion: version });
export const inviteesInput = z.strictObject({
  guestIds: z.array(id).max(500).transform(ids => [...new Set(ids)]),
  mode: z.enum(["set", "merge"]).default("set"),
});

export type Guest = z.output<typeof guestFields> & { id: string; version: number; possibleDuplicate: boolean };
export type GuestGroup = z.output<typeof groupFields> & { id: string; version: number };
