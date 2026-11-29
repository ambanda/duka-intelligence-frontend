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
    if (!state || !/^[A-Za-z0-9_-]{64}$/.test(state) || !code || code.length > 16384 || request.nextUrl.searchParams.has("error")) throw new Error("Authorization incomplete");
    // The backend consumes bound, one-time PKCE state and rechecks administrator access.
    const result = await client.completeEmailOnboarding({ state, code });
    const target = session.memberships.find(item => item.workspaceId === result.workspace_id);
    if (!target) throw new Error("Workspace unavailable");
    const response = NextResponse.redirect(new URL(`/w/${encodeURIComponent(target.workspaceSlug)}/inbox`, base));
    response.headers.set("Cache-Control", "no-store"); response.headers.set("Referrer-Policy", "no-referrer");
    return response;
  } catch {
    const response = NextResponse.redirect(new URL(`${fallback}?error=email_authorization_failed`, base));
    response.headers.set("Cache-Control", "no-store"); response.headers.set("Referrer-Policy", "no-referrer");
    return response;
  }
}
