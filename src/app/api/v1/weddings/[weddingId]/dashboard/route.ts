import { getSession } from "@/lib/auth/server";
import { withRequestLog } from "@/lib/http/request-log";
import { apiError, apiSuccess } from "@/lib/http/responses";
import { getWeddingDashboard } from "@/modules/weddings/dashboard";

export function GET(request: Request, { params }: { params: Promise<{ weddingId: string }> }) {
  return withRequestLog(request, "weddings.dashboard", async () => {
    try {
      const session = await getSession(request.headers);
      if (!session) return apiError(401, "AUTH_REQUIRED", "Sign in to view the wedding dashboard.");
      const { weddingId } = await params;
      const dashboard = await getWeddingDashboard(weddingId, session.user.id);
      if (!dashboard) return apiError(404, "WEDDING_NOT_FOUND", "Wedding unavailable.");
      return apiSuccess(dashboard);
    } catch {
      return apiError(503, "DEPENDENCY_UNAVAILABLE", "The wedding dashboard is temporarily unavailable.");
    }
  });
}
