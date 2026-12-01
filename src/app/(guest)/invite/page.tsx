import { AccountBrand } from "@/components/account/account-brand";
import { GuestInvitation } from "@/components/guests/guest-invitation";
import "@/components/account/account.css";
import "@/components/guests/invitations.css";

export const metadata = {
  title: "Wedding Invitation — Make My Marriage",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};

export default function InvitationPage() {
  return <div className="account-app"><header className="account-header"><AccountBrand /></header>
    <main className="weddings-main invite-pass"><GuestInvitation /></main></div>;
}
