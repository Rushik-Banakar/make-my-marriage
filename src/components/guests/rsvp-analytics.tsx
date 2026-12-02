import type { CSSProperties } from "react";
import Link from "next/link";
import { rsvpLabels } from "@/modules/guests/invitation-schema";
import { rsvpPageSize, type readRsvpAnalytics } from "@/modules/guests/rsvp-analytics";

type Report = NonNullable<Awaited<ReturnType<typeof readRsvpAnalytics>>>;
type Status = keyof typeof rsvpLabels;
const statuses = ["attending", "pending", "undecided", "declined"] as const satisfies readonly Status[];

export function RsvpAnalytics({ base, report, filter }: {
  base: string; report: Report; filter: { status?: Status; search: string };
}) {
  const reportPath = base + "/rsvp";
  const selected = report.events.find(event => event.eventId === report.selectedEventId);
  const dates = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: report.timezone });
  const href = (event: string, page?: number) => {
    const params = new URLSearchParams({ event });
    if (filter.status) params.set("status", filter.status);
    if (filter.search) params.set("q", filter.search);
    if (page && page > 1) params.set("page", String(page));
    return reportPath + "?" + params;
  };
  const responseRate = selected?.invited ? Math.round((selected.invited - selected.pending) / selected.invited * 100) : 0;
  const roster = report.roster;
  const metric = selected && [
    ["Invited", selected.invited], ["Attending", selected.attending], ["Pending", selected.pending],
    ["Undecided", selected.undecided], ["Declined", selected.declined],
  ] as const;
  let stop = 0;
  const segments = selected?.invited ? statuses.filter(status => selected[status] > 0).map(status => {
    const start = stop;
    stop += 100 * selected[status] / selected.invited;
    return `var(--rsvp-${status}) ${start}% ${stop}%`;
  }) : [];

  return <>
    <div className="rsvp-report-heading">
      <div><h1>RSVP Analytics &amp; Headcounts</h1><p>Review attendance for each ceremony in your wedding.</p></div>
      {selected && <a className="account-button subtle" href={href(selected.eventId, roster?.page)}>Refresh report</a>}
    </div>
    {!selected || !roster ? <section className="wedding-setup-card">
      <h2>No ceremonies to report</h2>
      <p>Schedule a guest-visible ceremony and add invitees to start tracking responses.</p>
      <Link className="account-text-link" href={base + "/events"}>Open ceremonies →</Link>
    </section> : <>
      <div className="rsvp-report-metrics" aria-label={selected.name + " headcount"}>
        {metric?.map(([label, count]) => <div key={label}><span>{label}</span><strong>{count}</strong></div>)}
      </div>
      <div className="rsvp-report-grid">
        <section aria-labelledby="rsvp-ceremonies">
          <h2 id="rsvp-ceremonies">Ceremony headcounts</h2>
          <div className="rsvp-event-grid">
            {report.events.map(event => <article key={event.eventId} data-selected={event.eventId === selected.eventId}
              className="wedding-setup-card rsvp-event-card">
              <h3><Link href={href(event.eventId)} prefetch={false}
                aria-current={event.eventId === selected.eventId ? "page" : undefined}>{event.name}</Link></h3>
              <time dateTime={event.startAt}>{dates.format(new Date(event.startAt))}</time>
              <div className="rsvp-event-bar" aria-hidden="true">
                {statuses.map(status => event[status] > 0 &&
                  <span key={status} data-status={status} style={{ flexGrow: event[status] }} />)}
              </div>
              <p><strong>{event.attending}</strong> attending · <strong>{event.invited}</strong> invited</p>
              <p>{event.pending} pending · {event.undecided} undecided · {event.declined} declined</p>
            </article>)}
          </div>
        </section>
        <section className="wedding-setup-card rsvp-distribution" aria-labelledby="rsvp-distribution">
          <h2 id="rsvp-distribution">{selected.name} attendance</h2>
          <div className="rsvp-donut" style={segments.length ? {
            "--rsvp-ring": `conic-gradient(${segments.join(",")})`,
          } as CSSProperties : undefined}>
            <div><strong>{selected.invited ? `${responseRate}%` : "—"}</strong><span>Response rate</span></div>
          </div>
          <p>Expected attendance <strong>{selected.attending}</strong></p>
          <ul>{statuses.map(status => <li key={status}>
            <span><i data-status={status} />{rsvpLabels[status]}</span><strong>{selected[status]}</strong>
          </li>)}</ul>
        </section>
      </div>
      <section className="wedding-setup-card rsvp-roster" aria-labelledby="rsvp-roster">
        <h2 id="rsvp-roster">Guest &amp; household roster</h2>
        <form key={href(selected.eventId)} action={reportPath} method="get" className="rsvp-report-filters">
          <label>Ceremony<select name="event" defaultValue={selected.eventId}>
            {report.events.map(event => <option key={event.eventId} value={event.eventId}>{event.name}</option>)}
          </select></label>
          <label>Response<select name="status" defaultValue={filter.status ?? ""}>
            <option value="">All responses</option>
            {statuses.map(status => <option key={status} value={status}>{rsvpLabels[status]}</option>)}
          </select></label>
          <label>Search<input type="search" name="q" defaultValue={filter.search} maxLength={80} placeholder="Guest or household" /></label>
          <button className="account-button" type="submit">Apply filters</button>
          {(filter.status || filter.search) && <Link className="account-text-link" href={reportPath + "?event=" + selected.eventId}>Clear filters</Link>}
        </form>
        {roster.entries.length ? <>
          <div className="rsvp-table-wrap"><table>
            <caption className="rsvp-sr-only">{selected.name} guest responses</caption>
            <thead><tr><th scope="col">Guest</th><th scope="col">Household</th><th scope="col">Response</th><th scope="col">Last response</th></tr></thead>
            <tbody>{roster.entries.map(entry => <tr key={entry.guestId}>
              <th scope="row">{entry.guestName}</th><td>{entry.household ?? "—"}</td>
              <td><span className="rsvp-status" data-tone={entry.status}>{rsvpLabels[entry.status]}</span></td>
              <td>{entry.respondedAt ? <time dateTime={entry.respondedAt.toISOString()}>{dates.format(entry.respondedAt)}</time> : "—"}</td>
            </tr>)}</tbody>
          </table></div>
          <nav className="rsvp-pagination" aria-label="Guest roster pages">
            <p>{(roster.page - 1) * rsvpPageSize + 1}–{Math.min(roster.page * rsvpPageSize, roster.total)} of {roster.total} guests</p>
            {roster.page > 1 && <Link href={href(selected.eventId, roster.page - 1)} prefetch={false}>Previous</Link>}
            {roster.page < roster.pages && <Link href={href(selected.eventId, roster.page + 1)} prefetch={false}>Next</Link>}
          </nav>
        </> : <p>{selected.invited ? "No guests match these filters." : "No guests are invited to this ceremony yet."}</p>}
      </section>
    </>}
  </>;
}
