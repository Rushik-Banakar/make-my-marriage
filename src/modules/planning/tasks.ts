import "server-only";
import { ObjectId, type ClientSession, type Db, type WithId } from "mongodb";
import { getDatabase } from "@/lib/db/mongodb";
import { findActiveWeddingMember, findWeddingAdmin } from "@/lib/permissions/wedding-access";
import { createTaskSchema, patchTaskSchema, taskCommentSchema, type Task } from "@/modules/planning/tasks-schema";
import { templateDeadline, type TaskTemplate, type TemplateItem } from "@/modules/planning/task-template-schema";

export class TaskError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
const missing = () => new TaskError(404, "Wedding or task unavailable.");
function objectId(value: string) {
  if (!ObjectId.isValid(value)) throw missing();
  return new ObjectId(value);
}

type TaskRecord = Omit<Task, "id" | "eventId" | "dueAt" | "assigneeMemberIds"> & {
  weddingId: ObjectId; eventId: ObjectId | null; dueAt: Date | null; assigneeMemberIds: ObjectId[];
  createdByAuthUserId: string; createdAt: Date; updatedAt: Date;
  sourceTemplate?: { templateId: string; templateVersion: number; itemKey: string; eventId: ObjectId };
};
type CommentRecord = { weddingId: ObjectId; taskId: ObjectId; authorAuthUserId: string; body: string; createdAt: Date };
function publicTask(task: WithId<TaskRecord>): Task {
  return {
    id: task._id.toHexString(), title: task.title, description: task.description, status: task.status,
    priority: task.priority, version: task.version, eventId: task.eventId?.toHexString() ?? null,
    dueAt: task.dueAt?.toISOString() ?? null, assigneeMemberIds: task.assigneeMemberIds.map(id => id.toHexString()),
  };
}
export async function requireTaskAccess(weddingId: ObjectId, actor: string) {
  if ((await findActiveWeddingMember(weddingId, actor))?.role !== "admin") throw missing();
}
function activeCoOwners(weddingId: ObjectId) {
  return { weddingId, role: "admin", status: "active" };
}
export async function taskWrite<T>(weddingId: ObjectId, actor: string, write: (db: Db, session: ClientSession) => Promise<T>) {
  const db = await getDatabase();
  return db.client.withSession(session => session.withTransaction(async () => {
    if (!await findWeddingAdmin(db, weddingId, actor, session)) throw missing();
    // Serialize with wedding deletion and owner changes.
    const result = await db.collection("weddings").updateOne({ _id: weddingId, deletedAt: { $exists: false } },
      { $inc: { taskRevision: 1 } }, { session });
    if (!result.matchedCount) throw missing();
    return write(db, session);
  }));
}
export async function listTasks(wid: string, actor: string, upcomingAt?: Date) {
  const weddingId = objectId(wid);
  await requireTaskAccess(weddingId, actor);
  const db = await getDatabase();
  const tasks = db.collection<TaskRecord>("tasks");
  if (upcomingAt) {
    return (await tasks.find({
      weddingId, status: { $ne: "completed" },
      dueAt: { $type: "date", $lte: new Date(upcomingAt.getTime() + 7 * 86_400_000) },
    }).sort({ dueAt: 1, _id: 1 }).limit(5).toArray()).map(publicTask);
  }
  return (await tasks.find({ weddingId }).sort({ createdAt: -1, _id: -1 }).toArray()).map(publicTask);
}
export async function getTask(wid: string, actor: string, taskId: string) {
  const weddingId = objectId(wid);
  await requireTaskAccess(weddingId, actor);
  const task = await (await getDatabase()).collection<TaskRecord>("tasks").findOne({ weddingId, _id: objectId(taskId) });
  if (!task) throw missing();
  return publicTask(task);
}
export async function taskCoOwners(wid: string, actor: string) {
  const weddingId = objectId(wid);
  await requireTaskAccess(weddingId, actor);
  const db = await getDatabase();
  const owners = await db.collection("weddingMembers").aggregate<{ _id: ObjectId; ownerSeat: string; account?: { name?: string }[] }>([
    { $match: activeCoOwners(weddingId) },
    { $lookup: { from: "user", let: { accountId: { $convert: { input: "$authUserId", to: "objectId", onError: null, onNull: null } } },
      pipeline: [{ $match: { $expr: { $eq: ["$_id", "$$accountId"] } } }, { $project: { name: 1 } }], as: "account" } },
    { $project: { ownerSeat: 1, account: 1 } },
  ]).toArray();
  return owners.map(owner => ({ id: owner._id.toHexString(), name: owner.account?.[0]?.name || (owner.ownerSeat === "bride" ? "Bride" : "Groom") }));
}
export async function saveTask(wid: string, actor: string, input: unknown, taskId?: string) {
  const weddingId = objectId(wid);
  const _id = taskId ? objectId(taskId) : new ObjectId();
  return taskWrite(weddingId, actor, async (db, session) => {
    const tasks = db.collection<TaskRecord>("tasks");
    const now = new Date();
    const existing = taskId ? await tasks.findOne({ weddingId, _id }, { session }) : null;
    if (taskId && !existing) throw missing();

    let fields;
    if (existing) {
      const { expectedVersion, ...patch } = patchTaskSchema.parse(input);
      if (expectedVersion !== existing.version) throw new TaskError(409, "This task changed. Refresh before saving.");
      const current = publicTask(existing);
      fields = { title: current.title, description: current.description, status: current.status, priority: current.priority,
        eventId: current.eventId, dueAt: current.dueAt, assigneeMemberIds: current.assigneeMemberIds, ...patch };
    } else fields = createTaskSchema.parse(input);

    const eventId = fields.eventId ? objectId(fields.eventId) : null;
    const assigneeMemberIds = fields.assigneeMemberIds.map(objectId);
    if (eventId && !await db.collection("events").findOne({ weddingId, _id: eventId }, { session, projection: { _id: 1 } }))
      throw new TaskError(422, "Choose a ceremony from this wedding.");
    if (assigneeMemberIds.length && await db.collection("weddingMembers").countDocuments({
      ...activeCoOwners(weddingId), _id: { $in: assigneeMemberIds },
    }, { session }) !== assigneeMemberIds.length) throw new TaskError(422, "Choose active co-owners from this wedding.");

    const record = { ...fields, _id, weddingId, eventId, assigneeMemberIds,
      ...(existing?.sourceTemplate ? { sourceTemplate: existing.sourceTemplate } : {}),
      dueAt: fields.dueAt ? new Date(fields.dueAt) : null, version: (existing?.version ?? 0) + 1,
      createdByAuthUserId: existing?.createdByAuthUserId ?? actor, createdAt: existing?.createdAt ?? now, updatedAt: now };
    if (existing) await tasks.replaceOne({ weddingId, _id }, record, { session });
    else await tasks.insertOne(record, { session });
    return publicTask(record);
  });
}

