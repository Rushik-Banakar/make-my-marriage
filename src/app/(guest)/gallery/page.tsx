import { AccountBrand } from "@/components/account/account-brand";
import { GuestGallery } from "@/components/media/guest-gallery";
import "@/components/account/account.css";
import "@/components/media/media.css";

export const metadata = { title: "Private Wedding Gallery — Make My Marriage", robots: { index: false, follow: false },
  referrer: "no-referrer" as const };

export default function GalleryPage() {
  return <div className="account-app"><header className="account-header"><AccountBrand /></header>
    <main className="weddings-main media-main"><GuestGallery /></main></div>;
}
