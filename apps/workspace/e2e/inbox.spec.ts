import { expect, test } from "@playwright/test";
test("email inbox preserves drafts, queues a reply and returns explicit human ownership", async ({ page }, testInfo) => {
  const thread = { thread_id: "thread-email-1", inbox_id: "front-desk", subject: "Opening hours", channel_type: "email", channel_id: "email-1", status: "open", control_mode: "bot", assigned_principal_id: "principal-e2e", ownership_version: 1, unread_count: 1, summary: "Customer asks about opening hours.", updated_at: "2026-11-29T09:00:00Z", candidates: [{ principal_id: "principal-e2e", display_name: "Reception" }], messages: [{ message_id: "email-in-1", text: "When are you open?", author: "customer", status: "received", created_at: "2026-11-29T09:00:00Z", attachments: [] }] };
  await page.route("**/api/bff/workspaces/workspace-e2e/inbox**", async route => {
    const path = new URL(route.request().url()).pathname;
    if (route.request().method() === "POST") {
      expect(route.request().headers()["x-duka-csrf"]).toBeTruthy();
      const body = route.request().postDataJSON();
      if (body.action === "claim") { thread.control_mode = "human"; thread.ownership_version++; }
      if (body.action === "draft") thread.messages.push({ message_id: "draft-1", text: "We are open weekdays.", author: "assistant", status: "draft", created_at: "2026-11-29T09:01:00Z", attachments: [] });
      if (body.action === "reply") thread.messages.push({ message_id: "out-1", text: body.text, author: "human", status: "queued", created_at: "2026-11-29T09:02:00Z", attachments: [] });
      if (body.action === "return_to_bot") { expect(body.cancel_pending).toBe(true); thread.control_mode = "bot"; thread.assigned_principal_id = ""; thread.ownership_version++; }
      return route.fulfill({ json: { ok: true } });
    }
    if (path.endsWith("/inbox")) return route.fulfill({ json: { inboxes: [{ inbox_id: "front-desk", display_name: "Front Desk" }], staff: thread.candidates, email_accounts: [], can_manage: true } });
    if (path.endsWith("/threads")) return route.fulfill({ json: { threads: [thread] } });
    return route.fulfill({ json: thread });
  });
  await page.goto("/w/workspace-e2e/inbox");
  await page.getByRole("button", { name: /Opening hours/ }).click();
  await expect(page.getByLabel("Reply as the business", { exact: false })).toBeDisabled();
  await page.getByRole("button", { name: "Claim", exact: true }).click();
  await page.getByRole("button", { name: "Generate draft", exact: true }).click();
  await page.getByRole("button", { name: "Use draft", exact: true }).click();
  await expect(page.getByLabel("Reply as the business", { exact: false })).toHaveValue("We are open weekdays.");
  await page.getByRole("button", { name: "Queue reply", exact: true }).click();
  await expect(page.getByText("queued", { exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("shared-inbox.png"), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByLabel("Cancel unsent replies when closing").check();
  await page.getByRole("button", { name: "Return to bot", exact: true }).click();
  await expect(page.getByText("open / Bot control", { exact: true })).toBeVisible();
});
