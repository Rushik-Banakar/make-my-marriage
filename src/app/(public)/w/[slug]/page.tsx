import { notFound } from "next/navigation";
import { connection } from "next/server";
import { WeddingSiteView } from "@/components/wedding-site/site-view";
import { readPublishedSite } from "@/modules/wedding-site/site";
import "@/components/wedding-site/site.css";

export const metadata = {
  title: "Wedding Website — Make My Marriage",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};

export default async function PublishedWeddingPage({ params }: { params: Promise<{ slug: string }> }) {
  await connection();
  const site = await readPublishedSite((await params).slug);
  if (!site) notFound();
  return <main className="public-site-page"><WeddingSiteView content={site} /></main>;
}
