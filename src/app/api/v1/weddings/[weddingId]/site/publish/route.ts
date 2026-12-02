import { siteRequest, type SiteContext } from "@/modules/wedding-site/http";

export function POST(request: Request, context: SiteContext) {
  return siteRequest(request, context, true);
}
