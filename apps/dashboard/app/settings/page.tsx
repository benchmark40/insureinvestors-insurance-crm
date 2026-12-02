import { ListPage } from "@/components/list-page";
import { CopyButton } from "@/components/team/copy-button";
import { TeamManager } from "@/components/team/team-manager";
import { getTeam } from "@/lib/actions/team";
import { requireAuth } from "@/lib/require-auth";
import { agentQuoteLink } from "@/lib/team/links";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const ctx = await requireAuth();

  if (!ctx.isAdmin) {
    const link = agentQuoteLink(ctx.user.id);
    return (
      <ListPage
        title="Your quote link"
        shellTitle="Settings"
        description="Clients who start a quote from this link are added to your accounts automatically."
      >
        <div className="flex flex-col gap-3 px-6 py-6 sm:flex-row sm:items-center">
          <code className="bg-muted min-w-0 flex-1 truncate rounded-md px-3 py-2 text-sm">{link}</code>
          <CopyButton value={link} />
        </div>
      </ListPage>
    );
  }

  const { members, invites } = await getTeam();
  return (
    <ListPage
      title="Team"
      shellTitle="Settings"
      description="Invite agents, set roles, and share each agent's quote link."
    >
      <TeamManager members={members} invites={invites} />
    </ListPage>
  );
}
