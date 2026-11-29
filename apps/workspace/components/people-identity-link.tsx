"use client";
import { useState, type FormEvent } from "react";
import { Link2 } from "lucide-react";
import { field, rows, type OperationRow as Row } from "./operations-client";
export function PeopleIdentityLink({ person, contacts, onLink, busy }: { person: Row; contacts: Row[]; onLink: (target: string, identity: string) => void; busy: boolean }) {
  const identities = rows(person.identities).filter(item => !item.legacy_contact_id);
  const [target, setTarget] = useState("");
  if (!identities.length) return null;
  return <details><summary>Review contact association</summary><form className="knowledge-form" onSubmit={(event: FormEvent<HTMLFormElement>) => { event.preventDefault(); const form = new FormData(event.currentTarget); onLink(target, String(form.get("identity"))); }}>
    <label>Observed identity<select name="identity" required>{identities.map(item => <option key={field(item,"identity_id")} value={field(item,"identity_id")}>{field(item,"provider_identity")}</option>)}</select></label>
    <label>Existing contact<select required value={target} onChange={event => setTarget(event.target.value)}><option value="">Select contact</option>{contacts.filter(item => item.contact_id !== person.contact_id).map(item => <option key={field(item,"contact_id")} value={field(item,"contact_id")}>{field(item,"display_name") || field(item,"email") || field(item,"contact_id")}</option>)}</select></label>
    <label><input type="checkbox" required />I confirm this identity belongs to the selected contact.</label>
    <button className="duka-button duka-button--secondary" disabled={busy || !target}><Link2 size={16} />Link identity</button>
  </form></details>;
}
