import { NextRequest, NextResponse } from "next/server";
import { BffError, bffErrorResponse, readBffJson, requireBffContext, requireBffMutation, requireBffWorkspace } from "@/lib/bff/context";
import { canManageChannels } from "@/lib/channels/permissions";
import { isInboxView, validInboxId } from "@/lib/inbox/contracts";
import { parseInboxAction, parseInboxConfiguration, publicInboxInventory } from "@/lib/inbox/requests";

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
    if (!path.every(validInboxId) || !(read || action || config || sync || oauth)) throw new BffError(404, "operation_not_found", "Inbox operation was not found.");
    if (method !== "GET") requireBffMutation(request, session);
    if ((config || sync || oauth) && !canManageChannels(membership.roles)) throw new BffError(403, "channel_admin_required", "Channel administrator access is required.");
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
    if (action || config || oauth) {
      const body = await readBffJson<unknown>(request);
      try {
        if (oauth) {
          if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("Invalid authorization request.");
          const row = body as Record<string, unknown>;
          if (path[2] === "prepare") {
            if (typeof row.inbox_id !== "string" || !validInboxId(row.inbox_id) || typeof row.email_account_id !== "string" || !validInboxId(row.email_account_id) || !["gmail", "microsoft365"].includes(String(row.provider))) throw new Error("Invalid email connection.");
            payload = { inbox_id: row.inbox_id, email_account_id: row.email_account_id, provider: row.provider, provider_organization_id: typeof row.provider_organization_id === "string" ? row.provider_organization_id : undefined };
          } else {
            if (typeof row.state !== "string" || !/^[A-Za-z0-9_-]{64}$/.test(row.state) || typeof row.code !== "string" || !row.code || row.code.length > 16384) throw new Error("Invalid authorization response.");
            payload = { state: row.state, code: row.code };
          }
        } else payload = action ? parseInboxAction(body) : parseInboxConfiguration(path[0] as "inboxes" | "email-accounts", body);
      }
      catch (error) { throw new BffError(400, "invalid_payload", error instanceof Error ? error.message : "Invalid inbox payload."); }
    }
    const result = await client.inboxOperation<unknown>(membership.workspaceId, path, method, payload, query.size ? `?${query}` : "");
    // Configuration/sync responses may contain provider-internal metadata.
    return NextResponse.json(method === "GET" ? (!path.length ? publicInboxInventory(result) : result) : oauth && path[2] === "prepare" ? result : { ok: true },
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
