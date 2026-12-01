"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useHydrated } from "@/lib/use-hydrated";
import type { PermissionGrant } from "@/lib/permissions/grants";
import type { teamPanel } from "@/modules/weddings/team";

type Panel = Awaited<ReturnType<typeof teamPanel>>;
type EventChoice = { id: string; name: string };
type Level = "none" | "view" | "edit";
function PermissionFields({ events, grants = [] }: { events: EventChoice[]; grants?: PermissionGrant[] }) {
  function initial(scope: string): Level {
    const matches = grants.filter(g => scope === "wedding" ? g.scopeType === "wedding" : g.scopeType === "event" && g.scopeEventId === scope);
    return matches.some(g => g.permissionKey === "events.edit") ? "edit" : matches.length ? "view" : "none";
  }
  const [weddingLevel, setWeddingLevel] = useState(() => initial("wedding"));
  return <fieldset className="team-permissions"><legend>Ceremony access</legend>
    <p>All ceremonies includes future ceremonies. Individual grants can add access. Editing all ceremonies also allows adding new ones.</p>
    {[{ id: "wedding", name: "All ceremonies" }, ...events].map(event => <label key={event.id}>
      <span>{event.name}</span><select name={"access:" + event.id} defaultValue={initial(event.id)} aria-label={event.name + " access"}
        onChange={event.id === "wedding" ? e => setWeddingLevel(e.target.value as Level) : undefined}>
        <option value="none">{event.id === "wedding" || weddingLevel === "none" ? "No access" : weddingLevel === "edit" ? "Inherits view & edit" : "Inherits view"}</option>
        <option value="view">View</option><option value="edit">View &amp; edit</option>
      </select>
    </label>)}
    {!events.length && <p>Add ceremonies from the itinerary to grant access individually.</p>}
  </fieldset>;
}
function formGrants(form: FormData, events: EventChoice[]): PermissionGrant[] {
  return ["wedding", ...events.map(e => e.id)].flatMap(id => {
    const level = form.get("access:" + id);
    if (level !== "view" && level !== "edit") return [];
    const scope = id === "wedding" ? { scopeType: "wedding" as const } : { scopeType: "event" as const, scopeEventId: id };
    return [{ ...scope, permissionKey: "events.view" as const }, ...(level === "edit" ? [{ ...scope, permissionKey: "events.edit" as const }] : [])];
  });
}
const actionLabels: Record<string, string> = {
  "members.permissionsChanged": "Organizer permissions updated", "members.revoked": "Organizer access revoked",
  "memberInvite.sent": "Organizer invitation sent", "memberInvite.accepted": "Invitation accepted", "memberInvite.revoked": "Invitation cancelled",
};

