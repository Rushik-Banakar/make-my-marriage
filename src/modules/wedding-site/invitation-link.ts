import { invitationToken } from "@/modules/guests/invitation-schema";

export function privateInvitationPath(value: string, origin: string) {
  const trimmed = value.trim();
  const token = invitationToken.safeParse(trimmed);
  if (token.success) return "/invite#" + token.data;
  if (!URL.canParse(trimmed)) return null;
  const url = new URL(trimmed);
  if (url.origin !== origin || url.pathname !== "/invite" || url.search || url.username || url.password) return null;
  const fromLink = invitationToken.safeParse(url.hash.slice(1));
  return fromLink.success ? "/invite#" + fromLink.data : null;
}
