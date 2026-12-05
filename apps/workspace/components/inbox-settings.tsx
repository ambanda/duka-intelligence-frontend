"use client";
import { useEffect,useState,type FormEvent } from "react";
import Link from "next/link";
import { MailPlus,Pencil,Plus,RefreshCw,Save,X,Pause,Play,Unplug } from "lucide-react";
import { type InboxInventory,type Inbox } from "@/lib/inbox/contracts";
import type { InboxFetch } from "./shared-inbox";
import styles from "./shared-inbox.module.css";
const secondary="duka-button duka-button--secondary";
type Props={workspaceSlug:string;inventory:InboxInventory;request:InboxFetch;onSaved:()=>void};
export function InboxSettings({workspaceSlug,inventory,request,onSaved}:Props){
  const [editing,setEditing]=useState<Inbox|null>();
  const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [notice,setNotice]=useState("");
  const [shops,setShops]=useState<{shop_id:string;display_name:string}[]>([]);
  useEffect(()=>{let active=true;void request<{shops:{shop_id:string;display_name:string}[]}>("/email/providers").then(r=>{if(active)setShops(r.shops);}).catch(()=>{});return()=>{active=false;};},[request]);
  async function action(id:string,kind:string,version:number,revoke=false){
    if(kind==="disconnect"&&!window.confirm(revoke?"Disconnect this mailbox and revoke its Google authorization?":"Disconnect this mailbox? Pending replies will be cancelled. History remains available to authorized staff."))return;
    setBusy(true);setError("");setNotice("");
    try{const result=await request<{provider_revocation?:string}>(`/email-accounts/${encodeURIComponent(id)}/actions`,"POST",{action:kind,expected_version:version,revoke_provider:revoke});if(result.provider_revocation==="review_required")setNotice("Mailbox disconnected locally. Review provider authorization in your Google account.");onSaved();}catch(reason){setError(reason instanceof Error?reason.message:"Mailbox action failed.");}finally{setBusy(false);}
  }
  return <section className={styles.settings} aria-label="Inbox settings"><h2>Inbox settings</h2>
    <div className={styles.toolbar}><button className={secondary} onClick={()=>setEditing(null)}><Plus size={16}/>Inbox</button><Link className={secondary} href={`/w/${workspaceSlug}/channels/email/connect`}><MailPlus size={16}/>Connect email</Link></div>
    {error&&<p role="alert" className={styles.error}>{error}</p>}{notice&&<p role="status">{notice}</p>}
    {editing!==undefined&&<InboxEditor key={editing?.inbox_id||"new"} inbox={editing} inventory={inventory} shops={shops} request={request} onSaved={()=>{setEditing(undefined);onSaved();}} onClose={()=>setEditing(undefined)}/>}
    <h3>Inboxes</h3>{inventory.inboxes.map(item=><div className={styles.account} key={item.inbox_id}><div><strong>{item.display_name}</strong><p>{shops.find(s=>s.shop_id===item.shop_id)?.display_name||item.shop_id}</p></div><button className={styles.icon} title={`Edit ${item.display_name}`} aria-label={`Edit ${item.display_name}`} onClick={()=>setEditing(item)}><Pencil size={16}/></button></div>)}
    <h3>Email accounts</h3>{inventory.email_accounts.map(item=><div className={styles.account} key={item.email_account_id}><div><strong>{item.email_address}</strong><p>{item.provider} / {item.status}{item.status==="active"&&item.sync_enabled===false?" / synchronization paused":""}</p><p>{item.shop_id} / {inventory.inboxes.find(i=>i.inbox_id===item.inbox_id)?.display_name}</p><p>{item.error_code||(item.last_synced_at?new Date(item.last_synced_at).toLocaleString():"Not synchronized")}</p></div>
      <div className={styles.toolbar}><Link className={secondary} href={`/w/${workspaceSlug}/channels/email/connect?account=${encodeURIComponent(item.email_account_id)}`}><RefreshCw size={16}/>Reconnect</Link>
        {item.status==="active"&&<><button className={styles.icon} disabled={busy} title={`Sync ${item.email_address}`} aria-label={`Sync ${item.email_address}`} onClick={()=>void action(item.email_account_id,"sync",item.connection_version||1)}><RefreshCw size={16}/></button><button className={secondary} disabled={busy} onClick={()=>void action(item.email_account_id,item.sync_enabled===false?"resume":"pause",item.connection_version||1)}>{item.sync_enabled===false?<Play size={16}/>:<Pause size={16}/>} {item.sync_enabled===false?"Resume sync":"Pause sync"}</button></>}
        {item.status!=="disabled"&&<button className={secondary} disabled={busy} onClick={()=>void action(item.email_account_id,"disconnect",item.connection_version||1)}><Unplug size={16}/>Disconnect</button>}
        {item.provider==="gmail"&&<button className={secondary} disabled={busy} onClick={()=>void action(item.email_account_id,"disconnect",item.connection_version||1,true)}>Disconnect and revoke Google access</button>}
      </div></div>)}
  </section>;
}

