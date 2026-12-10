import { PageHeader } from "@duka/ui";
import { Plus,MailPlus } from "lucide-react";
import Link from "next/link";

import { ChannelsPanel } from "@/components/channels-panel";
import { EmailChannelsPanel } from "@/components/email-channels-panel";
import { requireWorkspace } from "@/lib/auth/workspace";
import { canManageChannels } from "@/lib/channels/permissions";

export const metadata = { title: "Channels" };

export default async function ChannelsPage({ params }: { params: Promise<{ workspaceSlug: string }> }) {
  const { workspaceSlug } = await params;
  const { membership, session } = await requireWorkspace(workspaceSlug);

  return (
    <>
      <PageHeader
        actions={canManageChannels(membership.roles)?<><Link className="duka-button duka-button--secondary" href={`/w/${workspaceSlug}/channels/email/connect`}><MailPlus size={17}/>Connect email</Link><Link className="duka-button duka-button--primary" href={`/w/${workspaceSlug}/channels/whatsapp/connect`}><Plus size={17} />Connect WhatsApp</Link></>:undefined}
        description="Connect and monitor the messaging accounts through which users reach this workspace."
        eyebrow="Access channels"
        title="Channels"
      />
      <section className="operational-section" aria-label="WhatsApp channels">
        <h2>WhatsApp accounts</h2>
        <ChannelsPanel canManage={canManageChannels(membership.roles)} csrfToken={session.csrfToken} workspaceSlug={workspaceSlug} />
      </section>
      <EmailChannelsPanel canManage={canManageChannels(membership.roles)} workspaceSlug={workspaceSlug}/>
    </>
  );
}
