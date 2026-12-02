import "server-only";
import { createHash } from "node:crypto";
import { Decimal128, Long, ObjectId, type ClientSession, type Db, type Filter, type WithId } from "mongodb";
import { getDatabase } from "@/lib/db/mongodb";
import { findWeddingAdmin } from "@/lib/permissions/wedding-access";
import { budgetInput, categoryInput, expenseDelete, expenseExportLimit, expenseInput, expensePatch, expensePageSize, payerInput,
  type ExpenseReportRow, type LedgerFilter, type ReportFilter } from "@/modules/finance/schema";

type Budget = { weddingId: ObjectId; budgetPaise: Long | number; version: number; currency: "INR" };
type Category = { weddingId: ObjectId; name: string; nameNormalized: string; status: "active" | "archived"; createdAt: Date };
type Payer = { weddingId: ObjectId; displayName: string; linkedMemberId?: ObjectId; status: "active" | "archived"; createdAt: Date };
type Ceremony = { weddingId: ObjectId; name: string; status: string; startAt: Date };
type Member = { weddingId: ObjectId; status: string; displayName?: string; ownerSeat?: string };
type Wedding = { timezone: string; brideName: string; groomName: string };
type Expense = { weddingId: ObjectId; eventId: ObjectId | null; categoryId: ObjectId; payerId: ObjectId; title: string;
  amountPaise: Long | number; expenseDate: Date; notes: string; currency: "INR"; version: number;
  createdAt: Date; updatedAt: Date; deletedAt?: Date; createdByAuthUserId: string; clientRequestId?: string;
  requestFingerprint?: string; originalAmountPaise?: Long | number };
type Context = { db: Db; session: ClientSession; wedding: WithId<Wedding>; weddingId: ObjectId; actor: string };
type Group = { _id: { category: ObjectId; payer: ObjectId; event: ObjectId | null } | null; paise: Decimal128 };

export class FinanceError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
const missing = () => new FinanceError(404, "RESOURCE_NOT_FOUND", "Wedding or financial record unavailable.");
const conflict = () => new FinanceError(409, "VERSION_CONFLICT", "This record changed. Reopen it before saving again.");
const invalid = (message: string) => new FinanceError(422, "VALIDATION_FAILED", message);
const live = { deletedAt: { $exists: false } } as const;

function id(value: string) {
  if (!ObjectId.isValid(value)) throw missing();
  return new ObjectId(value);
}

function money(value: Long | number | Decimal128 | undefined) {
  const number = Number(value?.toString() ?? 0);
  if (!Number.isSafeInteger(number) || number < 0) throw new Error("Invalid stored amount.");
  return number;
}

async function withFinance<T>(wid: string, actor: string, write: boolean, work: (context: Context) => Promise<T>) {
  const weddingId = id(wid);
  const db = await getDatabase();
  return db.client.withSession(session => session.withTransaction(async () => {
    if (!await findWeddingAdmin(db, weddingId, actor, session)) throw missing();
    const filter = { _id: weddingId, ...live };
    const weddings = db.collection<Wedding>("weddings");
    const projection = { timezone: 1, brideName: 1, groomName: 1 };
    const wedding = write
      // Coordinate expense writes with membership, ceremony and wedding lifecycle mutations.
      ? await weddings.findOneAndUpdate(filter, { $inc: { financeRevision: 1 } }, { session, projection })
      : await weddings.findOne(filter, { session, projection });
    if (!wedding) throw missing();
    return work({ db, session, wedding, weddingId, actor });
  }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } }));
}

async function audit({ db, session, weddingId, actor }: Context, action: string, entityType: string, entityId: ObjectId, now: Date) {
  await db.collection("auditEvents").insertOne({ weddingId, actorAuthUserId: actor, action, entityType,
    entityId: entityId.toHexString(), occurredAt: now, createdAt: now, outcome: "success" }, { session });
}

