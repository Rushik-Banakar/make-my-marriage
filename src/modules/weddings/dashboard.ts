import "server-only";
import { EventError, readEvents } from "@/modules/planning/events";
import { localMinute } from "@/modules/planning/events-schema";
import { InviteError, partnerPanel } from "@/modules/weddings/partner-invites";
import { getMyWedding } from "@/modules/weddings/service";
import { eventAccess } from "@/lib/permissions/event-access";
import { ObjectId } from "mongodb";
import { listTasks, TaskError } from "@/modules/planning/tasks";
import { readRsvpDashboard } from "@/modules/guests/rsvp-analytics";
import { FinanceError, readFinanceSummary } from "@/modules/finance/finance";
import { readSiteStatus, SiteError } from "@/modules/wedding-site/site";

export async function getWeddingDashboard(weddingId: string, authUserId: string, now = new Date()) {
  const wedding = await getMyWedding(weddingId, authUserId);
  if (!wedding) return null;

  const dayNumber = (instant: string) => Date.parse(localMinute(instant, wedding.timezone).slice(0, 10)) / 86_400_000;
  const daysUntilWedding = dayNumber(wedding.startAt) - dayNumber(now.toISOString());
  if (wedding.myRole !== "admin") {
    const access = await eventAccess(new ObjectId(weddingId), authUserId);
    return { wedding, daysUntilWedding, planning: null, canViewCeremonies: Boolean(access && access.eventIds("events.view")?.length !== 0) };
  }

  try {
    const [events, partner, tasks, budget, website] = await Promise.all([
      readEvents(wedding.id, authUserId, { scheduled: true, from: now, limit: 4 }),
      partnerPanel(wedding.id, authUserId),
      listTasks(wedding.id, authUserId, now),
      readFinanceSummary(wedding.id, authUserId, false),
      readSiteStatus(wedding.id, authUserId),
    ]);
    const partnerStatus = partner.joined ? "joined" : partner.invitation?.failed ? "failed" :
      partner.invitation ? "pending" : "notInvited";
    const upcoming = events.map(({ id, name, startAt, venue }) => ({ id, name, startAt, venue: venue?.displayName }));
    const rsvp = await readRsvpDashboard(wedding.id, authUserId, upcoming.map(event => event.id));
    if (!rsvp) return null;
    const dueTasks = tasks.map(({ id, title, dueAt }) => ({ id, title, dueAt: dueAt!, overdue: Date.parse(dueAt!) < now.getTime() }));
    return { wedding, daysUntilWedding, canViewCeremonies: true, planning: { partnerStatus, upcoming, dueTasks, rsvp, budget, website } as const };
  } catch (error) {
    if ((error instanceof EventError || error instanceof InviteError || error instanceof TaskError ||
      error instanceof FinanceError || error instanceof SiteError) && error.status === 404) return null;
    throw error;
  }
}
