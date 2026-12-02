"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { WeddingSiteView } from "@/components/wedding-site/site-view";
import { publicSitePath, saveSiteInput, siteDraftSchema, type SiteDraft } from "@/modules/wedding-site/schema";
import type { readSiteEditor } from "@/modules/wedding-site/site";

type Editor = Awaited<ReturnType<typeof readSiteEditor>>;
type Publication = Pick<Editor, "version" | "isPublished" | "liveSlug" | "publishedAt">;

export function SiteEditor({ initial, base }: { initial: Editor; base: string }) {
  const [saved, setSaved] = useState(initial.draft);
  const [draft, setDraft] = useState(() => ({
    ...initial.draft,
    publicEventIds: initial.draft.publicEventIds.filter(id => initial.ceremonies.some(ceremony => ceremony.id === id)),
  }));
  const [publication, setPublication] = useState<Publication>({
    version: initial.version, isPublished: initial.isPublished, liveSlug: initial.liveSlug, publishedAt: initial.publishedAt,
  });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const api = "/api/v1" + base + "/site";
  const dirty = JSON.stringify(saved) !== JSON.stringify(draft);
  const livePath = publication.liveSlug ? publicSitePath(publication.liveSlug) : null;

  function setField<K extends keyof SiteDraft>(key: K, value: SiteDraft[K]) {
    setDraft(previous => ({ ...previous, [key]: value }));
    setError("");
    setMessage("");
  }

  async function request<T>(path: string, method: "PUT" | "POST", body: unknown) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(path, {
        method, cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const result = await response.json();
      if (response.ok) return result.data as T;
      setError(result.error?.message ?? "Could not save this change. Try again.");
    } catch {
      setError("Could not confirm the change. Reload the editor before trying again.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = saveSiteInput.safeParse({ ...draft, expectedVersion: publication.version });
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    const result = await request<Publication & { draft: SiteDraft }>(api, "PUT", parsed.data);
    if (!result) return;
    const { draft: updated, ...status } = result;
    setDraft(updated);
    setSaved(updated);
    setPublication(status);
    setMessage("Draft saved.");
  }

  async function changePublication(action: "publish" | "unpublish") {
    if (action === "publish" && dirty) return;
    const result = await request<Publication>(api + "/publish", "POST", { action, expectedVersion: publication.version });
    if (!result) return;
    setPublication(result);
    setMessage(action === "publish" ? "Website published." : "Website unpublished.");
  }

  async function copyAddress() {
    if (!livePath) return;
    try {
      await navigator.clipboard.writeText(new URL(livePath, window.location.origin).href);
      setMessage("Live address copied.");
    } catch {
      setMessage("Open the live site to copy its address from the browser.");
    }
  }

  const cover = siteDraftSchema.shape.coverUrl.safeParse(draft.coverUrl);
  const { publicEventIds, ...content } = draft;
  const ceremonies = initial.ceremonies.filter(ceremony => publicEventIds.includes(ceremony.id));
  const noLongerPublic = saved.publicEventIds.some(id => !initial.ceremonies.some(ceremony => ceremony.id === id));
  const date = new Intl.DateTimeFormat("en-IN", { timeZone: initial.timezone, dateStyle: "medium" });

  return <>
    <div className="site-editor-heading">
      <div><h1>Wedding Website</h1><p>Edit and preview the page your guests will see.</p></div>
      <p className="site-editor-status" data-published={publication.isPublished}>{publication.isPublished ? "Published" : "Private draft"}</p>
    </div>
    <div className="wedding-setup-card site-editor-toolbar">
      <div className="site-editor-actions">
        <button className="account-button subtle" type="submit" form="wedding-site-draft" disabled={busy || !dirty}>Save draft</button>
        <button className="account-button" type="button" disabled={busy || dirty} onClick={() => changePublication("publish")}>
          {publication.isPublished ? "Publish changes" : "Publish website"}
        </button>
        {publication.isPublished && <button className="account-button subtle" type="button" disabled={busy}
          onClick={() => changePublication("unpublish")}>Unpublish</button>}
      </div>
      {livePath && <div className="site-editor-actions">
        <a className="account-text-link" href={livePath} target="_blank" rel="noreferrer">Open live site ↗</a>
        <button className="account-button subtle" type="button" onClick={copyAddress}>Copy live address</button>
      </div>}
      {dirty && <p>Save your draft before publishing.</p>}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </div>
    <div className="site-editor-layout">
      <form id="wedding-site-draft" method="post" className="wedding-setup-card site-editor-form" onSubmit={save}>
        <fieldset disabled={busy}>
          <legend>Website content</legend>
          <label>Website address
            <span className="site-editor-address"><span aria-hidden="true">/w/</span><input name="slug" value={draft.slug}
              minLength={3} maxLength={60} required spellCheck={false} autoCapitalize="none"
              onChange={event => setField("slug", event.target.value)} /></span>
          </label>
          {publication.liveSlug && draft.slug.trim().toLowerCase() !== publication.liveSlug &&
            <p className="site-field-hint">Publishing this address will replace the current live link.</p>}
          <label>Headline<input required maxLength={160} value={draft.headline} onChange={event => setField("headline", event.target.value)} /></label>
          <label>Tagline<input maxLength={180} value={draft.tagline} onChange={event => setField("tagline", event.target.value)} /></label>
          <label>Welcome message<textarea rows={4} maxLength={2000} value={draft.welcome} onChange={event => setField("welcome", event.target.value)} /></label>
          <label>Cover image URL<input type="url" placeholder="https://…" maxLength={1000}
            value={draft.coverUrl} onChange={event => setField("coverUrl", event.target.value)} /></label>
          <p className="site-field-hint">Use a direct public HTTPS image link without query parameters.</p>
          <label>Cover image description<input maxLength={160} value={draft.coverAlt} onChange={event => setField("coverAlt", event.target.value)} /></label>
        </fieldset>
        <fieldset disabled={busy} className="site-editor-ceremony">
          <legend>Public ceremonies</legend>
          <p>Only ceremonies marked Public can be added to this page.</p>
          {noLongerPublic && <p role="status">Some saved selections are no longer public. Save the updated selection before publishing.</p>}
          {initial.ceremonies.length ? initial.ceremonies.map(ceremony => <label key={ceremony.id}>
            <input type="checkbox" checked={publicEventIds.includes(ceremony.id)} onChange={event => setField("publicEventIds",
              event.target.checked ? [...publicEventIds, ceremony.id] : publicEventIds.filter(id => id !== ceremony.id))} />
            <span>{ceremony.name}<small>{date.format(new Date(ceremony.startAt))}</small></span>
          </label>) : <p>No public ceremonies yet.</p>}
          <Link className="account-text-link" href={base + "/events"}>Manage ceremonies →</Link>
        </fieldset>
        <fieldset disabled={busy}>
          <legend>Destination &amp; travel</legend>
          <label>Public location<input maxLength={200} value={draft.location} onChange={event => setField("location", event.target.value)} /></label>
          <label>Travel notes<textarea rows={3} maxLength={1500} value={draft.travel} onChange={event => setField("travel", event.target.value)} /></label>
        </fieldset>
      </form>
      <section className="site-editor-preview" aria-labelledby="site-editor-preview">
        <h2 id="site-editor-preview">Draft preview</h2>
        <WeddingSiteView preview content={{ ...content, coverUrl: cover.success ? cover.data : "",
          headline: draft.headline.trim() || "Your wedding", ceremonies, startAt: initial.startAt, timezone: initial.timezone }} />
      </section>
    </div>
  </>;
}
