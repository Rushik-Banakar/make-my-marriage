import Link from "next/link";
import type { getWeddingDashboard } from "@/modules/weddings/dashboard";
import { formatInr } from "@/modules/finance/schema";

const partnerLabels = {
  joined: "Both co-owners have joined",
  failed: "Invitation delivery failed",
  pending: "Invitation pending",
  notInvited: "Ready to invite your partner",
};

export function DashboardOverview({ dashboard }: {
  dashboard: NonNullable<Awaited<ReturnType<typeof getWeddingDashboard>>>;
}) {
  const { wedding, planning, daysUntilWedding } = dashboard;
  const base = "/weddings/" + wedding.id;
  const schedule = base + "/events";
  const date = new Intl.DateTimeFormat("en-IN", { dateStyle: "long", timeZone: wedding.timezone });
  const ceremonyTime = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: wedding.timezone });
  const [next] = planning?.upcoming ?? [];
  const countdown = daysUntilWedding > 0 ? `${daysUntilWedding} ${daysUntilWedding === 1 ? "day" : "days"} to go` :
    daysUntilWedding === 0 ? "Wedding day" : "Wedding date has passed";

  return <>
    <section className="dashboard-hero" aria-labelledby="dashboard-title">
      <div>
        <p>{date.format(new Date(wedding.startAt))}{wedding.location && ` · ${wedding.location}`}</p>
        <h1 id="dashboard-title">{wedding.title || `${wedding.brideName} & ${wedding.groomName}`}</h1>
        <p>{wedding.timezone}</p>
      </div>
      <div className="dashboard-countdown">
        <strong>{countdown}</strong>
        {next && <p>Next · {next.name}</p>}
      </div>
    </section>
    {planning && <>
      <nav className="dashboard-actions" aria-label="Wedding quick actions">
        <Link className="account-button" href={schedule + "?edit=new"}>Add a ceremony</Link>
        <Link className="account-button subtle" href={schedule}>Open itinerary</Link>
        <Link className="account-button subtle" href={base + "/tasks"}>Task Planner</Link>
        <Link className="account-button subtle" href={base + "/guests"}>Guest &amp; Family Directory</Link>
        <Link className="account-button subtle" href={base + "/invitations"}>Guest Invitations</Link>
        <Link className="account-button subtle" href={base + "/rsvp"}>RSVP Analytics</Link>
        <Link className="account-button subtle" href={base + "/budget"}>Budget &amp; Expenses</Link>
        <Link className="account-button subtle" href={base + "/site"}>Wedding Website</Link>
        <Link className="account-button subtle" href={base + "/albums"}>Photo Albums</Link>
        <Link className="account-button subtle" href={base + "/partner"}>
          {planning.partnerStatus === "notInvited" ? "Invite your partner" : "Manage partner"}
        </Link>
        <Link className="account-button subtle" href={base + "/team"}>Team &amp; Permissions</Link>
      </nav>
      <div className="dashboard-grid">
        <section className="wedding-setup-card dashboard-ceremonies" aria-labelledby="dashboard-ceremonies">
          <div className="dashboard-section-heading">
            <h2 id="dashboard-ceremonies">Upcoming ceremonies</h2>
            <Link className="account-text-link" href={schedule}>Full schedule →</Link>
          </div>
          {next ? <ol>{planning.upcoming.map((event, index) => <li key={event.id}>
            <div className="dashboard-event-title">
              <Link href={schedule + "#event-" + event.id}>{event.name}</Link>
              {index === 0 && <span>Next</span>}
            </div>
            <time dateTime={event.startAt}>{ceremonyTime.format(new Date(event.startAt))}</time>
            {event.venue && <p>{event.venue}</p>}
          </li>)}</ol> : <p>Scheduled ceremonies will appear here after you add them to the itinerary.</p>}
        </section>
        <section className="wedding-setup-card" aria-labelledby="dashboard-partner">
          <h2 id="dashboard-partner">Partner status</h2>
          <p>{partnerLabels[planning.partnerStatus]}</p>
        </section>
      </div>
      <section className="wedding-setup-card" aria-labelledby="dashboard-budget">
        <div className="dashboard-section-heading">
          <h2 id="dashboard-budget">Wedding budget</h2>
          <Link className="account-text-link" href={base + "/budget"}>Open Budget &amp; Expenses →</Link>
        </div>
        <dl className="dashboard-budget">
          <div><dt>Total budget</dt><dd>{formatInr(planning.budget.budgetPaise)}</dd></div>
          <div><dt>Recorded spending</dt><dd>{formatInr(planning.budget.spentPaise)}</dd></div>
          <div><dt>{planning.budget.remainingPaise < 0 ? "Over budget by" : "Remaining budget"}</dt>
            <dd>{formatInr(Math.abs(planning.budget.remainingPaise))}</dd></div>
        </dl>
      </section>
      <section className="wedding-setup-card dashboard-ceremonies" aria-labelledby="dashboard-rsvp">
        <div className="dashboard-section-heading">
          <h2 id="dashboard-rsvp">Upcoming ceremony RSVPs</h2>
          <Link className="account-text-link" href={base + "/rsvp"}>Open RSVP Analytics →</Link>
        </div>
        {planning.rsvp.length ? <ol>{planning.rsvp.map(event => <li key={event.eventId}>
          <div className="dashboard-event-title"><Link href={base + "/rsvp?event=" + event.eventId}>{event.name}</Link></div>
          <p>{event.attending} attending · {event.pending} pending · {event.invited} invited</p>
        </li>)}</ol> : <p>Upcoming guest-visible ceremonies will appear here.</p>}
      </section>
      <section className="wedding-setup-card dashboard-ceremonies" aria-labelledby="dashboard-tasks">
        <div className="dashboard-section-heading">
          <h2 id="dashboard-tasks">Tasks due soon</h2>
          <Link className="account-text-link" href={base + "/tasks"}>Open Task Planner →</Link>
        </div>
        {planning.dueTasks.length ? <ol>{planning.dueTasks.map(task => <li key={task.id}>
          <div className="dashboard-event-title">
            <Link href={base + "/tasks?edit=" + task.id}>{task.title}</Link>
            {task.overdue && <span>Overdue</span>}
          </div>
          <time dateTime={task.dueAt}>{ceremonyTime.format(new Date(task.dueAt))}</time>
        </li>)}</ol> : <p>No outstanding tasks due in the next seven days.</p>}
      </section>
    </>}
    {!planning && <>
      <nav className="dashboard-actions" aria-label="Organizer actions">
        {dashboard.canViewCeremonies && <Link className="account-button subtle" href={schedule}>Your ceremonies</Link>}
        <Link className="account-button subtle" href={base + "/albums"}>Photo Albums</Link>
      </nav>
      {!dashboard.canViewCeremonies && <p>Your co-owners have not granted ceremony access.</p>}
    </>}
  </>;
}
