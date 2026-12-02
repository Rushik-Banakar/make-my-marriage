import { memberMediaRequest, type MediaParams } from "@/modules/media/http";

export function DELETE(request: Request, context: MediaParams) {
  return memberMediaRequest(request, context, "delete");
}
