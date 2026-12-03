"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { transferBook, type CustomerRepRole } from "@/lib/actions/assignments";

export type Rep = { id: string; name: string };

/** Filter value meaning "no rep in this role". */
export const UNASSIGNED = "__none__";

export const selectClass =
  "border-input bg-background h-8 rounded-md border px-2 text-sm shadow-xs focus-visible:ring-ring/50 focus-visible:ring-[3px] focus-visible:outline-none disabled:opacity-50";

export function RepSelect({
  value,
  onChange,
  reps,
  label,
  placeholder,
  allowUnassign = true,
  disabled,
  className = "",
}: {
  value: string;
  onChange: (v: string) => void;
  reps: Rep[];
  label: string;
  placeholder?: string;
  allowUnassign?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <select
      aria-label={label}
      className={`${selectClass} ${className}`}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
    >
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {allowUnassign && <option value={UNASSIGNED}>Unassigned</option>}
      {reps.map((r) => (
        <option key={r.id} value={r.id}>
          {r.name}
        </option>
      ))}
    </select>
  );
}

/** Filter dropdown: all / unassigned / one rep. */
export function RepFilter({
  value,
  onChange,
  reps,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  reps: Rep[];
  label: string;
}) {
  return <RepSelect value={value} onChange={onChange} reps={reps} label={label} placeholder={`${label}: all`} />;
}

export function matchesRep(filter: string, id: string | null | undefined) {
  if (!filter) return true;
  if (filter === UNASSIGNED) return !id;
  return id === filter;
}

export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <Input
      type="search"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      aria-label={placeholder}
      className="h-8 w-full sm:w-64"
    />
  );
}

/** Row selection that survives filtering and paging. */
export function useSelection(visibleIds: string[]) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const visibleSelected = useMemo(() => visibleIds.filter((id) => selected.has(id)).length, [visibleIds, selected]);
  const allVisible = visibleIds.length > 0 && visibleSelected === visibleIds.length;
  return {
    selected,
    count: selected.size,
    has: (id: string) => selected.has(id),
    toggle: (id: string, on: boolean) =>
      setSelected((s) => {
        const n = new Set(s);
        if (on) n.add(id);
        else n.delete(id);
        return n;
      }),
    /** Header checkbox: select every row matching the filters (all pages). */
    headerState: allVisible ? "all" : visibleSelected > 0 ? "some" : "none",
    toggleAllVisible: () =>
      setSelected((s) => {
        const n = new Set(s);
        if (allVisible) visibleIds.forEach((id) => n.delete(id));
        else visibleIds.forEach((id) => n.add(id));
        return n;
      }),
    clear: () => setSelected(new Set()),
  };
}

export function HeaderCheckbox({ state, onToggle, label }: { state: string; onToggle: () => void; label: string }) {
  return (
    <Checkbox
      aria-label={label}
      checked={state === "all"}
      indeterminate={state === "some"}
      onCheckedChange={onToggle}
    />
  );
}

export const PAGE_SIZE = 100;

