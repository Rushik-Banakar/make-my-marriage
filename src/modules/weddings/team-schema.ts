import { z } from "zod";
import { emailSchema } from "@/lib/auth/credentials";
import { grantsSchema } from "@/lib/permissions/grants";

export const managerInviteSchema = z.strictObject({
  role: z.literal("manager"), email: emailSchema.transform(v => v.toLowerCase()),
  name: z.string().trim().min(1).max(100), title: z.string().trim().max(100).default(""),
  grants: grantsSchema.refine(g => g.length > 0, "Choose at least one permission."),
  replaceId: z.string().regex(/^[a-f0-9]{24}$/i).optional(),
});
export const replacePermissionsSchema = z.strictObject({ expectedVersion: z.number().int().nonnegative(), grants: grantsSchema });
