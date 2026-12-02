"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { rsvpLabels, rsvpPairKey, rsvpStatus, type GuestInvitationView, type RsvpResult,
  type RsvpStatus } from "@/modules/guests/invitation-schema";

type LoadedInvitation = { token: string; view: GuestInvitationView };

export function GuestInvitation() {
  const [result, setResult] = useState<LoadedInvitation | "unavailable" | "offline">();
  const [revision, setRevision] = useState(0);
  const reload = () => { setResult(undefined); setRevision(value => value + 1); };
  useEffect(() => {
    let pending: AbortController | undefined;
    async function request(token: string, signal: AbortSignal): Promise<LoadedInvitation | "unavailable" | "offline"> {
      if (!/^[a-f0-9]{64}$/.test(token)) return "unavailable";
      const response = await fetch("/api/v1/invites/preview", { method: "POST", signal,
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }), cache: "no-store" });
      if (!response.ok) return response.status === 404 ? "unavailable" : "offline";
      const { data } = await response.json();
      return Array.isArray(data?.responses) ? { token, view: data } : "offline";
    }
    function load() {
      pending?.abort();
      const controller = new AbortController();
      pending = controller;
      void request(window.location.hash.slice(1), controller.signal).then(value => {
        if (!controller.signal.aborted) setResult(value);
      }, () => { if (!controller.signal.aborted) setResult("offline"); });
    }
    const changeInvitation = () => { setResult(undefined); load(); };
    load();
    window.addEventListener("hashchange", changeInvitation);
    return () => { pending?.abort(); window.removeEventListener("hashchange", changeInvitation); };
  }, [revision]);
  if (!result) return <p role="status">Opening your invitation…</p>;
  if (typeof result === "string") return <section className="wedding-setup-card">
    <h1>{result === "unavailable" ? "Invitation unavailable" : "Could not open the invitation"}</h1>
    <p>{result === "unavailable" ? "Ask the wedding hosts for a current link." : "Try opening the invitation again."}</p>
    {result === "offline" && <button type="button" className="account-button" onClick={reload}>Try again</button>}
  </section>;
  return <InvitationRsvp key={result.token} invitation={result} reload={reload} />;
}