function InboxEditor({inbox,inventory,shops,request,onSaved,onClose}:{inbox:Inbox|null;inventory:InboxInventory;shops:{shop_id:string;display_name:string}[];request:InboxFetch;onSaved:()=>void;onClose:()=>void}){
  const [id]=useState(inbox?.inbox_id||'inbox_'+crypto.randomUUID().replaceAll('-',''));
  const [shop,setShop]=useState(inbox?.shop_id||shops[0]?.shop_id||"");
  const [members,setMembers]=useState(inbox?.member_principal_ids||[]);
  const [busy,setBusy]=useState(false);const [error,setError]=useState("");
  const staff=inventory.staff.filter(p=>p.workspace_wide||!shop||!p.shop_ids||p.shop_ids.includes(shop));
  async function save(event:FormEvent<HTMLFormElement>){event.preventDefault();setBusy(true);setError("");const form=new FormData(event.currentTarget);const text=(key:string)=>String(form.get(key)||"").trim();
    try{await request(`/inboxes/${encodeURIComponent(id)}`,"PUT",{display_name:text("name"),shop_id:shop||null,member_principal_ids:members,
      primary_principal_ids:form.getAll("primary").map(String),fallback_principal_ids:form.getAll("fallback").map(String),
      channel_ids:inbox?.channel_ids||[],automation_mode:text("automation"),allow_llm_email_content:form.get("llm")==="on",
      first_response_minutes:Number(text("response")),retention_days:Number(text("retention")),timezone:inbox?.timezone||"Africa/Nairobi",
      knowledge_bindings:inbox?.knowledge_bindings||[],business_hours:inbox?.business_hours||{},routes:inbox?.routes||[],
      notification_channel_id:text("notification_channel")||null,notification_template_name:text("notification_template")||null,enabled:true});onSaved();
    }catch(reason){setError(reason instanceof Error?reason.message:"Inbox could not be saved.");}finally{setBusy(false);}}
  return <form onSubmit={save}><fieldset className={styles.fields} disabled={busy}><legend>Team routing</legend>{error&&<p role="alert">{error}</p>}
    <label>Display name<input name="name" required maxLength={160} defaultValue={inbox?.display_name||"Team Inbox"}/></label>
    <label>Shop<select value={shop} disabled={!!inbox?.shop_id} onChange={e=>{setShop(e.target.value);setMembers([]);}}><option value="">Select shop</option>{shops.map(s=><option value={s.shop_id} key={s.shop_id}>{s.display_name}</option>)}</select></label>
    <fieldset><legend>Authorized staff</legend>{staff.map(p=><label className={styles.check} key={p.principal_id}><input type="checkbox" checked={members.includes(p.principal_id)} onChange={e=>setMembers(old=>e.target.checked?[...old,p.principal_id]:old.filter(id=>id!==p.principal_id))}/>{p.display_name}</label>)}</fieldset>
    <fieldset><legend>Primary assignees</legend>{staff.filter(p=>members.includes(p.principal_id)).map(p=><label className={styles.check} key={p.principal_id}><input type="checkbox" name="primary" value={p.principal_id} defaultChecked={inbox?.primary_principal_ids?.includes(p.principal_id)}/>{p.display_name}</label>)}</fieldset>
    <fieldset><legend>Fallback assignees</legend>{staff.filter(p=>members.includes(p.principal_id)).map(p=><label className={styles.check} key={p.principal_id}><input type="checkbox" name="fallback" value={p.principal_id} defaultChecked={inbox?.fallback_principal_ids?.includes(p.principal_id)}/>{p.display_name}</label>)}</fieldset>
    <label>Automation<select name="automation" defaultValue={inbox?.automation_mode||"manual"}><option value="manual">Manual</option><option value="assisted">Assisted drafts</option><option value="automatic">Approved FAQ replies</option></select></label>
    <label className={styles.check}><input type="checkbox" name="llm" defaultChecked={inbox?.allow_llm_email_content||false}/>Allow AI processing of email content</label>
    <label>First response, minutes<input name="response" type="number" min={1} max={10080} defaultValue={inbox?.first_response_minutes||30}/></label>
    <label>Retention, days<input name="retention" type="number" min={1} max={365} defaultValue={inbox?.retention_days||30}/></label>
    <label>Staff WhatsApp channel<input name="notification_channel" defaultValue={inbox?.notification_channel_id||""}/></label><label>Staff utility template<input name="notification_template" defaultValue={inbox?.notification_template_name||""}/></label>
  </fieldset><div className={styles.toolbar}><button className="duka-button duka-button--primary" disabled={busy||!members.length}><Save size={16}/>Save Inbox</button><button type="button" className={secondary} disabled={busy} onClick={onClose}><X size={16}/>Cancel</button></div></form>;
}
