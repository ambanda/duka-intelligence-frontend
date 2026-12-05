export const inboxViews = ["all", "mine", "unassigned", "waiting", "resolved"] as const;
export type InboxView = typeof inboxViews[number];
export type Staff = { principal_id: string; display_name: string;shop_ids?:string[];workspace_wide?:boolean };
export type Inbox = {
  inbox_id: string; display_name: string; channel_type?: string;
  channel_ids?: string[]; member_principal_ids?: string[]; primary_principal_ids?: string[];
  fallback_principal_ids?: string[]; automation_mode?: "manual" | "assisted" | "automatic";
  allow_llm_email_content?: boolean;
  notification_channel_id?: string | null; notification_template_name?: string | null;
  retention_days?: number; first_response_minutes?: number; timezone?: string;
  knowledge_bindings?: { skill_id: string; content_slot: string }[];
  shop_id?: string | null; business_hours?: Record<string, string[]>; routes?: Record<string, unknown>[];
  routing_mode?: "manual" | "bot_first"; default_assignee_principal_id?: string | null;
  auto_draft?: boolean; notify_staff?: boolean;
};
export type EmailAccount = {
  email_account_id: string; inbox_id: string; display_name?: string;
  email_address: string; provider: string; status: string;
  mailbox_id?: string; provider_organization_id?: string;
  last_synced_at?: string | null; error_code?: string | null;
  shop_id?:string|null;sync_enabled?:boolean;connection_version?:number;sync_policy?:{mode:string;days:number};
};
export type InboxInventory = { inboxes: Inbox[]; email_accounts: EmailAccount[]; staff: Staff[]; can_manage?: boolean };
export type ThreadSummary = {
  thread_id: string; inbox_id?: string; subject: string; channel_type: string; channel_id?: string;
  status: string; control_mode: string; assigned_principal_id: string | null;
  ownership_version: number; summary?: string | null; unread_count?: number;
  customer_name?: string | null; customer_email?: string | null; customer_phone?: string | null;
  updated_at?: string; legacy_case_id?: string | null;
};
export type InboxMessage = {
  message_id: string; text: string; author: string; created_at: string; status: string;
  attachments?: { type?: string; filename?: string }[];
};
export type InboxThread = ThreadSummary & {
  messages: InboxMessage[]; candidates: Staff[]; reply_recipients?: string[];
  can_generate_draft?: boolean; next_before?: number | null;
  staff_notifications?: { outbox_id: string; status: string; error_code?: string | null }[];
};
export type InboxAction = "claim" | "reassign" | "read" | "reply" | "resolve" | "return_to_bot" | "draft";
export type ActionRequest = {
  action: InboxAction; ownership_version: number; request_id: string; text: string; target?: string; cancel_pending?: boolean;
};

export const validInboxId = (value: string) => /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,119}$/.test(value) && !value.includes("..");
export const isInboxView = (value: string): value is InboxView => inboxViews.some(item => item === value);
export const isDraft = (message: InboxMessage) => message.status === "draft";
export const ownsThread = (thread: ThreadSummary, principalId: string) =>
  thread.assigned_principal_id === principalId && thread.control_mode === "human" && thread.status !== "resolved";

// Preserve the complete payload after an ambiguous failure, including its version.
export function prepareInboxAction(previous: ActionRequest | undefined, input: Omit<ActionRequest, "request_id">, id: () => string): ActionRequest {
  if (previous && previous.action === input.action && previous.text === input.text && previous.target === input.target) return previous;
  return { ...input, request_id: id() };
}

export class InboxRequestError extends Error {
  constructor(readonly status: number, message: string) { super(message); this.name = "InboxRequestError"; }
}

export async function inboxJson<T>(response: Response): Promise<T> {
  const body = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) throw new InboxRequestError(response.status,
    typeof body?.error?.message === "string" ? body.error.message : "Inbox request failed.");
  return body as T;
}
