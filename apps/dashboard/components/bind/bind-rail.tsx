"use client";

import { CalendarRange, Download, FileSignature, FileText, ShieldCheck } from "lucide-react";

import { BIND_DOCS, bindDocHref, type BindDocKey } from "@/lib/bind/doc-labels";
import { type BindWorkspace } from "@/lib/bind/load";
import { bindLineLabel, formatUSD } from "@/lib/bind/quote-details";
import { cn } from "@/lib/utils";

const shortDay = (d: string | null) =>
  d ? `${d.slice(5, 7)}/${d.slice(8, 10)}/${d.slice(2, 4)}` : "—";

export function BindRail({
  ws,
  applicableDocs,
}: {
  ws: BindWorkspace;
  applicableDocs: BindDocKey[];
}) {
  const selected = ws.quotes.filter((q) => q.selected);
  const total = selected.reduce((s, q) => s + q.total, 0);
  const signed = ws.envelopes.find((e) => e.status === "completed");

  return (
    <aside className="flex flex-col gap-4 xl:sticky xl:top-4 xl:self-start">
      <section className="overflow-hidden rounded-[16px] border bg-card">
        <h2 className="bg-[#07092D] px-4 py-3 text-sm font-semibold text-white dark:bg-[#19C19E] dark:text-[#07092D]">
          Selected coverages
        </h2>
        {selected.length === 0 ? (
          <p className="text-muted-foreground px-4 py-6 text-sm">
            Nothing selected yet. Pick an option for each line you want to bind.
          </p>
        ) : (
          <ul className="flex flex-col divide-y">
            {selected.map((q) => {
              const policy = ws.policies.find((p) => p.boundQuoteId === q.id);
              return (
                <li key={q.id} className="flex flex-col gap-3 px-4 py-4">
                  <div className="text-muted-foreground flex items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-1">
                      <CalendarRange className="size-3.5" />
                      {shortDay(q.effectiveDate)} – {shortDay(q.expirationDate)}
                    </span>
                    <span className="truncate">
                      Policy No. {policy?.policyNumber || "—"}
                    </span>
                  </div>
                  <div>
                    <p className="font-semibold text-[#07092D] dark:text-white">
                      {bindLineLabel(q.details.line)}
                    </p>
                    <p className="text-muted-foreground text-sm">{q.carrierName}</p>
                  </div>
                  <div className="flex items-end justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium">{q.details.limits || "—"}</p>
                      <p className="text-muted-foreground text-xs">
                        {q.details.limitsLabel || "Limits"}
                      </p>
                    </div>
                    {q.details.deductible ? (
                      <div>
                        <p className="text-sm font-medium">{q.details.deductible}</p>
                        <p className="text-muted-foreground text-xs">Deductible</p>
                      </div>
                    ) : null}
                    <div className="text-right">
                      <p className="text-sm font-semibold tabular-nums">{formatUSD(q.total)}</p>
                      <p className="text-muted-foreground text-xs">Total price</p>
                    </div>
                  </div>
                  {q.documents.length > 0 && (
                    <ul className="flex flex-col gap-1.5">
                      {q.documents.map((d) => (
                        <li key={d.id}>
                          <a
                            href={d.fileUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="hover:border-[#19C19E] flex items-center gap-2 rounded-[8px] border px-2.5 py-2 text-xs transition-colors"
                          >
                            <FileText className="text-muted-foreground size-3.5 shrink-0" />
                            <span className="truncate">{d.filename}</span>
                            <Download className="text-muted-foreground ml-auto size-3.5 shrink-0" />
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <div className="flex items-center justify-between border-t bg-muted/40 px-4 py-3">
          <span className="text-muted-foreground text-sm">Total cost</span>
          <span className="text-base font-semibold tabular-nums">{formatUSD(total)}</span>
        </div>
      </section>

      <section className="flex flex-col gap-3 rounded-[16px] border bg-card p-4">
        <div>
          <h2 className="text-xs font-semibold tracking-wide text-[#07092D] uppercase dark:text-white">
            Generated documents
          </h2>
          <p className="text-muted-foreground mt-1 text-xs">
            Auto-filled from the submission. Use them to bind here or to shop other markets.
          </p>
        </div>
        <ul className="flex flex-col gap-1.5">
          {applicableDocs.map((key) => (
            <li key={key}>
              <a
                href={bindDocHref(ws.submission.uuid, key)}
                target="_blank"
                rel="noreferrer"
                className={cn(
                  "hover:border-[#19C19E] flex items-center gap-2 rounded-[8px] border px-3 py-2 text-sm transition-colors",
                  key === "bind-request" && selected.length === 0 && "pointer-events-none opacity-50",
                )}
              >
                <FileText className="text-muted-foreground size-4 shrink-0" />
                <span className="truncate">{BIND_DOCS[key]}</span>
                <Download className="text-muted-foreground ml-auto size-4 shrink-0" />
              </a>
            </li>
          ))}
        </ul>
        {signed ? (
          <p className="flex items-center gap-2 rounded-[8px] bg-[#19C19E]/10 px-3 py-2 text-xs text-[#0C7460] dark:text-[#19C19E]">
            <ShieldCheck className="size-4 shrink-0" />
            Signed by {signed.signerName} — copies are under the submission&apos;s Documents tab.
          </p>
        ) : (
          <p className="text-muted-foreground flex items-start gap-2 text-xs">
            <FileSignature className="mt-0.5 size-4 shrink-0" />
            E-sign is available on the Subjectivities step when you&apos;re ready to bind.
          </p>
        )}
      </section>
    </aside>
  );
}
