import type { ActionRequest, InboxInventory } from "./contracts";
import { validInboxId } from "./contracts";

type Json = Record<string, unknown>;
function object(value: unknown): Json {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Expected a JSON object.");
  return value as Json;
}
function text(value: unknown, label: string, max = 200): string {
  if (typeof value !== "string" || !value.trim() || value.length > max) throw new Error(`Invalid ${label}.`);
  return value.trim();
}
function identifier(value: unknown): string {
  const id = text(value, "identifier", 120);
  if (!validInboxId(id)) throw new Error("Invalid identifier.");
  return id;
}
function choice(value: unknown, values: string[]): string {
  if (typeof value !== "string" || !values.includes(value)) throw new Error("Invalid option.");
  return value;
}
function boolean(value: unknown): boolean {
  if (typeof value !== "boolean") throw new Error("Expected a boolean.");
  return value;
}

export function parseInboxAction(value: unknown): ActionRequest {
  const row = object(value);
  const action = choice(row.action, ["claim", "reassign", "read", "reply", "resolve", "return_to_bot", "draft"]) as ActionRequest["action"];
  if (!Number.isSafeInteger(row.ownership_version) || (row.ownership_version as number) < 1) throw new Error("Invalid ownership version.");
  const requestId = text(row.request_id, "request ID", 128);
  if (!/^[A-Za-z0-9_-]{8,128}$/.test(requestId)) throw new Error("Invalid request ID.");
  const message = row.text === undefined ? "" : row.text;
  if (typeof message !== "string" || message.length > 4000 || (action === "reply" && !message.trim())) throw new Error("Invalid message.");
  const result: ActionRequest = { action, ownership_version: row.ownership_version as number, request_id: requestId, text: message };
  if (action === "reassign") result.target = identifier(row.target);
  if (row.cancel_pending !== undefined) result.cancel_pending = boolean(row.cancel_pending);
  return result;
}

export function parseInboxConfiguration(resource: "inboxes" | "email-accounts", value: unknown): Json {
  const row = object(value);
  const ids = (value: unknown, required = false): string[] => {
    if (!Array.isArray(value) || value.length > 100 || (required && !value.length)) throw new Error("Select inbox members.");
    return [...new Set(value.map(identifier))];
  };
  if (resource === "inboxes") {
    const result: Json = {
      display_name: text(row.display_name, "display name", 160),
      channel_ids: ids(row.channel_ids || []), member_principal_ids: ids(row.member_principal_ids, true),
      primary_principal_ids: ids(row.primary_principal_ids || []), fallback_principal_ids: ids(row.fallback_principal_ids || []),
      automation_mode: choice(row.automation_mode, ["manual", "assisted", "automatic"]),
    };
    for (const key of ["knowledge_bindings", "business_hours", "routes", "timezone", "retention_days", "first_response_minutes", "shop_id", "notification_channel_id", "notification_template_name"]) {
      if (row[key] !== undefined) result[key] = row[key];
    }
    if (row.enabled !== undefined) result.enabled = boolean(row.enabled);
    if (row.allow_llm_email_content !== undefined) result.allow_llm_email_content = boolean(row.allow_llm_email_content);
    return result;
  }
  const email = text(row.address, "email address", 254);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Invalid email address.");
  const result: Json = {
    inbox_id: identifier(row.inbox_id), display_name: text(row.display_name, "display name"),
    address: email, provider: choice(row.provider, ["gmail", "microsoft365"]),
    mailbox_id: text(row.mailbox_id, "mailbox ID", 254),
    provider_organization_id: text(row.provider_organization_id, "provider organization", 254),
    enabled: boolean(row.enabled),
  };
  if (row.credential_secret_ref !== undefined) {
    const reference = text(row.credential_secret_ref, "credential secret reference", 512);
    if (/[\s{}]/.test(reference)) throw new Error("Invalid credential secret reference.");
    result.credential_secret_ref = reference;
  }
  return result;
}

// Do not pass provider credentials, tokens, or secret references into the browser.
export function publicInboxInventory(value: unknown): InboxInventory {
  const source = object(value);
  const rows = (key: string) => Array.isArray(source[key]) ? (source[key] as unknown[]).map(object) : [];
  const pick = (row: Json, keys: string[]) => Object.fromEntries(keys.filter(key => row[key] !== undefined).map(key => [key, row[key]]));
  return {
    can_manage: source.can_manage === true,
    inboxes: rows("inboxes").map(row => pick(row, ["inbox_id", "display_name", "channel_type", "channel_ids", "member_principal_ids", "primary_principal_ids", "fallback_principal_ids", "automation_mode", "allow_llm_email_content", "knowledge_bindings", "business_hours", "routes", "timezone", "retention_days", "first_response_minutes", "shop_id", "notification_channel_id", "notification_template_name"])),
    email_accounts: rows("email_accounts").map(row => pick(row, ["email_account_id", "inbox_id", "display_name", "email_address", "provider", "status", "last_synced_at", "error_code", "mailbox_id", "provider_organization_id"])),
    staff: rows("staff").map(row => pick(row, ["principal_id", "display_name"])),
  } as InboxInventory;
}
