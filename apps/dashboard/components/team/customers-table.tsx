"use client";

import { useMemo, useState } from "react";

import { AssignAgentSelect } from "@/components/team/assign-agent-select";
import {
  BulkAssignBar,
  HeaderCheckbox,
  matchesRep,
  PAGE_SIZE,
  Pager,
  plural,
  RepFilter,
  SearchBox,
  useSelection,
  type Rep,
} from "@/components/team/bulk-assign";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { bulkAssignCustomers, type CustomerRepRole } from "@/lib/actions/assignments";

export type CustomerRow = {
  uuid: string;
  name: string;
  email: string;
  city: string;
  state: string;
  agentId: string | null;
  agentName: string | null;
  csrId: string | null;
  csrName: string | null;
  submissionCount: number;
  policyCount: number;
  claimCount: number;
};

const ROLES: { value: CustomerRepRole; label: string }[] = [
  { value: "producer", label: "Producer" },
  { value: "csr", label: "CSR" },
];

export function CustomersTable({
  customers,
  reps,
  canAssign,
}: {
  customers: CustomerRow[];
  reps: Rep[];
  canAssign: boolean;
}) {
  const [q, setQ] = useState("");
  const [producer, setProducer] = useState("");
  const [csr, setCsr] = useState("");
  const [page, setPage] = useState(0);
  const [includePolicies, setIncludePolicies] = useState(true);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return customers.filter(
      (c) =>
        matchesRep(producer, c.agentId) &&
        matchesRep(csr, c.csrId) &&
        (!needle ||
          c.name.toLowerCase().includes(needle) ||
          c.email.toLowerCase().includes(needle) ||
          c.city.toLowerCase().includes(needle)),
    );
  }, [customers, q, producer, csr]);
  const ids = useMemo(() => filtered.map((c) => c.uuid), [filtered]);
  const sel = useSelection(ids);
  const lastPage = Math.max(0, Math.ceil(filtered.length / PAGE_SIZE) - 1);
  const current = Math.min(page, lastPage);
  const rows = filtered.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);
  const resetPage = <T,>(fn: (v: T) => void) => (v: T) => {
    fn(v);
    setPage(0);
  };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
        <SearchBox value={q} onChange={resetPage(setQ)} placeholder="Search name, email, city" />
        {reps.length > 0 && (
          <>
            <RepFilter value={producer} onChange={resetPage(setProducer)} reps={reps} label="Producer" />
            <RepFilter value={csr} onChange={resetPage(setCsr)} reps={reps} label="CSR" />
          </>
        )}
        {canAssign && filtered.length > 0 && sel.headerState !== "all" && (
          <button
            type="button"
            className="text-primary text-sm underline-offset-4 hover:underline"
            onClick={sel.toggleAllVisible}
          >
            Select all {plural(filtered.length, "match")}
          </button>
        )}
      </div>

      {canAssign && (
        <BulkAssignBar
          count={sel.count}
          noun="customer"
          roles={ROLES}
          reps={reps}
          extra={(role) => (
            <label className="flex items-center gap-1.5">
              <Checkbox checked={includePolicies} onCheckedChange={(v) => setIncludePolicies(v === true)} />
              and their policies{role === "csr" ? " (CSR)" : ""}
            </label>
          )}
          onClear={sel.clear}
          onApply={async (role, userId) => {
            const res = await bulkAssignCustomers({
              customerUuids: [...sel.selected],
              role,
              userId,
              includePolicies,
            });
            return `Updated ${plural(res.customers, "customer")}${includePolicies ? ` and ${plural(res.policies, "policy")}` : ""}.`;
          }}
        />
      )}

      <Table>
        <TableHeader>
          <TableRow>
            {canAssign && (
              <TableHead className="w-8">
                <HeaderCheckbox state={sel.headerState} onToggle={sel.toggleAllVisible} label="Select all matching customers" />
              </TableHead>
            )}
            <TableHead>Name</TableHead>
            <TableHead>Email</TableHead>
            <TableHead>Location</TableHead>
            <TableHead>Producer</TableHead>
            <TableHead>CSR</TableHead>
            <TableHead className="text-right">Submissions</TableHead>
            <TableHead className="text-right">Policies</TableHead>
            <TableHead className="text-right">Claims</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={canAssign ? 9 : 8} className="text-muted-foreground py-8 text-center text-sm">
                No customers match these filters.
              </TableCell>
            </TableRow>
          )}
          {rows.map((c) => (
            <TableRow key={c.uuid} data-state={sel.has(c.uuid) ? "selected" : undefined}>
              {canAssign && (
                <TableCell>
                  <Checkbox
                    aria-label={`Select ${c.name}`}
                    checked={sel.has(c.uuid)}
                    onCheckedChange={(v) => sel.toggle(c.uuid, v === true)}
                  />
                </TableCell>
              )}
              <TableCell className="font-medium">{c.name}</TableCell>
              <TableCell className="text-muted-foreground text-sm">{c.email || "—"}</TableCell>
              <TableCell className="text-muted-foreground text-sm">
                {[c.city, c.state].filter(Boolean).join(", ") || "—"}
              </TableCell>
              <TableCell className="text-sm">
                {canAssign ? (
                  <AssignAgentSelect customerUuid={c.uuid} customerName={c.name} value={c.agentId} agents={reps} />
                ) : (
                  (c.agentName ?? "—")
                )}
              </TableCell>
              <TableCell className="text-sm">{c.csrName ?? <span className="text-muted-foreground">—</span>}</TableCell>
              <TableCell className="text-right tabular-nums">{c.submissionCount}</TableCell>
              <TableCell className="text-right tabular-nums">{c.policyCount}</TableCell>
              <TableCell className="text-right tabular-nums">{c.claimCount}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Pager page={current} total={filtered.length} onPage={setPage} />
    </div>
  );
}
