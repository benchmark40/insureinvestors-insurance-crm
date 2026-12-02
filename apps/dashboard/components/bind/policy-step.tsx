"use client";

import Link from "next/link";
import { ArrowRight, CircleCheck, FileText, PartyPopper, Receipt } from "lucide-react";

import { StepCard } from "@/components/bind/subjectivities-step";
import { Button } from "@/components/ui/button";
import { type BindWorkspace } from "@/lib/bind/load";
import { type BindProgress } from "@/lib/bind/progress";
import { bindLineLabel, formatUSD } from "@/lib/bind/quote-details";

const longDay = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });

export function PolicyStep({
  ws,
  progress,
}: {
  ws: BindWorkspace;
  progress: BindProgress;
}) {
  const uuid = ws.submission.uuid;
  if (ws.policies.length === 0) {
    return (
      <StepCard n={1} title="Not bound yet">
        <p className="text-muted-foreground text-sm">
          {progress.paid
            ? "Payment is in; the policy is being issued. Refresh in a moment."
            : "Policies are issued automatically once the insured pays the Ascend checkout."}{" "}
          {!progress.paid && (
            <Link className="underline underline-offset-4" href={`/submissions/${uuid}/bind?step=pay`}>
              Go to Pay
            </Link>
          )}
        </p>
      </StepCard>
    );
  }

  const first = ws.policies[0]!;
  const signed = ws.envelopes.find((e) => e.status === "completed");

  return (
    <div className="flex flex-col gap-4">
      <section className="flex items-start gap-3 rounded-[16px] border border-[#19C19E]/40 bg-[#19C19E]/5 p-4">
        <PartyPopper className="mt-0.5 size-5 shrink-0 text-[#0C7460] dark:text-[#19C19E]" />
        <div>
          <p className="text-xs font-semibold tracking-wide text-[#0C7460] uppercase dark:text-[#19C19E]">
            Next steps
          </p>
          <p className="font-semibold text-[#07092D] dark:text-white">
            {ws.policies.length === 1 ? "The policy has been issued." : `${ws.policies.length} policies have been issued.`}
          </p>
          <p className="text-muted-foreground text-sm">
            Coverage goes into effect on {longDay(first.inceptionDate)}.
          </p>
        </div>
      </section>

      {ws.policies.map((p) => {
        const quote = ws.quotes.find((q) => q.id === p.boundQuoteId);
        return (
          <section key={p.uuid} className="rounded-[16px] border bg-card">
            <header className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
              <h2 className="text-lg font-semibold text-[#07092D] dark:text-white">
                {quote ? bindLineLabel(quote.details.line) : p.lines.join(" & ") || "Policy"}{" "}
                <span className="text-muted-foreground font-normal">#{p.policyNumber || p.uuid.slice(0, 8)}</span>
              </h2>
              <Button
                size="sm"
                variant="outline"
                className="rounded-[8px]"
                nativeButton={false}
                render={<Link href={`/policies/${p.uuid}`} />}
              >
                Open policy
                <ArrowRight data-icon="inline-end" />
              </Button>
            </header>
            <div className="grid gap-6 p-4 md:grid-cols-2">
              <dl className="flex flex-col gap-3 text-sm">
                <div>
                  <dt className="text-muted-foreground text-xs">Carrier</dt>
                  <dd className="font-medium">
                    {p.carrierName}
                    {quote?.details.amBestRating && (
                      <span className="text-muted-foreground font-normal"> · AM Best {quote.details.amBestRating}</span>
                    )}
                  </dd>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <dt className="text-muted-foreground text-xs">Policy period</dt>
                    <dd className="font-medium">
                      {p.inceptionDate} – {p.expirationDate}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground text-xs">{quote?.details.limitsLabel || "Limits"}</dt>
                    <dd className="font-medium">{quote?.details.limits || "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground text-xs">Deductible</dt>
                    <dd className="font-medium">{quote?.details.deductible || "—"}</dd>
                  </div>
                </div>
                {p.invoice && (
                  <div className="flex items-center gap-2 rounded-[8px] border px-3 py-2">
                    <Receipt className="text-muted-foreground size-4" />
                    <span>
                      Invoice {p.invoice.invoiceNumber}
                      <span className="text-muted-foreground"> · due {p.invoice.dueDate}</span>
                    </span>
                    <span className="ml-auto text-xs capitalize">{p.invoice.status.replace("_", " ")}</span>
                  </div>
                )}
              </dl>
              <dl className="flex flex-col gap-2 text-sm">
                <Row label="Premium" value={formatUSD(p.premium)} />
                <Row label="Fees" value={formatUSD(p.fees)} />
                <Row label="Taxes" value={formatUSD(p.taxes)} />
                <div className="flex justify-between border-t pt-2 font-semibold">
                  <span>Total cost</span>
                  <span className="tabular-nums">{formatUSD(p.premium + p.fees + p.taxes)}</span>
                </div>
              </dl>
            </div>
          </section>
        );
      })}

      {signed && signed.signedDocuments.length > 0 && (
        <section className="flex flex-col gap-2 rounded-[16px] border bg-card p-4">
          <h2 className="text-xs font-semibold tracking-wide text-[#07092D] uppercase dark:text-white">
            Signed at bind
          </h2>
          <ul className="grid gap-1.5 sm:grid-cols-2">
            {signed.signedDocuments.map((d) => (
              <li key={d.submissionDocumentId}>
                <a
                  href={`/api/documents/${d.submissionDocumentId}`}
                  className="hover:border-[#19C19E] flex items-center gap-2 rounded-[8px] border px-3 py-2 text-sm"
                >
                  {d.name.startsWith("DocuSign") ? (
                    <CircleCheck className="size-4 shrink-0 text-[#19C19E]" />
                  ) : (
                    <FileText className="text-muted-foreground size-4 shrink-0" />
                  )}
                  <span className="truncate">{d.name}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="text-muted-foreground">{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}
