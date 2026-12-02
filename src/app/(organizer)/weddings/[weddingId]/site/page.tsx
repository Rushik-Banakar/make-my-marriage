import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { AccountBrand } from "@/components/account/account-brand";
import { SiteEditor } from "@/components/wedding-site/site-editor";
import { getSession } from "@/lib/auth/server";
import { readSiteEditor, SiteError } from "@/modules/wedding-site/site";
import "@/components/account/account.css";
import "@/components/wedding-site/site.css";

export const metadata = { title: "Wedding Website Editor — Make My Marriage", robots: { index: false, follow: false },
  referrer: "no-referrer" as const };

export default async function WeddingWebsiteEditor({ params }: { params: Promise<{ weddingId: string }> }) {
  const session = await getSession(await headers());
  if (!session) redirect("/login");
  const { weddingId } = await params;
  const editor = await readSiteEditor(weddingId, session.user.id).catch((error: unknown) => {
    if (error instanceof SiteError && error.status === 404) notFound();
    throw error;
  });
  const base = "/weddings/" + weddingId;
  return <div className="account-app">
    <header className="account-header"><AccountBrand /></header>
    <main className="weddings-main site-editor">
      <Link className="account-text-link" href={base}>← Wedding dashboard</Link>
      <SiteEditor base={base} initial={editor} />
    </main>
  </div>;
}
