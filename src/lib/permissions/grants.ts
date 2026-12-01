import { z } from "zod";

export const permissionKeys = ["events.view", "events.edit"] as const;
export type PermissionKey = typeof permissionKeys[number];
const objectId = z.string().regex(/^[a-f0-9]{24}$/i, "Choose a valid ceremony.").transform(v => v.toLowerCase());
export const grantSchema = z.discriminatedUnion("scopeType", [
  z.strictObject({ permissionKey: z.enum(permissionKeys), scopeType: z.literal("wedding") }),
  z.strictObject({ permissionKey: z.enum(permissionKeys), scopeType: z.literal("event"), scopeEventId: objectId }),
]);
export type PermissionGrant = z.infer<typeof grantSchema>;
export const grantsSchema = z.array(grantSchema).max(100).superRefine((grants, context) => {
  const keys = new Set<string>();
  for (const grant of grants) {
    const key = grant.permissionKey + ":" + grant.scopeType + ":" + (grant.scopeType === "event" ? grant.scopeEventId : "");
    if (keys.has(key)) context.addIssue({ code: "custom", message: "Remove duplicate permissions." });
    keys.add(key);
  }
  for (const grant of grants.filter(g => g.permissionKey === "events.edit")) {
    if (!grants.some(g => g.permissionKey === "events.view" && (g.scopeType === "wedding" ||
      grant.scopeType === "event" && g.scopeType === "event" && g.scopeEventId === grant.scopeEventId))) {
      context.addIssue({ code: "custom", message: "Editing a ceremony also requires permission to view it." });
    }
  }
});

export function grantsAllow(grants: PermissionGrant[], action: PermissionKey, eventId?: string) {
  return grants.some(g => g.permissionKey === action && (g.scopeType === "wedding" ||
    Boolean(eventId) && g.scopeType === "event" && g.scopeEventId === eventId!.toLowerCase()));
}
