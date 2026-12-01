import { taskRequest, type TaskContext } from "@/modules/planning/tasks-http";

export function GET(request: Request, context: TaskContext) {
  return taskRequest(request, context, true);
}

export function POST(request: Request, context: TaskContext) {
  return taskRequest(request, context, true);
}