function InvitationRsvp({ invitation: { token, view: result }, reload }: {
  invitation: LoadedInvitation; reload: () => void;
}) {
  const [saved, setSaved] = useState(result.responses);
  const [choices, setChoices] = useState<Partial<Record<string, RsvpStatus>>>({});
  const [confirmation, setConfirmation] = useState(() => {
    const openEvents = new Set(result.events.filter(event => event.rsvpOpen).map(event => event.eventId));
    return result.responses.some(response => response.version > 0) &&
      !result.responses.some(response => openEvents.has(response.eventId) && response.version === 0);
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<{ message: string; refresh: boolean }>();
  const transition = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (transition.current) heading.current?.focus();
  }, [confirmation]);
  const changeMode = (showConfirmation: boolean) => {
    transition.current = true;
    setConfirmation(showConfirmation);
  };

  const format = new Intl.DateTimeFormat("en-IN", { dateStyle: "full", timeStyle: "short", timeZone: result.timezone });
  const deadline = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: result.timezone });
  const responseByPair = new Map(saved.map(response => [rsvpPairKey(response), response]));
  const openEvents = new Set(result.events.filter(event => event.rsvpOpen).map(event => event.eventId));
  const counts = { pending: 0, attending: 0, declined: 0, undecided: 0 };
  let closedUnanswered = 0;
  for (const response of saved) {
    const status = choices[rsvpPairKey(response)] ?? response.status;
    if (status === "pending" && !openEvents.has(response.eventId)) closedUnanswered++;
    else counts[status]++;
  }
  const total = saved.length - closedUnanswered;
  const answered = total - counts.pending;
  const canEdit = openEvents.size > 0;
  const changes = saved.flatMap(response => {
    const status = choices[rsvpPairKey(response)];
    return status && status !== response.status
      ? [{ guestId: response.guestId, eventId: response.eventId, status, expectedVersion: response.version }]
      : [];
  });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!changes.length || submitting || error?.refresh) return;
    setSubmitting(true);
    setError(undefined);
    try {
      const response = await fetch("/api/v1/invites/rsvp", {
        method: "PUT", cache: "no-store", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, responses: changes }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setError({ message: payload.error?.message ?? "Could not save your RSVP. Try again.",
          refresh: [403, 404, 409].includes(response.status) });
        return;
      }
      const updates = new Map<string, RsvpResult>((payload.data.results as RsvpResult[]).map(row => [rsvpPairKey(row), row]));
      setSaved(previous => previous.map(row => updates.get(rsvpPairKey(row)) ?? row));
      setChoices({});
      changeMode(true);
    } catch {
      setError({ message: "Could not confirm your RSVP. Check your connection and try again.", refresh: false });
    } finally {
      setSubmitting(false);
    }
  }

  return <>
    <section className="invite-pass-hero">
      <span className="account-eyebrow">Your wedding invitation</span>
      <h1>{result.weddingTitle}</h1>
      {result.headline && <h2>{result.headline}</h2>}
      <p>{result.recipients.map(guest => guest.displayName).join(", ")}</p>
      {result.message && <p className="invite-message">{result.message}</p>}
      <a className="invite-gallery-link" href={"/gallery#" + token}>Private photo gallery →</a>
    </section>
    <form className="invite-rsvp" method="post" onSubmit={submit} aria-labelledby="rsvp-title">
      <section className={`invite-rsvp-intro${confirmation ? " invite-rsvp-confirmed" : ""}`}>
        {confirmation && <span className="invite-rsvp-check" aria-hidden="true">✓</span>}
        <h2 id="rsvp-title" ref={heading} tabIndex={-1}>{confirmation ? "Your RSVP is saved" : canEdit ? "Respond to your invitation" : "RSVP is closed"}</h2>
        <p>{!canEdit ? "You can still view the ceremony schedule and any saved responses below." : confirmation
          ? "Keep this invitation link to view your itinerary and update your responses while RSVP is open."
          : "Choose an attendance response for each guest and ceremony. You can save some answers now and return later."}</p>
        {total > 0 && <div className="invite-rsvp-progress">
          <div><strong>{confirmation ? "Responses saved" : "Responses selected"}</strong><span>{answered} of {total}</span></div>
          <progress aria-label={confirmation ? "Responses saved" : "Responses selected"} value={answered} max={total} />
        </div>}
        {confirmation && <ul className="invite-rsvp-totals">
          {Object.entries(counts).map(([status, count]) => (
            <li key={status} data-status={status}>{count} {rsvpLabels[status as keyof typeof rsvpLabels]}</li>
          ))}
        </ul>}
      </section>
      <section className="invite-event-list" aria-labelledby="invite-itinerary">
        <h2 id="invite-itinerary">{confirmation ? "Your ceremony schedule" : "Ceremonies & attendance"}</h2>
        {result.events.map(ceremony => <article className="wedding-setup-card invite-event" key={ceremony.eventId}>
          <h3>{ceremony.name}</h3>
          <p>{format.formatRange(new Date(ceremony.startAt), new Date(ceremony.endAt))}</p>
          {ceremony.venue && <p>{ceremony.venue}</p>}
          {ceremony.address && <p>{ceremony.address}</p>}
          {ceremony.dressCode && <p>Dress code · {ceremony.dressCode}</p>}
          <p className="invite-rsvp-deadline">{ceremony.rsvpOpen
            ? `RSVP by ${deadline.format(new Date(ceremony.rsvpClosesAt))}`
            : "RSVP closed"}</p>
          {result.recipients.filter(guest => guest.eventIds.includes(ceremony.eventId)).map(guest => {
            const key = rsvpPairKey({ guestId: guest.guestId, eventId: ceremony.eventId });
            const status = choices[key] ?? responseByPair.get(key)?.status ?? "pending";
            if (confirmation || !ceremony.rsvpOpen) return <div key={key} className="invite-rsvp-summary">
              <strong>{guest.displayName}</strong><span data-status={status}>{status === "pending" && !ceremony.rsvpOpen
                ? "Closed without response" : rsvpLabels[status]}</span>
            </div>;
            return <fieldset key={key} className="invite-rsvp-guest" disabled={submitting || error?.refresh}>
              <legend>{guest.displayName}</legend>
              <div className="invite-rsvp-choices">
                {rsvpStatus.options.map(option => <label key={option} data-status={option}>
                  <input type="radio" name={key} value={option} checked={status === option}
                    onChange={() => setChoices(previous => ({ ...previous, [key]: option }))} />
                  <span>{rsvpLabels[option]}</span>
                </label>)}
              </div>
            </fieldset>;
          })}
        </article>)}
      </section>
      {canEdit && <div className="invite-rsvp-actions">
        {error && <p role="alert">{error.message}</p>}
        {error?.refresh ? <button type="button" className="account-button" onClick={reload}>Reload invitation</button>
          : confirmation ? <button type="button" className="account-button" onClick={() => changeMode(false)}>Edit RSVP responses</button>
          : <button type="submit" className="account-button" disabled={!changes.length || submitting}>
            {submitting ? "Saving…" : "Save RSVP responses"}
          </button>}
      </div>}
    </form>
  </>;
}
