"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { galleryApi, mediaMessage } from "@/components/media/gallery-client";
import { PhotoGrid } from "@/components/media/photo-grid";
import { albumFields, imageType, policyLabels, uploadBytes, type AlbumView, type AssetView } from "@/modules/media/schema";

type Choices = { events: { id: string; name: string }[]; guests: { id: string; fullName: string; eventIds: string[] }[];
  uploaders: { id: string; name: string }[] };
type PhotoPage = { rows: AssetView[]; next: string | null };

export function AlbumManager({ base, albums, selected, photos, choices, configured }: {
  base: string; albums: AlbumView[]; selected?: AlbumView; photos?: PhotoPage; choices?: Choices; configured: boolean;
}) {
  const router = useRouter();
  const api = "/api/v1" + base;
  const path = base + "/albums";
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [selectedEvent, setEvent] = useState(selected?.eventId ?? "");
  const [policy, setPolicy] = useState<AlbumView["accessPolicy"]>(selected?.accessPolicy ?? "organizersOnly");
  const [removing, setRemoving] = useState<AssetView>();
  const active = useRef(false);

  async function run(work: () => Promise<void>) {
    if (active.current) return;
    active.current = true;
    setBusy(true);
    setMessage("");
    setError("");
    try { await work(); } catch (error) { setError(mediaMessage(error)); }
    finally { active.current = false; setBusy(false); }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void run(async () => {
      const value = albumFields.parse({
        title: fields.get("title"), description: fields.get("description"), eventId: selectedEvent, accessPolicy: policy,
        guestIds: fields.getAll("guest"), uploaderIds: fields.getAll("uploader"), published: fields.get("published") === "on",
      });
      const album = await galleryApi<AlbumView>(api + "/albums" + (selected ? "/" + selected.id : ""), selected ? "PATCH" : "POST",
        { ...value, ...(selected ? { expectedVersion: selected.version } : {}) });
      if (!selected) router.push(path + "?album=" + album.id);
      else router.refresh();
      setMessage("Album saved.");
    });
  }

  function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    const form = event.currentTarget;
    const files = new FormData(form).getAll("photos").filter((item): item is File => item instanceof File && item.size > 0);
    void run(async () => {
      if (!files.length) throw new Error("Choose at least one photo.");
      if (files.length > 10) throw new Error("Choose up to 10 photos at a time.");
      if (files.some(file => !imageType.safeParse(file.type).success || file.size > uploadBytes))
        throw new Error("Choose JPEG, PNG, or WebP photos up to 4 MB each.");
      let complete = 0;
      const failures: string[] = [];
      for (const file of files) {
        try {
          const intent = await galleryApi<{ uploadIntentId: string; method: "PUT"; uploadUrl: string; requiredHeaders: Record<string, string> }>(
            api + "/photos/upload-intents", "POST",
            { albumId: selected.id, fileName: file.name, mimeType: file.type, sizeBytes: file.size }, crypto.randomUUID());
          const sent = await fetch(intent.uploadUrl, { method: intent.method, headers: intent.requiredHeaders, body: file, referrerPolicy: "no-referrer" });
          if (!sent.ok) throw new Error("Private storage rejected the upload.");
          await galleryApi(api + "/photos/complete", "POST", { uploadIntentId: intent.uploadIntentId });
          complete++;
        } catch (error) { failures.push(file.name + " · " + mediaMessage(error)); }
      }
      form.reset();
      router.refresh();
      if (complete) setMessage(complete + (complete === 1 ? " photo uploaded." : " photos uploaded."));
      if (failures.length) setError(failures.join("\n"));
    });
  }

  return <>
    <div className="media-heading"><div><h1>{selected?.title ?? "Private photo albums"}</h1>
      <p>{selected ? policyLabels[selected.accessPolicy] : "Manage ceremony albums and the people who can open them."}</p></div>
      {selected && <Link className="account-text-link" href={path}>← All albums</Link>}</div>
    {message && <p role="status">{message}</p>}
    {error && <p className="media-error" role="alert">{error}</p>}
    {selected ? <>
      <section className="wedding-setup-card media-section">
        <h2>Photos</h2>
        {!configured ? <p>Private storage needs to be configured before photos can be uploaded.</p> :
          <form method="post" onSubmit={upload} className="media-inline">
            <label>Choose photos<input name="photos" type="file" multiple accept={imageType.options.join(",")} required /></label>
            <button type="submit" className="account-button" disabled={busy}>{busy ? "Working…" : "Upload photos"}</button>
            <p>JPEG, PNG or WebP · up to 4 MB each</p>
          </form>}
        {removing && <div className="media-confirm" role="group" aria-label="Confirm photo removal">
          <p>Remove {removing.title} from the album?</p>
          <button type="button" className="account-button danger" disabled={busy} onClick={() => run(async () => {
            const result = await galleryApi<{ cleanupPending: boolean }>(api + "/photos/" + removing.id, "DELETE");
            if (!result.cleanupPending) setRemoving(undefined);
            setMessage(result.cleanupPending ? "Photo hidden. Confirm removal again to retry storage cleanup." : "Photo removed.");
            router.refresh();
          })}>Confirm removal</button>
          <button type="button" className="account-button subtle" disabled={busy} onClick={() => setRemoving(undefined)}>Cancel</button>
        </div>}
        <PhotoGrid photos={photos?.rows ?? []} access={id => api + "/photos/" + id + "/access"} onRemove={choices ? setRemoving : undefined} />
        {photos?.next && <Link className="account-text-link" href={path + "?album=" + selected.id + "&after=" + photos.next}>Older photos →</Link>}
      </section>
    </> : <div className="media-album-grid">
      {albums.map(album => <article className="wedding-setup-card media-album" key={album.id}>
        <h2><Link href={path + "?album=" + album.id}>{album.title}</Link></h2>
        <p>{album.published ? "Published privately" : "Draft"}</p>
        {album.description && <p>{album.description}</p>}
      </article>)}
      {!albums.length && <p>No albums yet.</p>}
    </div>}
    {choices && <section className="wedding-setup-card media-section">
      <h2>{selected ? "Album access & details" : "Create an album"}</h2>
      <form method="post" className="media-edit" onSubmit={save}>
        <label>Album title<input name="title" required maxLength={120} defaultValue={selected?.title} /></label>
        <label>Ceremony<select value={selectedEvent} disabled={Boolean(selected)} required onChange={event => setEvent(event.target.value)}>
          <option value="">Choose a ceremony</option>{choices.events.map(event => <option key={event.id} value={event.id}>{event.name}</option>)}
        </select></label>
        <label>Description<textarea name="description" rows={3} maxLength={1000} defaultValue={selected?.description} /></label>
        <label>Who can open this album?<select value={policy} onChange={event => setPolicy(event.target.value as typeof policy)}>
          {Object.entries(policyLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
        {policy === "explicitGrants" && <fieldset><legend>Invited guests</legend>
          {choices.guests.filter(guest => guest.eventIds.includes(selectedEvent)).map(guest => <label key={guest.id} className="media-check">
            <input type="checkbox" name="guest" value={guest.id} defaultChecked={selected?.guestIds.includes(guest.id)} />{guest.fullName}
          </label>)}
        </fieldset>}
        {choices.uploaders.length > 0 && <fieldset><legend>Organizers allowed to upload</legend>
          {choices.uploaders.map(person => <label key={person.id} className="media-check">
            <input type="checkbox" name="uploader" value={person.id} defaultChecked={selected?.uploaderIds.includes(person.id)} />{person.name}
          </label>)}
        </fieldset>}
        {policy !== "organizersOnly" && <label className="media-check">
          <input type="checkbox" name="published" defaultChecked={selected?.published} />Publish for this audience
        </label>}
        <button type="submit" className="account-button" disabled={busy}>{selected ? "Save album" : "Create album"}</button>
      </form>
    </section>}
  </>;
}