async function getBudget({ db, session, weddingId }: Context) {
  const budget = await db.collection<Budget>("weddingBudgets").findOne({ weddingId }, { session });
  return { budgetPaise: money(budget?.budgetPaise), currency: "INR" as const, version: budget?.version ?? 0 };
}

export async function setBudget(wid: string, actor: string, raw: unknown) {
  const { budgetPaise, expectedVersion } = budgetInput.parse(raw);
  return withFinance(wid, actor, true, async context => {
    const { db, session, weddingId } = context;
    const previous = await getBudget(context);
    if (previous.version !== expectedVersion) throw conflict();
    const now = new Date(), version = previous.version + 1;
    const record = await db.collection<Budget>("weddingBudgets").findOneAndUpdate({ weddingId }, {
      $setOnInsert: { createdAt: now },
      $set: { budgetPaise: Long.fromNumber(budgetPaise), version, currency: "INR", updatedByAuthUserId: actor, updatedAt: now },
    }, { session, upsert: true, returnDocument: "after" });
    if (!record) throw new Error("Budget write failed.");
    await audit(context, "budget.updated", "weddingBudgets", record._id, now);
    return { budgetPaise, version, currency: "INR" };
  });
}

export const readBudget = (wid: string, actor: string) => withFinance(wid, actor, false, getBudget);

const categoryView = (row: WithId<Category>) => ({ id: row._id.toHexString(), name: row.name, status: row.status });
const payerView = (row: WithId<Payer>) => ({ id: row._id.toHexString(), name: row.displayName, status: row.status,
  linkedMemberId: row.linkedMemberId?.toHexString() });
const listCategories = ({ db, session, weddingId }: Context) =>
  db.collection<Category>("expenseCategories").find({ weddingId }, { session }).sort({ name: 1, _id: 1 }).toArray();
const listPayers = ({ db, session, weddingId }: Context) =>
  db.collection<Payer>("expensePayers").find({ weddingId }, { session }).sort({ displayName: 1, _id: 1 }).toArray();

export const readCategories = (wid: string, actor: string) =>
  withFinance(wid, actor, false, async context => (await listCategories(context)).map(categoryView));
export const readPayers = (wid: string, actor: string) =>
  withFinance(wid, actor, false, async context => (await listPayers(context)).map(payerView));

export function addCategory(wid: string, actor: string, raw: unknown) {
  const { name } = categoryInput.parse(raw);
  const nameNormalized = name.normalize("NFKC").replace(/\s+/g, " ").toLowerCase();
  return withFinance(wid, actor, true, async ({ db, session, weddingId }) => {
    const collection = db.collection<Category>("expenseCategories");
    const previous = await collection.findOne({ weddingId, nameNormalized }, { session });
    if (previous?.status === "active") return categoryView(previous);
    if (previous) throw new FinanceError(409, "CATEGORY_ARCHIVED", "A category with that name is archived.");
    const row = { _id: new ObjectId(), weddingId, name, nameNormalized, status: "active" as const, createdAt: new Date() };
    await collection.insertOne(row, { session });
    return categoryView(row);
  });
}

function memberName(member: Member, wedding: Wedding) {
  return member.displayName || (member.ownerSeat === "bride" ? wedding.brideName
    : member.ownerSeat === "groom" ? wedding.groomName : "Wedding member");
}

export function addPayer(wid: string, actor: string, raw: unknown) {
  const input = payerInput.parse(raw);
  return withFinance(wid, actor, true, async ({ db, session, weddingId, wedding }) => {
    const payers = db.collection<Payer>("expensePayers");
    let record: Payer;
    const createdAt = new Date();
    if ("linkedMemberId" in input) {
      const linkedMemberId = id(input.linkedMemberId);
      const member = await db.collection<Member>("weddingMembers").findOne({ weddingId, _id: linkedMemberId, status: "active" }, { session });
      if (!member) throw invalid("Choose an active member of this wedding.");
      const previous = await payers.findOne({ weddingId, linkedMemberId, status: "active" }, { session });
      if (previous) return payerView(previous);
      record = { weddingId, linkedMemberId, displayName: memberName(member, wedding), status: "active", createdAt };
    } else {
      const previous = await payers.findOne({ weddingId, linkedMemberId: { $exists: false }, displayName: input.displayName, status: "active" }, { session });
      if (previous) return payerView(previous);
      record = { weddingId, displayName: input.displayName, status: "active", createdAt };
    }
    const { insertedId } = await payers.insertOne(record, { session });
    return payerView({ ...record, _id: insertedId });
  });
}