export function TeamManager({ weddingId, panel, events, timezone }: { weddingId: string; panel: Panel; events: EventChoice[]; timezone: string }) {
  const router = useRouter(), ready = useHydrated();
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [selected, setSelected] = useState<string>(), [query, setQuery] = useState("");
  const [revoking, setRevoking] = useState(false);
  const managers = panel.members.filter(m => m.role === "manager");
  const member = managers.find(m => m.id === selected);
  const [draft, setDraft] = useState<Panel["invitations"][number]>();
  const [invitationForm, setInvitationForm] = useState(0);
  const base = "/api/v1/weddings/" + weddingId;
  async function mutate(path: string, method: string, body?: unknown, success = "Saved.") {
    if (busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch(base + path, { method, headers: { "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message || "Please try again.");
      dialog.current?.close(); setRevoking(false); setNotice(success); router.refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Please try again."); router.refresh(); }
    finally { setBusy(false); }
  }
  function invite(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const data = new FormData(e.currentTarget);
    void mutate("/member-invites", "POST", { role: "manager", email: data.get("email"), name: data.get("name"), title: data.get("title"),
      grants: formGrants(data, events), ...(draft ? { replaceId: draft.id } : {}) }, "Invitation sent.");
  }
  const initials = (name: string) => name.split(/\s+/).map(s => s[0]).slice(0,2).join("").toUpperCase();
  return <>
    <div className="team-title"><div><p className="account-eyebrow">Your people, the right access</p><h1>Team &amp; Permissions</h1>
      <p>Invite helping hands. Choose what they can manage.</p></div>
      <button className="account-button" disabled={!ready || busy} onClick={() => { setDraft(undefined); setInvitationForm(v => v + 1); setError(""); dialog.current?.showModal(); }}>+ Invite organizer</button></div>
    {notice && <p role="status" className="account-notice">{notice}</p>}
    {error && <p role="alert" className="account-error">{error}</p>}
    <section className="team-card"><div className="team-section-title"><h2>Co-owners</h2><span className="team-badge">Equal Admin access</span></div>
      <div className="team-owners">{panel.members.filter(m => m.role === "admin").map(m => <article key={m.id}>
        <span className="team-avatar">{initials(m.name)}</span><div><h3>{m.name}</h3><p>{m.email}</p><small>{m.ownerSeat === "bride" ? "Bride" : "Groom"} · Co-owner</small></div>
      </article>)}</div><p className="team-footnote">Only co-owners can invite organizers or change access.</p>
    </section>
    <div className="team-layout"><section className="team-card"><div className="team-section-title"><div><h2>Organizers</h2><p>{managers.length} active</p></div>
      <label className="team-search">Search organizers<input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Name or email" /></label></div>
      <div className="team-roster">{managers.filter(m => (m.name + " " + m.email + " " + m.title).toLowerCase().includes(query.toLowerCase())).map(m =>
        <button key={m.id} className={selected === m.id ? "team-person selected" : "team-person"} aria-pressed={selected === m.id}
          onClick={() => { setSelected(m.id); setRevoking(false); setError(""); }}>
          <span className="team-avatar">{initials(m.name)}</span><span><strong>{m.name}</strong><span>{m.email}</span>{m.title && <small>{m.title}</small>}</span>
          <span className="team-badge">{m.grants.length ? "Ceremony access" : "No permissions"}</span>
        </button>)}
        {!managers.length && <div className="team-empty"><h3>A little help goes a long way</h3><p>Invite family or a coordinator to help with your ceremonies.</p></div>}
        {managers.length > 0 && !managers.some(m => (m.name + " " + m.email + " " + m.title).toLowerCase().includes(query.toLowerCase())) && <p>No matching organizers.</p>}
      </div></section>
      <aside className="team-card team-inspector"><h2>Access settings</h2>{member ? <form method="post" key={member.id + ":" + member.version} onSubmit={e => {
        e.preventDefault(); void mutate("/members/" + member.id + "/permissions", "PUT", { expectedVersion: member.version, grants: formGrants(new FormData(e.currentTarget), events) }, "Permissions updated.");
      }}><fieldset disabled={busy || !ready}><legend>{member.name}</legend><PermissionFields events={events} grants={member.grants} />
        <button className="account-button" type="submit">Save permissions</button>
        {!revoking ? <button className="team-danger" type="button" onClick={() => setRevoking(true)}>Revoke access</button> :
          <div className="team-confirm" role="group" aria-label="Confirm revocation"><p>Remove {member.name} from this wedding?</p>
            <button className="team-danger" type="button" onClick={() => void mutate("/members/" + member.id + "/revoke", "POST", { expectedVersion: member.version }, "Organizer access revoked.")}>Confirm revoke</button>
            <button type="button" onClick={() => setRevoking(false)}>Keep access</button></div>}
      </fieldset></form> : <p>Select an organizer to view or change permissions.</p>}</aside>
    </div>
    <div className="team-layout"><section className="team-card"><h2>Pending invitations</h2>
      {!panel.invitations.length && <p>No pending organizer invitations.</p>}
      {panel.invitations.map(i => <article className="team-invitation" key={i.id}><div><h3>{i.name}</h3><p>{i.email}</p><small>{i.title}</small>
        <p>{i.failed ? "Delivery failed" : "Awaiting acceptance"} · Expires {new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: timezone }).format(new Date(i.expiresAt))}</p></div>
        <div className="team-inline-actions"><button disabled={!ready || busy} onClick={() => { setDraft(i); setInvitationForm(v => v + 1); setError(""); dialog.current?.showModal(); }}>Review / resend</button>
          <button className="team-danger" disabled={!ready || busy} onClick={() => void mutate("/member-invites/" + i.id + "/revoke", "POST", undefined, "Invitation cancelled.")}>Cancel</button></div>
      </article>)}</section>
      <section className="team-card"><h2>Recent activity</h2>{!panel.activity.length && <p>Team changes will appear here.</p>}
        <ol className="team-activity">{panel.activity.map(a => <li key={a.id}><strong>{actionLabels[a.action] || "Team updated"}</strong>
          <time dateTime={a.at}>{new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: timezone }).format(new Date(a.at))}</time></li>)}</ol></section>
    </div>
    <dialog ref={dialog} className="team-dialog" aria-labelledby="invite-title" onCancel={e => { if (busy) e.preventDefault(); }}>
      <div className="team-section-title"><h2 id="invite-title">{draft ? "Review invitation" : "Invite an organizer"}</h2><button type="button" aria-label="Close invitation" disabled={busy} onClick={() => dialog.current?.close()}>✕</button></div>
      <form method="post" key={invitationForm} onSubmit={invite}><fieldset disabled={!ready || busy} className="team-invite-fields">
        <label>Name<input name="name" required maxLength={100} defaultValue={draft?.name} autoComplete="name" /></label>
        <label>Email<input name="email" type="email" required maxLength={254} defaultValue={draft?.email} autoComplete="email" /></label>
        <label>Relationship or role <span>(optional)</span><input name="title" maxLength={100} defaultValue={draft?.title} placeholder="Parent, coordinator…" /></label>
        <PermissionFields events={events} grants={draft?.grants} />
        <p className="team-footnote">The invitation expires in seven days. Access starts after acceptance with the verified email.</p>
        <button className="account-button" type="submit">{busy ? "Sending…" : draft ? "Send replacement invitation" : "Send invitation"}</button>
      </fieldset>{error && <p role="alert" className="account-error">{error}</p>}</form>
    </dialog>
  </>;
}
