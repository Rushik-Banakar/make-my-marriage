import { publicRsvp } from "@/modules/guests/invitations-http";

export async function PUT(request: Request, { params }: { params: Promise<{ token: string }> }) {
  return publicRsvp(request, (await params).token);
}