export function Pager({ page, total, onPage }: { page: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (total <= PAGE_SIZE) {
    return <div className="text-muted-foreground px-4 py-3 text-xs">{total.toLocaleString()} rows</div>;
  }
  const from = page * PAGE_SIZE + 1;
  const to = Math.min(total, (page + 1) * PAGE_SIZE);
  return (
    <div className="text-muted-foreground flex items-center justify-between gap-2 px-4 py-3 text-xs">
      <span>
        {from.toLocaleString()}–{to.toLocaleString()} of {total.toLocaleString()}
      </span>
      <div className="flex gap-2">
        <Button size="sm" variant="outline" disabled={page === 0} onClick={() => onPage(page - 1)}>
          Previous
        </Button>
        <Button size="sm" variant="outline" disabled={page >= pages - 1} onClick={() => onPage(page + 1)}>
          Next
        </Button>
      </div>
    </div>
  );
}

/**
 * Sticky bar shown while rows are selected: pick a role and a rep, apply to
 * every selected row in one go.
 */
export function BulkAssignBar<R extends string>({
  count,
  noun,
  roles,
  reps,
  extra,
  onApply,
  onClear,
}: {
  count: number;
  noun: string;
  roles: { value: R; label: string }[];
  reps: Rep[];
  extra?: (role: R) => React.ReactNode;
  onApply: (role: R, userId: string | null) => Promise<string>;
  onClear: () => void;
}) {
  const router = useRouter();
  const [role, setRole] = useState<R>(roles[0]!.value);
  const [rep, setRep] = useState("");
  const [isPending, startTransition] = useTransition();
  if (count === 0) return null;
  const apply = () => {
    if (!rep) {
      toast.error("Pick who to assign.");
      return;
    }
    startTransition(async () => {
      try {
        const msg = await onApply(role, rep === UNASSIGNED ? null : rep);
        toast.success(msg);
        onClear();
        setRep("");
        router.refresh();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Couldn't assign");
      }
    });
  };
  return (
    <div
      role="region"
      aria-label="Bulk assign"
      className="bg-primary/5 border-primary/20 sticky top-0 z-10 flex flex-wrap items-center gap-2 border-y px-4 py-2 text-sm"
    >
      <span className="font-medium">{plural(count, noun)} selected</span>
      <span className="text-muted-foreground">Set</span>
      <select
        aria-label="Role to assign"
        className={selectClass}
        value={role}
        disabled={isPending}
        onChange={(e) => setRole(e.target.value as R)}
      >
        {roles.map((r) => (
          <option key={r.value} value={r.value}>
            {r.label}
          </option>
        ))}
      </select>
      <span className="text-muted-foreground">to</span>
      <RepSelect value={rep} onChange={setRep} reps={reps} label="Representative" placeholder="Choose a rep…" disabled={isPending} />
      {extra?.(role)}
      <Button size="sm" onClick={apply} disabled={isPending || !rep}>
        {isPending ? "Assigning…" : "Assign"}
      </Button>
      <Button size="sm" variant="ghost" onClick={onClear} disabled={isPending}>
        Clear selection
      </Button>
    </div>
  );
}

const IRREGULAR: Record<string, string> = { policy: "policies", match: "matches", "policy role": "policy roles" };

export function plural(n: number, noun: string) {
  return `${n.toLocaleString()} ${n === 1 ? noun : (IRREGULAR[noun] ?? `${noun}s`)}`;
}

/** Move everything one rep holds (as producer or CSR) to another rep. */
export function TransferBookDialog({ reps }: { reps: Rep[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [role, setRole] = useState<CustomerRepRole>("producer");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [includePolicies, setIncludePolicies] = useState(true);
  const [isPending, startTransition] = useTransition();
  const submit = () => {
    if (!from || !to) {
      toast.error("Pick both people.");
      return;
    }
    startTransition(async () => {
      try {
        const res = await transferBook({
          fromUserId: from,
          toUserId: to === UNASSIGNED ? null : to,
          role,
          includePolicies,
        });
        toast.success(
          `Moved ${plural(res.customers, "customer")}${includePolicies ? ` and ${plural(res.policies, "policy role")}` : ""}.`,
        );
        setOpen(false);
        setFrom("");
        setTo("");
        router.refresh();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Couldn't move the book");
      }
    });
  };
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        Transfer book
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Transfer a book of business</DialogTitle>
            <DialogDescription>
              Move every account one rep handles to someone else, for example when a producer leaves or a CSR changes desks.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 text-sm">
            <label className="grid gap-1">
              <span className="text-muted-foreground text-xs">Role</span>
              <select className={selectClass} value={role} onChange={(e) => setRole(e.target.value as CustomerRepRole)}>
                <option value="producer">Producer</option>
                <option value="csr">CSR</option>
              </select>
            </label>
            <label className="grid gap-1">
              <span className="text-muted-foreground text-xs">From</span>
              <RepSelect value={from} onChange={setFrom} reps={reps} label="From rep" placeholder="Choose…" allowUnassign={false} />
            </label>
            <label className="grid gap-1">
              <span className="text-muted-foreground text-xs">To</span>
              <RepSelect value={to} onChange={setTo} reps={reps.filter((r) => r.id !== from)} label="To rep" placeholder="Choose…" />
            </label>
            <label className="flex items-center gap-2">
              <Checkbox checked={includePolicies} onCheckedChange={(v) => setIncludePolicies(v === true)} />
              Also move their current {role === "producer" ? "producer" : "CSR"} role on policies
            </label>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={isPending}>
              Cancel
            </Button>
            <Button onClick={submit} disabled={isPending || !from || !to}>
              {isPending ? "Moving…" : "Transfer"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
