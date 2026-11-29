import { expect, it, vi } from "vitest";
import { inboxJson, isDraft, ownsThread, prepareInboxAction, type InboxMessage, type ThreadSummary } from "@/lib/inbox/contracts";
import { parseInboxAction, parseInboxConfiguration } from "@/lib/inbox/requests";

it("keeps generated drafts separate from queued and sent messages", () => {
  const messages = ["draft", "queued", "sent", "failed"].map(status => ({ status }) as InboxMessage);
  expect(messages.filter(isDraft).map(item => item.status)).toEqual(["draft"]);
  expect(messages.filter(item => !isDraft(item)).map(item => item.status)).toEqual(["queued", "sent", "failed"]);
});
it("does not treat assignment alone as human ownership", () => {
  const thread = { assigned_principal_id: "me", control_mode: "bot", status: "waiting" } as ThreadSummary;
  expect(ownsThread(thread, "me")).toBe(false);
  expect(ownsThread({ ...thread, control_mode: "human" }, "me")).toBe(true);
  expect(ownsThread({ ...thread, control_mode: "human", status: "resolved" }, "me")).toBe(false);
});
it("reuses the complete idempotent payload after uncertain delivery and across ownership refreshes", () => {
  const id = vi.fn().mockReturnValueOnce("request-1").mockReturnValueOnce("request-2");
  const input = { action: "reply" as const, ownership_version: 2, text: "Hello" };
  const first = prepareInboxAction(undefined, input, id);
  expect(prepareInboxAction(first, { ...input, ownership_version: 3 }, id)).toBe(first);
  expect(prepareInboxAction(first, { ...input, text: "Changed" }, id).request_id).toBe("request-2");
  expect(id).toHaveBeenCalledTimes(2);
});
it("accepts all documented actions and keeps reassignment targets only where relevant", () => {
  for (const action of ["claim", "reassign", "read", "reply", "resolve", "return_to_bot", "draft"]) {
    const result = parseInboxAction({ action, ownership_version: 1, request_id: "request-1", text: "Hello", target: "staff-1" });
    expect(result.action).toBe(action);
    expect(result.target).toBe(action === "reassign" ? "staff-1" : undefined);
  }
});
it("validates routing settings and rejects raw credentials in place of a reference", () => {
  const config = { display_name: "Support", channel_ids: [], member_principal_ids: ["staff-1"], primary_principal_ids: ["staff-1"], fallback_principal_ids: [], automation_mode: "assisted", tenant_id: "foreign" };
  const { tenant_id: _ignored, ...expected } = config;
  expect(parseInboxConfiguration("inboxes", config)).toEqual(expected);
  expect(() => parseInboxConfiguration("inboxes", { ...config, member_principal_ids: "staff-1" })).toThrow();
  expect(() => parseInboxConfiguration("email-accounts", { display_name: "Support", inbox_id: "support", email_address: "help@example.test", provider: "gmail", status: "active", credential_secret_ref: '{"password":"secret"}' })).toThrow();
});
it("accepts empty mutation responses and reports expired sessions without JSON parse failures", async () => {
  await expect(inboxJson(new Response(null, { status: 204 }))).resolves.toBe(null);
  await expect(inboxJson(new Response("<html>Sign in</html>", { status: 401 }))).rejects.toMatchObject({ status: 401, message: "Inbox request failed." });
});
