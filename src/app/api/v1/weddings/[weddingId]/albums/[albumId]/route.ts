import { memberMediaRequest, type MediaParams } from "@/modules/media/http";

export function GET(request: Request, context: MediaParams) {
  return memberMediaRequest(request, context, "album");
}

export function PATCH(request: Request, context: MediaParams) {
  return memberMediaRequest(request, context, "album");
}
