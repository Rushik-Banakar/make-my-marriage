import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { AccountBrand } from "@/components/account/account-brand";
import { InvitationManager } from "@/components/guests/invitation-manager";
import { getSession } from "@/lib/auth/server";
import { getMyWedding } from "@/modules/weddings/service";
import { readDirectory } from "@/modules/guests/directory";
import { listGuestInvitations } from "@/modules/guests/invitations";
import { readEvents } from "@/modules/planning/events";
import "@/components/account/account.css";
import "@/components/guests/invitations.css";

export const metadata = { title: "Guest Invitations — Make My Marriage", robots: { index: false, follow: false } };

export default async function InvitationsPage({ params }: { params: Promise<{ weddingId: string }> }) {
  const session = await getSession(await headers());
  if (!session) redirect("/login");
  const { weddingId } = await params;
  const actor = session.user.id;
  const wedding = await getMyWedding(weddingId, actor);
  if (wedding?.myRole !== "admin") notFound();
  const [directory, events, invitations] = await Promise.all([
    readDirectory(wedding.id, actor), readEvents(wedding.id, actor), listGuestInvitations(wedding.id, actor),
  ]);
  const base = "/weddings/" + wedding.id;
  return <div className="account-app"><header className="account-header"><AccountBrand /></header>
    <main className="weddings-main invitation-main">
      <Link className="account-text-link" href={base}>← Wedding dashboard</Link>
      <div className="invitation-heading"><div><h1>Guest Invitations</h1>
        <p>Create private links for individual guests or households.</p></div>
        <Link className="account-text-link" href={base + "/guests"}>Guest &amp; Family Directory →</Link>
      </div>
      <InvitationManager base={base} timezone={wedding.timezone}
        groups={directory.groups.map(({ id, name }) => ({ id, name }))}
        guests={directory.guests.map(({ id, fullName, groupId, eventIds }) => ({ id, fullName, groupId, eventIds }))}
        events={events.filter(event => event.status === "scheduled" || event.status === "completed").map(({ id, name }) => ({ id, name }))}
        invitations={invitations} />
    </main></div>;
}
