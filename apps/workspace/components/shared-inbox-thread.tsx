"use client";

import { useRef, useState } from "react";
import { CheckCheck, CornerUpLeft, Eye, FilePenLine, Mail, MessageCircle, Send, Sparkles, UserCheck, UserRound } from "lucide-react";
import { InboxRequestError, isDraft, ownsThread, prepareInboxAction, type ActionRequest, type InboxAction, type InboxMessage, type InboxThread } from "@/lib/inbox/contracts";
import type { InboxFetch } from "./shared-inbox";
import { inboxTime } from "./shared-inbox";
import handoff from "./handoff-conversations.module.css";
import styles from "./shared-inbox.module.css";

type Props = {
  thread: InboxThread; principalId: string; canManage: boolean; request: InboxFetch;
  draft: string; onDraft: (text: string) => void; pending: Map<string, ActionRequest>; onUpdated: () => Promise<void>;
};
export function SharedInboxThread({ thread, principalId, canManage, request, draft, onDraft, pending, onUpdated }: Props) {
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [note, setNote] = useState("");
  const [cancelPending, setCancelPending] = useState(false);
  const [target, setTarget] = useState("");
  const [history, setHistory] = useState<"conversation" | "drafts">("conversation");
  const [older, setOlder] = useState<InboxMessage[]>([]);
  const [before, setBefore] = useState<number | null | undefined>();
  const [loadingHistory, setLoadingHistory] = useState(false);
  const own = ownsThread(thread, principalId);
  const closed = thread.status === "resolved";
  const drafts = thread.messages.filter(isDraft);
  const combined = [...new Map([...older, ...thread.messages].map(item => [item.message_id, item])).values()];
  const messages = history === "drafts" ? drafts : combined.filter(item => !isDraft(item));
  const nextBefore = before === undefined ? thread.next_before : before;
  async function loadOlder() {
    if (!nextBefore || loadingHistory) return;
    setLoadingHistory(true); setError("");
    try {
      const page = await request<InboxThread>(`/threads/${encodeURIComponent(thread.thread_id)}?before=${nextBefore}`);
      setOlder(previous => [...page.messages, ...previous]); setBefore(page.next_before ?? null);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Earlier messages are unavailable."); }
    finally { setLoadingHistory(false); }
  }

  async function act(action: InboxAction) {
    if (locked.current) return;
    locked.current = true; setBusy(true); setError(""); setNotice("");
    const payload = prepareInboxAction(pending.get(thread.thread_id), {
      action, ownership_version: thread.ownership_version, text: action === "reply" ? draft : action === "draft" ? "" : note,
      ...(action === "reassign" ? { target } : {}),
      ...(["resolve", "return_to_bot"].includes(action) ? { cancel_pending: cancelPending } : {}),
    }, () => crypto.randomUUID());
    pending.set(thread.thread_id, payload);
    let accepted = false;
    try {
      await request(`/threads/${encodeURIComponent(thread.thread_id)}/actions`, "POST", payload);
      accepted = true; pending.delete(thread.thread_id);
      if (action === "reply") { onDraft(""); setNotice("Reply queued."); }
      else if (action === "draft") { setHistory("drafts"); setNotice("Draft requested."); }
      else setNotice("Thread updated.");
      await onUpdated();
    } catch (reason) {
      if (reason instanceof InboxRequestError && reason.status >= 400 && reason.status < 500 && reason.status !== 429) pending.delete(thread.thread_id);
      setError(accepted ? "Action accepted, but the thread could not be refreshed." :
        reason instanceof InboxRequestError && reason.status === 409 ? "Ownership changed. Review the refreshed thread before retrying." :
          reason instanceof Error ? reason.message : "Action failed.");
      if (!accepted) await onUpdated().catch(() => {});
    } finally { locked.current = false; setBusy(false); }
  }
  return <section className={handoff.root} aria-label="Thread detail">
    <header className={handoff.header}>
      <div><h2>{thread.subject || "No subject"}</h2>
        <p className={styles.identity}>{thread.channel_type === "email" ? <Mail size={15} /> : <MessageCircle size={15} />}{thread.channel_type === "email" ? "Email" : thread.channel_type === "whatsapp" ? "WhatsApp" : thread.channel_type}</p>
        <p>{thread.customer_name}{thread.customer_email ? ` / ${thread.customer_email}` : ""}{thread.customer_phone ? ` / ${thread.customer_phone}` : ""}</p>
        <p>{thread.status.replaceAll("_", " ")} / {thread.control_mode === "human" ? "Human control" : "Bot control"}</p>
        <p>Owner: {thread.candidates.find(person => person.principal_id === thread.assigned_principal_id)?.display_name || thread.assigned_principal_id || "Unassigned"} / Ownership version {thread.ownership_version}</p>
        {thread.unread_count !== undefined && <p>{thread.unread_count ? `${thread.unread_count} unread` : "Read"}</p>}
      </div>
      <div className={handoff.actions}>
        <button title="Mark read" aria-label="Mark read" disabled={busy} onClick={() => void act("read")}><Eye size={18} /></button>
        <button className="duka-button duka-button--secondary" disabled={busy || closed || own || (!!thread.assigned_principal_id && thread.assigned_principal_id !== principalId)} onClick={() => void act("claim")}><UserCheck size={17} />{own ? "Claimed" : "Claim"}</button>
      </div>
    </header>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {notice && <p role="status" className={styles.notice}>{notice}</p>}
    {thread.staff_notifications?.some(item => item.status === "failed") && <p role="status" className={styles.error}>A staff alert failed. Check the assigned staff member in Inbox.</p>}
    <section className={handoff.summary} aria-label="Thread summary"><h3>Summary</h3><p>{thread.summary || "No summary yet."}</p></section>
    <fieldset className={styles.segmented}><legend className="sr-only">Messages</legend>
      <label><input type="radio" name={`history-${thread.thread_id}`} checked={history === "conversation"} onChange={() => setHistory("conversation")} /><span>Conversation</span></label>
      <label><input type="radio" name={`history-${thread.thread_id}`} checked={history === "drafts"} onChange={() => setHistory("drafts")} /><span><FilePenLine size={14} />Drafts ({drafts.length})</span></label>
    </fieldset>
    <div className={handoff.history} aria-label={history === "drafts" ? "Draft replies" : "Conversation history"}>
      {history === "conversation" && nextBefore && <button className="duka-button duka-button--secondary" disabled={loadingHistory} onClick={() => void loadOlder()}>{loadingHistory ? "Loading..." : "Earlier messages"}</button>}
      {!messages.length && <p>{history === "drafts" ? "No drafts." : "No messages."}</p>}
      {messages.map(item => <article className={handoff.message} data-author={item.author} key={item.message_id}>
        <header><strong>{isDraft(item) ? "Draft / Not sent" : item.author === "customer" ? thread.customer_name || "Customer" : item.author === "human" ? "Team" : "Assistant"}</strong>
          <time dateTime={item.created_at}>{inboxTime(item.created_at)}</time></header>
        <p>{item.text}</p>{item.attachments?.map((attachment, index) => <small key={index}>[{attachment.filename || attachment.type || "Attachment"}]</small>)}
        {!isDraft(item) && <small>{item.status.replaceAll("_", " ")}</small>}
        {isDraft(item) && <button className="duka-button duka-button--secondary" disabled={!own || busy || !!draft.trim()} onClick={() => { onDraft(item.text); setHistory("conversation"); }}>
          <FilePenLine size={15} />Use draft</button>}
      </article>)}
    </div>
    {!closed && <form className={handoff.composer} onSubmit={event => { event.preventDefault(); void act("reply"); }}>
      <label htmlFor="inbox-reply">Reply as the business {draft && <small>/ Unsent</small>}</label>
      {thread.reply_recipients?.length ? <p>To: {thread.reply_recipients.join(", ")}</p> : null}
      <textarea id="inbox-reply" rows={4} maxLength={4000} value={draft} disabled={!own || busy} onChange={event => onDraft(event.target.value)} />
      <div className={handoff.actions}>
        <button className="duka-button duka-button--secondary" type="button" disabled={!own || busy || thread.can_generate_draft === false} onClick={() => void act("draft")}><Sparkles size={16} />Generate draft</button>
        <button className="duka-button duka-button--primary" type="submit" disabled={!own || busy || !draft.trim()}><Send size={16} />Queue reply</button>
      </div>
    </form>}
    {!closed && (own || canManage) && <section className={handoff.controls} aria-label="Thread controls">
      <div className={handoff.toolbar}><UserRound size={17} /><label htmlFor="inbox-assignee">Reassign</label>
        <select id="inbox-assignee" value={target} disabled={busy} onChange={event => setTarget(event.target.value)}><option value="">Select staff</option>{thread.candidates.map(person => <option key={person.principal_id} value={person.principal_id}>{person.display_name}</option>)}</select>
        <button className="duka-button duka-button--secondary" disabled={busy || !target} onClick={() => void act("reassign")}><UserCheck size={16} />Assign</button>
      </div>
      {own && <><label htmlFor="inbox-note">Resolution / bot recap</label><textarea id="inbox-note" rows={2} maxLength={2000} value={note} disabled={busy} onChange={event => setNote(event.target.value)} />
        <label><input type="checkbox" checked={cancelPending} disabled={busy} onChange={event => setCancelPending(event.target.checked)} />Cancel unsent replies when closing</label>
        <div className={handoff.actions}><button className="duka-button duka-button--secondary" disabled={busy} onClick={() => void act("resolve")}><CheckCheck size={16} />Resolve</button>
          <button className="duka-button duka-button--secondary" disabled={busy} onClick={() => void act("return_to_bot")}><CornerUpLeft size={16} />Return to bot</button></div></>}
    </section>}
  </section>;
}
