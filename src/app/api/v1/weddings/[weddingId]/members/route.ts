import { inviteRequest } from "@/modules/weddings/invite-http";
import { teamPanel } from "@/modules/weddings/team";
export function GET(request: Request, { params }: { params: Promise<{ weddingId: string }> }) {
  return inviteRequest(request, "members.list", async user => teamPanel((await params).weddingId, user.id));
}
