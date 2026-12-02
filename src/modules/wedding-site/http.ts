import { ZodError } from "zod";
import { getSession } from "@/lib/auth/server";
import { readAuthEnvironment } from "@/lib/auth/config";
import { readJsonBody, RequestBodyError } from "@/lib/http/json-body";
import { withRequestLog } from "@/lib/http/request-log";
import { apiError, apiSuccess } from "@/lib/http/responses";
import { changeSitePublication, readPublishedSite, readSiteEditor, saveSiteDraft, SiteError } from "@/modules/wedding-site/site";

export type SiteContext = { params: Promise<{ weddingId: string }> };

export function siteRequest(request: Request, context: SiteContext, publication = false) {
  return withRequestLog(request, publication ? "weddingSite.publication" : "weddingSite.draft", async () => {
    try {
      const session = await getSession(request.headers);
      if (!session) return apiError(401, "AUTH_REQUIRED", "Sign in to edit the wedding website.");
      const { weddingId } = await context.params;
      const actor = session.user.id;
      if (request.method === "GET") return apiSuccess(await readSiteEditor(weddingId, actor));
      const config = readAuthEnvironment();
      if (!config || request.headers.get("origin") !== new URL(config.BETTER_AUTH_URL).origin)
        return apiError(403, "INVALID_ORIGIN", "Open the editor from the wedding workspace.");
      const body = await readJsonBody(request);
      return apiSuccess(await (publication ? changeSitePublication(weddingId, actor, body) : saveSiteDraft(weddingId, actor, body)));
    } catch (error) {
      if (error instanceof ZodError) return apiError(422, "VALIDATION_FAILED", error.issues[0].message);
      if (error instanceof SiteError || error instanceof RequestBodyError) return apiError(error.status, error.code, error.message);
      return apiError(503, "DEPENDENCY_UNAVAILABLE", "Wedding website editing is temporarily unavailable.");
    }
  });
}

export async function publicSiteResponse(slug: string) {
  try {
    const content = await readPublishedSite(slug);
    return content ? apiSuccess(content) : apiError(404, "SITE_NOT_FOUND", "Wedding website unavailable.");
  } catch {
    return apiError(503, "DEPENDENCY_UNAVAILABLE", "Wedding websites are temporarily unavailable.");
  }
}
