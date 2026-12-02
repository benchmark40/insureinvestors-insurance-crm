import { Users } from "lucide-react";

import { ListPage } from "@/components/list-page";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { AssignAgentSelect } from "@/components/team/assign-agent-select";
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
          ? `Every account on your broker.${unassigned ? ` ${unassigned.toLocaleString()} unassigned.` : ""} Assign each one to an agent so it shows up in their dashboard.`
          : "The accounts assigned to you. Submissions, policies, and claims aggregated."
      }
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
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Location</TableHead>
              <TableHead>Agent</TableHead>
              <TableHead className="text-right">Submissions</TableHead>
              <TableHead className="text-right">Policies</TableHead>
              <TableHead className="text-right">Claims</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {customers.map((c) => (
              <TableRow key={c.uuid}>
                <TableCell className="font-medium">{c.name}</TableCell>
                <TableCell className="text-muted-foreground text-sm">
                  {c.email || "—"}
                </TableCell>
                <TableCell className="text-muted-foreground text-sm">
                  {[c.city, c.state].filter(Boolean).join(", ") || "—"}
                </TableCell>
                <TableCell className="text-sm">
                  {canAssign ? (
                    <AssignAgentSelect
                      customerUuid={c.uuid}
                      customerName={c.name}
                      value={c.agentId}
                      agents={agents}
                    />
                  ) : (
                    c.agentName ?? "—"
                  )}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {c.submissionCount}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {c.policyCount}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {c.claimCount}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </ListPage>
  );
}
