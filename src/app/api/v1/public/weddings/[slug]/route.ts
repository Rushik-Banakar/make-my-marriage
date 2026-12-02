import { publicSiteResponse } from "@/modules/wedding-site/http";

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  return publicSiteResponse((await params).slug);
}
