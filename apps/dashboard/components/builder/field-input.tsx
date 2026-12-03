"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Loader2, X } from "lucide-react";

import { searchClassCodes } from "@/lib/actions/reference";
import { cn } from "@/lib/utils";
import {
  ENTITY_LABELS,
  sumSplit,
  type Address,
  type AnswerValue,
  type BuilderField,
} from "@/lib/builder/logic";

const BASE =
  "w-full min-w-0 rounded-[8px] border bg-transparent px-3 text-sm outline-none transition-colors placeholder:text-muted-foreground/70 focus-visible:border-[#19C19E] focus-visible:ring-3 focus-visible:ring-[#19C19E]/20 disabled:opacity-60 dark:bg-input/30";
const MISSING = "border-amber-400 bg-amber-50/60 dark:bg-amber-500/10";

type Props = {
  id: string;
  field: BuilderField;
  value: AnswerValue | undefined;
  missing: boolean;
  onCommit: (v: AnswerValue) => void;
  /** For percentSplit: the items the split is across. */
  splitItems?: string[];
};

/** Text-like input that saves on blur/Enter, not on every keystroke. */
function Committed({
  id,
  value,
  onCommit,
  className,
  multiline,
  ...rest
}: {
  id: string;
  value: string;
  onCommit: (v: string) => void;
  className?: string;
  multiline?: boolean;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const commit = () => v !== value && onCommit(v);
  if (multiline) {
    return (
      <textarea
        id={id}
        value={v}
        rows={3}
        onChange={(e) => setV(e.target.value)}
        onBlur={commit}
        className={cn(BASE, "min-h-20 py-2", className)}
      />
    );
  }
  return (
    <input
      id={id}
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
      className={cn(BASE, "h-9", className)}
      {...rest}
    />
  );
}

function Chips({
  options,
  selected,
  onChange,
  missing,
}: {
  options: string[];
  selected: string[];
  onChange: (next: string[]) => void;
  missing: boolean;
}) {
  return (
    <div className={cn("flex flex-wrap gap-1.5 rounded-[8px]", missing && "p-1.5 ring-1 ring-amber-400")}>
      {options.map((o) => {
        const on = selected.includes(o);
        return (
          <button
            key={o}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? selected.filter((x) => x !== o) : [...selected, o])}
            className={cn(
              "inline-flex min-h-8 items-center gap-1 rounded-[8px] border px-2.5 py-1 text-left text-xs font-medium transition-colors",
              on
                ? "border-[#07092D] bg-[#07092D] text-white dark:border-[#19C19E] dark:bg-[#19C19E] dark:text-[#07092D]"
                : "border-input text-muted-foreground hover:bg-accent",
            )}
          >
            {on && <Check className="size-3" />}
            {o}
          </button>
        );
      })}
    </div>
  );
}

