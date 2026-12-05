import { NextRequest, NextResponse } from "next/server";
import { requireBffContext } from "@/lib/bff/context";
export const dynamic = "force-dynamic";
export async function GET(request: NextRequest) {
  const base = process.env.WORKSPACE_APP_URL || new URL(request.url).origin;
  let fallback = "/sign-in";
  try {
    const { client, session } = await requireBffContext(request);
    const membership = session.memberships[0];
    if (membership) fallback = `/w/${encodeURIComponent(membership.workspaceSlug)}/inbox`;
    const state = request.nextUrl.searchParams.get("state"), code = request.nextUrl.searchParams.get("code");
    const providerError=request.nextUrl.searchParams.get("error");
    const denied=providerError==="access_denied";
    if (!state || !/^[A-Za-z0-9_-]{64}$/.test(state) || (!providerError&&(!code||code.length>16384))) throw new Error("Authorization incomplete");
    // The backend consumes bound, one-time PKCE state and rechecks administrator access.
    const result = await client.completeEmailOnboarding(providerError?{state,error:denied?"access_denied":"provider_failed"}:{state,code:code!});
    const target = session.memberships.find(item => item.workspaceId === result.workspace_id);
    if (!target) throw new Error("Workspace unavailable");
    const destination=result.session_id?`/channels/email/connect?session=${encodeURIComponent(result.session_id)}`:"/inbox";
    const response = NextResponse.redirect(new URL(`/w/${encodeURIComponent(target.workspaceSlug)}${destination}`, base));
    response.headers.set("Cache-Control", "no-store"); response.headers.set("Referrer-Policy", "no-referrer");
    return response;
  } catch {
    const response = NextResponse.redirect(new URL(`${fallback}?error=email_authorization_failed`, base));
    response.headers.set("Cache-Control", "no-store"); response.headers.set("Referrer-Policy", "no-referrer");
    return response;
  }
}
