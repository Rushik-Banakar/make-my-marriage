"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, type FormEvent } from "react";
import type { Guest, GuestGroup } from "@/modules/guests/schema";

const subscribe = () => () => {};
type Common = { base: string; back: string };
type Choice = { id: string; name: string };
type Props = Common & ({ kind: "guest"; guest?: Guest; groups: GuestGroup[]; events: Choice[]; defaultGroup?: string }
  | { kind: "family"; family?: GuestGroup; members: Guest[] });

export function DirectoryEditor(props: Props) {
  const router = useRouter();
  const ready = useSyncExternalStore(subscribe, () => true, () => false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const record = props.kind === "guest" ? props.guest : props.family;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || busy) return;
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "").trim();
    const status = value("status");
    const payload = props.kind === "guest"
      ? { fullName: value("name"), emailNormalized: value("email"), phoneE164: value("phone"),
        groupId: value("group") || null, notes: value("notes"), eventIds: form.getAll("eventId"),
        status, expectedVersion: record?.version }
      : { name: value("name"), notes: value("notes"), primaryGuestId: value("primary") || null,
        status, expectedVersion: record?.version };
    const endpoint = "/api/v1" + props.base + (props.kind === "guest" ? "/guests" : "/guest-groups") + (record ? "/" + record.id : "");
    setError(""); setBusy(true);
    try {
      const response = await fetch(endpoint, { method: record ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message ?? "The directory change could not be saved.");
      router.replace(status === "archived" ? props.base + "/guests" : props.back);
      router.refresh();
    } catch (error) {
      setError(error instanceof Error ? error.message : "The directory change could not be saved.");
      setBusy(false);
    }
  }
  return <form method="post" onSubmit={save} className="credentials-form wedding-setup-card directory-form">
    <fieldset disabled={!ready || busy}>
      <label>{props.kind === "guest" ? "Full name" : "Family name"}
        <input name="name" required maxLength={120} defaultValue={props.kind === "guest" ? props.guest?.fullName : props.family?.name} />
      </label>
      {props.kind === "guest" ? <>
        <label>Email<input name="email" type="email" maxLength={254} defaultValue={props.guest?.emailNormalized} /></label>
        <label>Phone<input name="phone" type="tel" autoComplete="tel" placeholder="+919876543210" maxLength={16} defaultValue={props.guest?.phoneE164} />
          <small>Include the country code.</small></label>
        <label>Family<select name="group" defaultValue={props.guest?.groupId ?? props.defaultGroup ?? ""}>
          <option value="">Individual guest</option>
          {props.groups.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}
        </select></label>
        <fieldset className="directory-checks"><legend>Ceremony eligibility</legend>
          {!props.events.length && <p>Add a ceremony to assign eligibility.</p>}
          {props.events.map(event => <label key={event.id}><input name="eventId" type="checkbox" value={event.id}
            defaultChecked={props.guest?.eventIds.includes(event.id)} />{event.name}</label>)}
        </fieldset>
      </> : <label>Primary contact<select name="primary" defaultValue={props.family?.primaryGuestId ?? ""}>
        <option value="">No primary contact</option>
        {props.members.map(member => <option key={member.id} value={member.id}>{member.fullName}</option>)}
      </select></label>}
      <label>Private notes<textarea name="notes" maxLength={2000} rows={4} defaultValue={record?.notes} /></label>
      {record ? <label>Status<select name="status" defaultValue="active">
        <option value="active">Active</option>
        <option value={props.kind === "guest" ? "removed" : "archived"}>{props.kind === "guest" ? "Remove guest" : "Archive family"}</option>
      </select><small>{props.kind === "guest" ? "Removing a guest revokes their ceremony eligibility." : "Archiving the family keeps its members as individual guests."}</small></label>
        : <input type="hidden" name="status" value="active" />}
      {error && <p role="alert" className="account-error">{error}</p>}
      <div className="directory-actions"><Link className="account-text-link" href={props.back}>Cancel</Link>
        <button className="account-button" type="submit">{busy ? "Saving…" : "Save " + props.kind}</button></div>
    </fieldset>
  </form>;
}
