import { z, ZodError } from "zod";
import { getSession } from "@/lib/auth/server";
import { readAuthEnvironment } from "@/lib/auth/config";
import { withRequestLog } from "@/lib/http/request-log";
import { readJsonBody, RequestBodyError } from "@/lib/http/json-body";
import { apiSuccess, apiError } from "@/lib/http/responses";
import { createGuestInvitation, listGuestInvitations, readGuestInvitation, revokeGuestInvitation, InvitationError } from "@/modules/guests/invitations";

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
  let response;
  try {
    const lookup = token ?? z.strictObject({ token: z.string() }).parse(await readJsonBody(request, 512)).token;
    response = apiSuccess(await readGuestInvitation(lookup));
  } catch (error) { response = errorResponse(error); }
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}
