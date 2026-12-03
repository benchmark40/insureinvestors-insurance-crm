import { ShieldCheck } from "lucide-react";

import { ListPage } from "@/components/list-page";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { PoliciesTable } from "@/components/team/policies-table";
import { listAssignableAgents } from "@/lib/actions/team";
import { listPolicies } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function PoliciesPage() {
  const policies = await listPolicies();
  const canAssign = policies[0]?.canAssign ?? false;
  const reps = canAssign ? await listAssignableAgents() : [];
  return (
    <ListPage
      title="Policies"
      description={
        canAssign
          ? "Every bound policy with its current in-force transaction. Tick rows (or filter, then \"Select all\") to assign a producer, CSR or account exec in bulk."
          : "Every bound policy with its current in-force transaction."
      }
    >
      {policies.length === 0 ? (
        <div className="px-6 py-10">
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <ShieldCheck />
              </EmptyMedia>
              <EmptyTitle>No policies yet</EmptyTitle>
              <EmptyDescription>
                When you bind a quote on a submission, the resulting policy
                lands here.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        </div>
      ) : (
        <PoliciesTable policies={policies} reps={reps} canAssign={canAssign} />
      )}
    </ListPage>
  );
}
