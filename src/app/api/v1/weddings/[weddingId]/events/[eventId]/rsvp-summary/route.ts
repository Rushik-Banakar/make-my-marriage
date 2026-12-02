import { getSession } from "@/lib/auth/server";
import { withRequestLog } from "@/lib/http/request-log";
import { apiError, apiSuccess } from "@/lib/http/responses";
import { readRsvpSummary } from "@/modules/guests/rsvp-analytics";

export function GET(request: Request, { params }: { params: Promise<{ weddingId: string; eventId: string }> }) {
  return withRequestLog(request, "guests.rsvp-summary", async () => {
    try {
      const session = await getSession(request.headers);
      if (!session) return apiError(401, "AUTH_REQUIRED", "Sign in to view RSVP analytics.");
      const { weddingId, eventId } = await params;
      const summary = await readRsvpSummary(weddingId, session.user.id, eventId);
      return summary ? apiSuccess(summary) : apiError(404, "CEREMONY_NOT_FOUND", "Ceremony unavailable.");
    } catch {
      return apiError(503, "DEPENDENCY_UNAVAILABLE", "RSVP analytics are temporarily unavailable.");
    }
  });
}
