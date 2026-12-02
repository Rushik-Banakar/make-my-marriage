import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { AccountBrand } from "@/components/account/account-brand";
import { BudgetWorkspace } from "@/components/finance/budget-workspace";
import { getSession } from "@/lib/auth/server";
import { FinanceError, readFinanceWorkspace } from "@/modules/finance/finance";
import { ledgerFilter } from "@/modules/finance/schema";
import "@/components/account/account.css";
import "@/components/finance/budget.css";

export const metadata = { title: "Budget & Expenses — Make My Marriage", robots: { index: false, follow: false } };
type Query = Record<string, string | string[] | undefined>;

export default async function BudgetPage({ params, searchParams }: {
  params: Promise<{ weddingId: string }>; searchParams: Promise<Query>;
}) {
  const session = await getSession(await headers());
  if (!session) redirect("/login");
  const [{ weddingId }, query] = await Promise.all([params, searchParams]);
  const value = (name: string) => typeof query[name] === "string" ? query[name] : undefined;
  const result = ledgerFilter.safeParse({ event: value("event") || undefined, payer: value("payer") || undefined,
    search: value("search"), page: value("page") });
  const filter = result.success ? result.data : { page: 1 };
  const edit = value("edit");
  const workspace = await readFinanceWorkspace(weddingId, session.user.id, filter, edit === "new" ? undefined : edit)
    .catch((error: unknown) => {
      if (error instanceof FinanceError && error.status === 404) notFound();
      throw error;
    });
  const base = "/weddings/" + weddingId;
  return <div className="account-app">
    <header className="account-header"><AccountBrand /></header>
    <main className="weddings-main budget-main">
      <Link className="account-text-link" href={base}>← Wedding dashboard</Link>
      <BudgetWorkspace base={base} workspace={workspace} filter={filter} showEditor={Boolean(edit)} />
    </main>
  </div>;
}