function expenseView(row: WithId<Expense>) {
  return { id: row._id.toHexString(), title: row.title, amountPaise: money(row.amountPaise), currency: "INR" as const,
    categoryId: row.categoryId.toHexString(), payerId: row.payerId.toHexString(), eventId: row.eventId?.toHexString() ?? null,
    expenseDate: row.expenseDate.toISOString(), notes: row.notes ?? "", version: row.version ?? 0 };
}

async function findExpense({ db, session, weddingId }: Context, expenseId: ObjectId) {
  const expense = await db.collection<Expense>("expenses").findOne({ weddingId, _id: expenseId, ...live }, { session });
  if (!expense) throw missing();
  return expense;
}

export const readExpense = (wid: string, actor: string, eid: string) =>
  withFinance(wid, actor, false, async context => expenseView(await findExpense(context, id(eid))));

async function validateLinks({ db, session, weddingId }: Context, categoryId: ObjectId, payerId: ObjectId,
  eventId: ObjectId | null, previous?: Expense) {
  const category = await db.collection<Category>("expenseCategories").findOne({ weddingId, _id: categoryId }, { session });
  if (!category || category.status !== "active" && !previous?.categoryId.equals(categoryId))
    throw invalid("Choose an active category from this wedding.");
  const payer = await db.collection<Payer>("expensePayers").findOne({ weddingId, _id: payerId }, { session });
  const changedPayer = !previous?.payerId.equals(payerId);
  if (!payer || changedPayer && payer.status !== "active") throw invalid("Choose an active payer from this wedding.");
  if (changedPayer && payer.linkedMemberId && !await db.collection<Member>("weddingMembers").findOne({
    weddingId, _id: payer.linkedMemberId, status: "active",
  }, { session, projection: { _id: 1 } })) throw invalid("Choose a payer whose membership is active.");
  if (eventId) {
    const event = await db.collection<Ceremony>("events").findOne({ weddingId, _id: eventId }, { session, projection: { status: 1 } });
    if (!event || event.status === "cancelled" && !previous?.eventId?.equals(eventId))
      throw invalid("Choose an available ceremony from this wedding.");
  }
}

export function createExpense(wid: string, actor: string, raw: unknown, key?: string | null) {
  const input = expenseInput.parse(raw);
  if (key != null && !/^[a-zA-Z0-9._:-]{1,128}$/.test(key)) throw invalid("Invalid Idempotency-Key.");
  const fingerprint = createHash("sha256").update(JSON.stringify({
    title: input.title, amountPaise: input.amountPaise, categoryId: input.categoryId, payerId: input.payerId,
    eventId: input.eventId ?? null, expenseDate: new Date(input.expenseDate).toISOString(), notes: input.notes,
  })).digest("hex");
  return withFinance(wid, actor, true, async context => {
    const { db, session, weddingId } = context;
    const expenses = db.collection<Expense>("expenses");
    if (key) {
      const replay = await expenses.findOne({ weddingId, createdByAuthUserId: actor, clientRequestId: key }, { session });
      if (replay) {
        if (replay.requestFingerprint !== fingerprint) throw new FinanceError(409, "IDEMPOTENCY_CONFLICT", "This request key belongs to another expense.");
        return { id: replay._id.toHexString(), amountPaise: money(replay.originalAmountPaise ?? replay.amountPaise), currency: "INR", alreadyCreated: true };
      }
    }
    const eventId = input.eventId ? id(input.eventId) : null;
    const categoryId = id(input.categoryId), payerId = id(input.payerId);
    await validateLinks(context, categoryId, payerId, eventId);
    const now = new Date(), amountPaise = Long.fromNumber(input.amountPaise);
    const { insertedId } = await expenses.insertOne({ weddingId, eventId, categoryId, payerId, title: input.title, amountPaise,
      expenseDate: new Date(input.expenseDate), notes: input.notes, currency: "INR", version: 1, createdAt: now, updatedAt: now,
      createdByAuthUserId: actor, ...(key ? { clientRequestId: key, requestFingerprint: fingerprint, originalAmountPaise: amountPaise } : {}),
    }, { session });
    await audit(context, "expense.created", "expenses", insertedId, now);
    return { id: insertedId.toHexString(), amountPaise: input.amountPaise, currency: "INR", alreadyCreated: false };
  });
}

