"use client";
import { useEffect,useState } from "react";
import { Settings2,Mail } from "lucide-react";
import Link from "next/link";
import { inboxJson,type InboxInventory } from "@/lib/inbox/contracts";
import styles from "./email-channels-panel.module.css";
export function EmailChannelsPanel({workspaceSlug,canManage}:{workspaceSlug:string;canManage:boolean}){
  const [inventory,setInventory]=useState<InboxInventory>();const [error,setError]=useState("");
  useEffect(()=>{const abort=new AbortController();void fetch(`/api/bff/workspaces/${encodeURIComponent(workspaceSlug)}/inbox`,{cache:"no-store",signal:abort.signal}).then(inboxJson<InboxInventory>).then(setInventory).catch(reason=>{if(!abort.signal.aborted)setError(reason instanceof Error?reason.message:"Email accounts are unavailable.");});return()=>abort.abort();},[workspaceSlug]);
  return <section className="operational-section" aria-label="Email channels"><h2>Email accounts</h2>
    {error?<p role="status">{error}</p>:!inventory?<p role="status">Loading email accounts...</p>:!inventory.email_accounts.length?<p>No connected email accounts.</p>:
    <div className={`knowledge-scroll ${styles.accounts}`}><table><thead><tr><th>Mailbox</th><th>Provider</th><th>Team / shop</th><th>Status</th><th>Actions</th></tr></thead><tbody>{inventory.email_accounts.map(account=><tr key={account.email_account_id}>
      <td><Mail size={16}/> {account.email_address}</td><td>{account.provider==="gmail"?"Gmail":"Microsoft 365"}</td><td>{inventory.inboxes.find(i=>i.inbox_id===account.inbox_id)?.display_name}<div>{account.shop_id}</div></td><td>{account.status}{account.status==="active"&&account.sync_enabled===false?" / paused":""}{account.error_code&&<div>{account.error_code}</div>}</td>
      <td>{canManage?<Link className="icon-button" title={`Manage ${account.email_address}`} aria-label={`Manage ${account.email_address}`} href={`/w/${workspaceSlug}/inbox?settings=1`}><Settings2 size={17}/></Link>:<Link href={`/w/${workspaceSlug}/inbox`}>Inbox</Link>}</td>
    </tr>)}</tbody></table></div>}
  </section>;
}
