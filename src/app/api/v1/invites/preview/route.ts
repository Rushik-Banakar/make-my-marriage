import { publicInvitation } from "@/modules/guests/invitations-http";

export function POST(request: Request) {
  return publicInvitation(request);
}
