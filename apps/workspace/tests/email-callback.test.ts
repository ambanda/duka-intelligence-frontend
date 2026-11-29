import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ context: vi.fn(), complete: vi.fn() }));
vi.mock("@/lib/bff/context", () => ({ requireBffContext: mocks.context }));
import { GET } from "@/app/auth/email/callback/route";
const state = "a".repeat(64);
const request = (query = `state=${state}&code=one-time-code`) => new NextRequest(`https://untrusted-preview.example/auth/email/callback?${query}`);
beforeEach(() => {
  vi.resetAllMocks(); vi.stubEnv("WORKSPACE_APP_URL", "https://app.example.org");
  mocks.context.mockResolvedValue({ client: { completeEmailOnboarding: mocks.complete },
    session: { memberships: [{ workspaceId: "workspace-a", workspaceSlug: "clinic" }] } });
  mocks.complete.mockResolvedValue({ workspace_id: "workspace-a" });
});
afterEach(() => vi.unstubAllEnvs());
it("consumes server-side state and redirects only to the authorized stable workspace", async () => {
  const response = await GET(request());
  expect(mocks.complete).toHaveBeenCalledWith({ state, code: "one-time-code" });
  expect(response.headers.get("location")).toBe("https://app.example.org/w/clinic/inbox");
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(response.headers.get("referrer-policy")).toBe("no-referrer");
});
it("rejects callbacks without a workspace session before exchanging the code", async () => {
  mocks.context.mockRejectedValue(new Error("No session"));
  const response = await GET(request());
  expect(mocks.complete).not.toHaveBeenCalled();
  expect(response.headers.get("location")).toBe("https://app.example.org/sign-in?error=email_authorization_failed");
});
it("does not forward malformed state, provider errors, or cross-workspace redirects", async () => {
  await GET(request("state=bad&code=code"));
  await GET(request(`state=${state}&error=access_denied`));
  expect(mocks.complete).not.toHaveBeenCalled();
  mocks.complete.mockResolvedValue({ workspace_id: "foreign" });
  const response = await GET(request());
  expect(response.headers.get("location")).toBe("https://app.example.org/w/clinic/inbox?error=email_authorization_failed");
});
