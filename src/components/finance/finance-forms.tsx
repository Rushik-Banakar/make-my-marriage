"use client";

import { useRef, useState, type FormEvent } from "react";
import type { FinanceWorkspace } from "@/components/finance/budget-workspace";
import { inputInr, parseInr } from "@/modules/finance/schema";
import { localMinute, toInstant } from "@/modules/planning/events-schema";

function useFinanceRequest() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const locked = useRef(false);

  async function send<T>(url: string, method: string, data: unknown, key?: string): Promise<T | undefined> {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(url, { method, cache: "no-store", headers: {
        "Content-Type": "application/json", ...(key ? { "Idempotency-Key": key } : {}),
      }, body: JSON.stringify(data) });
      const envelope = await response.json();
      if (response.ok) return envelope.data as T;
      setError(envelope.error?.message ?? "Could not save this change. Try again.");
    } catch {
      setError("Could not confirm this change. Check your connection and try again.");
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  return { send, busy, error, setError };
}

export function BudgetEditor({ api, returnTo, budgetPaise, version }: {
  api: string; returnTo: string; budgetPaise: number; version: number;
}) {
  const request = useFinanceRequest();
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const budgetPaise = parseInr(String(new FormData(event.currentTarget).get("budget") ?? ""));
    if (budgetPaise === null) return request.setError("Enter an INR amount with up to two decimal places.");
    const saved = await request.send(api + "/budget", "PUT", { budgetPaise, expectedVersion: version });
    if (saved) window.location.assign(returnTo);
  }
  return <section className="wedding-setup-card budget-edit">
    <h2>Shared wedding budget</h2>
    <form method="post" onSubmit={save} className="budget-filters">
      <label>Overall budget (INR)<input name="budget" inputMode="decimal" defaultValue={inputInr(budgetPaise)}
        maxLength={24} required aria-describedby={request.error ? "budget-error" : undefined} /></label>
      <button type="submit" className="account-button subtle" disabled={request.busy}>{request.busy ? "Saving…" : "Save budget"}</button>
    </form>
    {request.error && <p role="alert" id="budget-error">{request.error}</p>}
  </section>;
}

type EditorProps = Pick<FinanceWorkspace, "categories" | "payers" | "events" | "members" | "timezone"> & {
  api: string; returnTo: string; expense: FinanceWorkspace["editing"]; today: string;
};

