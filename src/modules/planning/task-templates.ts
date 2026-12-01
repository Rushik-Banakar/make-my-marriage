import "server-only";
import { createHash } from "node:crypto";
import { ObjectId, type ClientSession, type Db } from "mongodb";
import { getDatabase } from "@/lib/db/mongodb";
import { applyTemplateSchema, customTemplateSchema, type TaskTemplate } from "@/modules/planning/task-template-schema";
import { systemTaskTemplates } from "@/modules/planning/task-template-presets";
import { insertTemplateTasks, requireTaskAccess, taskWrite, TaskError } from "@/modules/planning/tasks";

type StoredTemplate = Omit<TaskTemplate, "id"> & { weddingId: ObjectId; isActive: boolean };
type Result = { createdTaskIds: string[]; alreadyApplied: boolean };
type Application = { weddingId: ObjectId; actorAuthUserId: string; key: string; fingerprint: string; result: Result; createdAt: Date };
const missing = () => new TaskError(404, "Wedding or template unavailable.");

function weddingIdOf(id: string) {
  if (!ObjectId.isValid(id)) throw missing();
  return new ObjectId(id);
}
function presentTemplate(record: StoredTemplate & { _id: ObjectId }): TaskTemplate {
  return { id: record._id.toHexString(), name: record.name, eventType: record.eventType,
    items: record.items, scope: record.scope, version: record.version };
}
async function findTemplate(db: Db, weddingId: ObjectId, id: string, session: ClientSession) {
  const preset = systemTaskTemplates.find(template => template.id === id);
  if (preset) return preset;
  if (!ObjectId.isValid(id)) throw missing();
  const record = await db.collection<StoredTemplate>("taskTemplates").findOne({
    _id: new ObjectId(id), weddingId, scope: "wedding", isActive: true,
  }, { session });
  if (!record) throw missing();
  return presentTemplate(record);
}
export async function listTaskTemplates(id: string, actor: string) {
  const weddingId = weddingIdOf(id);
  await requireTaskAccess(weddingId, actor);
  const db = await getDatabase();
  const custom = await db.collection<StoredTemplate>("taskTemplates").find({ weddingId, scope: "wedding", isActive: true })
    .sort({ name: 1, _id: 1 }).toArray();
  return [...systemTaskTemplates, ...custom.map(presentTemplate)];
}
export async function createTaskTemplate(id: string, actor: string, input: unknown) {
  const weddingId = weddingIdOf(id);
  return taskWrite(weddingId, actor, async (db, session) => {
    const data = customTemplateSchema.parse(input);
    const record = { ...data, _id: new ObjectId(), weddingId, scope: "wedding" as const, version: 1, isActive: true,
      items: data.items.map((item, index) => ({ ...item, key: String(index + 1) })) };
    await db.collection<StoredTemplate>("taskTemplates").insertOne(record, { session });
    return presentTemplate(record);
  });
}

export async function applyTaskTemplate(id: string, actor: string, templateId: string, input: unknown, key?: string | null) {
  const weddingId = weddingIdOf(id);
  if (key != null && !/^[a-zA-Z0-9._:-]{1,128}$/.test(key)) throw new TaskError(422, "Invalid Idempotency-Key.");
  return taskWrite(weddingId, actor, async (db, session) => {
    const data = applyTemplateSchema.parse(input);
    const eventId = new ObjectId(data.eventId);
    const event = await db.collection<{ startAt: Date; status: string }>("events").findOne({ _id: eventId, weddingId }, { session });
    if (!event) throw missing();
    const fingerprint = createHash("sha256").update(JSON.stringify([templateId, data])).digest("hex");
    const applications = db.collection<Application>("taskTemplateApplications");
    if (key) {
      const previous = await applications.findOne({ weddingId, actorAuthUserId: actor, key }, { session });
      if (previous) {
        if (previous.fingerprint !== fingerprint) throw new TaskError(409, "This request key was used for a different application.");
        return previous.result;
      }
    }
    if (event.status === "cancelled") throw new TaskError(409, "Choose a ceremony that hasn’t been cancelled.");
    const template = await findTemplate(db, weddingId, templateId, session);
    const overrides = new Map(data.items?.map(item => [item.key, item]));
    const selected = data.items ? template.items.filter(item => overrides.has(item.key)) : template.items;
    if (data.items && selected.length !== data.items.length) throw new TaskError(422, "Select items from this template.");
    const items = selected.map(item => ({ ...item, ...overrides.get(item.key) }));
    const wedding = await db.collection<{ timezone: string }>("weddings").findOne({ _id: weddingId }, { session, projection: { timezone: 1 } });
    if (!wedding) throw missing();
    const createdTaskIds = await insertTemplateTasks(db, session, { weddingId, eventId, actor, eventStart: event.startAt,
      timezone: wedding.timezone, template, items });
    const result = { createdTaskIds, alreadyApplied: createdTaskIds.length === 0 };
    if (key) await applications.insertOne({ weddingId, actorAuthUserId: actor, key, fingerprint, result, createdAt: new Date() }, { session });
    return result;
  });
}
