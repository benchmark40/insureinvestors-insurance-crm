"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  Check,
  ChevronDown,
  Download,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Plus,
} from "lucide-react";
import { toast } from "sonner";

import { Button, buttonVariants } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { createBuilding } from "@/lib/actions/buildings";
import { createSubmissionLocation } from "@/lib/actions/locations";
import {
  addSubmissionAdditionalInterest,
  addSubmissionContact,
  addSubmissionLossHistory,
  addSubmissionOtherInsurance,
} from "@/lib/actions/submission-children";
import {
  FORMS,
  FORM_BY_KEY,
  formCompletion,
  isFilled,
  readValue,
  rowsFor,
  sectionCompletion,
  singletonRecord,
  type Completion,
  type FieldDef,
  type FormKey,
  type Rec,
  type RowCollection,
  type SectionDef,
} from "@/lib/forms/acord-spec";
import type { SubmissionForPdf } from "@/lib/pdf/shared";
import { cn } from "@/lib/utils";

import { FieldControl, type RawValue } from "./field-control";
import { applyLocal, convert, persist, type Target } from "./save";

const MINT = "#19C19E";

const ADD_ROW: Partial<Record<RowCollection, (uuid: string) => Promise<void>>> = {
  contacts: addSubmissionContact,
  otherInsurance: addSubmissionOtherInsurance,
  lossHistory: addSubmissionLossHistory,
  additionalInterests: addSubmissionAdditionalInterest,
};

type Ctx = {
  s: SubmissionForPdf;
  onlyMissing: boolean;
  save: (target: Target, f: FieldDef, raw: RawValue) => void;
  run: (label: string, fn: () => Promise<void>) => void;
  busy: boolean;
};

// =============================================================================
// Root
// =============================================================================

