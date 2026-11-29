import { PageHeader } from "@duka/ui";
import { SharedInbox } from "@/components/shared-inbox";
import { requireWorkspace } from "@/lib/auth/workspace";
import { canManageChannels } from "@/lib/channels/permissions";
import { validInboxId } from "@/lib/inbox/contracts";

export const metadata = { title: "Inbox" };
export default async function InboxPage({ params, searchParams }: {
  params: Promise<{ workspaceSlug: string }>;
  searchParams: Promise<{ thread?: string | string[] }>;
}) {
  const { workspaceSlug } = await params;
  const { session, membership } = await requireWorkspace(workspaceSlug);
  const thread = (await searchParams).thread;
  return <>
    <PageHeader title="Inbox" />
    <SharedInbox workspaceSlug={workspaceSlug} csrfToken={session.csrfToken}
      principalId={session.principal.principalId} canManage={canManageChannels(membership.roles)}
      initialThread={typeof thread === "string" && validInboxId(thread) ? thread : undefined} />
  </>;
}
