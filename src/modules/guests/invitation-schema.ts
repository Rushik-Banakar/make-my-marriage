import { z } from "zod";

const id = z.string().regex(/^[a-f0-9]{24}$/i).transform(value => value.toLowerCase());
const distinct = (ids: string[]) => new Set(ids).size === ids.length;
export const invitationInput = z.strictObject({
  kind: z.enum(["family", "individual", "singleEvent"]),
  guestGroupId: id.optional(),
  recipientGuestIds: z.array(id).min(1).max(50).refine(distinct, "Choose each guest once."),
  scopeEventIds: z.array(id).min(1).max(100).refine(distinct, "Choose each ceremony once."),
  expiresAt: z.iso.datetime({ offset: true }),
  headline: z.string().trim().max(120).default(""),
  message: z.string().trim().max(2000).default(""),
}).superRefine((value, context) => {
  if (value.kind === "family" && !value.guestGroupId ||
    value.kind === "individual" && (value.recipientGuestIds.length !== 1 || value.guestGroupId) ||
    value.kind === "singleEvent" && (value.scopeEventIds.length !== 1 || value.recipientGuestIds.length > 1 && !value.guestGroupId)) {
    context.addIssue({ code: "custom", message: "Choose an individual or household and the appropriate ceremonies." });
  }
});
export const invitationToken = z.string().regex(/^[a-f0-9]{64}$/);
export const invitationKinds = { family: "Household", individual: "Individual", singleEvent: "Single ceremony" } as const;

export const rsvpStatus = z.enum(["attending", "declined", "undecided"]);
export type RsvpStatus = z.infer<typeof rsvpStatus>;
export const rsvpLabels = { attending: "Attending", declined: "Declined", undecided: "Undecided", pending: "Pending" } as const;
export const rsvpPairKey = ({ guestId, eventId }: { guestId: string; eventId: string }) => `${guestId}:${eventId}`;
export const rsvpResponses = z.array(z.strictObject({
  guestId: id, eventId: id, status: rsvpStatus, expectedVersion: z.number().int().min(0),
})).min(1).max(5000).refine(rows => distinct(rows.map(rsvpPairKey)), "Submit only one response per guest and ceremony.");
export type RsvpResult = { guestId: string; eventId: string; status: RsvpStatus; version: number };

export type GuestInvitationView = {
  invitationId: string;
  weddingTitle: string;
  headline: string;
  message: string;
  timezone: string;
  expiresAt: string;
  recipients: { guestId: string; displayName: string; eventIds: string[] }[];
  events: { eventId: string; name: string; startAt: string; endAt: string; venue?: string; address?: string;
    dressCode?: string; rsvpOpen: boolean; rsvpClosesAt: string }[];
  responses: (Omit<RsvpResult, "status"> & { status: RsvpStatus | "pending" })[];
};
