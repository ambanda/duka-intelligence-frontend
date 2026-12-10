"use client";

import { useState, type FormEvent } from "react";
import { Plus, Save, Trash2 } from "lucide-react";
import { useOperations, field, rows, type OperationRow as Row } from "./operations-client";
import styles from "./people-sender-settings.module.css";

type Rule = { match: string; value: string; action: string; channel_id: string | null };
const kindLabel = (kind: string) => kind === "system_notification" ? "System / Notification" : kind === "contact" ? "Contact" : "Unclassified";

export function SenderIdentityList({ identities, busy, onChange }: {
  identities: Row[]; busy: boolean; onChange: (identity: Row, override: string | null) => void;
}) {
  return <div className="knowledge-scroll"><table><thead><tr><th>Channel</th><th>Address</th><th>Verification</th><th>Classification</th><th>Detection reason</th><th>Override</th></tr></thead>
    <tbody>{identities.map(identity => <tr key={field(identity, "identity_id")}>
      <td>{field(identity, "channel_id")}</td><td>{field(identity, "provider_identity")}</td><td>{field(identity, "verification_status") || "Unverified"}</td>
      <td>{kindLabel(field(identity, "effective_sender_kind"))}</td><td>{field(identity, "sender_reason").replaceAll("_", " ")}</td>
      <td><select aria-label={`Classification for ${field(identity, "provider_identity")}`} disabled={busy}
        value={field(identity, "sender_override") || "automatic"} onChange={event => onChange(identity, event.target.value === "automatic" ? null : event.target.value)}>
        <option value="automatic">Automatic</option><option value="contact">Keep as contact</option><option value="system_notification">System / Notification</option>
      </select></td></tr>)}</tbody></table>{!identities.length && <p>No channel identities.</p>}</div>;
}

export function PeopleSenderSettings({ workspaceSlug, csrfToken, channels }: { workspaceSlug: string; csrfToken: string; channels: Row[] }) {
  const api = useOperations(workspaceSlug, csrfToken);
  const [rules, setRules] = useState<Rule[] | null>(null);
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  async function load() {
    setError("");
    try {
      const data = await api("sender-rules"); setVersion(Number(data.version));
      setRules(rows(data.rules).map(row => ({ match: field(row, "match"), value: field(row, "value"), action: field(row, "action"), channel_id: field(row, "channel_id") || null })));
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Sender rules unavailable."); }
  }
  function change(index: number, key: keyof Rule, value: string | null) { setRules(old => old!.map((rule, i) => i === index ? { ...rule, [key]: value } : rule)); }
  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try { const result = await api("sender-rules", "PUT", { rules, expected_version: version }); setVersion(Number(result.version)); setNotice("Rules saved. Existing senders unchanged."); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Sender rules could not be saved."); }
    finally { setBusy(false); }
  }
  return <details className={styles.rules} onToggle={event => { if (event.currentTarget.open && rules === null) void load(); }}><summary>Sender classification rules</summary>
    {error && <p role="alert" className="error-state">{error}</p>}{notice && <p role="status">{notice}</p>}
    {error && <button type="button" className="duka-button duka-button--secondary" onClick={() => void load()}>Reload rules</button>}
    {rules !== null && <form onSubmit={save}>
      <fieldset disabled={busy}><legend>Workspace rules</legend><div className="knowledge-scroll"><table><thead><tr><th>Match</th><th>Value</th><th>Classification</th><th>Channel</th><th></th></tr></thead>
        <tbody>{rules.map((rule, index) => <tr key={index}>
          <td><select aria-label={`Rule ${index + 1} match`} value={rule.match} onChange={e => change(index, "match", e.target.value)}><option value="address">Exact address</option><option value="domain">Exact domain</option></select></td>
          <td><input aria-label={`Rule ${index + 1} value`} required maxLength={254} value={rule.value} onChange={e => change(index, "value", e.target.value)} /></td>
          <td><select aria-label={`Rule ${index + 1} classification`} value={rule.action} onChange={e => change(index, "action", e.target.value)}><option value="contact">Keep as contact</option><option value="system_notification">System / Notification</option></select></td>
          <td><select aria-label={`Rule ${index + 1} channel`} value={rule.channel_id || ""} onChange={e => change(index, "channel_id", e.target.value || null)}><option value="">All channels</option>{channels.filter(c => c.channel_type === "email").map(c => <option key={field(c,"channel_id")} value={field(c,"channel_id")}>{field(c,"display_name")}</option>)}</select></td>
          <td><button type="button" className="icon-button" title={`Remove rule ${index + 1}`} aria-label={`Remove rule ${index + 1}`} onClick={() => setRules(old => old!.filter((_, i) => i !== index))}><Trash2 size={16} /></button></td>
        </tr>)}</tbody></table></div>
        <div className={styles.actions}><button type="button" className="duka-button duka-button--secondary" disabled={rules.length >= 100} onClick={() => setRules(old => [...old!, { match: "address", value: "", action: "system_notification", channel_id: null }])}><Plus size={16} />Rule</button>
          <button className="duka-button duka-button--primary"><Save size={16} />Save sender rules</button></div>
      </fieldset></form>}
  </details>;
}
