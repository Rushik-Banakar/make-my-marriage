import type { ReactNode } from "react";
import { SessionRenewal } from "@/components/account/session-renewal";

export default function OrganizerLayout({ children }: { children: ReactNode }) {
  return <>{children}<SessionRenewal /></>;
}
