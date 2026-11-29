"use client";
import { useState, type FormEvent } from "react";
import { MailPlus, Pencil, Plus, RefreshCw, Save, X } from "lucide-react";
import { validInboxId, type InboxInventory } from "@/lib/inbox/contracts";
import type { InboxFetch } from "./shared-inbox";
import styles from "./shared-inbox.module.css";
type Props = { inventory: InboxInventory; request: InboxFetch; onSaved: () => void };
const secondary = "duka-button duka-button--secondary";
export function InboxSettings({ inventory, request, onSaved }: Props) {
  const [kind, setKind] = useState<"inbox" | "email">();
  const [editing, setEditing] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const inbox = inventory.inboxes.find(row => row.inbox_id === editing);
  const account = inventory.email_accounts.find(row => row.email_account_id === editing);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) || "").trim();
    const list = (name: string) => value(name).split(",").map(item => item.trim()).filter(Boolean);
    const id = value("id");
    if (!validInboxId(id)) { setError("Invalid identifier."); return; }
    if (kind === "email" && !value("credential_secret_ref")) {
      setBusy(true); setError("");
      try {
        const result = await request<{ authorization_url: string }>("/email/onboarding/prepare", "POST", {
          inbox_id: value("inbox_id"), email_account_id: id, provider: value("provider"),
          provider_organization_id: value("provider") === "microsoft365" ? value("organization") : undefined,
        });
        const url = new URL(result.authorization_url);
        if (url.protocol !== "https:" || !["accounts.google.com", "login.microsoftonline.com"].includes(url.hostname)) throw new Error("Invalid provider authorization URL.");
        window.location.assign(url.toString());
      } catch (reason) { setError(reason instanceof Error ? reason.message : "Authorization failed."); setBusy(false); }
      return;
    }
    const payload = kind === "inbox" ? {
      display_name: value("display_name"), channel_ids: list("channel_ids"),
      member_principal_ids: form.getAll("members").map(String), primary_principal_ids: list("primary"),
      fallback_principal_ids: list("fallback"), automation_mode: value("automation_mode"),
      allow_llm_email_content: form.get("allow_llm_email_content") === "on",
      notification_channel_id: value("notification_channel_id") || null,
      notification_template_name: value("notification_template_name") || null,
      knowledge_bindings: inbox?.knowledge_bindings || [], business_hours: inbox?.business_hours || {},
      routes: inbox?.routes || [], timezone: inbox?.timezone || "Africa/Nairobi",
      shop_id: inbox?.shop_id || null, retention_days: Number(value("retention_days")),
      first_response_minutes: Number(value("first_response_minutes")), enabled: true,
    } : {
      inbox_id: value("inbox_id"), display_name: value("display_name"), provider: value("provider"),
      address: value("address"), mailbox_id: value("mailbox_id"), provider_organization_id: value("organization"),
      credential_secret_ref: value("credential_secret_ref"), enabled: form.get("enabled") === "on",
    };
    setBusy(true); setError("");
    try { await request(`/${kind === "inbox" ? "inboxes" : "email-accounts"}/${encodeURIComponent(id)}`, "PUT", payload); setKind(undefined); onSaved(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Configuration failed."); }
    finally { setBusy(false); }
  }
  async function sync(id: string) {
    setBusy(true); setError("");
    try { await request(`/email-accounts/${encodeURIComponent(id)}/sync`, "POST"); onSaved(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Sync request failed."); }
    finally { setBusy(false); }
  }
  return <section className={styles.settings} aria-label="Inbox settings">
    <h2>Inbox settings</h2><div className={styles.toolbar}>
      <button className={secondary} disabled={busy} onClick={() => { setKind("inbox"); setEditing(""); }}><Plus size={16} />Inbox</button>
      <button className={secondary} disabled={busy || !inventory.inboxes.length} onClick={() => { setKind("email"); setEditing(""); }}><MailPlus size={16} />Email account</button>
    </div>{error && <p role="alert" className={styles.error}>{error}</p>}
    {kind && <form onSubmit={save} key={kind + editing}><fieldset className={styles.fields} disabled={busy}>
      <legend>{kind === "inbox" ? "Routing and notifications" : "Email connection"}</legend>
      <label>Identifier<input name="id" required readOnly={!!editing} defaultValue={editing} maxLength={100} /></label>
      <label>Display name<input name="display_name" required={kind === "inbox"} defaultValue={kind === "inbox" ? inbox?.display_name : account?.display_name || account?.email_address} /></label>
      {kind === "inbox" ? <>
        <fieldset><legend>Staff</legend>{inventory.staff.map(person => <label className={styles.check} key={person.principal_id}><input name="members" type="checkbox" value={person.principal_id} defaultChecked={inbox?.member_principal_ids?.includes(person.principal_id)} />{person.display_name}</label>)}</fieldset>
        <label>Primary principals<input name="primary" defaultValue={inbox?.primary_principal_ids?.join(", ")} /></label>
        <label>Fallback principals<input name="fallback" defaultValue={inbox?.fallback_principal_ids?.join(", ")} /></label>
        <label>Channel IDs<input name="channel_ids" defaultValue={inbox?.channel_ids?.join(", ")} /></label>
        <label>Automation<select name="automation_mode" defaultValue={inbox?.automation_mode || "assisted"}><option value="manual">Manual</option><option value="assisted">Assisted drafts</option><option value="automatic">Approved FAQ replies</option></select></label>
        <label>First response, minutes<input name="first_response_minutes" type="number" min={1} max={10080} defaultValue={inbox?.first_response_minutes || 30} /></label>
        <label className={styles.check}><input name="allow_llm_email_content" type="checkbox" defaultChecked={inbox?.allow_llm_email_content || false} />Allow AI processing of email content</label>
        <label>Retention, days<input name="retention_days" type="number" min={1} max={365} defaultValue={inbox?.retention_days || 30} /></label>
        <label>Staff WhatsApp channel<input name="notification_channel_id" defaultValue={inbox?.notification_channel_id || ""} /></label>
        <label>Staff utility template<input name="notification_template_name" defaultValue={inbox?.notification_template_name || ""} /></label>
      </> : <>
        <label>Inbox<select name="inbox_id" required defaultValue={account?.inbox_id || ""}><option value="">Select inbox</option>{inventory.inboxes.map(item => <option key={item.inbox_id} value={item.inbox_id}>{item.display_name}</option>)}</select></label>
        <label>Email address<input name="address" type="email" defaultValue={account?.email_address} /></label>
        <label>Provider<select name="provider" defaultValue={account?.provider || "gmail"}><option value="gmail">Gmail</option><option value="microsoft365">Microsoft 365</option></select></label>
        <label>Mailbox ID<input name="mailbox_id" defaultValue={account?.mailbox_id || account?.email_address} /></label>
        <label>Provider organization<input name="organization" required defaultValue={account?.provider_organization_id || "google"} /></label>
        <label className={styles.wide}>Existing credential reference (optional)<input name="credential_secret_ref" autoComplete="off" spellCheck={false} /></label>
        <label className={styles.check}><input name="enabled" type="checkbox" defaultChecked={!account || account.status === "active"} />Enabled</label>
      </>}
    </fieldset><div className={styles.toolbar}><button type="submit" className="duka-button duka-button--primary" disabled={busy}><Save size={16} />Save</button><button type="button" className={secondary} disabled={busy} onClick={() => setKind(undefined)}><X size={16} />Cancel</button></div></form>}
    <h3>Inboxes</h3>{inventory.inboxes.map(item => <div className={styles.account} key={item.inbox_id}><strong>{item.display_name}</strong><button className={styles.icon} title={`Edit ${item.display_name}`} aria-label={`Edit ${item.display_name}`} onClick={() => { setKind("inbox"); setEditing(item.inbox_id); }}><Pencil size={16} /></button></div>)}
    <h3>Email accounts</h3>{inventory.email_accounts.map(item => <div className={styles.account} key={item.email_account_id}><div><strong>{item.email_address}</strong><p>{item.provider} / {item.status}</p><p>{item.error_code || (item.last_synced_at ? new Date(item.last_synced_at).toLocaleString() : "Not synced")}</p></div><div className={styles.toolbar}><button className={styles.icon} disabled={busy} title={`Sync ${item.email_address}`} aria-label={`Sync ${item.email_address}`} onClick={() => void sync(item.email_account_id)}><RefreshCw size={16} /></button><button className={styles.icon} title={`Edit ${item.email_address}`} aria-label={`Edit ${item.email_address}`} onClick={() => { setKind("email"); setEditing(item.email_account_id); }}><Pencil size={16} /></button></div></div>)}
  </section>;
}
