import Link from "next/link";
import { BudgetEditor, ExpenseEditor } from "@/components/finance/finance-forms";
import type { readFinanceWorkspace } from "@/modules/finance/finance";
import { expensePageSize, formatInr, type LedgerFilter } from "@/modules/finance/schema";
import { localMinute } from "@/modules/planning/events-schema";

export type FinanceWorkspace = Awaited<ReturnType<typeof readFinanceWorkspace>>;
type Breakdown = FinanceWorkspace["summary"]["breakdown"]["categories"];

export function BreakdownCard({ title, items, names, spent, fallback, empty = "Record an expense to see a breakdown." }: {
  title: string; items: Breakdown; names: Map<string, string>; spent: number; fallback: string; empty?: string;
}) {
  return <section className="wedding-setup-card budget-breakdown">
    <h2>{title}</h2>
    {items.length ? <ul>{items.map(item => <li key={item.id}>
      <div><span>{names.get(item.id) ?? fallback}</span><strong>{formatInr(item.amountPaise)}</strong></div>
      <progress value={item.amountPaise} max={spent}
        aria-label={(names.get(item.id) ?? fallback) + " share of recorded spending"} />
    </li>)}</ul> : <p>{empty}</p>}
  </section>;
}

export function BudgetWorkspace({ base, workspace, filter, showEditor }: {
  base: string; workspace: FinanceWorkspace; filter: LedgerFilter; showEditor: boolean;
}) {
  const { summary, ledger, categories, events, payers, timezone } = workspace;
  const path = base + "/budget";
  const api = "/api/v1" + base;
  function href({ page = ledger.page, edit }: { page?: number; edit?: string } = {}) {
    const params = new URLSearchParams();
    if (filter.event) params.set("event", filter.event);
    if (filter.payer) params.set("payer", filter.payer);
    if (filter.search) params.set("search", filter.search);
    if (page > 1) params.set("page", String(page));
    if (edit) params.set("edit", edit);
    return path + (params.size ? "?" + params : "");
  }
  const labels = (rows: { id: string; name: string }[]) => new Map(rows.map(row => [row.id, row.name]));
  const categoryNames = labels(categories), payerNames = labels(payers), ceremonyNames = labels(events);
  ceremonyNames.set("", "Wedding-wide");
  const dates = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: timezone });

  return <>
    <div className="budget-heading">
      <div><h1>Budget &amp; Expenses</h1><p>Track what each family has paid and what remains in the shared wedding budget.</p></div>
      <div className="budget-actions">
        {showEditor
          ? <Link className="account-button subtle" href={href()}>Back to ledger</Link>
          : <>
            <Link className="account-button subtle" href={base + "/budget/reports"} prefetch={false}>Expense reports</Link>
            <Link className="account-button" href={href({ edit: "new" })} prefetch={false}>Record expense</Link>
          </>}
      </div>
    </div>
    <div className="budget-metrics">
      <div><span>Total budget</span><strong>{formatInr(summary.budgetPaise)}</strong></div>
      <div><span>Recorded spending</span><strong>{formatInr(summary.spentPaise)}</strong></div>
      <div data-over={summary.remainingPaise < 0}><span>{summary.remainingPaise < 0 ? "Over budget by" : "Remaining budget"}</span>
        <strong>{formatInr(Math.abs(summary.remainingPaise))}</strong></div>
    </div>
    {showEditor ? <ExpenseEditor key={workspace.editing?.id ?? "new"} api={api} returnTo={href()} timezone={timezone}
      today={localMinute(new Date().toISOString(), timezone).slice(0, 10)}
      expense={workspace.editing} categories={categories} payers={payers} events={events} members={workspace.members} />
      : <>
        <BudgetEditor key={summary.version} budgetPaise={summary.budgetPaise} version={summary.version} api={api} returnTo={href()} />
        <div className="budget-breakdowns">
          <BreakdownCard title="Spending by category" items={summary.breakdown.categories} names={categoryNames} spent={summary.spentPaise} fallback="Unavailable category" />
          <BreakdownCard title="Spending by ceremony" items={summary.breakdown.ceremonies} names={ceremonyNames} spent={summary.spentPaise} fallback="Unavailable ceremony" />
          <BreakdownCard title="Who paid" items={summary.breakdown.payers} names={payerNames} spent={summary.spentPaise} fallback="Unavailable payer" />
        </div>
        <section className="wedding-setup-card budget-ledger" aria-labelledby="budget-ledger">
          <h2 id="budget-ledger">Expense ledger</h2>
          <form key={href()} action={path} method="get" className="budget-filters">
            <label>Ceremony<select name="event" defaultValue={filter.event ?? ""}>
              <option value="">All ceremonies</option><option value="none">Wedding-wide</option>
              {events.map(event => <option key={event.id} value={event.id}>{event.name}</option>)}
            </select></label>
            <label>Payer<select name="payer" defaultValue={filter.payer ?? ""}>
              <option value="">All payers</option>
              {payers.map(payer => <option key={payer.id} value={payer.id}>{payer.name}</option>)}
            </select></label>
            <label>Search<input name="search" type="search" placeholder="Expense title" defaultValue={filter.search} maxLength={100} /></label>
            <button className="account-button" type="submit">Apply filters</button>
            {(filter.event || filter.payer || filter.search) && <Link className="account-text-link" href={path}>Clear filters</Link>}
          </form>
          {ledger.expenses.length ? <>
            <div className="budget-table"><table>
              <thead><tr><th scope="col">Expense</th><th scope="col">Category</th><th scope="col">Ceremony</th>
                <th scope="col">Paid by</th><th scope="col">Date</th><th scope="col">Amount</th></tr></thead>
              <tbody>{ledger.expenses.map(item => <tr key={item.id}>
                <th scope="row"><Link className="account-text-link" href={href({ edit: item.id })} prefetch={false}>{item.title}</Link></th>
                <td>{categoryNames.get(item.categoryId) ?? "—"}</td><td>{ceremonyNames.get(item.eventId ?? "") ?? "—"}</td>
                <td>{payerNames.get(item.payerId) ?? "—"}</td><td><time dateTime={item.expenseDate}>{dates.format(new Date(item.expenseDate))}</time></td>
                <td>{formatInr(item.amountPaise)}</td>
              </tr>)}</tbody>
            </table></div>
            <nav className="budget-pagination" aria-label="Expense pages">
              <span>{(ledger.page - 1) * expensePageSize + 1}–{Math.min(ledger.page * expensePageSize, ledger.total)} of {ledger.total} expenses</span>
              {ledger.page > 1 && <Link className="account-text-link" href={href({ page: ledger.page - 1 })}>Previous</Link>}
              {ledger.page < ledger.pages && <Link className="account-text-link" href={href({ page: ledger.page + 1 })}>Next</Link>}
            </nav>
          </> : <p>{filter.event || filter.payer || filter.search ? "No expenses match these filters." : "No expenses recorded yet."}</p>}
        </section>
      </>}
  </>;
}
