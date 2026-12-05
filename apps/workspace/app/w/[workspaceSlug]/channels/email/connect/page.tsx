import { PageHeader } from "@duka/ui";
import { EmailConnect } from "@/components/email-connect";
import { requireWorkspace } from "@/lib/auth/workspace";
import { canManageChannels } from "@/lib/channels/permissions";
import { validInboxId } from "@/lib/inbox/contracts";
export const metadata={title:"Connect email"};
export default async function ConnectEmailPage({params,searchParams}:{params:Promise<{workspaceSlug:string}>;searchParams:Promise<{session?:string;account?:string}>}){
  const {workspaceSlug}=await params;const query=await searchParams;
  const {membership,session}=await requireWorkspace(workspaceSlug);
  return <><PageHeader title="Connect email" eyebrow="Channels / Email"/><EmailConnect workspaceSlug={workspaceSlug} csrfToken={session.csrfToken} canManage={canManageChannels(membership.roles)} initialSession={query.session&&validInboxId(query.session)?query.session:undefined} accountId={query.account&&validInboxId(query.account)?query.account:undefined}/></>;
}