export function ExpenseEditor({ api, returnTo, expense, categories, payers, events, members, timezone, today }: EditorProps) {
  const request = useFinanceRequest(), catalog = useFinanceRequest();
  const [categoryId, setCategoryId] = useState(expense?.categoryId ?? "");
  const [payerId, setPayerId] = useState(expense?.payerId ?? "");
  const [categoryOptions, setCategories] = useState(categories);
  const [payerOptions, setPayers] = useState(payers);
  const [payerKind, setPayerKind] = useState<"external" | "member">("external");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const attempt = useRef<{ body: string; key: string } | null>(null);
  const expensePath = api + "/expenses" + (expense ? "/" + expense.id : "");
  const previousDate = expense ? localMinute(expense.expenseDate, timezone).slice(0, 10) : today;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const amountPaise = parseInr(String(fields.get("amount") ?? ""));
    if (amountPaise === null || amountPaise === 0)
      return request.setError("Enter a positive INR amount with up to two decimal places.");
    const day = String(fields.get("date") ?? "");
    const expenseDate = expense && day === previousDate ? expense.expenseDate
      : /^\d{4}-\d{2}-\d{2}$/.test(day) ? toInstant(day + "T12:00", timezone, "shiftForward") : null;
    if (!expenseDate) return request.setError("Choose a valid expense date.");
    const input = { title: fields.get("title"), amountPaise, categoryId, payerId, eventId: fields.get("event") || null,
      expenseDate, notes: fields.get("notes"), ...(expense ? { expectedVersion: expense.version } : {}) };
    let key;
    if (!expense) {
      const body = JSON.stringify(input);
      if (attempt.current?.body !== body) attempt.current = { body, key: crypto.randomUUID() };
      key = attempt.current.key;
    }
    const saved = await request.send(expensePath, expense ? "PATCH" : "POST", input, key);
    if (saved) window.location.assign(returnTo);
  }

  async function remove() {
    if (!expense) return;
    const result = await request.send(expensePath, "DELETE", { expectedVersion: expense.version });
    if (result) window.location.assign(returnTo);
  }

  async function addCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const result = await catalog.send<FinanceWorkspace["categories"][number]>(api + "/expense-categories", "POST", {
      name: new FormData(form).get("name"),
    });
    if (result) {
      setCategories(previous => [...previous.filter(row => row.id !== result.id), result]);
      setCategoryId(result.id);
      form.reset();
    }
  }

  async function addPayer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const input = payerKind === "member" ? { linkedMemberId: fields.get("member") } : { displayName: fields.get("name") };
    const result = await catalog.send<FinanceWorkspace["payers"][number]>(api + "/expense-payers", "POST", input);
    if (result) {
      setPayers(previous => [...previous.filter(row => row.id !== result.id), result]);
      setPayerId(result.id);
      form.reset();
    }
  }

  const activeMemberIds = new Set(members.map(member => member.id));
  const saving = request.busy || catalog.busy;
  return <div className="expense-layout">
    <section className="wedding-setup-card expense-editor">
      <h2>{expense ? "Edit expense" : "Record wedding expense"}</h2>
      <form method="post" onSubmit={save} className="expense-form">
        <label className="expense-wide">Expense title<input name="title" placeholder="e.g. Catering deposit" required maxLength={100}
          defaultValue={expense?.title} /></label>
        <label className="budget-amount">Amount (INR)<input name="amount" inputMode="decimal" placeholder="0.00"
          maxLength={24} required defaultValue={expense ? inputInr(expense.amountPaise) : undefined} /></label>
        <label>Payment date<input name="date" type="date" required max="9999-12-31" defaultValue={previousDate} /></label>
        <label>Category<select name="category" required value={categoryId} onChange={event => setCategoryId(event.target.value)}>
          <option value="">Choose a category</option>
          {categoryOptions.filter(row => row.status === "active" || row.id === expense?.categoryId).map(row =>
            <option key={row.id} value={row.id}>{row.name}{row.status === "archived" ? " (archived)" : ""}</option>)}
        </select></label>
        <label>Related ceremony<select name="event" defaultValue={expense?.eventId ?? ""}>
          <option value="">Wedding-wide expense</option>
          {events.filter(row => row.status !== "cancelled" || row.id === expense?.eventId).map(row =>
            <option key={row.id} value={row.id}>{row.name}{row.status === "cancelled" ? " (cancelled)" : ""}</option>)}
        </select></label>
        <label className="expense-wide">Paid by<select name="payer" required value={payerId} onChange={event => setPayerId(event.target.value)}>
          <option value="">Choose who paid</option>
          {payerOptions.filter(row => row.id === expense?.payerId ||
            row.status === "active" && (!row.linkedMemberId || activeMemberIds.has(row.linkedMemberId))).map(row =>
            <option key={row.id} value={row.id}>{row.name}{row.status === "archived" ? " (archived)" : ""}</option>)}
        </select></label>
        <label className="expense-wide">Notes <span>(optional)</span><textarea name="notes" rows={3} maxLength={2000}
          defaultValue={expense?.notes} /></label>
        {request.error && <p className="expense-wide" role="alert">{request.error}</p>}
        <div className="budget-actions expense-wide">
          <button type="submit" className="account-button" disabled={saving || confirmRemove}>
            {request.busy ? "Saving…" : expense ? "Save expense" : "Record expense"}
          </button>
          {expense && !confirmRemove && <button type="button" className="account-button subtle" disabled={saving}
            onClick={() => setConfirmRemove(true)}>Remove expense</button>}
        </div>
      </form>
      {confirmRemove && <div className="expense-remove" role="group" aria-label="Confirm expense removal">
        <p>Remove this expense from the ledger and totals?</p>
        <div className="budget-actions">
          <button type="button" className="account-button danger" disabled={saving} onClick={remove}>Confirm removal</button>
          <button type="button" className="account-button subtle" disabled={saving} onClick={() => setConfirmRemove(false)}>Keep expense</button>
        </div>
      </div>}
    </section>
    <aside className="wedding-setup-card expense-options" aria-labelledby="expense-options">
      <h2 id="expense-options">Categories &amp; payers</h2>
      <form method="post" onSubmit={addCategory}>
        <label>New category<input name="name" maxLength={100} placeholder="e.g. Catering" required /></label>
        <button type="submit" className="account-button subtle" disabled={saving}>Add category</button>
      </form>
      <form method="post" onSubmit={addPayer}>
        <label>Payer type<select value={payerKind} onChange={event => setPayerKind(event.target.value === "member" ? "member" : "external")}>
          <option value="external">Named payer</option><option value="member">Wedding member</option>
        </select></label>
        {payerKind === "member"
          ? <label>Wedding member<select name="member" required defaultValue="">
            <option value="">Choose a member</option>
            {members.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}
          </select></label>
          : <label>Payer name<input name="name" maxLength={100} placeholder="e.g. Radhika Sharma" required /></label>}
        <button type="submit" className="account-button subtle" disabled={saving}>Add payer</button>
      </form>
      {catalog.error && <p role="alert">{catalog.error}</p>}
    </aside>
  </div>;
}