export function FieldInput({ id, field: f, value, missing, onCommit, splitItems }: Props) {
  const tone = missing ? MISSING : "border-input";
  const str = typeof value === "string" ? value : "";

  switch (f.type) {
    case "yesno":
      return (
        <div
          role="radiogroup"
          aria-labelledby={`${id}-label`}
          className={cn("inline-flex h-9 overflow-hidden rounded-[8px] border text-sm", missing ? "border-amber-400" : "border-input")}
        >
          {(["yes", "no"] as const).map((o) => (
            <button
              key={o}
              type="button"
              role="radio"
              aria-checked={str === o}
              onClick={() => str !== o && onCommit(o)}
              className={cn(
                "px-4 capitalize transition-colors",
                str === o
                  ? "bg-[#07092D] text-white dark:bg-[#19C19E] dark:text-[#07092D]"
                  : "text-muted-foreground hover:bg-accent",
              )}
            >
              {o}
            </button>
          ))}
        </div>
      );

    case "select": {
      const opts = f.options ?? [];
      const label = (o: string) => (f.key === "entityType" && ENTITY_LABELS[o] ? `${ENTITY_LABELS[o]}${ENTITY_LABELS[o] !== o ? ` (${o})` : ""}` : o);
      if (opts.length === 0 || f.openOptions) {
        return (
          <>
            <Committed id={id} value={str} onCommit={onCommit} className={tone} list={`${id}-list`} placeholder="Type or pick" />
            <datalist id={`${id}-list`}>
              {opts.map((o) => (
                <option key={o} value={o} />
              ))}
            </datalist>
          </>
        );
      }
      return (
        <select
          id={id}
          value={str}
          onChange={(e) => onCommit(e.target.value)}
          className={cn(BASE, "h-9 pr-8", tone)}
        >
          <option value="">Select…</option>
          {str && !opts.includes(str) && <option value={str}>{str}</option>}
          {opts.map((o) => (
            <option key={o} value={o}>
              {label(o)}
            </option>
          ))}
        </select>
      );
    }

    case "multiselect": {
      const sel = Array.isArray(value) ? (value as string[]) : [];
      return <Chips options={f.options ?? []} selected={sel} onChange={onCommit} missing={missing} />;
    }

    case "classCode": {
      const sel = Array.isArray(value) ? (value as string[]) : str ? [str] : [];
      return (
        <ClassCodePicker
          id={id}
          system={classSystem(f)}
          options={f.options ?? []}
          selected={sel}
          onChange={onCommit}
          missing={missing}
        />
      );
    }

    case "address": {
      const a = (value && typeof value === "object" && !Array.isArray(value) ? value : {}) as Address;
      const set = (k: keyof Address, v: string) => onCommit({ ...a, [k]: v });
      const miss = (k: keyof Address) => (missing && !a[k]?.trim() ? MISSING : "border-input");
      return (
        <div className="grid gap-2 sm:grid-cols-6">
          <Committed id={id} value={a.line1 ?? ""} onCommit={(v) => set("line1", v)} placeholder="Street address" className={cn("sm:col-span-4", miss("line1"))} />
          <Committed id={`${id}-2`} value={a.line2 ?? ""} onCommit={(v) => set("line2", v)} placeholder="Unit / suite" className="border-input sm:col-span-2" />
          <Committed id={`${id}-city`} value={a.city ?? ""} onCommit={(v) => set("city", v)} placeholder="City" className={cn("sm:col-span-3", miss("city"))} />
          <Committed id={`${id}-state`} value={a.state ?? ""} onCommit={(v) => set("state", v.toUpperCase().slice(0, 2))} placeholder="State" maxLength={2} className={cn("sm:col-span-1", miss("state"))} />
          <Committed id={`${id}-zip`} value={a.zip ?? ""} onCommit={(v) => set("zip", v)} placeholder="ZIP" inputMode="numeric" className={cn("sm:col-span-2", miss("zip"))} />
        </div>
      );
    }

    case "percentSplit": {
      const split = (value && typeof value === "object" && !Array.isArray(value) ? value : {}) as Record<string, string>;
      const items = splitItems ?? [];
      const total = sumSplit(Object.fromEntries(Object.entries(split).filter(([k]) => items.includes(k))));
      if (items.length === 0) {
        return <p className="text-muted-foreground text-sm">Select the subcontracted trades above first.</p>;
      }
      return (
        <div className="space-y-2">
          <div className="grid gap-2 sm:grid-cols-2">
            {items.map((it) => (
              <label key={it} className="flex items-center gap-2 text-sm">
                <span className="min-w-0 flex-1 truncate">{it}</span>
                <span className="relative w-24">
                  <Committed
                    id={`${id}-${it}`}
                    value={split[it] ?? ""}
                    onCommit={(v) => onCommit({ ...split, [it]: v.replace(/[^\d.]/g, "") })}
                    inputMode="decimal"
                    className="border-input pr-6 text-right"
                  />
                  <span className="text-muted-foreground pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs">%</span>
                </span>
              </label>
            ))}
          </div>
          <p className={cn("text-xs font-medium", Math.round(total) === 100 ? "text-[#0C7460]" : "text-amber-700")}>
            Total {total}% {Math.round(total) === 100 ? "✓" : "· must equal 100%"}
          </p>
        </div>
      );
    }

    case "currency":
      return (
        <div className="relative max-w-xs">
          <span className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm">$</span>
          <Committed
            id={id}
            value={str ? Number(str).toLocaleString("en-US") : ""}
            onCommit={(v) => onCommit(v.replace(/[^\d.]/g, ""))}
            inputMode="decimal"
            className={cn("pl-6", tone)}
          />
        </div>
      );

    case "number":
    case "percent":
      return (
        <div className="relative max-w-[12rem]">
          <Committed
            id={id}
            value={str}
            onCommit={(v) => onCommit(v.replace(/[^\d.]/g, ""))}
            inputMode="decimal"
            className={cn(f.type === "percent" && "pr-7", tone)}
          />
          {f.type === "percent" && (
            <span className="text-muted-foreground pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm">%</span>
          )}
        </div>
      );

    case "date":
      return (
        <input
          id={id}
          type="date"
          value={str.slice(0, 10)}
          onChange={(e) => onCommit(e.target.value)}
          className={cn(BASE, "h-9 max-w-[12rem]", tone)}
        />
      );

    case "textarea":
      return <Committed id={id} value={str} onCommit={onCommit} multiline className={tone} />;

    case "file":
      return (
        <p className="text-muted-foreground rounded-[8px] border border-dashed px-3 py-2.5 text-sm">
          Upload files on the submission&apos;s <b>Documents</b> tab.
        </p>
      );

    default:
      return <Committed id={id} value={str} onCommit={onCommit} className={tone} />;
  }
}

