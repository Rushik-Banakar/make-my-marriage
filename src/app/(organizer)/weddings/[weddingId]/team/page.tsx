import Link from "next/link";
import { headers } from "next/headers";
import { redirect, notFound } from "next/navigation";
import { getSession } from "@/lib/auth/server";
import { getMyWedding } from "@/modules/weddings/service";
import { teamPanel } from "@/modules/weddings/team";
import { readEvents } from "@/modules/planning/events";
import { AccountBrand } from "@/components/account/account-brand";
import { TeamManager } from "@/components/weddings/team-manager";
import "@/components/account/account.css";
import "@/components/weddings/team.css";

export const metadata = { title: "Team & Permissions — Make My Marriage", robots: { index: false, follow: false } };
export default async function TeamPage({ params }: { params: Promise<{ weddingId: string }> }) {
  const session = await getSession(await headers());
  if (!session) redirect("/login");
  const { weddingId } = await params;
  const wedding = await getMyWedding(weddingId, session.user.id);
  if (wedding?.myRole !== "admin") notFound();
  const [panel, events] = await Promise.all([teamPanel(weddingId, session.user.id), readEvents(weddingId, session.user.id)]);
  return <div className="account-app"><header className="account-header"><AccountBrand /></header>
    <main className="weddings-main team-main"><Link className="account-text-link" href={"/weddings/" + weddingId}>← Wedding workspace</Link>
      <TeamManager weddingId={weddingId} timezone={wedding.timezone} panel={panel} events={events.map(e => ({ id: e.id, name: e.name }))} />
    </main></div>;
}
