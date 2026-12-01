import { z } from "zod";
import { inviteBody, inviteRequest } from "@/modules/weddings/invite-http";
import { changeManager } from "@/modules/weddings/team";
export function POST(request: Request, { params }: { params: Promise<{ weddingId: string; memberId: string }> }) {
  return inviteRequest(request, "members.revoke", async user => {
    const { weddingId, memberId } = await params;
    const input = z.strictObject({ expectedVersion: z.number().int().nonnegative() }).parse(await inviteBody(request));
    return changeManager(weddingId, user.id, memberId, { ...input, grants: [] }, true);
  });
}