/**
 * Which code list a class-code field searches: NAICS fields by key, otherwise
 * by the width of the sampled codes (5 digits = ISO GL, 4 = ISO CP/CSP).
 */
function classSystem(f: BuilderField): string {
  if (/naics/i.test(f.key)) return "naics";
  if (/sic/i.test(f.key)) return "sic";
  if (/ncci|workers?comp|\bwc/i.test(f.key)) return "ncci";
  const width = (f.options ?? []).map((o) => /^(\d+)/.exec(o)?.[1]?.length ?? 0).find((n) => n > 0);
  if (width === 6) return "naics";
  if (width === 4) return "iso_cp";
  return "iso_gl";
}

const SYSTEM_LABEL: Record<string, string> = {
  iso_gl: "ISO GL",
  iso_cp: "ISO property",
  naics: "NAICS",
  sic: "SIC",
  ncci: "NCCI",
};

/**
 * Searchable class-code picker. Suggestions come from the class-code
 * reference table (falling back to the product's sampled codes); any code can
 * still be typed and added with Enter.
 */
function ClassCodePicker({
  id,
  system,
  options,
  selected,
  onChange,
  missing,
}: {
  id: string;
  system: string;
  options: string[];
  selected: string[];
  onChange: (next: string[]) => void;
  missing: boolean;
}) {
  const [q, setQ] = useState("");
  const [remote, setRemote] = useState<{ value: string; premiumBasis: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const timer = useRef<number | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    if (timer.current) window.clearTimeout(timer.current);
    const term = q.trim();
    if (term.length < 2) {
      setRemote([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const mine = ++seq.current;
    timer.current = window.setTimeout(async () => {
      try {
        const rows = await searchClassCodes(term, system);
        if (mine === seq.current) setRemote(rows);
      } catch {
        if (mine === seq.current) setRemote([]);
      } finally {
        if (mine === seq.current) setLoading(false);
      }
    }, 200);
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [q, system]);

  const term = q.trim().toLowerCase();
  const local = (term ? options.filter((o) => o.toLowerCase().includes(term)) : options).filter((o) => !selected.includes(o));
  const basis = new Map(remote.map((r) => [r.value, r.premiumBasis]));
  const matches = [...new Set([...(term.length >= 2 ? remote.map((r) => r.value) : []), ...local])]
    .filter((o) => !selected.includes(o))
    .slice(0, 10);
  const add = (v: string) => {
    const t = v.trim();
    if (t && !selected.includes(t)) onChange([...selected, t]);
    setQ("");
  };
  return (
    <div className="space-y-2">
      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selected.map((s) => (
            <span key={s} className="inline-flex items-center gap-1 rounded-[8px] bg-[#07092D] px-2.5 py-1 text-xs font-medium text-white dark:bg-[#19C19E] dark:text-[#07092D]">
              {s}
              <button type="button" aria-label={`Remove ${s}`} onClick={() => onChange(selected.filter((x) => x !== s))}>
                <X className="size-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="relative">
        <input
          id={id}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add(matches[0] ?? q);
            }
          }}
          placeholder={`Search ${SYSTEM_LABEL[system] ?? ""} class codes by code or description`}
          className={cn(BASE, "h-9 pr-8", missing && selected.length === 0 ? MISSING : "border-input")}
        />
        {loading && <Loader2 className="text-muted-foreground absolute top-1/2 right-2.5 size-4 -translate-y-1/2 animate-spin" />}
      </div>
      {matches.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {matches.map((o) => (
            <button
              key={o}
              type="button"
              onClick={() => add(o)}
              title={basis.get(o) ? `Premium basis: ${basis.get(o)}` : undefined}
              className="border-input text-muted-foreground hover:bg-accent rounded-[8px] border px-2.5 py-1 text-left text-xs"
            >
              + {o}
            </button>
          ))}
        </div>
      ) : (
        term.length >= 2 &&
        !loading && (
          <p className="text-muted-foreground text-xs">
            No {SYSTEM_LABEL[system] ?? ""} codes match. Press Enter to add &ldquo;{q.trim()}&rdquo; as typed.
          </p>
        )
      )}
    </div>
  );
}
