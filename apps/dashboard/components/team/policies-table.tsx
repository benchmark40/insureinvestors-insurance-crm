"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import {
  BulkAssignBar,
  HeaderCheckbox,
  matchesRep,
  PAGE_SIZE,
  Pager,
  plural,
  RepFilter,
  SearchBox,
  selectClass,
  useSelection,
  type Rep,
} from "@/components/team/bulk-assign";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { bulkAssignPolicies, type PolicyRepRole } from "@/lib/actions/assignments";

export type PolicyRow = {
  uuid: string;
  policyNumber: string;
  customer: string;
  carrier: string;
  inceptionDate: string;
  expirationDate: string;
  premium: number;
  status: string;
  producer: Rep | null;
  csr: Rep | null;
  accountExec: Rep | null;
};

const ROLES: { value: PolicyRepRole; label: string }[] = [
  { value: "producer", label: "Producer" },
  { value: "csr", label: "CSR" },
  { value: "account_exec", label: "Account exec" },
];

const STATUS_VARIANT: Record<string, "default" | "secondary" | "outline" | "destructive"> = {
  pending: "outline",
  in_force: "default",
  voided: "destructive",
  superseded: "outline",
};

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const formatDate = (s: string) =>
  new Date(s).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

/** Expiring within the next N days (renewal pipeline filter). */
function expiresWithin(iso: string, days: number) {
  const t = new Date(iso).getTime() - Date.now();
  return t >= -86_400_000 && t <= days * 86_400_000;
}

function RepCell({ rep }: { rep: Rep | null }) {
  return rep ? <>{rep.name}</> : <span className="text-muted-foreground">—</span>;
}

export function PoliciesTable({
  policies,
  reps,
  canAssign,
}: {
  policies: PolicyRow[];
  reps: Rep[];
  canAssign: boolean;
}) {
  const [q, setQ] = useState("");
  const [producer, setProducer] = useState("");
  const [csr, setCsr] = useState("");
  const [status, setStatus] = useState("");
  const [expiring, setExpiring] = useState("");
  const [page, setPage] = useState(0);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return policies.filter(
      (p) =>
        matchesRep(producer, p.producer?.id) &&
        matchesRep(csr, p.csr?.id) &&
        (!status || p.status === status) &&
        (!expiring || expiresWithin(p.expirationDate, Number(expiring))) &&
        (!needle ||
          p.policyNumber.toLowerCase().includes(needle) ||
          p.customer.toLowerCase().includes(needle) ||
          p.carrier.toLowerCase().includes(needle)),
    );
  }, [policies, q, producer, csr, status, expiring]);
  const ids = useMemo(() => filtered.map((p) => p.uuid), [filtered]);
  const sel = useSelection(ids);
  const lastPage = Math.max(0, Math.ceil(filtered.length / PAGE_SIZE) - 1);
  const current = Math.min(page, lastPage);
  const rows = filtered.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);
  const resetPage = <T,>(fn: (v: T) => void) => (v: T) => {
    fn(v);
    setPage(0);
  };
  const cols = canAssign ? 11 : 10;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
        <SearchBox value={q} onChange={resetPage(setQ)} placeholder="Search policy #, customer, carrier" />
        {reps.length > 0 && (
          <>
            <RepFilter value={producer} onChange={resetPage(setProducer)} reps={reps} label="Producer" />
            <RepFilter value={csr} onChange={resetPage(setCsr)} reps={reps} label="CSR" />
          </>
        )}
        <select aria-label="Status" className={selectClass} value={status} onChange={(e) => resetPage(setStatus)(e.target.value)}>
          <option value="">Status: all</option>
          <option value="in_force">In force</option>
          <option value="pending">Pending</option>
          <option value="voided">Voided</option>
          <option value="superseded">Superseded</option>
        </select>
        <select aria-label="Expiring" className={selectClass} value={expiring} onChange={(e) => resetPage(setExpiring)(e.target.value)}>
          <option value="">Expiring: any time</option>
          <option value="30">Next 30 days</option>
          <option value="60">Next 60 days</option>
          <option value="90">Next 90 days</option>
          <option value="120">Next 120 days</option>
        </select>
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
          noun="policy"
          roles={ROLES}
          reps={reps}
          onClear={sel.clear}
          onApply={async (role, userId) => {
            const res = await bulkAssignPolicies({ policyUuids: [...sel.selected], role, userId });
            return res.policies === 0 ? "Those policies already had that assignment." : `Updated ${plural(res.policies, "policy")}.`;
          }}
        />
      )}

      <Table>
        <TableHeader>
          <TableRow>
            {canAssign && (
              <TableHead className="w-8">
                <HeaderCheckbox state={sel.headerState} onToggle={sel.toggleAllVisible} label="Select all matching policies" />
              </TableHead>
            )}
            <TableHead>Policy #</TableHead>
            <TableHead>Customer</TableHead>
            <TableHead>Carrier</TableHead>
            <TableHead>Effective</TableHead>
            <TableHead>Expires</TableHead>
            <TableHead className="text-right">Premium</TableHead>
            <TableHead>Producer</TableHead>
            <TableHead>CSR</TableHead>
            <TableHead>Account exec</TableHead>
            <TableHead>Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={cols} className="text-muted-foreground py-8 text-center text-sm">
                No policies match these filters.
              </TableCell>
            </TableRow>
          )}
          {rows.map((p) => (
            <TableRow key={p.uuid} data-state={sel.has(p.uuid) ? "selected" : undefined}>
              {canAssign && (
                <TableCell>
                  <Checkbox
                    aria-label={`Select policy ${p.policyNumber || p.uuid.slice(0, 8)}`}
                    checked={sel.has(p.uuid)}
                    onCheckedChange={(v) => sel.toggle(p.uuid, v === true)}
                  />
                </TableCell>
              )}
              <TableCell>
                <Link href={`/policies/${p.uuid}`} className="font-mono text-sm hover:underline">
                  {p.policyNumber || `#${p.uuid.slice(0, 8)}`}
                </Link>
              </TableCell>
              <TableCell className="font-medium">{p.customer}</TableCell>
              <TableCell>{p.carrier}</TableCell>
              <TableCell>{formatDate(p.inceptionDate)}</TableCell>
              <TableCell>{formatDate(p.expirationDate)}</TableCell>
              <TableCell className="text-right tabular-nums">{usd.format(p.premium)}</TableCell>
              <TableCell className="text-sm"><RepCell rep={p.producer} /></TableCell>
              <TableCell className="text-sm"><RepCell rep={p.csr} /></TableCell>
              <TableCell className="text-sm"><RepCell rep={p.accountExec} /></TableCell>
              <TableCell>
                <Badge variant={STATUS_VARIANT[p.status] ?? "outline"}>{p.status.replace("_", " ")}</Badge>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Pager page={current} total={filtered.length} onPage={setPage} />
    </div>
  );
}
