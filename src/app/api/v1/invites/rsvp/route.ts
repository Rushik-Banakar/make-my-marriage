import { publicRsvp } from "@/modules/guests/invitations-http";

export function PUT(request: Request) {
  return publicRsvp(request);
}
