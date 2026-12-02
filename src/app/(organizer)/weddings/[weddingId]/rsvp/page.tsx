import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { AccountBrand } from "@/components/account/account-brand";
import { RsvpAnalytics } from "@/components/guests/rsvp-analytics";
import { getSession } from "@/lib/auth/server";
import { rsvpStatus } from "@/modules/guests/invitation-schema";
import { readRsvpAnalytics } from "@/modules/guests/rsvp-analytics";
import "@/components/account/account.css";
import "@/components/guests/rsvp-analytics.css";

export const metadata = { title: "RSVP Analytics — Make My Marriage", robots: { index: false, follow: false } };
type Search = Record<string, string | string[] | undefined>;

export default async function RsvpPage({ params, searchParams }: {
  params: Promise<{ weddingId: string }>; searchParams: Promise<Search>;
}) {
  const session = await getSession(await headers());
  if (!session) redirect("/login");
  const [{ weddingId }, query] = await Promise.all([params, searchParams]);
  const text = (key: string) => typeof query[key] === "string" ? query[key] : undefined;
  const rawStatus = text("status");
  const parsedStatus = rsvpStatus.safeParse(rawStatus);
  const rawPage = Number(text("page"));
  const filter = {
    eventId: text("event")?.toLowerCase(),
    status: rawStatus === "pending" ? "pending" as const : parsedStatus.data,
    search: (text("q") ?? "").replace(/\p{Cc}/gu, "").trim().slice(0, 80),
    page: Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1,
  };
  const report = await readRsvpAnalytics(weddingId, session.user.id, filter);
  if (!report) notFound();
  const base = "/weddings/" + weddingId;
  return <div className="account-app">
    <header className="account-header"><AccountBrand /></header>
    <main className="weddings-main rsvp-analytics">
      <Link href={base} className="account-text-link">← Wedding dashboard</Link>
      <RsvpAnalytics base={base} report={report} filter={filter} />
    </main>
  </div>;
}
