import { inviteBody, inviteRequest } from "@/modules/weddings/invite-http";
import { changeManager } from "@/modules/weddings/team";
export function PUT(request: Request, { params }: { params: Promise<{ weddingId: string; memberId: string }> }) {
  return inviteRequest(request, "members.permissions", async user => {
    const { weddingId, memberId } = await params;
    return changeManager(weddingId, user.id, memberId, await inviteBody(request));
  });
}
