import type { NextRequest } from "next/server";
import { galleryRequest } from "@/modules/media/http";

export function POST(request: NextRequest) {
  return galleryRequest(request, "challenge");
}
