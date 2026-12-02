"use client";

import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";
import { isFilled, type FieldDef, type Option } from "@/lib/forms/acord-spec";

/** Raw value as committed by a control, before conversion for the action. */
export type RawValue = string | boolean | string[];

const BASE =
  "w-full min-w-0 rounded-[8px] border bg-transparent px-2.5 text-sm outline-none transition-colors placeholder:text-muted-foreground/70 focus-visible:border-[#19C19E] focus-visible:ring-3 focus-visible:ring-[#19C19E]/20 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-input/30";
const MISSING_REQ = "border-amber-400 bg-amber-50/60 dark:bg-amber-500/10";
const NORMAL = "border-input";

function toInputString(f: FieldDef, v: unknown): string {
  if (v === null || v === undefined) return "";
  if (f.kind === "date") {
    const d = v instanceof Date ? v : new Date(String(v));
    return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
  }
  if (f.kind === "money") {
    const n = Number(v);
    if (!Number.isFinite(n) || n === 0) return "";
    return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
  }
  if (f.kind === "limit" || f.kind === "percent" || f.kind === "int") {
    const n = Number(v);
    return Number.isFinite(n) ? String(n) : "";
  }
  return String(v);
}

function withCurrent(options: Option[], current: string): Option[] {
  if (!current || options.some((o) => o.value === current)) return options;
  return [{ value: current, label: current }, ...options];
}

export function FieldControl({
  id,
  field: f,
  value,
  onCommit,
  disabled,
}: {
  id: string;
  field: FieldDef;
  value: unknown;
  onCommit: (raw: RawValue) => void;
  disabled?: boolean;
}) {
  const missingRequired =
    !!f.required && !f.uncounted && !isFilled(f.kind, value);
  const tone = missingRequired ? MISSING_REQ : NORMAL;

  if (f.kind === "bool") {
    const on = value === true;
    return (
      <div
        role="radiogroup"
        aria-labelledby={`${id}-label`}
        className="inline-flex h-8 overflow-hidden rounded-[8px] border border-input text-sm"
      >
        {[
          { label: "No", v: false },
          { label: "Yes", v: true },
        ].map((o) => (
          <button
            key={o.label}
            type="button"
            role="radio"
            aria-checked={on === o.v}
            disabled={disabled}
            onClick={() => on !== o.v && onCommit(o.v)}
            className={cn(
              "px-3.5 transition-colors",
              on === o.v
                ? "bg-[#07092D] text-white dark:bg-[#19C19E] dark:text-[#07092D]"
                : "text-muted-foreground hover:bg-accent",
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
    );
  }

  if (f.kind === "lob") {
    const selected = Array.isArray(value) ? (value as string[]) : [];
    return (
      <div
        className={cn(
          "flex flex-wrap gap-1.5 rounded-[8px]",
          missingRequired && "p-1.5 ring-1 ring-amber-400",
        )}
      >
        {(f.options ?? []).map((o) => {
          const active = selected.includes(o.value);
          return (
            <button
              key={o.value}
              type="button"
              disabled={disabled}
              aria-pressed={active}
              title={o.label}
              onClick={() =>
                onCommit(
                  active
                    ? selected.filter((x) => x !== o.value)
                    : [...selected, o.value],
                )
              }
              className={cn(
                "h-7 rounded-[8px] border px-2.5 text-xs font-medium transition-colors",
                active
                  ? "border-[#07092D] bg-[#07092D] text-white dark:border-[#19C19E] dark:bg-[#19C19E] dark:text-[#07092D]"
                  : "border-input text-muted-foreground hover:bg-accent",
              )}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    );
  }

  if (f.kind === "select" || f.kind === "limit") {
    const current = toInputString(f, value);
    const options = withCurrent(f.options ?? [], current);
    return (
      <select
        id={id}
        disabled={disabled}
        value={current}
        aria-invalid={missingRequired || undefined}
        onChange={(e) => onCommit(e.target.value)}
        className={cn(BASE, tone, "h-8 pr-7", !current && "text-muted-foreground")}
      >
        <option value="" disabled={f.kind === "limit"}>
          Select…
        </option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    );
  }

  return (
    <TextLikeControl
      id={id}
      field={f}
      initial={toInputString(f, value)}
      onCommit={onCommit}
      disabled={disabled}
      className={tone}
      missingRequired={missingRequired}
    />
  );
}

function TextLikeControl({
  id,
  field: f,
  initial,
  onCommit,
  disabled,
  className,
  missingRequired,
}: {
  id: string;
  field: FieldDef;
  initial: string;
  onCommit: (raw: RawValue) => void;
  disabled?: boolean;
  className: string;
  missingRequired: boolean;
}) {
  const [draft, setDraft] = useState(initial);
  const focused = useRef(false);

  // Follow server-side changes unless the user is mid-edit.
  useEffect(() => {
    if (!focused.current) setDraft(initial);
  }, [initial]);

  function commit() {
    focused.current = false;
    if (draft.trim() === initial.trim()) {
      if (draft !== initial) setDraft(initial);
      return;
    }
    onCommit(draft.trim());
  }

  const common = {
    id,
    disabled,
    value: draft,
    placeholder: f.placeholder,
    "aria-invalid": missingRequired || undefined,
    onFocus: () => {
      focused.current = true;
    },
    onBlur: commit,
    onChange: (
      e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
    ) => setDraft(e.target.value),
  };

  if (f.kind === "textarea") {
    return (
      <textarea
        {...common}
        rows={4}
        className={cn(BASE, className, "min-h-24 py-2 leading-relaxed")}
      />
    );
  }

  const isNumeric =
    f.kind === "int" || f.kind === "money" || f.kind === "percent";
  const input = (
    <input
      {...common}
      type={f.kind === "date" ? "date" : f.kind === "email" ? "email" : "text"}
      inputMode={isNumeric ? "decimal" : undefined}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") {
          setDraft(initial);
          focused.current = false;
          requestAnimationFrame(() => (e.target as HTMLInputElement).blur());
        }
      }}
      className={cn(
        BASE,
        className,
        "h-8",
        f.kind === "money" && "pl-6",
        f.kind === "percent" && "pr-7",
      )}
    />
  );

  if (f.kind === "money" || f.kind === "percent") {
    return (
      <div className="relative">
        {input}
        <span
          aria-hidden
          className={cn(
            "text-muted-foreground pointer-events-none absolute top-1/2 -translate-y-1/2 text-sm",
            f.kind === "money" ? "left-2.5" : "right-2.5",
          )}
        >
          {f.kind === "money" ? "$" : "%"}
        </span>
      </div>
    );
  }
  return input;
}
