import { expect, it } from "vitest";
import { privateInvitationPath } from "@/modules/wedding-site/invitation-link";
import { publicSitePath, siteDraftSchema } from "@/modules/wedding-site/schema";

it("accepts public HTTPS cover locations and rejects credentials, signing queries and local hosts", () => {
  const cover = siteDraftSchema.shape.coverUrl;
  expect(cover.parse("https://images.example.com/wedding.jpg")).toBe("https://images.example.com/wedding.jpg");
  for (const url of ["javascript:alert(1)", "data:image/svg+xml,test", "http://images.example.com/a.jpg",
    "https://localhost/photo.jpg", "https://127.0.0.1/photo.jpg", "https://images.example.com/a.jpg?signature=secret",
    "https://owner:password@images.example.com/photo.jpg"]) expect(cover.safeParse(url).success).toBe(false);
  expect(publicSitePath("asha-neel")).toBe("/w/asha-neel");
});

it("keeps an existing invitation in a same-site URL fragment", () => {
  const token = "a".repeat(64);
  const origin = "http://localhost:3000";
  expect(privateInvitationPath(token, origin)).toBe("/invite#" + token);
  expect(privateInvitationPath(origin + "/invite#" + token, origin)).toBe("/invite#" + token);
  expect(privateInvitationPath("https://other.example/invite#" + token, origin)).toBeNull();
  expect(privateInvitationPath(origin + "/invite?token=" + token, origin)).toBeNull();
  expect(privateInvitationPath(origin + "/w/asha-neel#" + token, origin)).toBeNull();
  expect(privateInvitationPath("SHARMA26", origin)).toBeNull();
});
