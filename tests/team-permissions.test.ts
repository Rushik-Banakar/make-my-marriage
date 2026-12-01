import { expect, it } from "vitest";
import { grantsAllow, grantsSchema } from "@/lib/permissions/grants";
import { managerInviteSchema, replacePermissionsSchema } from "@/modules/weddings/team-schema";

const event = "507f1f77bcf86cd799439011";
const view = { permissionKey: "events.view" as const, scopeType: "event" as const, scopeEventId: event };
it("event grants never authorize another ceremony or a wedding-wide action", () => {
  expect(grantsAllow([view], "events.view", event)).toBe(true);
  expect(grantsAllow([view], "events.view", "507f1f77bcf86cd799439012")).toBe(false);
  expect(grantsAllow([view], "events.view")).toBe(false);
  expect(grantsAllow([view], "events.edit", event)).toBe(false);
});
it("wedding grants cover current and future ceremonies without crossing actions", () => {
  const grants = grantsSchema.parse([{ permissionKey: "events.view", scopeType: "wedding" }]);
  expect(grantsAllow(grants, "events.view", event)).toBe(true);
  expect(grantsAllow(grants, "events.view")).toBe(true);
  expect(grantsAllow(grants, "events.edit", event)).toBe(false);
});
it("rejects privileged, duplicate, unknown and incomplete grants", () => {
  for (const grants of [
    [{ permissionKey: "members.manage", scopeType: "wedding" }],
    [{ permissionKey: "expenses.view", scopeType: "wedding" }],
    [view, view], [{ permissionKey: "events.view", scopeType: "event" }],
    [{ permissionKey: "events.view", scopeType: "wedding", scopeEventId: event }],
    [{ ...view, permissionKey: "events.edit" }],
  ]) expect(grantsSchema.safeParse(grants).success).toBe(false);
});
it("validates invitation identity, scope and versioned permission replacement", () => {
  expect(managerInviteSchema.parse({ role: "manager", name: " Parent ", email: "PARENT@EXAMPLE.TEST", grants: [view] })).toMatchObject({
    name: "Parent", email: "parent@example.test", title: "",
  });
  expect(managerInviteSchema.safeParse({ role: "admin", name: "Parent", email: "parent@example.test", grants: [view] }).success).toBe(false);
  expect(managerInviteSchema.safeParse({ role: "manager", name: "Parent", email: "parent@example.test", grants: [] }).success).toBe(false);
  expect(replacePermissionsSchema.safeParse({ grants: [view] }).success).toBe(false);
  expect(replacePermissionsSchema.parse({ expectedVersion: 1, grants: [] }).grants).toEqual([]);
});
