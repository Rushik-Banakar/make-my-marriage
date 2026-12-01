import { publicInvitation } from "@/modules/guests/invitations-http";

export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  return publicInvitation(request, (await params).token);
}
