import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { ObjectId } from "mongodb";

vi.mock("server-only", () => ({}));
const mail = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/verification-email", () => ({ sendAuthEmail: mail }));

const enabled = process.env.RUN_DATABASE_TESTS === "true";
const run = randomUUID();
const owner = `qa-wedding-owner-${run}`;
const outsider = `qa-wedding-outsider-${run}`;
const slug = `qa-wedding-${run}`;
const input = { brideName: "Synthetic Bride", groomName: "Synthetic Groom", slug,
  startAt: "2027-02-14T06:30:00.000Z", timezone: "Asia/Kolkata", initialOwnerSeat: "bride" };

beforeAll(() => {
  if (!enabled) return;
  // This opt-in private test writes only uniquely named synthetic records.
  const environment = parseEnv(readFileSync(".env.local", "utf8"));
  for (const [key, value] of Object.entries(environment)) if (!process.env[key]) vi.stubEnv(key, value);
});

afterAll(async () => {
  if (!enabled) return;
  const { getDatabase } = await import("@/lib/db/mongodb");
  const db = await getDatabase();
  const weddings = await db.collection("weddings").find({ createdByAuthUserId: owner }).toArray();
  const members = await db.collection("weddingMembers").find({ authUserId: owner }).toArray();
  const ids = [...weddings.map((w) => w._id), ...members.map((m) => m.weddingId as ObjectId)];
  for (const name of ["invitations", "invitationRecipients", "rsvpResponses", "rsvpHistory", "guestGroups", "guests", "eventGuests", "taskTemplates", "taskTemplateApplications", "tasks", "taskComments", "events", "memberPermissions", "memberInvites", "weddingMembers", "weddingSites", "weddingBudgets", "weddingPlans", "storageUsage", "auditEvents"]) {
    await db.collection(name).deleteMany({ weddingId: { $in: ids } });
  }
  await db.collection("weddings").deleteMany({ _id: { $in: ids }, createdByAuthUserId: owner });
  vi.unstubAllEnvs();
});

