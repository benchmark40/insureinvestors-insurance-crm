"use client";

import Link from "next/link";
import { useState } from "react";
import {
  ArrowRight,
  BadgeDollarSign,
  ChevronDown,
  FileText,
  Package,
  Pencil,
  ShieldAlert,
  Tag,
} from "lucide-react";

import { QuoteDetailsDialog } from "@/components/bind/quote-details-dialog";
import { useAction } from "@/components/bind/use-action";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { deselectBindOption, selectBindOption } from "@/lib/actions/bind";
import { type BindQuote, type BindWorkspace } from "@/lib/bind/load";
import { type BindProgress } from "@/lib/bind/progress";
import { BIND_LINES, formatUSD, type BindLine } from "@/lib/bind/quote-details";
import { cn } from "@/lib/utils";

export function ExploreOptions({
  ws,
  progress,
}: {
  ws: BindWorkspace;
  progress: BindProgress;
}) {
  const locked = ws.proposal?.status === "presented" || ws.proposal?.status === "accepted";

  if (ws.quotes.length === 0) {
    return (
      <Empty className="rounded-[16px] border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <FileText />
          </EmptyMedia>
          <EmptyTitle>No quotes yet</EmptyTitle>
          <EmptyDescription>
            Log carrier quotes on the Carriers tab. They show up here grouped by line so you can
            pick what to bind.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button
            variant="outline"
            nativeButton={false}
            render={<Link href={`/submissions/${ws.submission.uuid}?tab=carriers`} />}
          >
            Go to Carriers
          </Button>
        </EmptyContent>
      </Empty>
    );
  }

  const groups = BIND_LINES.map((l) => ({
    ...l,
    quotes: ws.quotes
      .filter((q) => q.details.line === l.key)
      .sort((a, b) => a.total - b.total),
  })).filter((g) => g.quotes.length > 0);
  const [primary, ...standalone] =
    groups[0]?.key === "package" ? groups : [null, ...groups];

  return (
    <div className="flex flex-col gap-8">
      {locked && (
        <p className="flex items-start gap-2 rounded-[8px] border border-amber-300/60 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <ShieldAlert className="mt-0.5 size-4 shrink-0" />
          {ws.proposal?.status === "accepted"
            ? "Payment is in and the selection is bound."
            : "A checkout link is out with this selection. Cancel it on the Pay step to change options."}
        </p>
      )}

      {primary && <LineGroup line={primary.key} label={primary.label} quotes={primary.quotes} ws={ws} locked={locked} />}

      {standalone.length > 0 && (
        <div className="flex flex-col gap-6">
          {primary && (
            <h2 className="text-lg font-semibold text-[#07092D] dark:text-white">
              Alternative standalone options
            </h2>
          )}
          {standalone.map((g) =>
            g ? (
              <LineGroup key={g.key} line={g.key} label={g.label} quotes={g.quotes} ws={ws} locked={locked} />
            ) : null,
          )}
        </div>
      )}

      <div className="flex items-center justify-between gap-3 rounded-[16px] border bg-muted/30 px-4 py-3">
        <p className="text-muted-foreground text-sm">
          {progress.selectedCount === 0
            ? "Select an option to continue."
            : `${progress.selectedCount} option${progress.selectedCount === 1 ? "" : "s"} selected.`}
        </p>
        <Button
          disabled={progress.selectedCount === 0}
          nativeButton={false}
          render={<Link href={`/submissions/${ws.submission.uuid}/bind?step=subjectivities`} />}
          className="rounded-[8px] bg-[#07092D] text-white hover:bg-[#07092D]/90 dark:bg-[#19C19E] dark:text-[#07092D]"
        >
          Continue to subjectivities
          <ArrowRight data-icon="inline-end" />
        </Button>
      </div>
    </div>
  );
}

