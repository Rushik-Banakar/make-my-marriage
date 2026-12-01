import { ZodError } from "zod";
import { getSession } from "@/lib/auth/server";
import { readAuthEnvironment } from "@/lib/auth/config";
import { readJsonBody, RequestBodyError } from "@/lib/http/json-body";
import { withRequestLog } from "@/lib/http/request-log";
import { apiError, apiSuccess } from "@/lib/http/responses";
import { applyTaskTemplate, createTaskTemplate, listTaskTemplates } from "@/modules/planning/task-templates";
import { TaskError } from "@/modules/planning/tasks";

type Context = { params: Promise<{ weddingId: string; templateId?: string }> };
export function templateRequest(request: Request, context: Context) {
  return withRequestLog(request, "planning.taskTemplates", async () => {
    try {
      const session = await getSession(request.headers);
      if (!session) return apiError(401, "AUTH_REQUIRED", "Sign in to use task templates.");
      const { weddingId, templateId } = await context.params;
      const actor = session.user.id;
      if (request.method === "GET") return apiSuccess(await listTaskTemplates(weddingId, actor));
      const config = readAuthEnvironment();
      if (!config || request.headers.get("origin") !== new URL(config.BETTER_AUTH_URL).origin)
        return apiError(403, "INVALID_ORIGIN", "Open this form from the wedding workspace.");
      const input = await readJsonBody(request);
      if (!templateId) return apiSuccess(await createTaskTemplate(weddingId, actor, input), undefined, { status: 201 });
      const result = await applyTaskTemplate(weddingId, actor, templateId, input, request.headers.get("Idempotency-Key"));
      return apiSuccess(result, undefined, { status: result.alreadyApplied ? 200 : 201 });
    } catch (error) {
      if (error instanceof ZodError) return apiError(422, "VALIDATION_FAILED", error.issues[0].message);
      if (error instanceof RequestBodyError) return apiError(error.status, error.code, error.message);
      if (error instanceof TaskError) return apiError(error.status, "TASK_TEMPLATE_ERROR", error.message);
      return apiError(503, "DEPENDENCY_UNAVAILABLE", "Task templates are temporarily unavailable.");
    }
  });
}
