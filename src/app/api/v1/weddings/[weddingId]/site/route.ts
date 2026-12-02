import { siteRequest, type SiteContext } from "@/modules/wedding-site/http";

export function GET(request: Request, context: SiteContext) {
  return siteRequest(request, context);
}

export function PUT(request: Request, context: SiteContext) {
  return siteRequest(request, context);
}
