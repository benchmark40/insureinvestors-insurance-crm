import { Users } from "lucide-react";

import { ListPage } from "@/components/list-page";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { TransferBookDialog } from "@/components/team/bulk-assign";
import { CustomersTable } from "@/components/team/customers-table";
import { listAssignableAgents } from "@/lib/actions/team";
import { listCustomers } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function CustomersPage() {
  const customers = await listCustomers();
  const canAssign = customers[0]?.canAssign ?? false;
  const agents = canAssign ? await listAssignableAgents() : [];
  const unassigned = customers.filter((c) => !c.agentId).length;
  return (
    <ListPage
      title="Customers"
      description={
        canAssign
          ? `Every account on your broker.${unassigned ? ` ${unassigned.toLocaleString()} without a producer.` : ""} Tick rows (or "Select all") to assign a producer or CSR in bulk; agents see the accounts they're assigned to.`
          : "The accounts assigned to you. Submissions, policies, and claims aggregated."
      }
      action={canAssign && agents.length > 0 ? <TransferBookDialog reps={agents} /> : undefined}
    >
      {customers.length === 0 ? (
        <div className="px-6 py-10">
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Users />
              </EmptyMedia>
              <EmptyTitle>No customers yet</EmptyTitle>
              <EmptyDescription>
                When a customer fills out the onboarding form, they land here. Agents see the accounts an admin assigns to them, plus clients who start from their quote link.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        </div>
      ) : (
        <CustomersTable customers={customers} reps={agents} canAssign={canAssign} />
      )}
    </ListPage>
  );
}
