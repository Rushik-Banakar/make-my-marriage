import { z, ZodError } from "zod";
import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { MongoServerError } from "mongodb";
import { getSession } from "@/lib/auth/server";
import { readAuthEnvironment } from "@/lib/auth/config";
import { getDatabase } from "@/lib/db/mongodb";
import { withRequestLog } from "@/lib/http/request-log";
import { readJsonBody, RequestBodyError } from "@/lib/http/json-body";
import { apiSuccess, apiError } from "@/lib/http/responses";
import { createGuestInvitation, listGuestInvitations, readGuestInvitation, revokeGuestInvitation,
  saveGuestRsvp, InvitationError } from "@/modules/guests/invitations";

type Context = { params: Promise<{ weddingId: string; invitationId?: string }> };
function errorResponse(error: unknown) {
  if (error instanceof ZodError) return apiError(422, "VALIDATION_FAILED", error.issues[0].message);
  if (error instanceof RequestBodyError) return apiError(error.status, error.code, error.message);
  if (error instanceof InvitationError) return apiError(error.status, "INVITATION_ERROR", error.message);
  return apiError(503, "DEPENDENCY_UNAVAILABLE", "Invitations are temporarily unavailable.");
}
export function manageGuestInvitations(request: Request, context: Context) {
  return withRequestLog(request, "guests.invitations", async () => {
    try {
      const session = await getSession(request.headers);
      if (!session) return apiError(401, "AUTH_REQUIRED", "Sign in to manage invitations.");
      const { weddingId, invitationId } = await context.params;
      const actor = session.user.id;
      if (request.method === "GET") return apiSuccess(await listGuestInvitations(weddingId, actor));
      const config = readAuthEnvironment();
      if (!config || request.headers.get("origin") !== new URL(config.BETTER_AUTH_URL).origin)
        return apiError(403, "INVALID_ORIGIN", "Open this form from the wedding workspace.");
      if (invitationId) return apiSuccess(await revokeGuestInvitation(weddingId, actor, invitationId));
      const invitation = await createGuestInvitation(weddingId, actor, await readJsonBody(request), request.headers.get("Idempotency-Key"));
      return apiSuccess(invitation, undefined, { status: invitation.alreadyCreated ? 200 : 201 });
    } catch (error) { return errorResponse(error); }
  });
}
export async function publicInvitation(request: Request, token?: string) {
  return guestResponse(async () => {
    const lookup = token ?? z.strictObject({ token: z.string() }).parse(await readJsonBody(request, 512)).token;
    await limitGuestRequest("lookup", clientBucket(request), 60, 15);
    return apiSuccess(await readGuestInvitation(lookup));
  });
}

export async function publicRsvp(request: Request, token?: string) {
  return guestResponse(async () => {
    const body = await readJsonBody(request, 750_000);
    const fields = z.strictObject({ token: z.string(), responses: z.unknown() });
    const parsed = token === undefined
      ? fields.parse(body)
      : { ...fields.omit({ token: true }).parse(body), token };
    const lookup = parsed.token;
    if (!/^[a-f0-9]{64}$/.test(lookup)) throw new InvitationError(404, "This invitation is unavailable.");
    await limitGuestRequest("rsvp-ip", clientBucket(request), 60, 5);
    await limitGuestRequest("rsvp", lookup, 10, 5);
    return apiSuccess(await saveGuestRsvp(lookup, parsed.responses));
  });
}

async function guestResponse(run: () => Promise<Response>) {
  let response;
  try { response = await run(); }
  catch (error) { response = errorResponse(error); }
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

function clientBucket(request: Request) {
  const ip = process.env.VERCEL === "1" ? request.headers.get("x-vercel-forwarded-for")?.trim() : undefined;
  return ip && isIP(ip) ? ip : "unknown";
}

async function limitGuestRequest(action: string, identifier: string, max: number, minutes: number) {
  const config = readAuthEnvironment();
  if (!config) throw new Error("Invitation configuration unavailable.");
  const interval = minutes * 60_000;
  const window = Math.floor(Date.now() / interval);
  const expiresAt = new Date((window + 1) * interval);
  const hash = createHmac("sha256", config.BETTER_AUTH_SECRET).update(`guest-rate:${action}:${identifier}`).digest("hex");
  const _id = `${hash}:${window}`;
  const db = await getDatabase();
  const collection = db.collection<{ _id: string; count: number; expiresAt: Date }>("guestInvitationLimits");
  const update = () => collection.findOneAndUpdate({ _id }, [
    { $set: { count: { $min: [{ $add: [{ $ifNull: ["$count", 0] }, 1] }, max + 1] }, expiresAt } },
  ], { upsert: true, returnDocument: "after" });
  let row;
  try { row = await update(); }
  catch (error) {
    if (!(error instanceof MongoServerError) || error.code !== 11000) throw error;
    row = await update();
  }
  if (!row) throw new Error("Invitation rate limit unavailable.");
  if (row.count > max) throw new RequestBodyError(429, "RATE_LIMITED", "Too many attempts. Wait a few minutes and try again.");
}
