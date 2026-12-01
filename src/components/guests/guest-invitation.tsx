"use client";

import { useEffect, useState } from "react";
import type { GuestInvitationView } from "@/modules/guests/invitation-schema";

export function GuestInvitation() {
  const [result, setResult] = useState<GuestInvitationView | "unavailable" | "offline">();
  useEffect(() => {
    let pending: AbortController | undefined;
    async function request(token: string, signal: AbortSignal): Promise<GuestInvitationView | "unavailable" | "offline"> {
      if (!/^[a-f0-9]{64}$/.test(token)) return "unavailable";
      const response = await fetch("/api/v1/invites/preview", { method: "POST", signal,
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }), cache: "no-store" });
      if (!response.ok) return response.status === 404 ? "unavailable" : "offline";
      return (await response.json()).data;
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
  }, []);
  if (!result) return <p role="status">Opening your invitation…</p>;
  if (typeof result === "string") return <section className="wedding-setup-card">
    <h1>{result === "unavailable" ? "Invitation unavailable" : "Could not open the invitation"}</h1>
    <p>{result === "unavailable" ? "Ask the wedding hosts for a current link." : "Refresh this page to try again."}</p>
  </section>;
  const format = new Intl.DateTimeFormat("en-IN", { dateStyle: "full", timeStyle: "short", timeZone: result.timezone });
  return <>
    <section className="invite-pass-hero">
      <span className="account-eyebrow">Your wedding invitation</span>
      <h1>{result.weddingTitle}</h1>
      {result.headline && <h2>{result.headline}</h2>}
      <p>{result.recipients.map(guest => guest.displayName).join(", ")}</p>
      {result.message && <p className="invite-message">{result.message}</p>}
    </section>
    <section aria-labelledby="invite-itinerary" className="invite-event-list">
      <h2 id="invite-itinerary">Your itinerary</h2>
      <p>{result.timezone}</p>
      {result.events.map(event => <article className="wedding-setup-card invite-event" key={event.eventId}>
        <h3>{event.name}</h3><p>{format.formatRange(new Date(event.startAt), new Date(event.endAt))}</p>
        {event.venue && <p>{event.venue}</p>}
        {event.address && <p>{event.address}</p>}
        {event.dressCode && <p>Dress code · {event.dressCode}</p>}
        <p><strong>Invited guests</strong> · {result.recipients.filter(guest => guest.eventIds.includes(event.eventId))
          .map(guest => guest.displayName).join(", ")}</p>
      </article>)}
    </section>
  </>;
}
