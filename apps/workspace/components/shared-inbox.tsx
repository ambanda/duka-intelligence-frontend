"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, Inbox, Mail, MessageCircle, RefreshCw, Settings2 } from "lucide-react";
import { HandoffConversations } from "./handoff-conversations";
import { InboxSettings } from "./inbox-settings";
import { SharedInboxThread } from "./shared-inbox-thread";
import { inboxJson, inboxViews, type ActionRequest, type InboxInventory, type InboxThread, type InboxView, type ThreadSummary } from "@/lib/inbox/contracts";
import styles from "./shared-inbox.module.css";

type Props = { workspaceSlug: string; csrfToken: string; principalId: string; canManage: boolean; initialThread?: string;initialSettings?:boolean };
export type InboxFetch = <T>(path?: string, method?: "GET" | "POST" | "PUT", body?: unknown, signal?: AbortSignal) => Promise<T>;
export const inboxTime = (value?: string | null) => value ? new Date(value).toLocaleString() : "";
const message = (error: unknown) => error instanceof Error ? error.message : "Inbox is unavailable.";
const viewLabels: Record<InboxView, string> = { all: "All", mine: "Mine", unassigned: "Unassigned", waiting: "Waiting", resolved: "Resolved" };

export function SharedInbox({ workspaceSlug, csrfToken, principalId, canManage, initialThread,initialSettings=false }: Props) {
  const base = `/api/bff/workspaces/${encodeURIComponent(workspaceSlug)}/inbox`;
  const request: InboxFetch = useCallback(async <T,>(path = "", method: "GET" | "POST" | "PUT" = "GET", body?: unknown, signal?: AbortSignal): Promise<T> =>
    inboxJson<T>(await fetch(base + path, {
      method, cache: "no-store", signal, headers: method === "GET" ? {} : { "Content-Type": "application/json", "x-duka-csrf": csrfToken },
      body: body === undefined ? undefined : JSON.stringify(body),
    })), [base, csrfToken]);
  const [inventory, setInventory] = useState<InboxInventory>();
  const [threads, setThreads] = useState<ThreadSummary[]>([]);
  const [selected, setSelected] = useState(initialThread || "");
  const [detail, setDetail] = useState<InboxThread>();
  const [view, setView] = useState<InboxView>("all");
  const [inbox, setInbox] = useState("");
  const [revision, setRevision] = useState(0);
  const [settings, setSettings] = useState(initialSettings&&canManage);
  const [loading, setLoading] = useState(true);
  const [inventoryError, setInventoryError] = useState("");
  const [listError, setListError] = useState("");
  const [detailError, setDetailError] = useState("");
  const [authorizationError, setAuthorizationError] = useState("");
  const authorizationStarted = useRef(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const pending = useRef(new Map<string, ActionRequest>());
  const selection = useRef(selected);
  selection.current = selected;
  const refresh = useCallback(() => setRevision(value => value + 1), []);
  useEffect(() => {
    if (!canManage || authorizationStarted.current) return;
    const url = new URL(window.location.href);
    const code = url.searchParams.get("code"), state = url.searchParams.get("state"), error = url.searchParams.get("error");
    if (!code && !error) return;
    authorizationStarted.current = true;
    ["code", "state", "error", "error_description", "session_state"].forEach(key => url.searchParams.delete(key));
    window.history.replaceState(null, "", url);
    if (error || !code || !state) { setAuthorizationError("Email authorization was not completed."); return; }
    void request("/email/onboarding/complete", "POST", { code, state }).then(refresh)
      .catch(reason => setAuthorizationError(message(reason)));
  }, [canManage, request, refresh]);

  useEffect(() => {
    const timer = setInterval(() => { if (document.visibilityState === "visible") refresh(); }, 15000);
    const visible = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", visible);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", visible); };
  }, [refresh]);
  useEffect(() => {
    const controller = new AbortController();
    void request<InboxInventory>("", "GET", undefined, controller.signal).then(value => {
      if (!controller.signal.aborted) { setInventory(value); setInventoryError(""); }
    }).catch(error => { if (!controller.signal.aborted) setInventoryError(message(error)); });
    return () => controller.abort();
  }, [request, revision]);
  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ view });
    if (inbox) query.set("inbox_id", inbox);
    setLoading(true); setListError("");
    void request<{ threads: ThreadSummary[] }>(`/threads?${query}`, "GET", undefined, controller.signal).then(value => {
      if (!controller.signal.aborted) { setThreads(value.threads); setLoading(false); }
    }).catch(error => { if (!controller.signal.aborted) { setListError(message(error)); setLoading(false); } });
    return () => controller.abort();
  }, [request, view, inbox, revision]);
  useEffect(() => {
    const controller = new AbortController();
    setDetailError("");
    if (selected) void request<InboxThread>(`/threads/${encodeURIComponent(selected)}`, "GET", undefined, controller.signal).then(value => {
      if (!controller.signal.aborted) setDetail(value);
    }).catch(error => { if (!controller.signal.aborted) setDetailError(message(error)); });
    return () => controller.abort();
  }, [selected, request, revision]);

  const reloadThread = useCallback(async (id: string) => {
    const value = await request<InboxThread>(`/threads/${encodeURIComponent(id)}`);
    if (selection.current === id) setDetail(value);
    refresh();
  }, [request, refresh]);
  function choose(id: string) {
    setSelected(id);
    const url = new URL(window.location.href);
    url.searchParams.set("thread", id);
    window.history.replaceState(null, "", url);
  }
  const active = detail?.thread_id === selected ? detail : undefined;
  const unread = threads.reduce((total, thread) => total + (thread.unread_count || 0), 0);
  const legacy = active?.channel_type === "whatsapp" && active.channel_id && active.legacy_case_id
    && /^HND-[A-Z0-9]{12}$/.test(active.legacy_case_id);

  return <section className={styles.root} aria-label="Shared inbox">
    <div className={styles.toolbar}>
      <label className={styles.filter}>Inbox<select value={inbox} onChange={event => { setInbox(event.target.value); setSelected(""); setThreads([]); }}>
        <option value="">All inboxes</option>{inventory?.inboxes.map(item => <option key={item.inbox_id} value={item.inbox_id}>{item.display_name}</option>)}
      </select></label>
      <fieldset className={styles.segmented}><legend className="sr-only">Thread view</legend>
        {inboxViews.map(item => <label key={item}><input type="radio" name="inbox-view" value={item} checked={view === item} onChange={() => { setView(item); setSelected(""); setThreads([]); }} /><span>{viewLabels[item]}</span></label>)}
      </fieldset>
      <span className={styles.unread} role="status"><Bell size={15} aria-hidden="true" />{unread} unread in view</span>
      <button className={styles.icon} title="Refresh inbox" aria-label="Refresh inbox" onClick={refresh}><RefreshCw size={17} /></button>
      {canManage && <button className={styles.icon} title="Inbox settings" aria-label="Inbox settings" aria-expanded={settings} onClick={() => setSettings(value => !value)}><Settings2 size={17} /></button>}
    </div>
    {inventoryError && <p role="alert" className={styles.error}>{inventoryError}</p>}
    {authorizationError && <p role="alert" className={styles.error}>{authorizationError}</p>}
      {settings && canManage && inventory && <InboxSettings workspaceSlug={workspaceSlug} inventory={inventory} request={request} onSaved={refresh} />}
    <div className={styles.grid}>
      <aside className={styles.queue} aria-label="Threads" aria-busy={loading}>
        {listError && <p role="alert" className={styles.error}>{listError}</p>}
        {loading && !threads.length && <p role="status">Loading threads...</p>}
        {!loading && !listError && !threads.length && <p className={styles.empty}><Inbox size={24} aria-hidden="true" />No threads in this view.</p>}
        {threads.map(thread => <button type="button" className={styles.thread} key={thread.thread_id} aria-pressed={thread.thread_id === selected} onClick={() => choose(thread.thread_id)}>
          <strong>{thread.subject || "No subject"}</strong>
          <span className={styles.identity}>{thread.channel_type === "email" ? <Mail size={14} /> : <MessageCircle size={14} />}{thread.channel_type === "email" ? "Email" : thread.channel_type === "whatsapp" ? "WhatsApp" : thread.channel_type}</span>
          <span>{thread.customer_name || thread.customer_email || thread.customer_phone || thread.thread_id}</span>
          <span>{thread.status.replaceAll("_", " ")} / {thread.assigned_principal_id === principalId ? "Mine" : inventory?.staff.find(person => person.principal_id === thread.assigned_principal_id)?.display_name || thread.assigned_principal_id || "Unassigned"}</span>
          <small>{inboxTime(thread.updated_at)}{thread.unread_count ? ` / ${thread.unread_count} unread` : thread.unread_count === 0 ? " / Read" : ""}</small>
        </button>)}
      </aside>
      <div className={styles.conversation} role="region" aria-label="Selected thread">
        {detailError && <p role="alert" className={styles.error}>{detailError}</p>}
        {!selected ? <p className={styles.empty}>No thread selected.</p> : !active ? !detailError && <p role="status">Loading thread...</p> : legacy ?
          <><div className={styles.meta}><MessageCircle size={15} />WhatsApp / Ownership version {active.ownership_version}</div>
            <HandoffConversations key={active.thread_id} workspaceSlug={workspaceSlug} channelId={active.channel_id!} csrfToken={csrfToken}
              initialCase={active.legacy_case_id!} embedded onUpdated={refresh} /></> :
          <SharedInboxThread key={active.thread_id} thread={active} principalId={principalId} canManage={canManage} request={request}
            draft={drafts[active.thread_id] || ""} onDraft={text => setDrafts(previous => ({ ...previous, [active.thread_id]: text }))}
            pending={pending.current} onUpdated={() => reloadThread(active.thread_id)} />}
      </div>
    </div>
  </section>;
}
