import { taskRequest, type TaskContext } from "@/modules/planning/tasks-http";

export function GET(request: Request, context: TaskContext) {
  return taskRequest(request, context, false);
}

export function PATCH(request: Request, context: TaskContext) {
  return taskRequest(request, context, false);
}
