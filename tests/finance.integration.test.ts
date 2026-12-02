import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { Long, ObjectId } from "mongodb";
import { expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

it.skipIf(process.env.RUN_DATABASE_TESTS !== "true")("keeps budget and ledger totals consistent, scoped and versioned", async () => {
  const local = parseEnv(readFileSync(".env.local", "utf8"));
  expect(process.env.DATABASE_NAME ?? local.DATABASE_NAME).toMatch(/(?:dev|local|test)$/i);
  for (const [key, value] of Object.entries(local)) if (!process.env[key]) vi.stubEnv(key, value);
  const { getDatabase } = await import("@/lib/db/mongodb");
  const f = await import("@/modules/finance/finance");
  const db = await getDatabase();
  const weddingId = new ObjectId(), foreignId = new ObjectId(), eventId = new ObjectId(), foreignEvent = new ObjectId();
  const ownerId = new ObjectId(), foreignMemberId = new ObjectId(), managerMemberId = new ObjectId();
  const wid = weddingId.toHexString(), owner = "finance-fixture-" + wid;
  const member = { weddingId, status: "active" };
  const common = { timezone: "asia/kolkata", brideName: "Asha", groomName: "Neel" };
  try {
    await db.collection("weddings").insertMany([
      { ...common, _id: weddingId, slug: owner }, { ...common, _id: foreignId, slug: owner + "-foreign" },
    ]);
    await db.collection("weddingMembers").insertMany([
      { ...member, _id: ownerId, authUserId: owner, role: "admin", ownerSeat: "bride" },
      { ...member, _id: managerMemberId, authUserId: owner + "-manager", role: "manager" },
      { ...member, weddingId: foreignId, _id: foreignMemberId, authUserId: owner, role: "admin", ownerSeat: "bride" },
    ]);
    await db.collection("events").insertMany([
      { weddingId, _id: eventId, name: "Mehendi", status: "scheduled", startAt: new Date() },
      { weddingId: foreignId, _id: foreignEvent, name: "Foreign ceremony", status: "scheduled", startAt: new Date() },
    ]);
    expect(await f.readBudget(wid, owner)).toEqual({ budgetPaise: 0, version: 0, currency: "INR" });
    expect(await f.setBudget(wid, owner, { budgetPaise: 1_000_000, expectedVersion: 0 }))
      .toMatchObject({ budgetPaise: 1_000_000, version: 1 });
    await expect(f.setBudget(wid, owner, { budgetPaise: 0, expectedVersion: 0 })).rejects.toMatchObject({ status: 409 });
    const category = await f.addCategory(wid, owner, { name: "Catering" });
    expect(await f.addCategory(wid, owner, { name: " catering " })).toEqual(category);
    const payer = await f.addPayer(wid, owner, { displayName: "External parent" });
    const ownerPayer = await f.addPayer(wid, owner, { linkedMemberId: ownerId.toHexString() });
    expect(ownerPayer).toMatchObject({ name: "Asha", linkedMemberId: ownerId.toHexString() });
    await expect(f.addPayer(wid, owner, { linkedMemberId: foreignMemberId.toHexString() })).rejects.toMatchObject({ status: 422 });
    const foreignCategory = await f.addCategory(foreignId.toHexString(), owner, { name: "Foreign" });
    const input = { title: "Catering [deposit]", amountPaise: 500_002, expenseDate: "2026-12-02T12:00:00+05:30",
      eventId: eventId.toHexString(), categoryId: category.id, payerId: payer.id, notes: "Keep this note" };
    await expect(f.createExpense(wid, owner, { ...input, eventId: foreignEvent.toHexString() })).rejects.toMatchObject({ status: 422 });
    await expect(f.createExpense(wid, owner, { ...input, categoryId: foreignCategory.id })).rejects.toMatchObject({ status: 422 });
    const submissions = await Promise.all([f.createExpense(wid, owner, input, "same-key"), f.createExpense(wid, owner, input, "same-key")]);
    const [expense, same] = submissions;
    expect(expense.id).toEqual(same.id);
    expect(submissions.filter(item => item.alreadyCreated)).toHaveLength(1);
    await expect(f.createExpense(wid, owner, { ...input, amountPaise: 1 }, "same-key")).rejects.toMatchObject({ status: 409 });
    await expect(f.readExpense(foreignId.toHexString(), owner, expense.id)).rejects.toMatchObject({ status: 404 });
    await expect(f.readFinanceSummary(wid, owner + "-manager")).rejects.toMatchObject({ status: 404 });
    const row = await db.collection("expenses").findOne({ weddingId }, { promoteLongs: false });
    expect(Long.isLong(row?.amountPaise)).toBe(true);
    expect(row?.createdByAuthUserId).toBe(owner);
    expect(await f.readFinanceSummary(wid, owner)).toMatchObject({ spentPaise: 500_002, remainingPaise: 499_998,
      breakdown: { payers: [{ id: payer.id, amountPaise: 500_002 }] } });
    const filtered = await f.readFinanceWorkspace(wid, owner, { page: 9, payer: payer.id, search: "[deposit]" });
    expect(filtered.ledger).toMatchObject({ total: 1, page: 1, expenses: [{ title: input.title, version: 1 }] });
    const edited = await f.updateExpense(wid, owner, expense.id, {
      expectedVersion: 1, payerId: ownerPayer.id, amountPaise: 1_000_001, eventId: null,
    });
    expect(edited).toMatchObject({ notes: input.notes, eventId: null, version: 2 });
    expect(await f.readFinanceSummary(wid, owner)).toMatchObject({ remainingPaise: -1, breakdown: { ceremonies: [{ id: "", amountPaise: 1_000_001 }] } });
    await expect(f.removeExpense(wid, owner, expense.id, { expectedVersion: 1 })).rejects.toMatchObject({ status: 409 });
    await f.removeExpense(wid, owner, expense.id, { expectedVersion: 2 });
    expect(await f.readFinanceSummary(wid, owner)).toMatchObject({ spentPaise: 0, remainingPaise: 1_000_000 });
    expect(await f.readExpenses(wid, owner, { page: 1 })).toMatchObject({ expenses: [] });
    expect(await db.collection("expenses").findOne({ weddingId })).toMatchObject({ deletedAt: expect.any(Date), version: 3 });
    expect(await db.collection("auditEvents").countDocuments({ weddingId })).toBe(4);

    const reportRow = { weddingId, eventId, categoryId: new ObjectId(category.id), payerId: new ObjectId(payer.id),
      createdByAuthUserId: owner, title: "Catering", notes: "Private note", amountPaise: Long.fromNumber(101) };
    const expenses = db.collection("expenses");
    await expenses.insertMany([
      ...Array.from({ length: 25 }, () => ({ ...reportRow, expenseDate: new Date("2026-12-01T18:30:00.000Z") })),
      { ...reportRow, expenseDate: new Date("2026-12-02T18:29:59.999Z") },
      { ...reportRow, expenseDate: new Date("2026-12-01T18:29:59.999Z") },
      { ...reportRow, expenseDate: new Date("2026-12-02T18:30:00.000Z") },
      { ...reportRow, eventId: null, expenseDate: new Date("2026-12-02T12:00:00.000Z") },
      { ...reportRow, deletedAt: new Date(), expenseDate: new Date("2026-12-02T12:00:00.000Z") },
    ]);
    const reportFilter = { eventId: eventId.toHexString(), from: "2026-12-02", to: "2026-12-02" };
    const report = await f.readExpenseReport(wid, owner, { ...reportFilter, page: 2 });
    const exported = await f.readExpenseExport(wid, owner, reportFilter);
    expect(report).toMatchObject({ count: 26, page: 2, pages: 2, filtered: { spentPaise: 2626 }, overall: { spentPaise: 2929 } });
    expect(report.rows).toEqual(exported.rows.slice(25));
    expect(exported.rows).toHaveLength(26);
    expect(exported.totalPaise).toBe(report.filtered.spentPaise);
    expect(exported.rows.every(row => row.date === "2026-12-02" && row.ceremony === "Mehendi")).toBe(true);
    expect(JSON.stringify(exported)).not.toMatch(/Private note|createdByAuthUserId/);
    expect(await f.readExpenseExport(wid, owner, { ...reportFilter, eventId: "none" })).toMatchObject({ totalPaise: 101 });
    await expect(f.readExpenseExport(wid, owner + "-manager", reportFilter)).rejects.toMatchObject({ status: 404 });
    await expect(f.readExpenseExport(wid, owner, { eventId: foreignEvent.toHexString() })).rejects.toMatchObject({ status: 404 });
  } finally {
    await Promise.all(["weddingMembers", "events", "weddingBudgets", "expenseCategories", "expensePayers", "expenses", "auditEvents"]
      .map(name => db.collection(name).deleteMany({ weddingId: { $in: [weddingId, foreignId] } })));
    await db.collection("weddings").deleteMany({ _id: { $in: [weddingId, foreignId] }, slug: { $in: [owner, owner + "-foreign"] } });
    vi.unstubAllEnvs();
  }
}, 120_000);
