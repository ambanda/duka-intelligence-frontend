import { PageHeader } from "@duka/ui";
import { SharedInbox } from "@/components/shared-inbox";
import { requireWorkspace } from "@/lib/auth/workspace";
import { canManageChannels } from "@/lib/channels/permissions";
import { validInboxId } from "@/lib/inbox/contracts";

export const metadata = { title: "Inbox" };
export default async function InboxPage({ params, searchParams }: {
  params: Promise<{ workspaceSlug: string }>;
  searchParams: Promise<{ thread?: string | string[];settings?:string }>;
}) {
  const { workspaceSlug } = await params;
  const { session, membership } = await requireWorkspace(workspaceSlug);
  const query=await searchParams;
  const thread = query.thread;
  return <>
    <PageHeader title="Inbox" />
    <SharedInbox workspaceSlug={workspaceSlug} csrfToken={session.csrfToken}
      initialSettings={query.settings==="1"}
      principalId={session.principal.principalId} canManage={canManageChannels(membership.roles)}
      initialThread={typeof thread === "string" && validInboxId(thread) ? thread : undefined} />
  </>;
}
