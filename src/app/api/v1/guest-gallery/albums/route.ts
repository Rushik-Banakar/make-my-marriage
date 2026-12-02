import type { NextRequest } from "next/server";
import { galleryRequest } from "@/modules/media/http";

export function GET(request: NextRequest) {
  return galleryRequest(request, "albums");
}
