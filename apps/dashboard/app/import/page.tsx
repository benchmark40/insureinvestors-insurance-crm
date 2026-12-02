import { ListPage } from "@/components/list-page";
import { ImportWizard } from "@/components/import/import-wizard";
import { importTeam } from "@/lib/actions/import";
import { requireAuth } from "@/lib/require-auth";

export const dynamic = "force-dynamic";
// Each import chunk is a server action on this page; give it room on Vercel.
export const maxDuration = 60;

export default async function ImportPage() {
  const ctx = await requireAuth();
  if (!ctx.isAdmin) {
    return (
      <ListPage title="Import" description="Only admins can import customers and policies.">
        <div className="text-muted-foreground px-6 py-10 text-sm">Ask an admin to run the import.</div>
      </ListPage>
    );
  }
  const team = await importTeam();
  return (
    <ListPage
      title="Import customers & policies"
      shellTitle="Import"
      description="Bring your book over from AMS360 (or any agency system) using an Excel or CSV export."
    >
      <ImportWizard team={team} />
    </ListPage>
  );
}
