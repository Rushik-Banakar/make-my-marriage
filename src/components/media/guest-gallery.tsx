"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { GalleryRequestError, galleryApi, mediaMessage } from "@/components/media/gallery-client";
import { PhotoGrid } from "@/components/media/photo-grid";
import type { GuestInvitationView } from "@/modules/guests/invitation-schema";
import type { AssetView } from "@/modules/media/schema";

const api = "/api/v1/guest-gallery";
type Album = { id: string; title: string; description: string };
type Gallery = { albums: Album[]; invitationId: string };
type Enrollment = Pick<GuestInvitationView, "invitationId" | "weddingTitle" | "recipients">;
type State = { token: string; invite?: Enrollment; gallery?: Gallery; error?: string };

export function GuestGallery() {
  const [state, setState] = useState<State>();
  useEffect(() => {
    let generation = 0;
    async function load() {
      const revision = ++generation;
      const token = window.location.hash.slice(1);
      const [verified, invite] = await Promise.allSettled([
        galleryApi<Gallery>(api + "/albums"),
        /^[a-f0-9]{64}$/.test(token) ? galleryApi<Enrollment>("/api/v1/invites/preview", "POST", { token }) : Promise.resolve(undefined),
      ]);
      if (generation !== revision) return;
      const audience = invite.status === "fulfilled" ? invite.value : undefined;
      const gallery = verified.status === "fulfilled" && (!token || audience?.invitationId === verified.value.invitationId) ? verified.value : undefined;
      const error = verified.status === "rejected" && (!(verified.reason instanceof GalleryRequestError) || verified.reason.status !== 401)
        ? mediaMessage(verified.reason) : undefined;
      setState({ token, invite: audience, gallery, error });
    }
    void load();
    window.addEventListener("hashchange", load);
    return () => { generation++; window.removeEventListener("hashchange", load); };
  }, []);
  if (!state) return <p role="status">Opening the gallery…</p>;
  return <GalleryFlow key={state.token} initial={state} />;
}

function GalleryFlow({ initial }: { initial: State }) {
  const [gallery, setGallery] = useState(initial.gallery);
  const [guestId, setGuest] = useState(initial.invite?.recipients[0]?.guestId ?? "");
  const [challenge, setChallenge] = useState<string>();
  const [message, setMessage] = useState("");
  const [error, setError] = useState(initial.error ?? "");
  const [busy, setBusy] = useState(false);
  const [album, setAlbum] = useState<Album>();
  const [photos, setPhotos] = useState<{ rows: AssetView[]; next: string | null }>();
  const lock = useRef(false);

  async function run(work: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try { await work(); } catch (error) {
      if (error instanceof GalleryRequestError && error.status === 401) {
        setGallery(undefined); setAlbum(undefined); setPhotos(undefined); setChallenge(undefined);
      }
      setError(mediaMessage(error));
    } finally { lock.current = false; setBusy(false); }
  }

  async function sendCode() {
    const result = await galleryApi<{ challengeId: string; message: string }>(api + "/challenges", "POST",
      { invitationToken: initial.token, guestId });
    setChallenge(result.challengeId);
    setMessage(result.message);
  }

  function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const otp = new FormData(event.currentTarget).get("otp");
    void run(async () => {
      await galleryApi(api + "/challenges/verify", "POST", { challengeId: challenge, otp });
      setGallery(await galleryApi<Gallery>(api + "/albums"));
      setChallenge(undefined);
    });
  }

  function openAlbum(nextAlbum: Album, after?: string) {
    void run(async () => {
      const page = await galleryApi<{ rows: AssetView[]; next: string | null }>(
        api + "/albums/" + nextAlbum.id + "/assets" + (after ? "?after=" + after : ""));
      setAlbum(nextAlbum);
      setPhotos(previous => ({ ...page, rows: after ? [...(previous?.rows ?? []), ...page.rows] : page.rows }));
    });
  }

  return <>
    <header className="media-guest-hero"><h1>{initial.invite?.weddingTitle ?? "Wedding photo gallery"}</h1>
      <p>{gallery ? "Private photo albums" : "Verify your invitation to open private photos."}</p></header>
    {error && <p role="alert" className="media-error">{error}</p>}
    {message && <p role="status">{message}</p>}
    {gallery ? <>
      <div className="media-inline media-guest-actions">
        {album && <button type="button" className="account-button subtle" disabled={busy}
          onClick={() => { setAlbum(undefined); setPhotos(undefined); }}>← All albums</button>}
        <button type="button" className="account-button subtle" disabled={busy} onClick={() => run(async () => {
          await galleryApi(api + "/logout", "POST");
          setGallery(undefined); setAlbum(undefined); setPhotos(undefined); setChallenge(undefined);
        })}>Lock gallery</button>
      </div>
      {album ? <section className="wedding-setup-card media-section">
        <h2>{album.title}</h2>{album.description && <p>{album.description}</p>}
        <PhotoGrid photos={photos?.rows ?? []} access={id => api + "/photos/" + id + "/access"} />
        {photos?.next && <button className="account-button subtle" type="button" disabled={busy}
          onClick={() => openAlbum(album, photos.next!)}>Load more photos</button>}
      </section> : <div className="media-album-grid">
        {gallery.albums.map(item => <article className="wedding-setup-card media-album" key={item.id}>
          <h2>{item.title}</h2>{item.description && <p>{item.description}</p>}
          <button className="account-button" type="button" disabled={busy} onClick={() => openAlbum(item)}>Open album</button>
        </article>)}
        {!gallery.albums.length && <p>No published albums are available for this invitation.</p>}
      </div>}
    </> : initial.invite && initial.token ? <section className="wedding-setup-card media-section media-verification">
      <h2>Email verification</h2>
      {!challenge ? <form method="post" onSubmit={event => { event.preventDefault(); void run(sendCode); }} className="media-edit">
        <label>Guest<select required disabled={busy} value={guestId} onChange={event => setGuest(event.target.value)}>
          {initial.invite.recipients.map(guest => <option key={guest.guestId} value={guest.guestId}>{guest.displayName}</option>)}
        </select></label>
        <p>The code goes to the email address saved by your hosts for this guest.</p>
        <button className="account-button" type="submit" disabled={busy || !guestId}>{busy ? "Working…" : "Send email code"}</button>
      </form> : <form method="post" onSubmit={verify} className="media-edit">
        <label>Six-digit code<input key={challenge} name="otp" inputMode="numeric" autoComplete="one-time-code"
          required pattern="[0-9]{6}" maxLength={6} /></label>
        <div className="media-inline">
          <button className="account-button" type="submit" disabled={busy}>{busy ? "Working…" : "Unlock gallery"}</button>
          <button className="account-button subtle" type="button" disabled={busy} onClick={() => run(sendCode)}>Resend code</button>
          <button className="account-button subtle" type="button" disabled={busy} onClick={() => setChallenge(undefined)}>Change guest</button>
        </div>
      </form>}
    </section> : <section className="wedding-setup-card media-section">
      <h2>Open your wedding invitation</h2>
      <p>Use the private invitation shared by your hosts to open the gallery.</p>
    </section>}
  </>;
}
