import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { AccountBrand } from "@/components/account/account-brand";
import { AlbumManager } from "@/components/media/album-manager";
import { getSession } from "@/lib/auth/server";
import { readDirectory } from "@/modules/guests/directory";
import { listAlbums, readAlbum } from "@/modules/media/albums";
import { MediaError } from "@/modules/media/errors";
import { readEvents } from "@/modules/planning/events";
import { teamPanel } from "@/modules/weddings/team";
import "@/components/account/account.css";
import "@/components/media/media.css";

export const metadata = { title: "Private Photo Albums — Make My Marriage", robots: { index: false, follow: false },
  referrer: "no-referrer" as const };

export default async function AlbumsPage({ params, searchParams }: {
  params: Promise<{ weddingId: string }>;
  searchParams: Promise<{ album?: string; after?: string }>;
}) {
  const session = await getSession(await headers());
  if (!session) redirect("/login");
  const [{ weddingId }, query] = await Promise.all([params, searchParams]);
  const actor = session.user.id;
  const id = typeof query.album === "string" ? query.album : undefined;
  const list = await listAlbums(weddingId, actor).catch((error: unknown) => {
    if (error instanceof MediaError && error.status === 404) notFound();
    throw error;
  });
  const selected = id ? await readAlbum(weddingId, actor, id, typeof query.after === "string" ? query.after : undefined)
    .catch((error: unknown) => {
      if (error instanceof MediaError && error.status === 404) notFound();
      throw error;
    }) : undefined;
  let choices;
  if (list.canManage) {
    const [events, directory, team] = await Promise.all([readEvents(weddingId, actor), readDirectory(weddingId, actor), teamPanel(weddingId, actor)]);
    choices = {
      events: events.filter(event => event.id === selected?.album.eventId || event.status !== "cancelled").map(({ id, name }) => ({ id, name })),
      guests: directory.guests.map(({ id, fullName, eventIds }) => ({ id, fullName, eventIds })),
      uploaders: team.members.filter(person => person.role === "manager").map(({ id, name }) => ({ id, name })),
    };
  }
  const base = "/weddings/" + weddingId;
  return <div className="account-app"><header className="account-header"><AccountBrand /></header>
    <main className="weddings-main media-main">
      <Link className="account-text-link" href={base}>← Wedding dashboard</Link>
      <AlbumManager key={selected ? selected.album.id + ":" + selected.album.version : "albums"} base={base}
        albums={list.albums} selected={selected?.album} photos={selected?.photos} choices={choices} configured={list.storageConfigured} />
    </main></div>;
}
