import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ context: vi.fn(), workspace: vi.fn(), mutation: vi.fn(), operation: vi.fn() }));
vi.mock("@/lib/bff/context", () => ({
  BffError: class extends Error {
    constructor(readonly status: number, readonly code: string, message: string) { super(message); }
  },
  requireBffContext: mocks.context, requireBffWorkspace: mocks.workspace, requireBffMutation: mocks.mutation,
  readBffJson: (request: Request) => request.json(),
  bffErrorResponse: (error: { status?: number; code?: string; message: string }) => Response.json({ error: { code: error.code, message: error.message } }, { status: error.status || 500 }),
}));
import { GET, POST, PUT } from "@/app/api/bff/workspaces/[workspaceSlug]/inbox/[[...path]]/route";
const params = (path: string[] = []) => ({ params: Promise.resolve({ workspaceSlug: "clinic", path }) });
const req = (method = "GET", body?: unknown, query = "") => new NextRequest(`https://app.test/inbox${query}`, {
  method, ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }),
});
const action = { action: "reply", ownership_version: 3, request_id: "reply-request-1", text: "Ready" };
const config = { display_name: "Support", channel_ids: [], member_principal_ids: ["staff-1"], primary_principal_ids: [], fallback_principal_ids: [], automation_mode: "assisted" };
beforeEach(() => {
  vi.resetAllMocks();
  mocks.context.mockResolvedValue({ session: {}, client: { inboxOperation: mocks.operation } });
  mocks.workspace.mockReturnValue({ workspaceId: "authorized-workspace", roles: ["owner"] });
  mocks.operation.mockResolvedValue({ inboxes: [], email_accounts: [], staff: [] });
});
it("validates managed email requests and keeps tenant scope authoritative",async()=>{
  const payload={provider:"microsoft365",shop_id:"east",inbox_name:"East support",member_principal_ids:["staff-1"],primary_principal_ids:["staff-1"],sync_policy:{mode:"new_only",days:30},idempotency_key:"request-123"};
  const result=await POST(req("POST",payload),params(["email","onboarding","prepare"]));
  expect(result.status).toBe(200);expect(mocks.mutation).toHaveBeenCalledOnce();
  expect(mocks.operation).toHaveBeenLastCalledWith("authorized-workspace",["email","onboarding","prepare"],"POST",payload,"");
  expect((await POST(req("POST",{...payload,tenant_id:"foreign"}),params(["email","onboarding","prepare"]))).status).toBe(400);
});
it("restricts provider readiness, connection status and disconnect to channel administrators",async()=>{
  mocks.workspace.mockReturnValue({workspaceId:"authorized-workspace",roles:["staff"]});
  expect((await GET(req(),params(["email","providers"]))).status).toBe(403);
  expect((await GET(req(),params(["email","connections","session-1"]))).status).toBe(403);
  expect((await POST(req("POST",{action:"disconnect",expected_version:1}),params(["email-accounts","mail-1","actions"]))).status).toBe(403);
  expect(mocks.operation).not.toHaveBeenCalled();
});
it("validates mailbox version and action before proxying lifecycle operations",async()=>{
  expect((await POST(req("POST",{action:"disconnect",expected_version:0}),params(["email-accounts","mail-1","actions"]))).status).toBe(400);
  expect((await POST(req("POST",{action:"disconnect",expected_version:2}),params(["email-accounts","mail-1","actions"]))).status).toBe(200);
  expect(mocks.operation).toHaveBeenLastCalledWith("authorized-workspace",["email-accounts","mail-1","actions"],"POST",{action:"disconnect",expected_version:2,revoke_provider:false},"");
});
it("uses authoritative membership, strips unapproved filters, and disables caching", async () => {
  const response = await GET(req("GET", undefined, "?view=mine&inbox_id=support&tenant_id=foreign&workspace_id=other"), params(["threads"]));
  expect(response.status).toBe(200);
  expect(mocks.operation).toHaveBeenCalledWith("authorized-workspace", ["threads"], "GET", undefined, "?view=mine&inbox_id=support");
  expect(response.headers.get("cache-control")).toBe("no-store");
});
it("returns only public inventory metadata", async () => {
  mocks.operation.mockResolvedValue({
    inboxes: [{ inbox_id: "support", display_name: "Support", private_token: "private" }],
    email_accounts: [{ email_account_id: "mail-1", inbox_id: "support", email_address: "help@example.test", provider: "gmail", status: "active", credential_secret_ref: "secret://private", access_token: "private" }],
    staff: [{ principal_id: "staff-1", display_name: "Alex", access_token: "private" }],
  });
  const response = await GET(req(), params());
  expect(await response.json()).toEqual({
    can_manage: false,
    inboxes: [{ inbox_id: "support", display_name: "Support" }],
    email_accounts: [{ email_account_id: "mail-1", inbox_id: "support", email_address: "help@example.test", provider: "gmail", status: "active" }],
    staff: [{ principal_id: "staff-1", display_name: "Alex" }],
  });
});
it("passes a bounded transcript cursor without forwarding arbitrary query parameters", async () => {
  expect((await GET(req("GET", undefined, "?before=123&tenant_id=foreign"), params(["threads", "thread-1"]))).status).toBe(200);
  expect(mocks.operation).toHaveBeenLastCalledWith("authorized-workspace", ["threads", "thread-1"], "GET", undefined, "?before=123");
  expect((await GET(req("GET", undefined, "?before=-1"), params(["threads", "thread-1"]))).status).toBe(400);
});
it("permits ordinary staff to read detail and perform versioned actions", async () => {
  mocks.workspace.mockReturnValue({ workspaceId: "authorized-workspace", roles: ["staff"] });
  await GET(req(), params(["threads", "thread-1"]));
  expect(mocks.operation).toHaveBeenLastCalledWith("authorized-workspace", ["threads", "thread-1"], "GET", undefined, "");
  const response = await POST(req("POST", { ...action, target: "ignored", tenant_id: "foreign", current_principal_id: "other" }), params(["threads", "thread-1", "actions"]));
  expect(response.status).toBe(200);
  expect(mocks.mutation).toHaveBeenCalledOnce();
  expect(mocks.operation).toHaveBeenLastCalledWith("authorized-workspace", ["threads", "thread-1", "actions"], "POST", action, "");
});
it("checks CSRF on actions, configuration, and sync", async () => {
  mocks.mutation.mockImplementation(() => { throw Object.assign(new Error("CSRF rejected"), { status: 403 }); });
  for (const [handler, path, method, body] of [
    [POST, ["threads", "thread-1", "actions"], "POST", action],
    [PUT, ["inboxes", "support"], "PUT", config],
    [POST, ["email-accounts", "mail-1", "sync"], "POST", undefined],
  ] as const) {
    expect((await handler(req(method, body), params([...path]))).status).toBe(403);
  }
  expect(mocks.operation).not.toHaveBeenCalled();
});
it("rejects unauthenticated and nonmember requests before backend access", async () => {
  mocks.context.mockRejectedValueOnce(Object.assign(new Error("Authentication required"), { status: 401 }));
  expect((await GET(req(), params())).status).toBe(401);
  mocks.workspace.mockImplementationOnce(() => { throw Object.assign(new Error("Not found"), { status: 404 }); });
  expect((await GET(req(), params())).status).toBe(404);
  expect(mocks.operation).not.toHaveBeenCalled();
});
it("restricts email configuration and sync to channel administrators", async () => {
  mocks.workspace.mockReturnValue({ workspaceId: "authorized-workspace", roles: ["staff"] });
  expect((await PUT(req("PUT", config), params(["inboxes", "support"]))).status).toBe(403);
  expect((await POST(req("POST"), params(["email-accounts", "mail-1", "sync"]))).status).toBe(403);
  expect(mocks.operation).not.toHaveBeenCalled();
});
it("whitelists provider configuration and does not echo internal mutation results", async () => {
  mocks.operation.mockResolvedValue({ credential_secret_ref: "private", access_token: "private" });
  const account = { display_name: "Support", inbox_id: "support", address: "help@example.test", mailbox_id: "help@example.test", provider_organization_id: "google", provider: "gmail", enabled: true, credential_secret_ref: "projects/p/secrets/mail/versions/1" };
  const response = await PUT(req("PUT", { ...account, password: "do-not-forward", workspace_id: "foreign" }), params(["email-accounts", "mail-1"]));
  expect(mocks.operation).toHaveBeenLastCalledWith("authorized-workspace", ["email-accounts", "mail-1"], "PUT", account, "");
  expect(await response.json()).toEqual({ ok: true });
  await POST(req("POST", { workspace_id: "foreign" }), params(["email-accounts", "mail-1", "sync"]));
  expect(mocks.operation).toHaveBeenLastCalledWith("authorized-workspace", ["email-accounts", "mail-1", "sync"], "POST", undefined, "");
});
it("rejects arbitrary proxy paths and malformed identifiers", async () => {
  for (const path of [["secrets"], ["threads", ".."], ["threads", "%2e%2e"], ["threads", "one/two"], ["threads", "x", "delete"], ["email-accounts"]]) {
    expect((await GET(req(), params(path))).status).toBe(404);
  }
  expect((await POST(req("POST", {}), params(["threads", "thread-1", "delete"]))).status).toBe(404);
  expect(mocks.operation).not.toHaveBeenCalled();
});
it("rejects unsupported views and invalid action/version payloads", async () => {
  expect((await GET(req("GET", undefined, "?view=admin"), params(["threads"]))).status).toBe(400);
  expect((await GET(req("GET", undefined, "?inbox_id=.."), params(["threads"]))).status).toBe(400);
  for (const body of [{ ...action, ownership_version: -1 }, { ...action, action: "delete" }, { ...action, text: "" }, { ...action, request_id: "x" }]) {
    expect((await POST(req("POST", body), params(["threads", "thread-1", "actions"]))).status).toBe(400);
  }
  expect(mocks.operation).not.toHaveBeenCalled();
});
it("preserves backend conflicts and disables error caching", async () => {
  mocks.operation.mockRejectedValue(Object.assign(new Error("Ownership changed"), { status: 409 }));
  const response = await POST(req("POST", action), params(["threads", "thread-1", "actions"]));
  expect(response.status).toBe(409);
  expect(response.headers.get("cache-control")).toBe("no-store");
});
