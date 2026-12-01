import { inviteRequest } from "@/modules/weddings/invite-http";
import { cancelPartnerInvite } from "@/modules/weddings/partner-invites";
import { cancelManagerInvite, TeamError } from "@/modules/weddings/team";

type Context = { params: Promise<{ weddingId: string; inviteId: string }> };

export function POST(request: Request, { params }: Context) {
  return inviteRequest(request, "memberInvites.cancel", async user => {
    const { weddingId, inviteId } = await params;
    try { return await cancelManagerInvite(weddingId, user.id, inviteId); }
    catch (error) { if (!(error instanceof TeamError) || error.status !== 404) throw error; }
    return cancelPartnerInvite(weddingId, user.id, inviteId);
  });
}
