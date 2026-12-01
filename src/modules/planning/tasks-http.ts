import { ZodError } from "zod";
import { getSession } from "@/lib/auth/server";
import { readAuthEnvironment } from "@/lib/auth/config";
import { readJsonBody, RequestBodyError } from "@/lib/http/json-body";
import { withRequestLog } from "@/lib/http/request-log";
import { apiError, apiSuccess } from "@/lib/http/responses";
import { addTaskComment, getTask, listTaskComments, listTasks, saveTask, TaskError } from "@/modules/planning/tasks";

export type TaskContext = { params: Promise<{ weddingId: string; taskId?: string }> };
export function taskRequest(request: Request, context: TaskContext, comments = false) {
  return withRequestLog(request, comments ? "planning.taskComments" : "planning.tasks", async () => {
    try {
      const session = await getSession(request.headers);
      if (!session) return apiError(401, "AUTH_REQUIRED", "Sign in to view tasks.");
      const { weddingId, taskId } = await context.params;
      const actor = session.user.id;
      if (request.method === "GET") {
        if (comments && taskId) return apiSuccess(await listTaskComments(weddingId, actor, taskId));
        return apiSuccess(taskId ? await getTask(weddingId, actor, taskId) : await listTasks(weddingId, actor));
      }
      const config = readAuthEnvironment();
      if (!config || request.headers.get("origin") !== new URL(config.BETTER_AUTH_URL).origin)
        return apiError(403, "INVALID_ORIGIN", "Open this form from the wedding workspace.");
      const input = await readJsonBody(request);
      if (comments && taskId) return apiSuccess(await addTaskComment(weddingId, actor, taskId, input), undefined, { status: 201 });
      return apiSuccess(await saveTask(weddingId, actor, input, taskId), undefined, { status: taskId ? 200 : 201 });
    } catch (error) {
      if (error instanceof ZodError) return apiError(422, "VALIDATION_FAILED", error.issues[0].message);
      if (error instanceof RequestBodyError) return apiError(error.status, error.code, error.message);
      if (error instanceof TaskError) return apiError(error.status, "TASK_ERROR", error.message);
      return apiError(503, "DEPENDENCY_UNAVAILABLE", "Tasks are temporarily unavailable.");
    }
  });
}
