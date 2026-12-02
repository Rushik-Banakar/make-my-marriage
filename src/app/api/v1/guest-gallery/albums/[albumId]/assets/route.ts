import type { NextRequest } from "next/server";
import { galleryRequest } from "@/modules/media/http";

export async function GET(request: NextRequest, { params }: { params: Promise<{ albumId: string }> }) {
  return galleryRequest(request, "assets", (await params).albumId);
}