export function updateExpense(wid: string, actor: string, eid: string, raw: unknown) {
  const { expectedVersion, ...patch } = expensePatch.parse(raw);
  const expenseId = id(eid);
  return withFinance(wid, actor, true, async context => {
    const { db, session, weddingId } = context;
    const previous = await findExpense(context, expenseId);
    if ((previous.version ?? 0) !== expectedVersion) throw conflict();
    const input = expenseInput.parse({ title: patch.title ?? previous.title, amountPaise: patch.amountPaise ?? money(previous.amountPaise),
      categoryId: patch.categoryId ?? previous.categoryId.toHexString(), payerId: patch.payerId ?? previous.payerId.toHexString(),
      eventId: patch.eventId === undefined ? previous.eventId?.toHexString() ?? null : patch.eventId,
      expenseDate: patch.expenseDate ?? previous.expenseDate.toISOString(),
      notes: (Object.hasOwn(raw as object, "notes") ? patch.notes : previous.notes) ?? "",
    });
    const categoryId = id(input.categoryId), payerId = id(input.payerId), eventId = input.eventId ? id(input.eventId) : null;
    await validateLinks(context, categoryId, payerId, eventId, previous);
    const now = new Date();
    const updated = { title: input.title, amountPaise: Long.fromNumber(input.amountPaise), categoryId, payerId, eventId,
      notes: input.notes, expenseDate: new Date(input.expenseDate), updatedAt: now, version: expectedVersion + 1 };
    await db.collection<Expense>("expenses").updateOne({ _id: expenseId, weddingId, ...live }, { $set: updated }, { session });
    await audit(context, "expense.updated", "expenses", expenseId, now);
    return expenseView({ ...previous, ...updated });
  });
}

export function removeExpense(wid: string, actor: string, eid: string, raw: unknown) {
  const { expectedVersion } = expenseDelete.parse(raw);
  const expenseId = id(eid);
  return withFinance(wid, actor, true, async context => {
    const { db, session, weddingId } = context;
    const previous = await findExpense(context, expenseId);
    if ((previous.version ?? 0) !== expectedVersion) throw conflict();
    const now = new Date();
    await db.collection<Expense>("expenses").updateOne({ _id: expenseId, weddingId, ...live }, {
      $set: { deletedAt: now, updatedAt: now, version: expectedVersion + 1, deletedByAuthUserId: actor },
    }, { session });
    await audit(context, "expense.deleted", "expenses", expenseId, now);
    return { id: eid, deleted: true };
  });
}

