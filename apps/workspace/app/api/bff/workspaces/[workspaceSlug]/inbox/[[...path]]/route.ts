import { NextRequest, NextResponse } from "next/server";
import { BffError, bffErrorResponse, readBffJson, requireBffContext, requireBffMutation, requireBffWorkspace } from "@/lib/bff/context";
import { canManageChannels } from "@/lib/channels/permissions";
import { isInboxView, validInboxId } from "@/lib/inbox/contracts";
import { parseInboxAction, parseInboxConfiguration, publicInboxInventory,parseEmailConnection } from "@/lib/inbox/requests";

type Context = { params: Promise<{ workspaceSlug: string; path?: string[] }> };
export const dynamic = "force-dynamic";

async function handle(request: NextRequest, { params }: Context) {
  try {
    const { workspaceSlug, path = [] } = await params;
    const { client, session } = await requireBffContext(request);
    const membership = requireBffWorkspace(session, workspaceSlug);
    const method = request.method as "GET" | "POST" | "PUT";
    const read = method === "GET" && (!path.length || (path[0] === "threads" && (path.length === 1 || path.length === 2)));
    const action = method === "POST" && path.length === 3 && path[0] === "threads" && path[2] === "actions";
    const config = method === "PUT" && path.length === 2 && (path[0] === "inboxes" || path[0] === "email-accounts");
    const sync = method === "POST" && path.length === 3 && path[0] === "email-accounts" && path[2] === "sync";
    const oauth = method === "POST" && path.length === 3 && path[0] === "email" && path[1] === "onboarding" && ["prepare", "complete"].includes(path[2]);
    const connectionRead=method==="GET"&&path[0]==="email"&&((path.length===2&&["providers","connections"].includes(path[1]))||(path.length===3&&path[1]==="connections"));
    const connectionAction=method==="POST"&&path.length===4&&path[0]==="email"&&path[1]==="connections"&&path[3]==="actions";
    const accountAction=method==="POST"&&path.length===3&&path[0]==="email-accounts"&&path[2]==="actions";
    if (!path.every(validInboxId) || !(read || action || config || sync || oauth||connectionRead||connectionAction||accountAction)) throw new BffError(404, "operation_not_found", "Inbox operation was not found.");
    if (method !== "GET") requireBffMutation(request, session);
    if ((config || sync || oauth||connectionRead||connectionAction||accountAction) && !canManageChannels(membership.roles)) throw new BffError(403, "channel_admin_required", "Channel administrator access is required.");
    const query = new URLSearchParams();
    if (read && path.length === 1) {
      const view = request.nextUrl.searchParams.get("view") || "all";
      const inbox = request.nextUrl.searchParams.get("inbox_id");
      if (!isInboxView(view) || (inbox && !validInboxId(inbox))) throw new BffError(400, "invalid_filter", "Invalid inbox filter.");
      query.set("view", view);
      if (inbox) query.set("inbox_id", inbox);
    }
    if (read && path.length === 2) {
      const before = request.nextUrl.searchParams.get("before");
      if (before && (!/^[1-9][0-9]*$/.test(before) || !Number.isSafeInteger(Number(before)))) throw new BffError(400, "invalid_filter", "Invalid message cursor.");
      if (before) query.set("before", before);
    }
    let payload: unknown;
    if (action || config || oauth||connectionAction||accountAction) {
      const body = await readBffJson<unknown>(request);
      try {
        if (oauth) {
          if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("Invalid authorization request.");
          const row = body as Record<string, unknown>;
          if (path[2] === "prepare") {
            payload = parseEmailConnection(row);
          } else {
            if (typeof row.state !== "string" || !/^[A-Za-z0-9_-]{64}$/.test(row.state) || typeof row.code !== "string" || !row.code || row.code.length > 16384) throw new Error("Invalid authorization response.");
            payload = { state: row.state, code: row.code };
          }
        } else if(connectionAction||accountAction){
          if(!body||typeof body!=="object"||Array.isArray(body))throw new Error("Invalid connection action.");
          const row=body as Record<string,unknown>;
          if(connectionAction){if(!["cancel","retry","resume"].includes(String(row.action))||Object.keys(row).some(k=>k!=="action"))throw new Error("Invalid connection action.");payload={action:row.action};}
          else{if(!["pause","resume","disconnect","sync"].includes(String(row.action))||!Number.isSafeInteger(row.expected_version)||(row.expected_version as number)<1||Object.keys(row).some(k=>!["action","expected_version","revoke_provider"].includes(k))||row.revoke_provider!==undefined&&typeof row.revoke_provider!=="boolean")throw new Error("Invalid mailbox action.");payload={action:row.action,expected_version:row.expected_version,revoke_provider:row.revoke_provider??false};}
        }else payload = action ? parseInboxAction(body) : parseInboxConfiguration(path[0] as "inboxes" | "email-accounts", body);
      }
      catch (error) { throw new BffError(400, "invalid_payload", error instanceof Error ? error.message : "Invalid inbox payload."); }
    }
    const result = await client.inboxOperation<unknown>(membership.workspaceId, path, method, payload, query.size ? `?${query}` : "");
    // Configuration/sync responses may contain provider-internal metadata.
    return NextResponse.json(method === "GET" ? (!path.length ? publicInboxInventory(result) : result) : (oauth && path[2] === "prepare")||accountAction||connectionAction ? result : { ok: true },
      { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const response = bffErrorResponse(error);
    response.headers.set("Cache-Control", "no-store");
    return response;
  }
}
export const GET = handle;
export const POST = handle;
export const PUT = handle;
