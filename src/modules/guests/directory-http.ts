import { ZodError } from "zod";
import { getSession } from "@/lib/auth/server";
import { readAuthEnvironment } from "@/lib/auth/config";
import { readJsonBody, RequestBodyError } from "@/lib/http/json-body";
import { apiError, apiSuccess } from "@/lib/http/responses";
import { withRequestLog } from "@/lib/http/request-log";
import { DirectoryError, readDirectory, saveGroup, saveGuest, setEventInvitees } from "@/modules/guests/directory";

type Context = { params: Promise<{ weddingId: string; groupId?: string; guestId?: string; eventId?: string }> };
export function directoryRequest(request: Request, context: Context, area: "guests" | "guestGroups" | "invitees") {
  return withRequestLog(request, "directory." + area, async () => {
    try {
      const session = await getSession(request.headers);
      if (!session) return apiError(401, "AUTH_REQUIRED", "Sign in to view the guest directory.");
      const { weddingId, guestId, groupId, eventId } = await context.params;
      const actor = session.user.id;
      const recordId = guestId ?? groupId;
      if (request.method === "GET") {
        const directory = await readDirectory(weddingId, actor);
        const records = area === "guests" ? directory.guests : directory.groups;
        if (!recordId) return apiSuccess(records);
        const record = records.find(item => item.id === recordId.toLowerCase());
        return record ? apiSuccess(record) : apiError(404, "RESOURCE_NOT_FOUND", "Directory record unavailable.");
      }
      const config = readAuthEnvironment();
      if (!config || request.headers.get("origin") !== new URL(config.BETTER_AUTH_URL).origin)
        return apiError(403, "INVALID_ORIGIN", "Open this form from the wedding workspace.");
      const input = await readJsonBody(request);
      if (area === "invitees" && eventId) return apiSuccess(await setEventInvitees(weddingId, actor, eventId, input));
      const save = area === "guests" ? saveGuest : saveGroup;
      return apiSuccess(await save(weddingId, actor, input, recordId), undefined, { status: recordId ? 200 : 201 });
    } catch (error) {
      if (error instanceof ZodError) return apiError(422, "VALIDATION_FAILED", error.issues[0].message);
      if (error instanceof RequestBodyError) return apiError(error.status, error.code, error.message);
      if (error instanceof DirectoryError) return apiError(error.status, "DIRECTORY_ERROR", error.message);
      return apiError(503, "DEPENDENCY_UNAVAILABLE", "The guest directory is temporarily unavailable.");
    }
  });
}
export const guestRequest = (request: Request, context: Context) => directoryRequest(request, context, "guests");
export const guestGroupRequest = (request: Request, context: Context) => directoryRequest(request, context, "guestGroups");
export const eventInviteesRequest = (request: Request, context: Context) => directoryRequest(request, context, "invitees");
