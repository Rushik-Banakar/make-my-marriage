"use client";

import { useState, type FormEvent } from "react";
import { privateInvitationPath } from "@/modules/wedding-site/invitation-link";

export function InvitationEntry() {
  const [error, setError] = useState("");
  function openInvitation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = String(new FormData(event.currentTarget).get("invitation") ?? "");
    const path = privateInvitationPath(value, window.location.origin);
    if (!path) return setError("Paste the private invitation link shared by your hosts.");
    window.location.assign(path);
  }
  return <form method="post" onSubmit={openInvitation} className="public-site-invite-form">
    <label>Private invitation link<input name="invitation" required maxLength={1024} spellCheck={false}
      autoComplete="off" autoCapitalize="none" aria-describedby={error ? "site-invitation-error" : undefined} /></label>
    <button type="submit">Open invitation &amp; RSVP</button>
    {error && <p role="alert" id="site-invitation-error">{error}</p>}
  </form>;
}