function expenseMatch(weddingId: ObjectId, filter: LedgerFilter): Filter<Expense> {
  return { weddingId, ...live,
    ...(filter.event ? { eventId: filter.event === "none" ? null : id(filter.event) } : {}),
    ...(filter.payer ? { payerId: id(filter.payer) } : {}),
    ...(filter.search ? { title: new RegExp(filter.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") } : {}),
  };
}

function localExpenseDate(timezone: string) {
  // Intl accepts case-insensitive IANA names, while MongoDB needs canonical casing.
  const canonical = new Intl.DateTimeFormat("en", { timeZone: timezone }).resolvedOptions().timeZone;
  return { $dateToString: { format: "%Y-%m-%d", date: "$expenseDate", timezone: canonical } };
}

function reportMatch({ weddingId, wedding }: Context, filter: ReportFilter): Filter<Expense> {
  const match = expenseMatch(weddingId, { event: filter.eventId, page: 1 });
  if (!filter.from && !filter.to) return match;
  const date = localExpenseDate(wedding.timezone);
  return { ...match, $expr: { $and: [
    ...(filter.from ? [{ $gte: [date, filter.from] }] : []),
    ...(filter.to ? [{ $lte: [date, filter.to] }] : []),
  ] } };
}

async function readLedger(context: Context, filter: LedgerFilter) {
  const { db, session, weddingId } = context;
  const expenses = db.collection<Expense>("expenses"), query = expenseMatch(weddingId, filter);
  const total = await expenses.countDocuments(query, { session });
  const pages = Math.max(1, Math.ceil(total / expensePageSize));
  const page = Math.min(filter.page, pages);
  const rows = await expenses.find(query, { session }).sort({ expenseDate: -1, _id: -1 })
    .skip((page - 1) * expensePageSize).limit(expensePageSize).toArray();
  return { expenses: rows.map(expenseView), page, pages, total };
}
export const readExpenses = (wid: string, actor: string, filter: LedgerFilter) =>
  withFinance(wid, actor, false, context => readLedger(context, filter));

async function summary(context: Context, grouped: boolean, match: Filter<Expense> = { weddingId: context.weddingId, ...live }) {
  const { db, session } = context;
  const budget = await getBudget(context);
  const key = grouped ? { category: "$categoryId", payer: "$payerId", event: "$eventId" } : null;
  const groups = await db.collection<Expense>("expenses").aggregate<Group>([
    { $match: match }, { $group: { _id: key, paise: { $sum: { $toDecimal: "$amountPaise" } } } },
  ], { session }).toArray();
  const spend = { categories: new Map<string, number>(), ceremonies: new Map<string, number>(), payers: new Map<string, number>() };
  let spentPaise = 0;
  function add(values: Map<string, number>, key: ObjectId | null, amount: number) {
    const label = key?.toHexString() ?? "";
    values.set(label, (values.get(label) ?? 0) + amount);
  }
  for (const group of groups) {
    const amount = money(group.paise);
    spentPaise += amount;
    if (group._id) {
      add(spend.categories, group._id.category, amount);
      add(spend.ceremonies, group._id.event, amount);
      add(spend.payers, group._id.payer, amount);
    }
  }
  if (!Number.isSafeInteger(spentPaise)) throw new Error("Expense total exceeds supported range.");
  const values = (map: Map<string, number>) => [...map].sort(([, a], [, b]) => b - a).map(([id, amountPaise]) => ({ id, amountPaise }));
  return { ...budget, spentPaise, remainingPaise: budget.budgetPaise - spentPaise,
    breakdown: { categories: values(spend.categories), ceremonies: values(spend.ceremonies), payers: values(spend.payers) } };
}

export const readFinanceSummary = (wid: string, actor: string, grouped = true) =>
  withFinance(wid, actor, false, context => summary(context, grouped));

const listCeremonies = ({ db, session, weddingId }: Context) =>
  db.collection<Ceremony>("events").find({ weddingId }, { session,
    projection: { name: 1, status: 1 } }).sort({ startAt: 1, _id: 1 }).toArray();

async function reportLabels(context: Context, filter: ReportFilter) {
  const events = await listCeremonies(context);
  if (filter.eventId && filter.eventId !== "none" && !events.some(event => event._id.toHexString() === filter.eventId))
    throw missing();
  const categories = (await listCategories(context)).map(categoryView);
  const payers = (await listPayers(context)).map(payerView);
  const ceremonies = events.map(event => ({ id: event._id.toHexString(), name: event.name, status: event.status }));
  return { categories, payers, ceremonies };
}

async function reportRows(context: Context, match: Filter<Expense>, labels: Awaited<ReturnType<typeof reportLabels>>,
  skip: number, limit: number) {
  const { db, session, wedding } = context;
  const rows = await db.collection("expenses").aggregate<Pick<Expense, "eventId" | "categoryId" | "payerId" | "title" | "amountPaise">
    & { _id: ObjectId; date: string }>([
      { $match: match }, { $sort: { expenseDate: -1, _id: -1 } }, { $skip: skip }, { $limit: limit },
      { $project: { date: localExpenseDate(wedding.timezone), eventId: 1, categoryId: 1, payerId: 1, title: 1, amountPaise: 1 } },
    ], { session }).toArray();
  const byId = (items: { id: string; name: string }[]) => new Map(items.map(item => [item.id, item.name]));
  const categories = byId(labels.categories), payers = byId(labels.payers), ceremonies = byId(labels.ceremonies);
  return rows.map((row): ExpenseReportRow & { id: string } => ({
    id: row._id.toHexString(), date: row.date, title: row.title, amountPaise: money(row.amountPaise),
    category: categories.get(row.categoryId.toHexString()) ?? "Unavailable category",
    payer: payers.get(row.payerId.toHexString()) ?? "Unavailable payer",
    ceremony: row.eventId ? ceremonies.get(row.eventId.toHexString()) ?? "Unavailable ceremony" : "Wedding-wide",
  }));
}

export function readExpenseReport(wid: string, actor: string, filter: ReportFilter & { page: number }) {
  return withFinance(wid, actor, false, async context => {
    const { db, session, wedding } = context;
    const labels = await reportLabels(context, filter);
    const query = reportMatch(context, filter);
    const count = await db.collection<Expense>("expenses").countDocuments(query, { session });
    const pages = Math.max(1, Math.ceil(count / expensePageSize));
    const page = Math.min(filter.page, pages);
    const filtered = await summary(context, true, query);
    const overall = filter.eventId || filter.from || filter.to ? await summary(context, false) : filtered;
    const rows = count ? await reportRows(context, query, labels, (page - 1) * expensePageSize, expensePageSize) : [];
    return { labels, timezone: wedding.timezone, filtered, overall, rows, count, page, pages };
  });
}

export function readExpenseExport(wid: string, actor: string, filter: ReportFilter) {
  return withFinance(wid, actor, false, async context => {
    const labels = await reportLabels(context, filter);
    const rows = await reportRows(context, reportMatch(context, filter), labels, 0, expenseExportLimit + 1);
    if (rows.length > expenseExportLimit) throw new FinanceError(422, "EXPORT_TOO_LARGE", "Narrow the date range or choose a ceremony to export at most 5,000 expenses.");
    const totalPaise = rows.reduce((total, row) => total + row.amountPaise, 0);
    if (!Number.isSafeInteger(totalPaise)) throw new Error("Expense total exceeds supported range.");
    return { rows, totalPaise };
  });
}

export function readFinanceWorkspace(wid: string, actor: string, filter: LedgerFilter, edit?: string) {
  return withFinance(wid, actor, false, async context => {
    const { db, session, wedding, weddingId } = context;
    const categories = (await listCategories(context)).map(categoryView);
    const payers = (await listPayers(context)).map(payerView);
    const events = await listCeremonies(context);
    const members = await db.collection<Member>("weddingMembers").find({ weddingId, status: "active" }, {
      session, projection: { displayName: 1, ownerSeat: 1 },
    }).toArray();
    return { timezone: wedding.timezone, summary: await summary(context, true), ledger: await readLedger(context, filter),
      categories, payers, events: events.map(event => ({ id: event._id.toHexString(), name: event.name, status: event.status })),
      members: members.map(member => ({ id: member._id.toHexString(), name: memberName(member, wedding) })),
      editing: edit ? expenseView(await findExpense(context, id(edit))) : null,
    };
  });
}
