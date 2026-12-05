"use client";
import { useCallback,useEffect,useRef,useState,type FormEvent } from "react";
import { Mail,RefreshCw,X } from "lucide-react";
import Link from "next/link";
import { inboxJson,type InboxInventory,validInboxId } from "@/lib/inbox/contracts";
import styles from "./shared-inbox.module.css";

type Provider="gmail"|"microsoft365";
type Readiness={providers:{provider:Provider;ready:boolean;reason:string|null}[];shops:{shop_id:string;display_name:string}[];current_principal_id:string};
type Connection={session_id:string;status:string;provider:Provider;shop_id:string;inbox_id:string;email_account_id:string;error_code:string|null;reconnect_account_id?:string|null};
const notices:Record<string,string>={provider_not_configured:"Duka has not configured this provider yet.",email_disabled:"Email connections are not enabled yet.",provider_configuration_unavailable:"Provider configuration needs attention from Duka support.",inbox_worker_unavailable:"The Inbox worker is unavailable. Try again shortly.",authorization_not_secured:"Authorization could not be secured. Start a new connection.",authorization_interrupted:"Authorization was interrupted. Start a new connection.",mailbox_or_access_conflict:"Mailbox, team access or shop settings conflict. Review the connection before authorizing again.",provisioning_temporarily_unavailable:"Provisioning is temporarily unavailable. You can retry without repeating authorization."};
export function EmailConnect({workspaceSlug,csrfToken,canManage,initialSession,accountId}:{workspaceSlug:string;csrfToken:string;canManage:boolean;initialSession?:string;accountId?:string}){
  const [ready,setReady]=useState<Readiness>();
  const [inventory,setInventory]=useState<InboxInventory>({inboxes:[],email_accounts:[],staff:[]});
  const [provider,setProvider]=useState<Provider>("gmail");
  const [inbox,setInbox]=useState("");const [shop,setShop]=useState("");
  const [members,setMembers]=useState<string[]>([]);const [primary,setPrimary]=useState("");
  const [mode,setMode]=useState("new_only");
  const [attempts,setAttempts]=useState<(Connection&{display_name:string})[]>([]);
  const pending=useRef<{body:string;key:string}|undefined>(undefined);
  const [connection,setConnection]=useState<Connection>();const [busy,setBusy]=useState(false);const [error,setError]=useState("");
  const request=useCallback(async<T,>(path:string,method="GET",body?:unknown):Promise<T>=>inboxJson<T>(await fetch(`/api/bff/workspaces/${encodeURIComponent(workspaceSlug)}/inbox${path}`,{method,credentials:"same-origin",cache:"no-store",headers:method==="GET"?{}:{"Content-Type":"application/json","x-duka-csrf":csrfToken},body:body===undefined?undefined:JSON.stringify(body)})),[workspaceSlug,csrfToken]);
  useEffect(()=>{
    if(!canManage)return;
    let active=true;
    void request<Readiness>("/email/providers").then(async result=>{
      if(!active)return;setReady(result);setShop(result.shops[0]?.shop_id||"");setMembers([result.current_principal_id]);setPrimary(result.current_principal_id);
      try{const data=await request<InboxInventory>("");if(!active)return;setInventory(data);
        const pending=await request<{connections:(Connection&{display_name:string})[]}>("/email/connections");if(active)setAttempts(pending.connections||[]);
        const account=data.email_accounts.find(a=>a.email_account_id===accountId);
        if(account){setProvider(account.provider as Provider);setInbox(account.inbox_id);setShop(account.shop_id||"");setMode(account.sync_policy?.mode||"new_only");}
      }catch(reason){if(active&&result.providers.some(p=>p.ready))setError(String(reason));}
    }).catch(reason=>{if(active)setError(String(reason));});
    return()=>{active=false;};
  },[canManage,request,accountId]);
  useEffect(()=>{
    if(!canManage||!initialSession||!validInboxId(initialSession))return;
    let active=true;let timer:ReturnType<typeof setTimeout>;
    async function poll(){try{const result=await request<Connection>(`/email/connections/${encodeURIComponent(initialSession!)}`);if(!active)return;setConnection(result);if(["verifying","provisioning"].includes(result.status))timer=setTimeout(poll,3000);}catch(reason){if(active)setError(String(reason));}}
    void poll();return()=>{active=false;clearTimeout(timer);};
  },[initialSession,canManage,request]);
  const selected=ready?.providers.find(p=>p.provider===provider);
  const target=inventory.inboxes.find(i=>i.inbox_id===inbox);
  const account=inventory.email_accounts.find(a=>a.email_account_id===accountId);
  const staff=inventory.staff.filter(p=>p.workspace_wide||!shop||!p.shop_ids||p.shop_ids.includes(shop));
  async function connect(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(busy)return;setBusy(true);setError("");
    const form=new FormData(event.currentTarget);
    try{const payload={
      provider,inbox_id:inbox||undefined,inbox_name:String(form.get("team")||"Team Inbox"),shop_id:shop,
      member_principal_ids:inbox?[]:members,primary_principal_ids:inbox?[]:[primary].filter(Boolean),
      display_name:String(form.get("name")||"Team email"),sync_policy:{mode,days:Number(form.get("days")||30)},
      reconnect_account_id:accountId||undefined,
    };const body=JSON.stringify(payload);if(pending.current?.body!==body)pending.current={body,key:crypto.randomUUID()};
    const result=await request<{authorization_url?:string;session_id:string}>("/email/onboarding/prepare","POST",{...payload,idempotency_key:pending.current!.key});
    if(!result.authorization_url){window.location.assign(`/w/${workspaceSlug}/channels/email/connect?session=${encodeURIComponent(result.session_id)}`);return;}
    const url=new URL(result.authorization_url);if(url.protocol!=="https:"||!["accounts.google.com","login.microsoftonline.com"].includes(url.hostname))throw new Error("Invalid provider authorization URL.");window.location.assign(url.toString());
    }catch(reason){setError(reason instanceof Error?reason.message:"Connection could not be prepared.");setBusy(false);}
  }
  async function sessionAction(action:string){setBusy(true);setError("");try{const result=await request<{authorization_url?:string}>(`/email/connections/${connection!.session_id}/actions`,"POST",{action});if(action==="resume"&&result.authorization_url){const url=new URL(result.authorization_url);if(url.protocol!=="https:"||!["accounts.google.com","login.microsoftonline.com"].includes(url.hostname))throw new Error("Invalid provider URL.");window.location.assign(url.toString());}else window.location.reload();}catch(reason){setError(String(reason));setBusy(false);}}
  if(!canManage)return <p role="alert">Channel administrator access is required.</p>;
  return <section className={`${styles.root} ${styles.settings}`} aria-label="Connect email">
    {error&&<p role="alert" className={styles.error}>{error}</p>}
    {!connection&&attempts.length>0&&<div><h2>Connections in progress</h2>{attempts.map(attempt=><p key={attempt.session_id}><Link href={`/w/${workspaceSlug}/channels/email/connect?session=${encodeURIComponent(attempt.session_id)}`}>{attempt.display_name} / {attempt.shop_id}</Link> / {attempt.status.replaceAll("_"," ")}</p>)}</div>}
    {connection?<><h2>{connection.status.replaceAll("_"," ")}</h2><p>{connection.error_code?(notices[connection.error_code]||"The connection needs review."):connection.status==="connected"?"Mailbox connected.":"Connection in progress."}</p>
      <div className={styles.toolbar}>{connection.status==="connected"&&<Link className="duka-button duka-button--primary" href={`/w/${workspaceSlug}/inbox`}>Open Inbox</Link>}
        {connection.status==="awaiting_authorization"&&<><button className="duka-button duka-button--primary" disabled={busy} onClick={()=>void sessionAction("resume")}><RefreshCw size={16}/>Continue authorization</button><button className="duka-button duka-button--secondary" disabled={busy} onClick={()=>void sessionAction("cancel")}><X size={16}/>Cancel</button></>}
        {connection.status==="failed"&&connection.error_code==="provisioning_temporarily_unavailable"&&<button className="duka-button duka-button--secondary" disabled={busy} onClick={()=>void sessionAction("retry")}><RefreshCw size={16}/>Retry provisioning</button>}
        {["failed","cancelled","expired","reconnect_required"].includes(connection.status)&&<Link className="duka-button duka-button--secondary" href={`/w/${workspaceSlug}/channels/email/connect${connection.reconnect_account_id?`?account=${encodeURIComponent(connection.reconnect_account_id)}`:""}`}>New connection</Link>}</div></>:
      !ready?<p role="status">Checking email providers...</p>:<form onSubmit={connect}><fieldset className={styles.fields} disabled={busy}>
        <legend>{accountId?"Reconnect mailbox":"Team mailbox"}</legend>
        {accountId&&!account&&<p role="alert">This mailbox is unavailable.</p>}
        <label>Provider<select aria-label="Provider" name="provider" value={provider} disabled={!!accountId} onChange={e=>setProvider(e.target.value as Provider)}><option value="gmail">Google Gmail</option><option value="microsoft365">Microsoft 365</option></select></label>
        {!selected?.ready&&<p role="status" className={styles.wide}>{notices[selected?.reason||""]||"This provider is unavailable."}</p>}
        <label>Mailbox label<input name="name" required maxLength={160} defaultValue={account?.email_address||"Team email"}/></label>
        <label>Inbox<select value={inbox} disabled={!!accountId} onChange={e=>{setInbox(e.target.value);const destination=inventory.inboxes.find(i=>i.inbox_id===e.target.value);if(destination?.shop_id)setShop(destination.shop_id);}}><option value="">Create team Inbox</option>{inventory.inboxes.map(i=><option value={i.inbox_id} key={i.inbox_id}>{i.display_name}</option>)}</select></label>
        <label>Shop<select required value={shop} disabled={!!accountId||!!target?.shop_id} onChange={e=>{setShop(e.target.value);setMembers([]);setPrimary("");}}><option value="">Select shop</option>{ready.shops.map(s=><option value={s.shop_id} key={s.shop_id}>{s.display_name}</option>)}</select></label>
        {!inbox&&<><label>Team Inbox name<input name="team" required maxLength={160} defaultValue="Team Inbox"/></label>
          <fieldset><legend>Authorized staff</legend>{staff.map(p=><label className={styles.check} key={p.principal_id}><input type="checkbox" checked={members.includes(p.principal_id)} onChange={e=>{setMembers(old=>e.target.checked?[...old,p.principal_id]:old.filter(id=>id!==p.principal_id));if(!e.target.checked&&primary===p.principal_id)setPrimary("");}}/>{p.display_name}</label>)}</fieldset>
          <label>Primary assignee<select required value={primary} onChange={e=>setPrimary(e.target.value)}><option value="">Select assignee</option>{staff.filter(p=>members.includes(p.principal_id)).map(p=><option value={p.principal_id} key={p.principal_id}>{p.display_name}</option>)}</select></label></>}
        <label>Initial synchronization<select value={mode} disabled={!!accountId} onChange={e=>setMode(e.target.value)}><option value="new_only">New messages only</option><option value="history">Import recent history</option></select></label>
        {mode==="history"&&<label>History, days<input name="days" type="number" min={1} max={90} defaultValue={30} disabled={!!accountId}/></label>}
      </fieldset><button className="duka-button duka-button--primary" disabled={busy||!selected?.ready||!shop||(!inbox&&!members.length)||!!accountId&&!account}><Mail size={16}/>{accountId?"Reconnect":"Connect"} {provider==="gmail"?"Gmail":"Microsoft 365"}</button></form>}
    <div className={styles.toolbar}><Link href={`/w/${workspaceSlug}/channels`}>Channels</Link><Link href={`/w/${workspaceSlug}/inbox`}>Inbox</Link></div>
  </section>;
}
