import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { AccountBrand } from "@/components/account/account-brand";
import { ExpenseReport, ExpenseReportFilters } from "@/components/finance/expense-report";
import { getSession } from "@/lib/auth/server";
import { FinanceError, readExpenseReport } from "@/modules/finance/finance";
import { reportPageFilter } from "@/modules/finance/schema";
import "@/components/account/account.css";
import "@/components/finance/budget.css";
import "@/components/finance/expense-report.css";

export const metadata = { title: "Expense Reports — Make My Marriage", robots: { index: false, follow: false } };

export default async function ExpenseReportPage({ params, searchParams }: {
  params: Promise<{ weddingId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession(await headers());
  if (!session) redirect("/login");
  const [{ weddingId }, query] = await Promise.all([params, searchParams]);
  const selection = { from: query.from || undefined, to: query.to || undefined,
    eventId: query.eventId || undefined, page: query.page || undefined };
  const filter = reportPageFilter.safeParse(selection);
  const report = await readExpenseReport(weddingId, session.user.id, filter.success ? filter.data : { page: 1 }).catch((error: unknown) => {
    if (error instanceof FinanceError && error.status === 404) notFound();
    throw error;
  });
  const base = "/weddings/" + weddingId;
  return <div className="account-app">
    <header className="account-header"><AccountBrand /></header>
    <main className="weddings-main budget-main expense-report">
      <Link className="account-text-link" href={base + "/budget"}>← Budget &amp; Expenses</Link>
      {filter.success ? <ExpenseReport base={base} report={report} filter={filter.data} /> : <>
        <div className="budget-heading"><h1>Expense Reports</h1></div>
        <ExpenseReportFilters path={base + "/budget/reports"} ceremonies={report.labels.ceremonies}
          filter={{
            from: typeof selection.from === "string" ? selection.from : undefined,
            to: typeof selection.to === "string" ? selection.to : undefined,
            eventId: typeof selection.eventId === "string" ? selection.eventId : undefined,
          }} error={filter.error.issues[0]?.message ?? "Check the report filters."} />
      </>}
    </main>
  </div>;
}
