import { memberMediaRequest, type MediaParams } from "@/modules/media/http";

export function GET(request: Request, context: MediaParams) {
  return memberMediaRequest(request, context, "albums");
}

export function POST(request: Request, context: MediaParams) {
  return memberMediaRequest(request, context, "albums");
}
