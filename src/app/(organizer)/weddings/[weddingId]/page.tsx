import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth/server";
import { getWeddingDashboard } from "@/modules/weddings/dashboard";
import { AccountBrand } from "@/components/account/account-brand";
import { SignOutButton } from "@/components/account/auth-controls";
import { WeddingLifecycleControl } from "@/components/weddings/wedding-lifecycle-control";
import { DashboardOverview } from "@/components/weddings/dashboard-overview";
import { publicSitePath } from "@/modules/wedding-site/schema";
import "@/components/account/account.css";
import "@/components/weddings/dashboard.css";

export const metadata: Metadata = { title: "Wedding Dashboard — Make My Marriage", robots: { index: false, follow: false } };

export default async function WeddingPage({ params }: { params: Promise<{ weddingId: string }> }) {
  const session = await getSession(await headers());
  if (!session) redirect("/login");
  const { weddingId } = await params;
  const dashboard = await getWeddingDashboard(weddingId, session.user.id);
  if (!dashboard) notFound();
  const { wedding } = dashboard;
  return <div className="account-app">
    <header className="account-header"><AccountBrand /><SignOutButton /></header>
    <main className="weddings-main dashboard-main">
      <Link className="account-text-link" href="/weddings">← My Weddings</Link>
      <DashboardOverview dashboard={dashboard} />
      <section className="wedding-setup-card" aria-labelledby="workspace-title">
        <h2 id="workspace-title">Wedding details</h2>
        <dl className="wedding-details">
          {wedding.title && <div><dt>Couple</dt><dd>{wedding.brideName} &amp; {wedding.groomName}</dd></div>}
          <div><dt>Status</dt><dd>{wedding.status}</dd></div>
          {wedding.location && <div><dt>City or location</dt><dd>{wedding.location}</dd></div>}
          {wedding.description && <div><dt>Description</dt><dd style={{ whiteSpace: "pre-wrap" }}>{wedding.description}</dd></div>}
          <div><dt>Your role</dt><dd>{wedding.myRole === "admin" ? `Co-owner · ${wedding.ownerSeat}` : "Organizer"}</dd></div>
          <div><dt>Wedding website address</dt><dd>{wedding.slug}</dd></div>
          {dashboard.planning && <div><dt>Website visibility</dt><dd>{dashboard.planning.website.liveSlug
            ? <a className="account-text-link" href={publicSitePath(dashboard.planning.website.liveSlug)}>Published</a>
            : "Private draft"}</dd></div>}
        </dl>
      </section>
      {wedding.myRole === "admin" && <WeddingLifecycleControl id={wedding.id} slug={wedding.slug} />}
    </main>
  </div>;
}