export function FormsTab({
  data,
  initialForm,
}: {
  data: SubmissionForPdf;
  initialForm?: string;
}) {
  const [s, setS] = useState(data);
  const [formKey, setFormKey] = useState<FormKey>(
    initialForm && initialForm in FORM_BY_KEY ? (initialForm as FormKey) : "acord-125",
  );
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [pdfVersion, setPdfVersion] = useState(0);
  const [inFlight, setInFlight] = useState(0);
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const [busy, startTransition] = useTransition();
  const bumpTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Server actions revalidate the page, which re-renders us with fresh data.
  useEffect(() => setS(data), [data]);

  const bumpPreview = useCallback(() => {
    if (bumpTimer.current) clearTimeout(bumpTimer.current);
    bumpTimer.current = setTimeout(() => setPdfVersion((v) => v + 1), 700);
  }, []);

  const save = useCallback(
    (target: Target, f: FieldDef, raw: RawValue) => {
      const c = convert(f.kind, f.column, raw);
      if (!c.ok) {
        toast.error(`${f.label}: ${c.error}`);
        return;
      }
      const before = s;
      setS((prev) => applyLocal(prev, target, f.column, c.local));
      setInFlight((n) => n + 1);
      persist(s.uuid, s, target, f.column, c.patch)
        .then(() => {
          setLastSavedAt(new Date());
          bumpPreview();
        })
        .catch(() => {
          toast.error(`Couldn't save ${f.label.toLowerCase()}`);
          setS(before);
        })
        .finally(() => setInFlight((n) => n - 1));
    },
    [s, bumpPreview],
  );

  const run = useCallback(
    (label: string, fn: () => Promise<void>) => {
      startTransition(async () => {
        try {
          await fn();
          bumpPreview();
        } catch {
          toast.error(`Couldn't ${label}`);
        }
      });
    },
    [bumpPreview],
  );

  function pickForm(key: FormKey) {
    setFormKey(key);
    const url = new URL(window.location.href);
    url.searchParams.set("form", key);
    window.history.replaceState(null, "", url);
  }

  const form = FORM_BY_KEY[formKey];
  const completions = useMemo(
    () => Object.fromEntries(FORMS.map((f) => [f.key, formCompletion(f, s)])) as Record<FormKey, Completion>,
    [s],
  );
  const overall = completions[formKey];
  const ctx: Ctx = { s, onlyMissing, save, run, busy };
  const pdfHref = `/api/forms/${formKey}/${s.uuid}`;

  return (
    <div className="flex flex-col gap-5 pb-10">
      {/* Form picker */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {FORMS.map((f) => (
          <FormCard
            key={f.key}
            code={f.code}
            title={f.title}
            completion={completions[f.key]}
            active={f.key === formKey}
            onClick={() => pickForm(f.key)}
          />
        ))}
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-b pb-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-3">
            <h2 className="text-lg font-semibold tracking-tight">
              {form.code} · {form.title}
            </h2>
            <span className="text-muted-foreground text-sm tabular-nums">
              {overall.filled} of {overall.total} fields
            </span>
          </div>
          <div className="mt-2 flex items-center gap-3">
            <ProgressBar pct={overall.pct ?? 0} className="max-w-xs flex-1" />
            <span className="text-sm font-semibold tabular-nums">{overall.pct ?? 0}%</span>
            <RequiredBadge n={overall.requiredMissing} />
          </div>
        </div>
        <SaveStatus inFlight={inFlight} lastSavedAt={lastSavedAt} />
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <Switch checked={onlyMissing} onCheckedChange={(v) => setOnlyMissing(!!v)} />
          Missing only
        </label>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setShowPreview((v) => !v)}>
            {showPreview ? <EyeOff /> : <Eye />}
            {showPreview ? "Hide preview" : "Preview PDF"}
          </Button>
          <a
            href={pdfHref}
            className={cn(
              buttonVariants({ size: "sm" }),
              "bg-[#07092D] text-white hover:bg-[#07092D]/90 dark:bg-[#19C19E] dark:text-[#07092D]",
            )}
          >
            <Download />
            Download
          </a>
        </div>
      </div>

      {/* Body */}
      <div
        className={cn(
          "grid gap-6",
          showPreview ? "xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]" : "lg:grid-cols-[200px_minmax(0,1fr)]",
        )}
      >
        {!showPreview && <SectionNav sections={form.sections} s={s} />}

        <div className="flex min-w-0 flex-col gap-4">
          {form.sections.map((sec) => (
            <SectionBlock key={`${form.key}-${sec.id}`} sec={sec} ctx={ctx} />
          ))}
          <NotCaptured items={form.notCaptured} />
        </div>

        {showPreview && (
          <div className="xl:sticky xl:top-4 xl:self-start">
            <div className="overflow-hidden rounded-[16px] border">
              <iframe
                key={`${formKey}-${pdfVersion}`}
                title={`${form.code} preview`}
                src={`${pdfHref}?inline=1&v=${pdfVersion}#navpanes=0&view=FitH`}
                className="h-[calc(100vh-8rem)] min-h-[600px] w-full bg-muted"
              />
            </div>
            <p className="text-muted-foreground mt-2 text-xs">
              The preview regenerates a moment after each saved change.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

// =============================================================================
// Header pieces
// =============================================================================

function FormCard({
  code,
  title,
  completion: c,
  active,
  onClick,
}: {
  code: string;
  title: string;
  completion: Completion;
  active: boolean;
  onClick: () => void;
}) {
  const pct = c.pct ?? 0;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "group flex flex-col gap-3 rounded-[16px] border p-4 text-left transition-colors",
        active
          ? "border-[#07092D] bg-[#07092D] text-white dark:border-[#19C19E] dark:bg-[#19C19E]/10"
          : "bg-card hover:border-foreground/30",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p
            className={cn(
              "text-[11px] font-semibold tracking-wider uppercase",
              active ? "text-[#19C19E]" : "text-muted-foreground",
            )}
          >
            {code}
          </p>
          <p className="mt-0.5 truncate text-sm font-semibold">{title}</p>
        </div>
        <span className="text-lg font-semibold tabular-nums">{pct}%</span>
      </div>
      <ProgressBar pct={pct} onDark={active} />
      <p className={cn("text-xs", active ? "text-white/70" : "text-muted-foreground")}>
        {c.requiredMissing > 0 ? (
          <span className={active ? "text-amber-300" : "text-amber-600 dark:text-amber-400"}>
            {c.requiredMissing} required missing
          </span>
        ) : (
          <span className={active ? "text-[#19C19E]" : "text-[#0E8F74] dark:text-[#19C19E]"}>
            All required fields in
          </span>
        )}
      </p>
    </button>
  );
}

function ProgressBar({
  pct,
  onDark,
  className,
}: {
  pct: number;
  onDark?: boolean;
  className?: string;
}) {
  return (
    <div
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      className={cn(
        "h-1.5 overflow-hidden rounded-full",
        onDark ? "bg-white/15" : "bg-muted",
        className,
      )}
    >
      <div
        className="h-full rounded-full transition-[width] duration-300"
        style={{ width: `${pct}%`, backgroundColor: MINT }}
      />
    </div>
  );
}

function RequiredBadge({ n }: { n: number }) {
  if (n === 0)
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#0E8F74] dark:text-[#19C19E]">
        <Check className="size-3.5" /> Required complete
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
      <span className="size-1.5 rounded-full bg-amber-500" />
      {n} required missing
    </span>
  );
}

function SaveStatus({ inFlight, lastSavedAt }: { inFlight: number; lastSavedAt: Date | null }) {
  if (inFlight > 0)
    return (
      <span className="text-muted-foreground inline-flex items-center gap-1.5 text-xs">
        <Loader2 className="size-3.5 animate-spin" /> Saving…
      </span>
    );
  if (!lastSavedAt) return null;
  return (
    <span className="text-muted-foreground inline-flex items-center gap-1.5 text-xs">
      <Check className="size-3.5 text-[#19C19E]" /> Saved
    </span>
  );
}

function SectionNav({ sections, s }: { sections: SectionDef[]; s: SubmissionForPdf }) {
  return (
    <nav aria-label="Form sections" className="hidden lg:block">
      <ol className="sticky top-4 flex flex-col gap-0.5">
        {sections.map((sec) => {
          const c = sectionCompletion(sec, s);
          return (
            <li key={sec.id}>
              <a
                href={`#form-sec-${sec.id}`}
                className="hover:bg-accent flex items-center gap-2 rounded-[8px] px-2 py-1.5 text-sm"
              >
                <StatusDot c={c} />
                <span className="min-w-0 flex-1 truncate">{sec.title}</span>
                {c.requiredMissing > 0 && (
                  <span className="text-xs font-medium tabular-nums text-amber-700 dark:text-amber-400">
                    {c.requiredMissing}
                  </span>
                )}
              </a>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function StatusDot({ c }: { c: Completion }) {
  if (c.pct === null)
    return <span className="border-muted-foreground/40 size-3.5 shrink-0 rounded-full border border-dashed" />;
  if (c.filled === c.total)
    return (
      <span className="flex size-3.5 shrink-0 items-center justify-center rounded-full" style={{ backgroundColor: MINT }}>
        <Check className="size-2.5 text-white" strokeWidth={3} />
      </span>
    );
  // Ring filled proportionally.
  return (
    <span
      className="size-3.5 shrink-0 rounded-full"
      style={{
        background: `conic-gradient(${c.requiredMissing ? "#F59E0B" : MINT} ${c.pct * 3.6}deg, var(--muted) 0deg)`,
      }}
    />
  );
}

// =============================================================================
// Sections
// =============================================================================

function SectionBlock({ sec, ctx }: { sec: SectionDef; ctx: Ctx }) {
  const c = sectionCompletion(sec, ctx.s);
  const complete = c.pct !== null && c.filled === c.total;
  const [open, setOpen] = useState(!complete);

  // In "missing only" mode, a complete section collapses to its header.
  const collapsed = ctx.onlyMissing ? complete : !open;

  return (
    <section id={`form-sec-${sec.id}`} className="bg-card scroll-mt-4 rounded-[16px] border">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={!collapsed}
        className="flex w-full items-center gap-3 px-5 py-4 text-left"
      >
        <StatusDot c={c} />
        <div className="min-w-0 flex-1">
          <h3 className="text-[15px] font-semibold">{sec.title}</h3>
          {sec.description && !collapsed && (
            <p className="text-muted-foreground mt-0.5 text-xs">{sec.description}</p>
          )}
        </div>
        <SectionChip c={c} />
        <ChevronDown
          className={cn("text-muted-foreground size-4 transition-transform", collapsed && "-rotate-90")}
        />
      </button>
      {!collapsed && (
        <div className="border-t px-5 pt-4 pb-5">
          <SectionBody sec={sec} ctx={ctx} />
        </div>
      )}
    </section>
  );
}

function SectionChip({ c }: { c: Completion }) {
  if (c.pct === null) return <span className="text-muted-foreground text-xs">Optional</span>;
  if (c.filled === c.total)
    return <span className="text-xs font-medium text-[#0E8F74] dark:text-[#19C19E]">Complete</span>;
  return (
    <span className="flex items-center gap-2 text-xs tabular-nums">
      {c.requiredMissing > 0 && (
        <span className="rounded-[8px] bg-amber-100 px-1.5 py-0.5 font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
          {c.requiredMissing} required
        </span>
      )}
      <span className="text-muted-foreground">
        {c.filled}/{c.total}
      </span>
    </span>
  );
}

function SectionBody({ sec, ctx }: { sec: SectionDef; ctx: Ctx }) {
  const { s } = ctx;
  switch (sec.kind) {
    case "fields": {
      if (sec.when && !sec.when(s)) {
        return <p className="text-muted-foreground text-sm">{sec.absentNote}</p>;
      }
      return (
        <FieldGrid>
          {sec.derived?.map((d) =>
            ctx.onlyMissing ? null : <DerivedField key={d.label} label={d.label} value={d.value(s)} />,
          )}
          {sec.fields.map((f) => {
            const rec = singletonRecord(s, f.entity);
            return (
              <FieldCell
                key={`${f.entity}.${f.column}`}
                idBase={`${sec.id}-${f.entity}`}
                field={f}
                rec={rec}
                ctx={ctx}
                target={{ entity: f.entity }}
              />
            );
          })}
        </FieldGrid>
      );
    }
    case "rows":
      return <RowsBody sec={sec} ctx={ctx} />;
    case "locations":
      return <LocationsBody sec={sec} ctx={ctx} />;
    case "optionalCoverages":
      return <OptionalCoveragesBody manageTab={sec.manageTab} s={s} />;
  }
}

function FieldGrid({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">{children}</div>;
}

function FieldCell({
  idBase,
  field: f,
  rec,
  ctx,
  target,
}: {
  idBase: string;
  field: FieldDef;
  rec: Rec | null;
  ctx: Ctx;
  target: Target;
}) {
  const { s } = ctx;
  if (f.when && rec && !f.when(rec, s)) return null;
  const value = readValue(f, rec, s);
  const filled = isFilled(f.kind, value);
  const counted = !f.uncounted && f.kind !== "bool";
  if (ctx.onlyMissing && (filled || !counted)) return null;

  const id = `${idBase}-${f.column}`;
  const missingRequired = !!f.required && counted && !filled;
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", f.wide && "sm:col-span-2")}>
      <label id={`${id}-label`} htmlFor={id} className="flex items-center gap-1.5 text-xs font-medium">
        <span className={cn(missingRequired ? "text-foreground" : "text-muted-foreground")}>{f.label}</span>
        {f.required && counted && (
          <span
            title="Required"
            aria-label="Required"
            className={cn("size-1.5 rounded-full", missingRequired ? "bg-amber-500" : "bg-muted-foreground/30")}
          />
        )}
      </label>
      <FieldControl id={id} field={f} value={value} onCommit={(raw) => ctx.save(target, f, raw)} />
    </div>
  );
}

function DerivedField({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
        {label}
        <Lock className="size-3" aria-label="Calculated, read-only" />
      </span>
      <span className="bg-muted/50 flex h-8 items-center rounded-[8px] px-2.5 text-sm capitalize">{value || "—"}</span>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Repeating rows (contacts, losses, classifications…)
// -----------------------------------------------------------------------------

function RowsBody({ sec, ctx }: { sec: Extract<SectionDef, { kind: "rows" }>; ctx: Ctx }) {
  const rows = rowsFor(ctx.s, sec.collection);
  const add = sec.canAdd ? ADD_ROW[sec.collection] : undefined;
  return (
    <div className="flex flex-col gap-3">
      {rows.length === 0 && (
        <p className="text-muted-foreground text-sm">
          {sec.minRows ? (
            <span className="text-amber-700 dark:text-amber-400">
              None on file. The PDF needs at least {sec.minRows}.
            </span>
          ) : (
            "None on file. This section is left off the PDF."
          )}
        </p>
      )}
      {rows.map((row, i) => {
        const fields = sec.fields;
        const hasMissing = fields.some(
          (f) => !f.uncounted && f.kind !== "bool" && !isFilled(f.kind, readValue(f, row, ctx.s)),
        );
        if (ctx.onlyMissing && !hasMissing) return null;
        return (
          <div key={row.id} className="rounded-[8px] border p-4">
            <p className="mb-3 text-sm font-semibold">{sec.rowTitle(row, ctx.s, i)}</p>
            <FieldGrid>
              {fields.map((f) => (
                <FieldCell
                  key={f.column}
                  idBase={`${sec.id}-${row.id}`}
                  field={f}
                  rec={row}
                  ctx={ctx}
                  target={{ entity: sec.collection, id: row.id }}
                />
              ))}
            </FieldGrid>
          </div>
        );
      })}
      <div className="flex flex-wrap items-center gap-3">
        {add && (
          <Button
            variant="outline"
            size="sm"
            disabled={ctx.busy}
            onClick={() => ctx.run("add a row", () => add(ctx.s.uuid))}
          >
            <Plus /> {sec.addLabel}
          </Button>
        )}
        {sec.manageTab && <ManageLink tab={sec.manageTab} label={sec.manageLabel ?? "Manage all fields"} />}
      </div>
    </div>
  );
}

function ManageLink({ tab, label }: { tab: string; label: string }) {
  return (
    <a href={`?tab=${tab}`} className="text-muted-foreground hover:text-foreground text-xs underline underline-offset-2">
      {label}
    </a>
  );
}

// -----------------------------------------------------------------------------
// Locations & buildings
// -----------------------------------------------------------------------------

function LocationsBody({ sec, ctx }: { sec: Extract<SectionDef, { kind: "locations" }>; ctx: Ctx }) {
  const { s } = ctx;
  return (
    <div className="flex flex-col gap-4">
      {s.locations.length === 0 && (
        <p className="text-sm text-amber-700 dark:text-amber-400">No locations on file. Add one to start the property section.</p>
      )}
      {s.locations.map((loc) => {
        const totalSqft = loc.buildings.reduce((n, b) => n + (b.totalSqft ?? 0), 0);
        const tiv = loc.buildings.reduce((n, b) => n + Number(b.insurableValue ?? 0), 0);
        const addr = [loc.addressLine1, loc.city, loc.state].filter(Boolean).join(", ");
        return (
          <div key={loc.id} className="rounded-[8px] border">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b px-4 py-3">
              <p className="text-sm font-semibold">
                Location {loc.locationNumber}
                <span className="text-muted-foreground font-normal"> · {addr || "No address yet"}</span>
              </p>
              <div className="text-muted-foreground ml-auto flex gap-4 text-xs tabular-nums">
                <span>{loc.buildings.length} bldg</span>
                <span>{totalSqft ? `${totalSqft.toLocaleString()} sqft` : "— sqft"}</span>
                <span>{tiv ? `$${tiv.toLocaleString()} TIV` : "— TIV"}</span>
              </div>
            </div>
            <div className="flex flex-col gap-4 p-4">
              <FieldGrid>
                {sec.locationFields.map((f) => (
                  <FieldCell
                    key={f.column}
                    idBase={`${sec.id}-loc-${loc.id}`}
                    field={f}
                    rec={loc as unknown as Rec}
                    ctx={ctx}
                    target={{ entity: "location", id: loc.id, uuid: loc.uuid }}
                  />
                ))}
              </FieldGrid>

              {loc.buildings.length === 0 && (
                <p className="text-sm text-amber-700 dark:text-amber-400">No buildings on this location.</p>
              )}
              {loc.buildings.map((b) => {
                const hasMissing = sec.buildingFields.some(
                  (f) => !f.uncounted && f.kind !== "bool" && !isFilled(f.kind, (b as unknown as Rec)[f.column]),
                );
                if (ctx.onlyMissing && !hasMissing) return null;
                return (
                  <div key={b.id} className="bg-muted/30 rounded-[8px] p-4">
                    <p className="mb-3 text-sm font-semibold">
                      Building {b.buildingNumber}
                      {b.name ? <span className="text-muted-foreground font-normal"> · {b.name}</span> : null}
                    </p>
                    <FieldGrid>
                      {sec.buildingFields.map((f) => (
                        <FieldCell
                          key={f.column}
                          idBase={`${sec.id}-b-${b.id}`}
                          field={f}
                          rec={b as unknown as Rec}
                          ctx={ctx}
                          target={{ entity: "building", id: b.id, locationId: loc.id }}
                        />
                      ))}
                    </FieldGrid>
                  </div>
                );
              })}
              <div>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={ctx.busy}
                  onClick={() => ctx.run("add a building", () => createBuilding(loc.uuid))}
                >
                  <Plus /> Add building
                </Button>
              </div>
            </div>
          </div>
        );
      })}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="outline"
          size="sm"
          disabled={ctx.busy}
          onClick={() => ctx.run("add a location", () => createSubmissionLocation(s.uuid))}
        >
          <Plus /> Add location
        </Button>
        <ManageLink tab="properties" label="Address lookup, mortgagee and more in Properties" />
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Additional coverages (JSON-valued; edited in the GL builder dialog)
// -----------------------------------------------------------------------------

function OptionalCoveragesBody({ manageTab, s }: { manageTab: string; s: SubmissionForPdf }) {
  return (
    <div className="flex flex-col gap-3">
      {s.optionalCoverages.length === 0 ? (
        <p className="text-muted-foreground text-sm">No additional coverages selected.</p>
      ) : (
        <ul className="divide-y rounded-[8px] border">
          {s.optionalCoverages.map((cov) => {
            const v = cov.value;
            const detail =
              typeof v.type === "string"
                ? v.type.charAt(0).toUpperCase() + v.type.slice(1)
                : typeof v.limit === "number"
                  ? `$${v.limit.toLocaleString()}`
                  : "Included";
            return (
              <li key={cov.id} className="flex items-center justify-between px-3 py-2 text-sm">
                <span>{v.label || cov.name}</span>
                <span className="font-medium tabular-nums">{detail}</span>
              </li>
            );
          })}
        </ul>
      )}
      <ManageLink tab={manageTab} label="Choose coverages in General Liability" />
    </div>
  );
}

// -----------------------------------------------------------------------------
// Not captured
// -----------------------------------------------------------------------------

function NotCaptured({ items }: { items: string[] }) {
  if (items.length === 0) return null;
  return (
    <details className="group text-muted-foreground rounded-[16px] border border-dashed px-5 py-3 text-sm">
      <summary className="flex cursor-pointer list-none items-center gap-2 select-none">
        <Lock className="size-3.5" />
        <span className="font-medium">Not captured ({items.length})</span>
        <span className="text-xs">ACORD fields with no database column. They print blank.</span>
        <ChevronDown className="ml-auto size-4 transition-transform group-open:rotate-180" />
      </summary>
      <ul className="mt-3 grid list-disc gap-1 pl-5 text-xs sm:grid-cols-2">
        {items.map((i) => (
          <li key={i}>{i}</li>
        ))}
      </ul>
    </details>
  );
}
