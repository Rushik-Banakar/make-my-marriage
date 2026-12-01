import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { AccountBrand } from "@/components/account/account-brand";
import { DirectoryEditor } from "@/components/guests/directory-editor";
import { getSession } from "@/lib/auth/server";
import { readDirectory, DirectoryError } from "@/modules/guests/directory";
import { readEvents, EventError } from "@/modules/planning/events";
import { getMyWedding } from "@/modules/weddings/service";
import type { Guest } from "@/modules/guests/schema";
import "@/components/account/account.css";
import "@/components/guests/directory.css";

export const metadata = { title: "Guest & Family Directory — Make My Marriage", robots: { index: false, follow: false } };
type Props = { params: Promise<{ weddingId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
export default async function GuestDirectoryPage({ params, searchParams }: Props) {
  const session = await getSession(await headers());
  if (!session) redirect("/login");
  const { weddingId } = await params;
  const actor = session.user.id;
  const wedding = await getMyWedding(weddingId, actor);
  if (wedding?.myRole !== "admin") notFound();
  const query = await searchParams;
  const familyId = typeof query.family === "string" ? query.family : undefined;
  const guestId = typeof query.guest === "string" ? query.guest : undefined;
  const editingFamily = query.editFamily === "1";
  const [directory, events] = await Promise.all([readDirectory(wedding.id, actor), readEvents(wedding.id, actor)]).catch(error => {
    if ((error instanceof DirectoryError || error instanceof EventError) && error.status === 404) notFound();
    throw error;
  });
  const family = directory.groups.find(group => group.id === familyId);
  const guest = directory.guests.find(item => item.id === guestId);
  if (familyId && !family || guestId && guestId !== "new" && !guest || editingFamily && !family) notFound();
  const base = "/weddings/" + wedding.id;
  const path = base + "/guests";
  const back = family ? path + "?family=" + family.id : path;
  const members = family ? directory.guests.filter(item => item.groupId === family.id) : [];
  const groupNames = new Map(directory.groups.map(group => [group.id, group.name]));
  const eventNames = new Map(events.map(event => [event.id, event.status === "cancelled" ? event.name + " (cancelled)" : event.name]));
  const activeEvents = events.filter(event => event.status !== "cancelled");
  const search = typeof query.q === "string" ? query.q.trim().slice(0, 120) : "";
  const eventFilter = typeof query.event === "string" && activeEvents.some(event => event.id === query.event) ? query.event : "";
  const searchKey = search.toLowerCase();
  const visible = (family ? members : directory.guests).filter(item => (
    !searchKey || [item.fullName, item.emailNormalized, item.phoneE164, groupNames.get(item.groupId ?? "")].some(value => value?.toLowerCase().includes(searchKey))
  ) && (!eventFilter || item.eventIds.includes(eventFilter)));
  const visibleGroups = directory.groups.filter(group => (!searchKey && !eventFilter) || visible.some(item => item.groupId === group.id)
    || (!eventFilter && group.name.toLowerCase().includes(searchKey)));
  const addingFamily = query.newFamily === "1";
  const editing = Boolean(guestId || addingFamily || editingFamily);

  function guestTable(rows: Guest[]) {
    return rows.length ? <div className="directory-table"><table>
      <thead><tr><th scope="col">Guest</th><th scope="col">Contact</th><th scope="col">Ceremony eligibility</th></tr></thead>
      <tbody>{rows.map(item => <tr key={item.id}><td>
        <Link className="account-text-link" href={back + (family ? "&" : "?") + "guest=" + item.id}>{item.fullName}</Link>
        <small>{item.id === family?.primaryGuestId ? "Primary contact" : groupNames.get(item.groupId ?? "") ?? "Individual guest"}</small>
        {item.possibleDuplicate && <strong className="directory-warning">Possible duplicate or shared contact</strong>}
      </td><td>{item.emailNormalized && <div>{item.emailNormalized}</div>}{item.phoneE164 && <div>{item.phoneE164}</div>}
        {!item.emailNormalized && !item.phoneE164 && "—"}</td>
        <td>{item.eventIds.map(id => eventNames.get(id)).filter(Boolean).join(", ") || "No ceremonies selected"}</td></tr>)}</tbody>
    </table></div> : <p>{search || eventFilter ? "No guests match these filters." : "No guests yet."}</p>;
  }

  return <div className="account-app">
    <header className="account-header"><AccountBrand /></header>
    <main className="weddings-main directory-main">
      <Link className="account-text-link" href={editing ? back : family ? path : base}>
        ← {editing && family ? family.name : family || editing ? "Guest directory" : "Wedding dashboard"}
      </Link>
      <div className="directory-heading"><div><h1>{guest?.fullName ?? (guestId ? "Add guest" :
        addingFamily ? "Add family" : family?.name ?? "Guest & Family Directory")}</h1>
        {family && !editing && <p>{members.length} {members.length === 1 ? "family member" : "family members"}</p>}
      </div>{!editing && <div className="directory-actions">
        <Link className="account-button subtle" href={family ? back + "&editFamily=1" : path + "?newFamily=1"}>{family ? "Edit family" : "Add family"}</Link>
        <Link className="account-button" href={back + (family ? "&" : "?") + "guest=new"}>{family ? "Add family member" : "Add guest"}</Link>
      </div>}</div>
      {guestId ? <DirectoryEditor key={guest ? guest.id + ":" + guest.version : "new"} kind="guest" base={base} back={back}
        guest={guest} groups={directory.groups} defaultGroup={family?.id} events={events.filter(event => event.status !== "cancelled" || guest?.eventIds.includes(event.id))
          .map(({ id, name, status }) => ({ id, name: status === "cancelled" ? name + " (cancelled)" : name }))} />
      : addingFamily || editingFamily ? <DirectoryEditor key={family ? family.id + ":" + family.version : "new"} kind="family" base={base} back={back} family={family} members={members} />
      : <>
        {!family && <div className="directory-counts">
          <p><strong>{directory.guests.length}</strong> Guests</p><p><strong>{directory.groups.length}</strong> Families</p>
        </div>}
        {family?.notes && <p className="directory-notes">{family.notes}</p>}
        <form action={path} className="directory-filters">
          {family && <input type="hidden" name="family" value={family.id} />}
          <label>Search directory<input name="q" type="search" defaultValue={search} maxLength={120} placeholder="Name, email or phone" /></label>
          <label>Ceremony<select name="event" defaultValue={eventFilter}><option value="">All ceremonies</option>
            {activeEvents.map(event => <option key={event.id} value={event.id}>{event.name}</option>)}</select></label>
          <button className="account-button subtle">Apply filters</button>
          {(search || eventFilter) && <Link className="account-text-link" href={back}>Clear filters</Link>}
        </form>
        {!family && <section className="wedding-setup-card directory-card"><h2>Families</h2>
          {!visibleGroups.length ? <p>{search || eventFilter ? "No families match these filters." : "No families yet."}</p> :
            <ul>{visibleGroups.map(group => <li key={group.id}>
              <Link className="account-text-link" href={path + "?family=" + group.id}>{group.name}</Link>
              <span>{directory.guests.filter(item => item.groupId === group.id).length} guests</span>
            </li>)}</ul>}
        </section>}
        <section className="wedding-setup-card directory-card"><h2>{family ? "Family roster" : "Guests"}</h2>{guestTable(visible)}</section>
      </>}
    </main>
  </div>;
}
