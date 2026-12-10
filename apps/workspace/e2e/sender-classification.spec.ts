import { expect, test } from "@playwright/test";

test("People filters system senders, corrects an identity and saves scoped rules", async ({ page }, testInfo) => {
  let override: string | null = null;
  let version = 2;
  let savedRules: Record<string, unknown> | undefined;
  const person = () => ({ contact_id: "person-notices", display_name: "Service notices", email: "noreply@example.org", relationships: ["prospect"],
    categories: [], status: "active", system_only: override !== "contact", identities: [{ identity_id: "identity-notices", channel_id: "email-1", provider_identity: "noreply@example.org",
      sender_kind: "system_notification", effective_sender_kind: override || "system_notification", sender_override: override, sender_version: version, sender_reason: "no_reply_address" }] });
  await page.route("**/api/bff/workspaces/workspace-e2e/operations/**", async route => {
    const url = new URL(route.request().url()), path = url.pathname;
    if (path.endsWith("/classification")) {
      expect(route.request().headers()["x-duka-csrf"]).toBeTruthy();
      expect(route.request().postDataJSON()).toEqual({ override: "contact", expected_version: 2 });
      override = "contact"; version++; return route.fulfill({ json: person() });
    }
    if (path.endsWith("/sender-rules")) {
      if (route.request().method() === "PUT") savedRules = route.request().postDataJSON();
      return route.fulfill({ json: { rules: savedRules?.rules || [], version: savedRules ? 1 : 0 } });
    }
    if (path.endsWith("/channels")) return route.fulfill({ json: { channels: [{ channel_id: "email-1", display_name: "Support mailbox", channel_type: "email", status: "active" }] } });
    if (path.endsWith("/people")) {
      const view = url.searchParams.get("record_view") || "people";
      return route.fulfill({ json: { contacts: view === "all" || (view === "system") === (override !== "contact") ? [person()] : [], staff: [], categories: [] } });
    }
    return route.fulfill({ json: person() });
  });
  await page.goto("/w/workspace-e2e/users");
  await expect(page.getByRole("combobox", { name: "Records", exact: true })).toHaveValue("people");
  await expect(page.getByRole("button", { name: "Service notices", exact: true })).toHaveCount(0);
  await page.getByRole("combobox", { name: "Records", exact: true }).selectOption("system");
  await page.getByRole("button", { name: "Service notices", exact: true }).click();
  await page.getByLabel("Classification for noreply@example.org", { exact: true }).selectOption("contact");
  await expect(page.getByLabel("Classification for noreply@example.org", { exact: true })).toHaveValue("contact");
  await page.getByRole("combobox", { name: "Records", exact: true }).selectOption("people");
  await expect(page.getByRole("button", { name: "Service notices", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByText("Sender classification rules", { exact: true }).click();
  await page.getByRole("button", { name: "Rule", exact: true }).click();
  await page.getByLabel("Rule 1 value", { exact: true }).fill("alerts@example.org");
  await page.getByRole("button", { name: "Save sender rules", exact: true }).click();
  await expect.poll(() => savedRules).toEqual({ expected_version: 0, rules: [{ match: "address", value: "alerts@example.org", action: "system_notification", channel_id: null }] });
  await expect(page.getByText("Rules saved. Existing senders unchanged.")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("sender-classification.png"), fullPage: true });
});