export async function insertTemplateTasks(db: Db, session: ClientSession, input: {
  weddingId: ObjectId; eventId: ObjectId; actor: string; eventStart: Date; timezone: string;
  template: TaskTemplate; items: TemplateItem[];
}) {
  const { weddingId, eventId, actor, eventStart, timezone, template, items } = input;
  const tasks = db.collection<TaskRecord>("tasks");
  const existing = await tasks.find({ weddingId, "sourceTemplate.eventId": eventId, "sourceTemplate.templateId": template.id },
    { session, projection: { sourceTemplate: 1 } }).toArray();
  const imported = new Set(existing.map(task => task.sourceTemplate?.itemKey));
  const now = new Date();
  const records = items.filter(item => !imported.has(item.key)).map(item => {
    const dueAt = templateDeadline(eventStart, item.relativeDueDays, timezone);
    if (!dueAt) throw new TaskError(422, "A task deadline falls outside the supported date range.");
    return {
      _id: new ObjectId(), weddingId, eventId, title: item.title, description: "", status: "todo" as const,
      priority: item.priority, dueAt, assigneeMemberIds: [], version: 1, createdByAuthUserId: actor, createdAt: now, updatedAt: now,
      sourceTemplate: { templateId: template.id, templateVersion: template.version, itemKey: item.key, eventId },
    };
  });
  if (records.length) await tasks.insertMany(records, { session });
  return records.map(task => task._id.toHexString());
}

export async function listTaskComments(wid: string, actor: string, taskId: string) {
  await getTask(wid, actor, taskId);
  const db = await getDatabase();
  const comments = await db.collection<CommentRecord>("taskComments").aggregate<{
    _id: ObjectId; body: string; createdAt: Date; author: { name?: string }[];
  }>([
    { $match: { weddingId: objectId(wid), taskId: objectId(taskId), deletedAt: { $exists: false } } },
    { $sort: { createdAt: 1, _id: 1 } },
    { $lookup: { from: "user", let: { authorId: { $convert: { input: "$authorAuthUserId", to: "objectId", onError: null, onNull: null } } },
      pipeline: [{ $match: { $expr: { $eq: ["$_id", "$$authorId"] } } }, { $project: { name: 1 } }], as: "author" } },
    { $project: { body: 1, createdAt: 1, author: 1 } },
  ]).toArray();
  return comments.map(comment => ({ id: comment._id.toHexString(), body: comment.body, createdAt: comment.createdAt.toISOString(),
    author: comment.author[0]?.name || "Co-owner" }));
}
export async function addTaskComment(wid: string, actor: string, taskId: string, input: unknown) {
  const weddingId = objectId(wid), task = objectId(taskId);
  return taskWrite(weddingId, actor, async (db, session) => {
    if (!await db.collection("tasks").findOne({ weddingId, _id: task }, { session, projection: { _id: 1 } })) throw missing();
    const { body } = taskCommentSchema.parse(input);
    const createdAt = new Date();
    const result = await db.collection<CommentRecord>("taskComments").insertOne({
      weddingId, taskId: task, authorAuthUserId: actor, body, createdAt,
    }, { session });
    return { id: result.insertedId.toHexString(), body, createdAt: createdAt.toISOString() };
  });
}
