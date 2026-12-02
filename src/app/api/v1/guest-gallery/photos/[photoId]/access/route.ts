import type { NextRequest } from "next/server";
import { galleryRequest } from "@/modules/media/http";

export async function GET(request: NextRequest, { params }: { params: Promise<{ photoId: string }> }) {
  return galleryRequest(request, "photo", (await params).photoId);
}