it.skipIf(!enabled)("commits the full bundle, enforces concurrent slug uniqueness and isolates memberships in MongoDB", async () => {
  const { createWedding, getMyWedding, listMyWeddings } = await import("@/modules/weddings/service");
  const { getDatabase } = await import("@/lib/db/mongodb");
  const outcomes = await Promise.allSettled([createWedding(input, owner), createWedding(input, owner)]);
  const success = outcomes.filter((outcome) => outcome.status === "fulfilled");
  expect(success).toHaveLength(1);
  const failure = outcomes.find((outcome) => outcome.status === "rejected");
  expect(failure?.status === "rejected" && failure.reason.code).toBe(11000);
  const created = success[0].status === "fulfilled" ? success[0].value : null;
  expect(created).not.toBeNull();
  const db = await getDatabase();
  const weddingId = new ObjectId(created!.id);
  for (const name of ["weddingMembers", "weddingSites", "weddingBudgets", "weddingPlans", "storageUsage", "auditEvents"]) {
    expect(await db.collection(name).countDocuments({ weddingId })).toBe(1);
  }
  expect(await db.collection("weddingMembers").countDocuments({ authUserId: owner })).toBe(1);
  expect((await listMyWeddings(owner)).map((w) => w.id)).toEqual([created!.id]);
  expect(await listMyWeddings(outsider)).toEqual([]);
  expect(await getMyWedding(created!.id, outsider)).toBeNull();
  expect(await getMyWedding(created!.id, owner)).toMatchObject({ status: "draft", myRole: "admin", ownerSeat: "bride" });
  expect(await db.collection("weddingSites").findOne({ weddingId })).toMatchObject({ isPublished: false });
  const { changeWeddingLifecycle } = await import("@/modules/weddings/lifecycle");
  await expect(changeWeddingLifecycle(created!.id, outsider, slug)).rejects.toMatchObject({ status: 404 });
  await expect(changeWeddingLifecycle(created!.id, owner, "wrong-address")).rejects.toMatchObject({ status: 422 });
  await changeWeddingLifecycle(created!.id, owner, slug);
  expect(await getMyWedding(created!.id, owner)).toBeNull();
  expect(await listMyWeddings(owner)).toEqual([]);
  expect(await listMyWeddings(owner, true)).toMatchObject([{ id: created!.id, slug }]);
  expect(await db.collection("weddings").findOne({ _id: weddingId })).toMatchObject({ deletedByAuthUserId: owner, previousSlug: slug });
  expect(await db.collection("weddings").findOne({ slug })).toBeNull();
  const reused = await createWedding(input, owner);
  expect(reused.slug).toBe(slug);
  await expect(changeWeddingLifecycle(created!.id, owner, slug, true)).rejects.toMatchObject({ status: 409, code: "WEDDING_SLUG_TAKEN" });
  const replacementSlug = slug + "-restored";
  await changeWeddingLifecycle(created!.id, owner, slug, true, replacementSlug);
  expect(await getMyWedding(created!.id, owner)).toMatchObject({ status: "draft", slug: replacementSlug });
  expect(await getMyWedding(reused.id, owner)).toMatchObject({ slug });
  // Simulate a wedding deleted before address release existed.
  await db.collection("weddings").updateOne({ _id: new ObjectId(reused.id) },
    { $set: { deletedAt: new Date(), deletedByAuthUserId: owner } });
  expect((await createWedding(input, owner)).slug).toBe(slug);
  expect(await db.collection("auditEvents").countDocuments({ weddingId })).toBe(3);
  const { sendPartnerInvite, recipientInvite, partnerPanel, cancelPartnerInvite } = await import("@/modules/weddings/partner-invites");
  const creator = { id: owner, email: "creator@example.test", name: "Creator", emailVerified: true };
  const partner = { ...creator, id: outsider, email: "partner-" + run + "@example.test" };
  await expect(sendPartnerInvite(created!.id, partner, creator.email)).rejects.toMatchObject({ status: 404 });
  await expect(sendPartnerInvite(created!.id, creator, creator.email)).rejects.toMatchObject({ status: 422 });
  const first = await sendPartnerInvite(created!.id, creator, partner.email);
  const firstToken = mail.mock.calls[0][2].split("#").pop();
  await expect(recipientInvite(firstToken, creator, true)).rejects.toMatchObject({ status: 403 });
  await expect(recipientInvite(firstToken, { ...partner, emailVerified: false }, true)).rejects.toMatchObject({ status: 403 });
  await expect(sendPartnerInvite(created!.id, creator, partner.email, first.inviteId)).rejects.toMatchObject({ status: 429 });
  await cancelPartnerInvite(created!.id, owner, first.inviteId);
  await expect(recipientInvite(firstToken, partner, true)).rejects.toMatchObject({ status: 404 });
  await db.collection("weddings").updateOne({ _id: weddingId }, { $unset: { lastPartnerInviteAt: "" } });
  mail.mockRejectedValueOnce(new Error("Synthetic mail provider failure"));
  await expect(sendPartnerInvite(created!.id, creator, partner.email)).rejects.toMatchObject({ status: 503 });
  const failed = (await partnerPanel(created!.id, owner)).invitation!;
  expect(failed.failed).toBe(true);
  await db.collection("weddings").updateOne({ _id: weddingId }, { $unset: { lastPartnerInviteAt: "" } });
  const expired = await sendPartnerInvite(created!.id, creator, partner.email, failed.id);
  expect(await db.collection("auditEvents").distinct("entityId", { weddingId, action: "memberInvite.revoked", actorAuthUserId: owner }))
    .toEqual(expect.arrayContaining([first.inviteId, failed.id]));
  await db.collection("memberInvites").updateOne({ _id: new ObjectId(expired.inviteId) }, { $set: { expiresAt: new Date(0) } });
  await expect(recipientInvite(mail.mock.calls[2][2].split("#").pop(), partner, true)).rejects.toMatchObject({ status: 404 });
  await db.collection("weddings").updateOne({ _id: weddingId }, { $unset: { lastPartnerInviteAt: "" } });
  await sendPartnerInvite(created!.id, creator, partner.email);
  const token = mail.mock.calls[3][2].split("#").pop();
  expect(await recipientInvite(token, partner, false)).toMatchObject({ weddingId: created!.id });
  const attempts = await Promise.allSettled([recipientInvite(token, partner, true), recipientInvite(token, partner, true)]);
  expect(attempts.filter(attempt => attempt.status === "fulfilled")).toHaveLength(1);
  expect(await partnerPanel(created!.id, owner)).toMatchObject({ joined: true });
  const { saveEvent, readEvents } = await import("@/modules/planning/events");
  const ceremony = { name: "Family puja", startAt: "2027-02-14T06:30:00Z", endAt: "2027-02-14T08:00:00Z", instructions: "Meet in the hall" };
  const saved = await saveEvent(created!.id, owner, ceremony);
  const earlier = await saveEvent(created!.id, outsider, { ...ceremony, startAt: "2027-02-13T06:30:00Z" });
  expect((await readEvents(created!.id, owner)).map(e => e.id)).toEqual([earlier.id, saved.id]);
  const { getWeddingDashboard } = await import("@/modules/weddings/dashboard");
  const dashboardTime = new Date("2027-02-13T20:00:00Z");
  await expect(getWeddingDashboard(created!.id, owner, dashboardTime)).resolves.toMatchObject({
    daysUntilWedding: 0,
    planning: { partnerStatus: "joined", upcoming: [{ id: saved.id, name: ceremony.name }] },
  });
  await expect(getWeddingDashboard(created!.id, "unrelated", dashboardTime)).resolves.toBeNull();
  await expect(saveEvent(created!.id, outsider, { name: "Morning puja", expectedVersion: 1 }, saved.id))
    .resolves.toMatchObject({ version: 2, instructions: ceremony.instructions, visibility: "invitedOnly" });
  await expect(saveEvent(created!.id, owner, { status: "cancelled", expectedVersion: 1 }, saved.id)).rejects.toMatchObject({ status: 409 });
  await saveEvent(created!.id, owner, { status: "cancelled" }, saved.id);
  await expect(getWeddingDashboard(created!.id, outsider, dashboardTime)).resolves.toMatchObject({
    planning: { upcoming: [] },
  });
  expect((await readEvents(created!.id, outsider, { scheduled: true })).map(e => e.id)).toEqual([earlier.id]);
  await expect(readEvents(created!.id, "unrelated")).rejects.toMatchObject({ status: 404 });
  expect(await getMyWedding(created!.id, outsider)).toMatchObject({ myRole: "admin", ownerSeat: "groom" });
  await expect(changeWeddingLifecycle(created!.id, owner, replacementSlug)).rejects.toMatchObject({ status: 409 });
  const { sendManagerInvite, recipientManagerInvite, teamPanel, changeManager, cancelManagerInvite } = await import("@/modules/weddings/team");
  const manager = { ...creator, id: "qa-manager-" + run, name: "Synthetic Organizer", email: "manager-" + run + "@example.test" };
  const view = { permissionKey: "events.view" as const, scopeType: "event" as const, scopeEventId: earlier.id };
  const invite = { role: "manager", email: manager.email, name: manager.name, grants: [view] };
  const lastToken = () => mail.mock.calls.at(-1)![2].split("#").pop();
  await expect(sendManagerInvite(created!.id, manager, { ...invite, email: creator.email })).rejects.toMatchObject({ status: 404 });
  const foreignWedding = await createWedding({ ...input, slug: slug + "-scope" }, owner);
  const foreignEvent = await saveEvent(foreignWedding.id, owner, ceremony);
  const { readDirectory, saveGroup, saveGuest, setEventInvitees } = await import("@/modules/guests/directory");
  const family = await saveGroup(created!.id, owner, { name: "Synthetic Family" });
  const firstGuest = await saveGuest(created!.id, owner, {
    fullName: "First Guest", groupId: family.id, emailNormalized: "FAMILY@example.test", eventIds: [earlier.id],
  });
  const secondGuest = await saveGuest(created!.id, outsider, {
    fullName: "Second Guest", groupId: family.id, emailNormalized: "family@example.test",
  });
  await saveGuest(created!.id, owner, { fullName: "Third Guest", groupId: family.id });
  await saveGuest(created!.id, owner, { fullName: "Fourth Guest", groupId: family.id });
  const familyWithContact = await saveGroup(created!.id, owner, {
    primaryGuestId: firstGuest.id, expectedVersion: family.version,
  }, family.id);
  const directory = await readDirectory(created!.id, outsider);
  expect(directory.groups).toMatchObject([{ id: family.id, primaryGuestId: firstGuest.id }]);
  expect(directory.guests.filter(guest => guest.groupId === family.id)).toHaveLength(4);
  expect(directory.guests.find(guest => guest.id === firstGuest.id)).toMatchObject({ eventIds: [earlier.id], possibleDuplicate: true });
  expect(directory.guests.find(guest => guest.id === secondGuest.id)).toMatchObject({ eventIds: [], possibleDuplicate: true });
  await expect(saveGuest(created!.id, owner, { fullName: "Foreign event", eventIds: [foreignEvent.id] })).rejects.toMatchObject({ status: 422 });
  await expect(saveGuest(foreignWedding.id, owner, { fullName: "Foreign family", groupId: family.id })).rejects.toMatchObject({ status: 422 });
  await expect(readDirectory(created!.id, "unrelated")).rejects.toMatchObject({ status: 404 });
  await setEventInvitees(created!.id, outsider, earlier.id, { guestIds: [secondGuest.id] });
  await expect(saveGuest(created!.id, owner, { notes: "Stale", expectedVersion: firstGuest.version }, firstGuest.id))
    .rejects.toMatchObject({ status: 409 });
  const roster = await readDirectory(created!.id, owner);
  expect(roster.guests.find(guest => guest.id === firstGuest.id)?.eventIds).toEqual([]);
  expect(roster.guests.find(guest => guest.id === secondGuest.id)?.eventIds).toEqual([earlier.id]);
  const { createGuestInvitation, readGuestInvitation, revokeGuestInvitation, listGuestInvitations, saveGuestRsvp } =
    await import("@/modules/guests/invitations");
  const reception = await saveEvent(created!.id, owner, { ...ceremony, name: "Reception", instructions: "Private organizer note",
    startAt: new Date(Date.now() + 2 * 86_400_000).toISOString(), endAt: new Date(Date.now() + 3 * 86_400_000).toISOString() });
  await setEventInvitees(created!.id, owner, reception.id, { guestIds: [firstGuest.id, secondGuest.id] });
  const invitationInput = { kind: "family", guestGroupId: family.id, recipientGuestIds: [firstGuest.id, secondGuest.id],
    scopeEventIds: [earlier.id, reception.id], expiresAt: new Date(Date.now() + 86400000).toISOString(), message: "Join us!" };
  await expect(createGuestInvitation(created!.id, owner, { ...invitationInput, scopeEventIds: [foreignEvent.id] }))
    .rejects.toMatchObject({ status: 422 });
  const invitation = await createGuestInvitation(created!.id, outsider, invitationInput, "qa-invitation");
  const guestToken = new URL(invitation.shareUrl!).hash.slice(1);
  const invited = await readGuestInvitation(guestToken);
  expect(invited.recipients).toEqual([
    { guestId: firstGuest.id, displayName: "First Guest", eventIds: [reception.id] },
    { guestId: secondGuest.id, displayName: "Second Guest", eventIds: expect.arrayContaining([earlier.id, reception.id]) },
  ]);
  expect(JSON.stringify(invited)).not.toMatch(/@example\.test|Private organizer note/);
  const firstAnswer = { guestId: firstGuest.id, eventId: reception.id, status: "attending", expectedVersion: 0 };
  const secondAnswer = { ...firstAnswer, guestId: secondGuest.id, status: "undecided" };
  const uninvitedAnswer = { ...firstAnswer, eventId: earlier.id };
  await expect(saveGuestRsvp(guestToken, [firstAnswer, uninvitedAnswer])).rejects.toMatchObject({ status: 403 });
  expect(await db.collection("rsvpResponses").countDocuments({ weddingId })).toBe(0);
  const firstSave = await saveGuestRsvp(guestToken, [firstAnswer, secondAnswer]);
  expect(firstSave.results.map(row => [row.status, row.version])).toEqual([["attending", 1], ["undecided", 1]]);
  expect(await saveGuestRsvp(guestToken, [firstAnswer, secondAnswer])).toEqual(firstSave);
  expect(await db.collection("rsvpHistory").countDocuments({ weddingId })).toBe(2);
  const race = await Promise.allSettled(["declined", "attending"].map(status =>
    saveGuestRsvp(guestToken, [{ ...secondAnswer, status, expectedVersion: 1 }])));
  expect(race.filter(result => result.status === "fulfilled")).toHaveLength(1);
  expect(race.find(result => result.status === "rejected")).toMatchObject({ reason: { status: 409 } });
  expect(await db.collection("rsvpHistory").countDocuments({ weddingId })).toBe(3);
  expect((await readGuestInvitation(guestToken)).responses).toContainEqual(expect.objectContaining({
    guestId: secondGuest.id, eventId: reception.id, version: 2,
  }));
  await saveEvent(created!.id, owner, { visibility: "managersOnly" }, reception.id);
  expect((await readGuestInvitation(guestToken)).events.map(event => event.eventId)).toEqual([earlier.id]);
  await expect(saveGuestRsvp(guestToken, [firstAnswer])).rejects.toMatchObject({ status: 403 });
  await saveEvent(created!.id, owner, { visibility: "invitedOnly", status: "completed" }, reception.id);
  await expect(saveGuestRsvp(guestToken, [firstAnswer])).rejects.toMatchObject({ status: 409 });
  const replay = await createGuestInvitation(created!.id, outsider, invitationInput, "qa-invitation");
  expect(replay).toEqual({ invitationId: invitation.invitationId, alreadyCreated: true, status: "active" });
  expect(JSON.stringify(await listGuestInvitations(created!.id, owner))).not.toContain(guestToken);
  await expect(revokeGuestInvitation(foreignWedding.id, owner, invitation.invitationId)).rejects.toMatchObject({ status: 404 });
  await setEventInvitees(created!.id, owner, earlier.id, { guestIds: [firstGuest.id] });
  expect((await readGuestInvitation(guestToken)).events.map(event => event.eventId)).toEqual([reception.id]);
  await revokeGuestInvitation(created!.id, owner, invitation.invitationId);
  await expect(readGuestInvitation(guestToken)).rejects.toMatchObject({ status: 404 });
  await expect(saveGuestRsvp(guestToken, [firstAnswer])).rejects.toMatchObject({ status: 404 });
  const expiring = await createGuestInvitation(created!.id, owner, {
    kind: "singleEvent", recipientGuestIds: [firstGuest.id], scopeEventIds: [reception.id], expiresAt: invitationInput.expiresAt,
  });
  await db.collection("invitations").updateOne({ weddingId, _id: new ObjectId(expiring.invitationId) }, { $set: { expiresAt: new Date(0) } });
  await expect(readGuestInvitation(new URL(expiring.shareUrl!).hash.slice(1))).rejects.toMatchObject({ status: 404 });
  await saveGroup(created!.id, owner, { status: "archived", expectedVersion: familyWithContact.version }, family.id);
  const archived = await readDirectory(created!.id, owner);
  expect(archived.groups).toEqual([]);
  expect(archived.guests.every(guest => guest.groupId === null)).toBe(true);
  const retained = archived.guests.find(guest => guest.id === secondGuest.id)!;
  await saveGuest(created!.id, outsider, { status: "removed", expectedVersion: retained.version }, retained.id);
  expect(await db.collection("eventGuests").findOne({ weddingId, guestId: new ObjectId(retained.id) }))
    .toMatchObject({ status: "revoked" });
  const scopedInvite = { ...invite, grants: [{ ...view, scopeEventId: foreignEvent.id }] };
  const pendingPartner = await sendPartnerInvite(foreignWedding.id, creator, manager.email);
  await expect(sendManagerInvite(foreignWedding.id, creator, scopedInvite)).rejects.toMatchObject({ status: 409 });
  await cancelPartnerInvite(foreignWedding.id, owner, pendingPartner.inviteId);
  const pendingOrganizer = await sendManagerInvite(foreignWedding.id, creator, scopedInvite);
  await expect(sendPartnerInvite(foreignWedding.id, creator, manager.email))
    .rejects.toMatchObject({ status: 409, message: expect.stringContaining("organizer invitation") });
  await cancelManagerInvite(foreignWedding.id, owner, pendingOrganizer.inviteId);
  await expect(sendManagerInvite(created!.id, creator, { ...invite, grants: [{ ...view, scopeEventId: foreignEvent.id }] })).rejects.toMatchObject({ status: 422 });
  const cancelled = await sendManagerInvite(created!.id, creator, invite);
  const cancelledToken = lastToken();
  await expect(sendManagerInvite(created!.id, creator, invite)).rejects.toMatchObject({ status: 409 });
  await expect(recipientManagerInvite(cancelledToken, creator, true)).rejects.toMatchObject({ status: 403 });
  await expect(recipientManagerInvite(cancelledToken, { ...manager, emailVerified: false }, true)).rejects.toMatchObject({ status: 403 });
  await cancelManagerInvite(created!.id, owner, cancelled.inviteId);
  await expect(recipientManagerInvite(cancelledToken, manager, true)).rejects.toMatchObject({ status: 404 });
  await sendManagerInvite(created!.id, creator, invite);
  const managerToken = lastToken();
  const accepted = await Promise.allSettled([recipientInvite(managerToken, manager, true), recipientInvite(managerToken, manager, true)]);
  expect(accepted.filter(a => a.status === "fulfilled")).toHaveLength(1);
  expect(await getMyWedding(created!.id, manager.id)).toMatchObject({ myRole: "manager" });
  await expect(readDirectory(created!.id, manager.id)).rejects.toMatchObject({ status: 404 });
  expect((await readEvents(created!.id, manager.id)).map(e => e.id)).toEqual([earlier.id]);
  expect((await readEvents(created!.id, manager.id, { scheduled: true })).map(e => e.id)).toEqual([earlier.id]);
  await expect(readEvents(created!.id, manager.id, { eventId: saved.id })).rejects.toMatchObject({ status: 404 });
  await expect(readEvents(foreignWedding.id, manager.id)).rejects.toMatchObject({ status: 404 });
  await expect(saveEvent(created!.id, manager.id, ceremony)).rejects.toMatchObject({ status: 404 });
  await expect(saveEvent(created!.id, manager.id, { name: "Blocked" }, earlier.id)).rejects.toMatchObject({ status: 404 });
  const member = (await teamPanel(created!.id, owner)).members.find(m => m.role === "manager")!;
  await expect(teamPanel(created!.id, manager.id)).rejects.toMatchObject({ status: 404 });
  await expect(changeManager(created!.id, manager.id, member.id, { expectedVersion: member.version, grants: [] })).rejects.toMatchObject({ status: 404 });
  const editable = [view, { ...view, permissionKey: "events.edit" }];
  await changeManager(created!.id, outsider, member.id, { expectedVersion: member.version, grants: editable });
  await expect(changeManager(created!.id, owner, member.id, { expectedVersion: member.version, grants: [] })).rejects.toMatchObject({ status: 409 });
  await expect(saveEvent(created!.id, manager.id, { name: "Organizer edit", expectedVersion: 1 }, earlier.id)).resolves.toMatchObject({ name: "Organizer edit" });
  await expect(saveEvent(created!.id, manager.id, { name: "Blocked" }, saved.id)).rejects.toMatchObject({ status: 404 });
  const adminMember = (await teamPanel(created!.id, owner)).members.find(m => m.role === "admin")!;
  const { saveTask, listTasks, addTaskComment, listTaskComments } = await import("@/modules/planning/tasks");
  await expect(saveTask(created!.id, owner, { title: "Wrong ceremony", eventId: foreignEvent.id })).rejects.toMatchObject({ status: 422 });
  await expect(saveTask(created!.id, owner, { title: "Wrong assignee", assigneeMemberIds: [member.id] })).rejects.toMatchObject({ status: 422 });
  const task = await saveTask(created!.id, owner, {
    title: "Confirm the venue", eventId: earlier.id, assigneeMemberIds: [adminMember.id], dueAt: "2027-02-12T12:30:00Z",
  });
  await expect(listTasks(created!.id, manager.id)).rejects.toMatchObject({ status: 404 });
  await expect(addTaskComment(foreignWedding.id, owner, task.id, { body: "Cross-wedding comment" })).rejects.toMatchObject({ status: 404 });
  await addTaskComment(created!.id, outsider, task.id, { body: "Venue confirmed" });
  expect(await listTaskComments(created!.id, owner, task.id)).toMatchObject([{ body: "Venue confirmed" }]);
  expect((await getWeddingDashboard(created!.id, owner, dashboardTime))?.planning?.dueTasks)
    .toMatchObject([{ id: task.id, overdue: true }]);
  await expect(saveTask(created!.id, outsider, { expectedVersion: task.version, status: "completed" }, task.id))
    .resolves.toMatchObject({ title: task.title, status: "completed", assigneeMemberIds: [adminMember.id] });
  await expect(saveTask(created!.id, owner, { expectedVersion: task.version, status: "todo" }, task.id))
    .rejects.toMatchObject({ status: 409 });
  expect((await getWeddingDashboard(created!.id, owner, dashboardTime))?.planning?.dueTasks).toEqual([]);
  const { applyTaskTemplate, createTaskTemplate, listTaskTemplates } = await import("@/modules/planning/task-templates");
  const template = await createTaskTemplate(created!.id, owner, {
    name: "Family checklist", eventType: "Mehendi",
    items: [{ title: "Confirm refreshments", relativeDueDays: -2, priority: "high" }],
  });
  expect((await listTaskTemplates(created!.id, outsider)).some(item => item.id === template.id)).toBe(true);
  expect((await listTaskTemplates(foreignWedding.id, owner)).some(item => item.id === template.id)).toBe(false);
  const applyInput = { eventId: earlier.id, items: [{ key: "1", title: "Confirm family refreshments" }] };
  await expect(applyTaskTemplate(created!.id, manager.id, template.id, applyInput)).rejects.toMatchObject({ status: 404 });
  await expect(applyTaskTemplate(created!.id, owner, template.id, { eventId: foreignEvent.id })).rejects.toMatchObject({ status: 404 });
  const applications = await Promise.all([
    applyTaskTemplate(created!.id, owner, template.id, applyInput, "template-first"),
    applyTaskTemplate(created!.id, outsider, template.id, applyInput, "template-second"),
  ]);
  const ids = applications.flatMap(result => result.createdTaskIds);
  expect(ids).toHaveLength(1);
  expect(await applyTaskTemplate(created!.id, owner, template.id, applyInput, "template-first")).toEqual(applications[0]);
  await expect(applyTaskTemplate(created!.id, owner, template.id, { eventId: earlier.id }, "template-first"))
    .rejects.toMatchObject({ status: 409 });
  await expect(applyTaskTemplate(created!.id, outsider, template.id, {
    ...applyInput, items: [{ key: "1", title: "Another owner’s customization" }],
  }, "template-first")).resolves.toEqual({ createdTaskIds: [], alreadyApplied: true });
  expect(await db.collection("taskTemplateApplications").countDocuments({ weddingId, key: "template-first" })).toBe(2);
  const imported = await saveTask(created!.id, outsider, {
    expectedVersion: 1, title: "Refreshments are confirmed", status: "completed", eventId: null,
  }, ids[0]);
  expect(imported).toMatchObject({ title: "Refreshments are confirmed", status: "completed", priority: "high" });
  expect(await applyTaskTemplate(created!.id, owner, template.id, applyInput))
    .toEqual({ createdTaskIds: [], alreadyApplied: true });
  await expect(changeManager(created!.id, owner, adminMember.id, { expectedVersion: 0, grants: [] }, true)).rejects.toMatchObject({ status: 404 });
  await changeManager(created!.id, owner, member.id, { expectedVersion: member.version + 1, grants: [] }, true);
  await expect(readEvents(created!.id, manager.id)).rejects.toMatchObject({ status: 404 });
  expect(await getMyWedding(created!.id, manager.id)).toBeNull();
  expect(await db.collection("memberPermissions").countDocuments({ weddingId, memberId: new ObjectId(member.id) })).toBe(0);
  expect(await db.collection("auditEvents").countDocuments({ weddingId, action: "members.permissionsChanged" })).toBe(1);
  expect(await db.collection("auditEvents").countDocuments({ weddingId, action: "members.revoked" })).toBe(1);
  await sendManagerInvite(created!.id, creator, invite);
  await recipientManagerInvite(lastToken(), manager, true);
  expect((await teamPanel(created!.id, owner)).members.find(m => m.role === "manager")?.id).toBe(member.id);
  const returned = (await teamPanel(created!.id, owner)).members.find(m => m.role === "manager")!;
  await changeManager(created!.id, owner, member.id, { expectedVersion: returned.version, grants: [
    { permissionKey: "events.view", scopeType: "wedding" }, { permissionKey: "events.edit", scopeType: "wedding" },
  ] });
  const newCeremony = await saveEvent(created!.id, manager.id, { ...ceremony, name: "Organizer-created ceremony" });
  expect((await readEvents(created!.id, manager.id)).some(e => e.id === newCeremony.id)).toBe(true);
  const retryRecipient = "manager-retry-" + run + "@example.test";
  mail.mockRejectedValueOnce(new Error("Synthetic delivery failure"));
  await expect(sendManagerInvite(created!.id, creator, { ...invite, email: retryRecipient })).rejects.toMatchObject({ status: 503 });
  const failedManagerInvite = (await teamPanel(created!.id, owner)).invitations.find(i => i.email === retryRecipient)!;
  expect(failedManagerInvite.failed).toBe(true);
  await expect(sendManagerInvite(created!.id, creator, { ...invite, email: retryRecipient, replaceId: failedManagerInvite.id })).rejects.toMatchObject({ status: 429 });
  await db.collection("memberInvites").updateOne({ _id: new ObjectId(failedManagerInvite.id) }, { $set: { createdAt: new Date(Date.now() - 61000) } });
  const replaced = await sendManagerInvite(created!.id, creator, { ...invite, email: retryRecipient, replaceId: failedManagerInvite.id });
  const expiredManagerToken = lastToken();
  await db.collection("memberInvites").updateOne({ _id: new ObjectId(replaced.inviteId) }, { $set: { expiresAt: new Date(0) } });
  await expect(recipientManagerInvite(expiredManagerToken, { ...manager, email: retryRecipient }, true)).rejects.toMatchObject({ status: 404 });
}, 150000);