function LineGroup({
  line,
  label,
  quotes,
  ws,
  locked,
}: {
  line: BindLine;
  label: string;
  quotes: BindQuote[];
  ws: BindWorkspace;
  locked: boolean;
}) {
  const lowest = Math.min(...quotes.map((q) => q.total));
  return (
    <section className="flex flex-col gap-3">
      <h3 className="flex items-center gap-2 text-base font-semibold text-[#07092D] dark:text-white">
        {line === "package" && <Package className="size-5" />}
        {label}
        <span className="text-muted-foreground text-sm font-normal">
          {quotes.length} option{quotes.length === 1 ? "" : "s"}
        </span>
      </h3>
      <div className="flex flex-col gap-3">
        {quotes.map((q) => (
          <OptionCard
            key={q.id}
            q={q}
            ws={ws}
            lowest={quotes.length > 1 && q.total === lowest}
            locked={locked}
          />
        ))}
      </div>
    </section>
  );
}

function OptionCard({
  q,
  ws,
  lowest,
  locked,
}: {
  q: BindQuote;
  ws: BindWorkspace;
  lowest: boolean;
  locked: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const { pending, run } = useAction();
  const uuid = ws.submission.uuid;
  const bound = q.status === "bound";

  function toggle() {
    if (locked || bound) return;
    run(
      () => (q.selected ? deselectBindOption(uuid, q.id) : selectBindOption(uuid, q.id)),
    );
  }

  const fees = q.policyFee + q.otherFees + q.wholesalerFee;

  return (
    <article
      className={cn(
        "rounded-[16px] border bg-card transition-colors",
        q.selected
          ? "border-[#19C19E] ring-2 ring-[#19C19E]/20"
          : "hover:border-[#07092D]/30 dark:hover:border-white/30",
        pending && "opacity-60",
      )}
    >
      <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
        <button
          type="button"
          role="radio"
          aria-checked={q.selected}
          aria-label={`Select ${q.carrierName} ${formatUSD(q.total)}`}
          disabled={pending || locked || bound}
          onClick={toggle}
          className={cn(
            "flex size-5 shrink-0 items-center justify-center rounded-full border-2 outline-none transition-colors focus-visible:ring-3 focus-visible:ring-[#19C19E]/40 disabled:cursor-not-allowed",
            q.selected ? "border-[#19C19E]" : "border-muted-foreground/40",
          )}
        >
          {q.selected && <span className="size-2.5 rounded-full bg-[#19C19E]" />}
        </button>

        <div className="grid flex-1 grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-[minmax(0,1.4fr)_1fr_1fr]">
          <div className="col-span-2 min-w-0 sm:col-span-1">
            <p className="truncate font-semibold text-[#07092D] dark:text-white">{q.carrierName}</p>
            <p className="text-muted-foreground text-xs">
              {q.details.amBestRating ? `AM Best Rating ${q.details.amBestRating}` : q.wholesalerName ? `via ${q.wholesalerName}` : q.quoteNumber ? `Quote ${q.quoteNumber}` : "—"}
            </p>
          </div>
          <div>
            <p className="text-sm font-medium">{q.details.limits || "—"}</p>
            <p className="text-muted-foreground text-xs">{q.details.limitsLabel || "Limits"}</p>
          </div>
          <div>
            <p className="text-sm font-semibold tabular-nums">{formatUSD(q.total)}</p>
            <p className="text-muted-foreground text-xs">Policy total cost</p>
          </div>
        </div>

        <div className="flex items-center gap-1 self-end sm:self-center">
          <Button variant="ghost" size="icon-sm" aria-label="Edit option details" onClick={() => setEditing(true)}>
            <Pencil />
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="rounded-[8px]"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            Details
            <ChevronDown data-icon="inline-end" className={cn("transition-transform", open && "rotate-180")} />
          </Button>
        </div>
      </div>

      {(lowest || q.details.tags.length > 0 || bound || (!q.ascendMapped && ws.modes.ascend === "live")) && (
        <div className="flex flex-wrap gap-1.5 px-4 pb-4 sm:pl-12">
          {bound && <Chip tone="mint">Bound</Chip>}
          {lowest && (
            <Chip tone="mint">
              <BadgeDollarSign className="size-3.5" />
              Lowest premium
            </Chip>
          )}
          {q.details.tags.map((t) => (
            <Chip key={t}>
              <Tag className="size-3" />
              {t}
            </Chip>
          ))}
          {!q.ascendMapped && ws.modes.ascend === "live" && (
            <Chip tone="warn">Carrier not mapped to Ascend</Chip>
          )}
        </div>
      )}

      {open && (
        <div className="grid gap-6 border-t px-4 py-4 sm:pl-12 md:grid-cols-2">
          <dl className="flex flex-col gap-2 text-sm">
            <dt className="text-xs font-semibold tracking-wide text-[#07092D] uppercase dark:text-white">
              Coverage overview
            </dt>
            <Row label="Policy period" value={`${q.effectiveDate ?? "—"} – ${q.expirationDate ?? "—"}`} />
            <Row label="Quote number" value={q.quoteNumber || "—"} />
            <Row label={q.details.limitsLabel || "Limits"} value={q.details.limits || "—"} />
            <Row label="Deductible" value={q.details.deductible || "—"} />
            {q.details.subjectivities.length > 0 && (
              <Row label="Subjectivities" value={`${q.details.subjectivities.length}`} />
            )}
            {q.notes && <p className="text-muted-foreground pt-1 text-xs whitespace-pre-line">{q.notes}</p>}
          </dl>
          <dl className="flex flex-col gap-2 text-sm">
            <dt className="text-xs font-semibold tracking-wide text-[#07092D] uppercase dark:text-white">
              Cost breakdown
            </dt>
            <Row label="Premium" value={formatUSD(q.premium)} />
            {q.policyFee > 0 && <Row label="Policy fee" value={formatUSD(q.policyFee)} />}
            {q.otherFees > 0 && <Row label="Other fees" value={formatUSD(q.otherFees)} />}
            {q.wholesalerFee > 0 && <Row label="Broker fee" value={formatUSD(q.wholesalerFee)} />}
            {q.taxes > 0 && <Row label="Taxes" value={formatUSD(q.taxes)} />}
            <div className="flex justify-between border-t pt-2 font-semibold">
              <span>Total policy cost</span>
              <span className="tabular-nums">{formatUSD(q.total)}</span>
            </div>
            {fees === 0 && q.taxes === 0 && (
              <p className="text-muted-foreground text-xs">No fees or taxes were entered with this quote.</p>
            )}
          </dl>
          {q.documents.length > 0 && (
            <div className="flex flex-col gap-1.5 md:col-span-2">
              <p className="text-xs font-semibold tracking-wide text-[#07092D] uppercase dark:text-white">
                Documents
              </p>
              {q.documents.map((d) => (
                <a
                  key={d.id}
                  href={d.fileUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="hover:border-[#19C19E] flex items-center gap-2 rounded-[8px] border px-3 py-2 text-sm"
                >
                  <FileText className="text-muted-foreground size-4" />
                  {d.filename}
                </a>
              ))}
            </div>
          )}
        </div>
      )}

      <QuoteDetailsDialog quote={q} open={editing} onOpenChange={setEditing} />
    </article>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right tabular-nums">{value}</span>
    </div>
  );
}

function Chip({
  children,
  tone = "default",
}: {
  children: React.ReactNode;
  tone?: "default" | "mint" | "warn";
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-[8px] px-2 py-0.5 text-xs font-medium",
        tone === "mint" && "bg-[#19C19E]/10 text-[#0C7460] dark:text-[#19C19E]",
        tone === "warn" && "bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-200",
        tone === "default" && "bg-muted text-muted-foreground",
      )}
    >
      {children}
    </span>
  );
}
