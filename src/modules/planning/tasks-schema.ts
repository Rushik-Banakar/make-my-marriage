import { z } from "zod";

export const taskStatuses = { todo: "To do", inProgress: "In progress", blocked: "Blocked", completed: "Done" } as const;
export const taskPriorities = { low: "Low", medium: "Medium", high: "High" } as const;
const id = z.string().regex(/^[a-f0-9]{24}$/i);
const date = z.iso.datetime({ offset: true });
export const taskFields = z.strictObject({
  title: z.string().trim().min(1, "Enter a task title.").max(160),
  description: z.string().trim().max(2000),
  status: z.enum(["todo", "inProgress", "blocked", "completed"] as const satisfies readonly (keyof typeof taskStatuses)[]),
  priority: z.enum(["low", "medium", "high"] as const satisfies readonly (keyof typeof taskPriorities)[]),
  eventId: id.nullable(),
  dueAt: date.nullable(),
  assigneeMemberIds: z.array(id.transform(value => value.toLowerCase())).max(2)
    .refine(ids => new Set(ids).size === ids.length, "Choose each assignee once."),
});
export const createTaskSchema = taskFields.extend({
  description: taskFields.shape.description.default(""), status: taskFields.shape.status.default("todo"),
  priority: taskFields.shape.priority.default("medium"), eventId: taskFields.shape.eventId.default(null),
  dueAt: taskFields.shape.dueAt.default(null), assigneeMemberIds: taskFields.shape.assigneeMemberIds.default([]),
});
export const patchTaskSchema = taskFields.partial().extend({ expectedVersion: z.number().int().positive() });
export const taskCommentSchema = z.strictObject({ body: z.string().trim().min(1, "Enter a comment.").max(2000) });
export type Task = z.output<typeof taskFields> & { id: string; version: number };
