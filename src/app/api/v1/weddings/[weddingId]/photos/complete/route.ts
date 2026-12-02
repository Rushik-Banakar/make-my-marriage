import { memberMediaRequest, type MediaParams } from "@/modules/media/http";

export function POST(request: Request, context: MediaParams) {
  return memberMediaRequest(request, context, "complete");
}
