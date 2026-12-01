import { z } from "zod";
import { inviteBody, inviteRequest } from "@/modules/weddings/invite-http";
import { cancelPartnerInvite, partnerPanel, sendPartnerInvite } from "@/modules/weddings/partner-invites";
import { sendManagerInvite, teamPanel } from "@/modules/weddings/team";
type Context = { params: Promise<{ weddingId: string }> };

export function GET(request: Request, { params }: Context) {
  return inviteRequest(request, "memberInvites.list", async user => {
    const { invitation } = await partnerPanel((await params).weddingId, user.id);
    const team = await teamPanel((await params).weddingId, user.id);
    return { items: [...(invitation ? [{ ...invitation, role: "admin" }] : []), ...team.invitations.map(i => ({ ...i, role: "manager" }))] };
  });
}

export function POST(request: Request, { params }: Context) {
  return inviteRequest(request, "memberInvites.send", async user => {
    const body = await inviteBody(request);
    if (body && typeof body === "object" && "role" in body && body.role === "manager")
      return sendManagerInvite((await params).weddingId, user, body);
    const input = z.strictObject({ email: z.string(), role: z.literal("admin"), replaceId: z.string().optional() }).parse(body);
    return sendPartnerInvite((await params).weddingId, user, input.email, input.replaceId);
  }, 201);
}
export function DELETE(request: Request, { params }: Context) {
  return inviteRequest(request, "memberInvites.cancel", async user => {
    const { inviteId } = z.strictObject({ inviteId: z.string() }).parse(await inviteBody(request));
    return cancelPartnerInvite((await params).weddingId, user.id, inviteId);
  });
}
