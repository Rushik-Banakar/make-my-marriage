import { z } from "zod";
import { localMinute, toInstant } from "@/modules/planning/events-schema";
import { taskFields } from "@/modules/planning/tasks-schema";

export const templateItemSchema = z.strictObject({
  title: taskFields.shape.title,
  priority: taskFields.shape.priority,
  relativeDueDays: z.number().int().min(-365).max(365),
});
export const customTemplateSchema = z.strictObject({
  name: z.string().trim().min(1).max(100),
  eventType: z.string().trim().min(1).max(80),
  items: z.array(templateItemSchema).min(1, "Enter at least one task title.").max(20, "Enter no more than 20 task titles."),
});
export const applyTemplateSchema = z.strictObject({
  eventId: z.string().regex(/^[a-f0-9]{24}$/i).transform(id => id.toLowerCase()),
  dueDateBasis: z.literal("eventStart").default("eventStart"),
  items: z.array(templateItemSchema.partial().extend({ key: z.string().min(1).max(40) })).min(1).max(20)
    .refine(items => new Set(items.map(({ key }) => key)).size === items.length, "Select each item once.").optional(),
});

export type TemplateItem = z.output<typeof templateItemSchema> & { key: string };
export type TaskTemplate = {
  id: string; name: string; eventType: string; version: number; items: TemplateItem[]; scope: "system" | "wedding";
};

export function templateDeadline(eventStart: Date, relativeDueDays: number, timezone: string) {
  if (relativeDueDays === 0) return eventStart;
  const local = localMinute(eventStart.toISOString(), timezone);
  const calendar = new Date(local + ":00Z");
  calendar.setUTCDate(calendar.getUTCDate() + relativeDueDays);
  if (!Number.isFinite(calendar.getTime())) return null;
  const instant = toInstant(calendar.toISOString().slice(0, 16), timezone, "shiftForward");
  if (!instant) return null;
  const subMinute = eventStart.getTime() - Math.floor(eventStart.getTime() / 60_000) * 60_000;
  return new Date(Date.parse(instant) + subMinute);
}
