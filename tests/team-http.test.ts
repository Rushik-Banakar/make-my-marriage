import { beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({ session: vi.fn(), change: vi.fn(), send: vi.fn() }));
vi.mock("@/lib/auth/server", () => ({ getSession: mocks.session }));
vi.mock("@/lib/auth/config", () => ({ readAuthEnvironment: () => ({ BETTER_AUTH_URL: "http://localhost:3000" }) }));
vi.mock("@/lib/http/request-log", () => ({ withRequestLog: (_request: Request, _route: string, work: () => Promise<Response>) => work() }));
vi.mock("@/modules/weddings/team", () => ({ changeManager: mocks.change, sendManagerInvite: mocks.send, teamPanel: vi.fn(), TeamError: class extends Error {} }));
vi.mock("@/modules/weddings/partner-invites", () => ({ InviteError: class extends Error {}, sendPartnerInvite: vi.fn(), partnerPanel: vi.fn(), cancelPartnerInvite: vi.fn() }));
import { PUT } from "@/app/api/v1/weddings/[weddingId]/members/[memberId]/permissions/route";
import { POST as revoke } from "@/app/api/v1/weddings/[weddingId]/members/[memberId]/revoke/route";
import { POST as send } from "@/app/api/v1/weddings/[weddingId]/member-invites/route";
const actor = { id: "session-owner", email: "owner@example.test", name: "Owner", emailVerified: true };
const context = { params: Promise.resolve({ weddingId: "tenant-a", memberId: "member-a" }) };
function request(method: string, body: unknown, origin = "http://localhost:3000", type = "application/json") {
  return new Request("http://localhost:3000/api/v1/weddings/tenant-a/members/member-a/permissions", {
    method, headers: { origin, "content-type": type }, body: JSON.stringify(body),
  });
}
beforeEach(() => { mocks.session.mockResolvedValue({ user: actor }); mocks.change.mockResolvedValue({ status: "active" }); mocks.send.mockResolvedValue({ status: "pending" }); });
it("denies anonymous, cross-origin and non-JSON writes before changing permissions", async () => {
  const body = { expectedVersion: 0, grants: [] };
  mocks.session.mockResolvedValueOnce(null);
  expect((await PUT(request("PUT", body), context)).status).toBe(401);
  expect((await PUT(request("PUT", body, "https://other.example"), context)).status).toBe(403);
  expect((await PUT(request("PUT", body, undefined, "text/plain"), context)).status).toBe(415);
  expect(mocks.change).not.toHaveBeenCalled();
});
it("uses only the authenticated actor for permission writes and versioned revocation", async () => {
  const body = { expectedVersion: 2, grants: [] };
  expect((await PUT(request("PUT", body), context)).status).toBe(200);
  expect(mocks.change).toHaveBeenLastCalledWith("tenant-a", actor.id, "member-a", body);
  expect((await revoke(request("POST", { expectedVersion: 2, role: "admin" }), context)).status).toBe(422);
  expect((await revoke(request("POST", { expectedVersion: 2 }), context)).status).toBe(200);
  expect(mocks.change).toHaveBeenLastCalledWith("tenant-a", actor.id, "member-a", body, true);
});
it("dispatches organizer invitations with the session identity and a private response", async () => {
  const body = { role: "manager", email: "manager@example.test", name: "Manager", grants: [] };
  const response = await send(request("POST", body), context);
  expect(response.status).toBe(201);
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(mocks.send).toHaveBeenCalledWith("tenant-a", actor, body);
});
