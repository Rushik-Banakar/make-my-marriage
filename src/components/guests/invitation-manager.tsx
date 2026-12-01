"use client";

import { useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { invitationKinds } from "@/modules/guests/invitation-schema";
import type { listGuestInvitations } from "@/modules/guests/invitations";

const subscribe = () => () => {};
const expirationAfterDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
type Choice = { id: string; name: string };
type GuestChoice = { id: string; fullName: string; groupId: string | null; eventIds: string[] };
type Props = {
  base: string; timezone: string; groups: Choice[]; guests: GuestChoice[]; events: Choice[];
  invitations: Awaited<ReturnType<typeof listGuestInvitations>>;
};
async function post(path: string, payload?: string, key?: string) {
  const response = await fetch("/api/v1" + path, {
    method: "POST", headers: { "Content-Type": "application/json", ...(key ? { "Idempotency-Key": key } : {}) },
    body: payload,
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error?.message ?? "The invitation could not be saved.");
  return result.data as { shareUrl?: string; invitationId: string };
}

export function InvitationManager({ base, timezone, groups, guests, events, invitations }: Props) {
  const router = useRouter();
  const ready = useSyncExternalStore(subscribe, () => true, () => false);
  const [building, setBuilding] = useState(false);
  const [audience, setAudience] = useState("");
  const [selectedGuests, setSelectedGuests] = useState<string[]>([]);
  const [selectedEvents, setSelectedEvents] = useState<string[]>([]);
  const [share, setShare] = useState<{ url: string; invitationId: string }>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const attempt = useRef<{ signature: string; payload: string; key: string } | null>(null);
  const endpoint = base + "/invitations";
  const [kind, audienceId] = audience.split(":");
  const family = kind === "family";
  const candidates = guests.filter(guest => family ? guest.groupId === audienceId : guest.id === audienceId);
  const recipients = candidates.filter(guest => selectedGuests.includes(guest.id));
  const eligibleEvents = events.filter(event => recipients.some(guest => guest.eventIds.includes(event.id)));
  const scope = eligibleEvents.filter(event => selectedEvents.includes(event.id));
  const canGenerate = scope.length > 0 && recipients.length <= 50 &&
    recipients.every(guest => scope.some(event => guest.eventIds.includes(event.id)));
  const date = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: timezone });

  function choose(value: string) {
    const [type, id] = value.split(":");
    setAudience(value); setSelectedEvents([]);
    setSelectedGuests(guests.filter(guest => type === "family" ? guest.groupId === id : guest.id === id)
      .filter(guest => events.some(event => guest.eventIds.includes(event.id))).map(guest => guest.id));
  }
  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canGenerate || !ready || busy) return;
    const form = new FormData(event.currentTarget);
    const fields = {
      kind: scope.length === 1 ? "singleEvent" : family ? "family" : "individual",
      guestGroupId: family ? audienceId : undefined, recipientGuestIds: recipients.map(guest => guest.id),
      scopeEventIds: scope.map(event => event.id), headline: form.get("headline"), message: form.get("message"),
    };
    const days = Number(form.get("expiresIn"));
    const signature = JSON.stringify([fields, days]);
    if (attempt.current?.signature !== signature) {
      const expiresAt = expirationAfterDays(days);
      attempt.current = { signature, payload: JSON.stringify({ ...fields, expiresAt }), key: crypto.randomUUID() };
    }
    const { payload, key } = attempt.current;
    setBusy(true); setError(""); setStatus("");
    try {
      const result = await post(endpoint, payload, key);
      if (result.shareUrl) {
        setShare({ url: result.shareUrl, invitationId: result.invitationId });
        setStatus("Invitation created.");
      } else setStatus("This invitation was already created. If you lost its link, revoke it and create a replacement.");
      setBuilding(false); attempt.current = null; router.refresh();
    } catch (error) { setError(error instanceof Error ? error.message : "Could not create the invitation."); }
    finally { setBusy(false); }
  }
  async function revoke(id: string) {
    if (busy || !window.confirm("Revoke this invitation? Its link will stop opening the itinerary.")) return;
    setBusy(true); setError(""); setStatus("");
    try {
      await post(endpoint + "/" + id + "/revoke");
      if (share?.invitationId === id) setShare(undefined);
      setStatus("Invitation revoked."); router.refresh();
    } catch (error) { setError(error instanceof Error ? error.message : "Could not revoke the invitation."); }
    finally { setBusy(false); }
  }
  async function copy(url: string) {
    try { await navigator.clipboard.writeText(url); setStatus("Link copied."); }
    catch { setStatus("Select and copy the link from the field."); }
  }
  return <>
    <div className="invitation-actions">
      <button type="button" className="account-button" disabled={!ready || busy} onClick={() => {
        if (!building) { choose(""); attempt.current = null; }
        setBuilding(!building); setError("");
      }}>{building ? "Close builder" : "Create invitation"}</button>
    </div>
    {status && <p className="invitation-feedback" role="status">{status}</p>}
    {error && <p className="account-error invitation-feedback" role="alert">{error}</p>}
    {share && <section className="wedding-setup-card invitation-share" aria-labelledby="share-heading">
      <h2 id="share-heading">Share the private link</h2><p>Copy this link before leaving the page. Anyone with it can view the selected recipients’ itinerary.</p>
      <label>Invitation link<input value={share.url} readOnly onFocus={event => event.target.select()} /></label>
      <div className="invitation-actions">
        <button type="button" className="account-button" onClick={() => void copy(share.url)}>Copy link</button>
        <a className="account-button subtle" href={"https://wa.me/?text=" + encodeURIComponent(share.url)} target="_blank" rel="noreferrer">Share via WhatsApp</a>
      </div>
    </section>}
    {building && <div className="invitation-builder">
      <form className="credentials-form wedding-setup-card invite-form" method="post" onSubmit={generate}>
        <h2>Invitation builder</h2>
        <fieldset disabled={!ready || busy}>
          <label>Recipients<select value={audience} onChange={event => choose(event.target.value)} required>
            <option value="">Choose a guest or family</option>
            <optgroup label="Families">{groups.map(group => <option key={group.id} value={"family:" + group.id}>{group.name}</option>)}</optgroup>
            <optgroup label="Individual guests">{guests.map(guest => <option key={guest.id} value={"individual:" + guest.id}>{guest.fullName}</option>)}</optgroup>
          </select></label>
          {family && <fieldset className="invite-options"><legend>Family members</legend>
            {candidates.map(guest => <label key={guest.id}><input type="checkbox" checked={selectedGuests.includes(guest.id)}
              onChange={event => setSelectedGuests(event.target.checked ? [...selectedGuests, guest.id] :
                selectedGuests.filter(id => id !== guest.id))} />{guest.fullName}</label>)}
            {!candidates.length && <p>This family has no guest records yet.</p>}
          </fieldset>}
          <fieldset className="invite-options"><legend>Ceremonies</legend>
            {eligibleEvents.map(event => <label key={event.id}><input type="checkbox" checked={selectedEvents.includes(event.id)}
              onChange={input => setSelectedEvents(input.target.checked ? [...selectedEvents, event.id] :
                selectedEvents.filter(id => id !== event.id))} />{event.name}</label>)}
            {audience && !eligibleEvents.length && <p>Add ceremony eligibility in the directory first.</p>}
          </fieldset>
          <label>Headline <input name="headline" maxLength={120} /></label>
          <label>Personal message <textarea name="message" rows={4} maxLength={2000} /></label>
          <label>Link expires in<select name="expiresIn" defaultValue="30">
            <option value="7">7 days</option><option value="30">30 days</option><option value="90">90 days</option>
          </select></label>
          <button type="submit" className="account-button" disabled={!canGenerate}>{busy ? "Creating…" : "Generate link"}</button>
          {scope.length > 0 && !canGenerate && <p>Each recipient needs at least one selected ceremony. A link can include up to 50 guests.</p>}
        </fieldset>
      </form>
      <aside className="wedding-setup-card invite-preview">
        <h2>Itinerary preview</h2>
        {recipients.length ? <ul>{recipients.map(guest => <li key={guest.id}><strong>{guest.fullName}</strong>
          <p>{scope.filter(event => guest.eventIds.includes(event.id)).map(event => event.name).join(", ") || "No selected ceremonies"}</p>
        </li>)}</ul> : <p>Choose recipients and ceremonies to review what each guest can see.</p>}
      </aside>
    </div>}
    <section className="wedding-setup-card invite-list"><h2>Generated invitations</h2>
      {invitations.length === 0 ? <p>No invitations yet.</p> : <ul>{invitations.map(invitation => <li key={invitation.id}>
        <div><strong>{invitation.recipientLabel}</strong><p>{invitationKinds[invitation.kind]} · {invitation.recipientCount} {invitation.recipientCount === 1 ? "guest" : "guests"}</p>
          <p>{invitation.scopeEventIds.map(id => events.find(event => event.id === id)?.name).filter(Boolean).join(", ")}</p></div>
        <div><strong className="invite-status">{invitation.status}</strong><p>Expires {date.format(new Date(invitation.expiresAt))}</p>
          {invitation.status === "active" && <button type="button" className="account-button subtle" disabled={!ready || busy}
            onClick={() => void revoke(invitation.id)}>Revoke link</button>}</div>
      </li>)}</ul>}
    </section>
  </>;
}
