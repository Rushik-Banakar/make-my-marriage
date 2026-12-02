import Link from "next/link";
import { BreakdownCard } from "@/components/finance/budget-workspace";
import type { readExpenseReport } from "@/modules/finance/finance";
import { expenseExportLimit, expensePageSize, formatInr, type ReportFilter } from "@/modules/finance/schema";

type Report = Awaited<ReturnType<typeof readExpenseReport>>;

export function ExpenseReportFilters({ path, ceremonies, filter, error }: {
  path: string; ceremonies: Report["labels"]["ceremonies"]; filter: ReportFilter; error?: string;
}) {
  return <form method="get" action={path} className="wedding-setup-card budget-filters expense-report-filters"
    aria-label="Report filters">
    <label>From date<input type="date" name="from" defaultValue={filter.from} /></label>
    <label>To date<input type="date" name="to" defaultValue={filter.to} /></label>
    <label>Ceremony<select name="eventId" defaultValue={filter.eventId ?? ""}>
      <option value="">All ceremonies</option>
      <option value="none">Wedding-wide expenses</option>
      {ceremonies.map(event => <option key={event.id} value={event.id}>{event.name}</option>)}
    </select></label>
    <button type="submit" className="account-button subtle">Apply filters</button>
    {(error || filter.from || filter.to || filter.eventId) && <Link href={path} className="account-text-link">Clear filters</Link>}
    {error && <p role="alert">{error}</p>}
  </form>;
}

export function ExpenseReport({ base, report, filter }: { base: string; report: Report; filter: ReportFilter }) {
  const path = base + "/budget/reports";
  const params = new URLSearchParams();
  if (filter.from) params.set("from", filter.from);
  if (filter.to) params.set("to", filter.to);
  if (filter.eventId) params.set("eventId", filter.eventId);
  const scopeKey = params.toString();
  const exportParams = new URLSearchParams(params);
  exportParams.set("format", "csv");
  const exportUrl = "/api/v1" + base + "/expenses/export?" + exportParams;
  const isFiltered = Boolean(scopeKey);
  function pageUrl(page: number) {
    const query = new URLSearchParams(params);
    if (page > 1) query.set("page", String(page));
    return path + (query.size ? "?" + query : "") + "#matching-expenses";
  }
  const { filtered, overall, count, labels, rows } = report;
  const names = (items: { id: string; name: string }[]) => new Map(items.map(row => [row.id, row.name]));
  const ceremonyNames = names(labels.ceremonies);
  ceremonyNames.set("", "Wedding-wide");
  const spent = filtered.spentPaise;
  const over = overall.remainingPaise < 0;
  const weddingSpend = overall.budgetPaise ? Math.round(overall.spentPaise / overall.budgetPaise * 100) : null;

  return <>
    <div className="budget-heading">
      <div>
        <h1>Expense Reports</h1>
        <p>Review spending by ceremony, category, and payer.</p>
      </div>
      {count <= expenseExportLimit && <a href={exportUrl} className="account-button">Download CSV</a>}
    </div>
    <ExpenseReportFilters key={scopeKey} path={path} ceremonies={labels.ceremonies} filter={filter} />
    <p className="expense-report-timezone">Dates use the wedding time zone ({report.timezone}).</p>
    {count > expenseExportLimit && <p className="expense-report-timezone" role="status">
      Choose a smaller date range or a ceremony to export up to {expenseExportLimit.toLocaleString("en-IN")} expenses.
    </p>}
    <div className="expense-report-summary">
      <section className="wedding-setup-card expense-report-budget">
        <h2>Wedding budget and spending</h2>
        {isFiltered && <p>Overall wedding totals across all dates and ceremonies.</p>}
        <dl>
          <div><dt>Overall budget</dt><dd>{formatInr(overall.budgetPaise)}</dd></div>
          <div><dt>Recorded spending</dt><dd>{formatInr(overall.spentPaise)}</dd></div>
          <div><dt>{over ? "Over budget by" : "Remaining budget"}</dt><dd>{formatInr(Math.abs(overall.remainingPaise))}</dd></div>
        </dl>
        {weddingSpend !== null && <p>{weddingSpend.toLocaleString("en-IN")}% of budget spent</p>}
      </section>
      <section className="wedding-setup-card expense-report-selection">
        <h2>{isFiltered ? "Filtered spending" : "All expenses"}</h2>
        <strong>{formatInr(spent)}</strong>
        <p>{count.toLocaleString("en-IN")} {count === 1 ? "expense" : "expenses"}</p>
      </section>
    </div>
    <div className="budget-breakdowns">
      <BreakdownCard title="Spending by category" items={filtered.breakdown.categories} names={names(labels.categories)}
        spent={spent} fallback="Unavailable category" empty="No matching spending." />
      <BreakdownCard title="Spending by ceremony" items={filtered.breakdown.ceremonies} names={ceremonyNames}
        spent={spent} fallback="Unavailable ceremony" empty="No matching spending." />
      <BreakdownCard title="Spending by payer" items={filtered.breakdown.payers} names={names(labels.payers)}
        spent={spent} fallback="Unavailable payer" empty="No matching spending." />
    </div>
    <section className="wedding-setup-card budget-ledger" aria-labelledby="matching-expenses">
      <h2 id="matching-expenses">Matching expenses</h2>
      {rows.length ? <>
        <div className="budget-table">
          <table>
            <thead><tr><th scope="col">Date</th><th scope="col">Ceremony</th><th scope="col">Category</th>
              <th scope="col">Payer</th><th scope="col">Expense</th><th scope="col">Amount</th></tr></thead>
            <tbody>{rows.map(row => <tr key={row.id}>
              <td><time dateTime={row.date}>{row.date}</time></td><td>{row.ceremony}</td><td>{row.category}</td>
              <td>{row.payer}</td><th scope="row">{row.title}</th><td>{formatInr(row.amountPaise)}</td>
            </tr>)}</tbody>
            <tfoot><tr><th colSpan={5} scope="row">Total for all matching expenses</th><td>{formatInr(spent)}</td></tr></tfoot>
          </table>
        </div>
        <nav className="budget-pagination" aria-label="Report pages">
          <span>{(report.page - 1) * expensePageSize + 1}–{Math.min(report.page * expensePageSize, count)} of {count} expenses</span>
          {report.page > 1 && <Link className="account-text-link" href={pageUrl(report.page - 1)}>Previous</Link>}
          {report.page < report.pages && <Link className="account-text-link" href={pageUrl(report.page + 1)}>Next</Link>}
        </nav>
      </> : <p>No expenses match these filters.</p>}
    </section>
  </>;
}
