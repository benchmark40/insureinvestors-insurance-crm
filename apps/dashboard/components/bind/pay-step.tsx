"use client";

import Link from "next/link";
import { useState } from "react";
import {
  ArrowRight,
  Check,
  CircleCheck,
  Copy,
  CreditCard,
  ExternalLink,
  Info,
  RefreshCw,
  TriangleAlert,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { StepCard } from "@/components/bind/subjectivities-step";
import { useAction } from "@/components/bind/use-action";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  cancelCheckout,
  refreshPaymentStatus,
  simulatePaymentReceived,
  startCheckout,
} from "@/lib/actions/bind";
import { type BindWorkspace } from "@/lib/bind/load";
import { type BindProgress, type BindSetup } from "@/lib/bind/progress";
import { bindLineLabel, formatUSD } from "@/lib/bind/quote-details";
import { cn } from "@/lib/utils";

export function PayStep({
  ws,
  progress,
  setup,
}: {
  ws: BindWorkspace;
  progress: BindProgress;
  setup: BindSetup;
}) {
  const selected = ws.quotes.filter((q) => q.selected);
  const total = selected.reduce((s, q) => s + q.total, 0);
  const proposal = ws.proposal;
  const mode = ws.modes.ascend;
  const unmapped = selected.filter((q) => !q.ascendMapped);
  const [skipSignature, setSkipSignature] = useState(false);
  const { pending, run } = useAction();
  const uuid = ws.submission.uuid;

  if (selected.length === 0 || !proposal) {
    return (
      <StepCard n={1} title="Nothing to pay for yet">
        <p className="text-muted-foreground text-sm">
          Select coverage on{" "}
          <Link className="underline underline-offset-4" href={`/submissions/${uuid}/bind?step=options`}>
            Explore options
          </Link>{" "}
          first.
        </p>
      </StepCard>
    );
  }

  if (proposal.status === "accepted") {
    return (
      <div className="flex flex-col gap-4">
        <div className="flex flex-col items-center gap-2 rounded-[16px] border bg-card px-6 py-10 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-[#19C19E]/15 text-[#0C7460] dark:text-[#19C19E]">
            <CircleCheck className="size-6" />
          </span>
          <h2 className="text-lg font-semibold text-[#07092D] dark:text-white">Payment received</h2>
          <p className="text-muted-foreground text-sm">
            {formatUSD(total)} · {proposal.acceptedAt ? new Date(proposal.acceptedAt).toLocaleString() : ""}
            {proposal.simulatedProgram ? " · simulated" : ""}
          </p>
          <Button
            className="mt-2 rounded-[8px] bg-[#07092D] text-white hover:bg-[#07092D]/90 dark:bg-[#19C19E] dark:text-[#07092D]"
            nativeButton={false}
            render={<Link href={`/submissions/${uuid}/bind?step=policy`} />}
          >
            Policy details
            <ArrowRight data-icon="inline-end" />
          </Button>
        </div>
      </div>
    );
  }

  const ready = progress.signed && progress.openSubjectivities === 0;
  const clientUrl = `${setup.onboardingBaseUrl}/proposal/${proposal.token}`;

  return (
    <div className="flex flex-col gap-4">
      <ModeNotice mode={mode} setup={setup} />

      <StepCard n={1} title="Ready to collect payment?" done={ready}>
        <ul className="flex flex-col gap-2 text-sm">
          <Check2 ok={progress.openSubjectivities === 0}>
            {progress.openSubjectivities === 0
              ? "Subjectivities satisfied"
              : `${progress.openSubjectivities} subjectivit${progress.openSubjectivities === 1 ? "y" : "ies"} still open`}
          </Check2>
          <Check2 ok={progress.signed}>
            {progress.signed ? "Application signed by the insured" : "Application not signed yet"}
          </Check2>
          {mode === "live" && (
            <Check2 ok={unmapped.length === 0}>
              {unmapped.length === 0
                ? "Every carrier is mapped to Ascend"
                : `Map ${unmapped.map((q) => q.carrierName).join(", ")} to Ascend under Carriers`}
            </Check2>
          )}
        </ul>
      </StepCard>

      <StepCard n={2} title="Checkout" done={proposal.status === "presented"}>
        <ul className="mb-4 flex flex-col divide-y rounded-[8px] border">
          {selected.map((q) => (
            <li key={q.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
              <span>
                {bindLineLabel(q.details.line)}
                <span className="text-muted-foreground"> · {q.carrierName}</span>
              </span>
              <span className="tabular-nums">{formatUSD(q.total)}</span>
            </li>
          ))}
          <li className="flex items-center justify-between gap-3 bg-muted/40 px-3 py-2 text-sm font-semibold">
            <span>Total due</span>
            <span className="tabular-nums">{formatUSD(total)}</span>
          </li>
        </ul>

        {proposal.status === "draft" ? (
          <div className="flex flex-col gap-3">
            {!progress.signed && (
              <Field orientation="horizontal" className="items-center">
                <Checkbox
                  id="skip-sig"
                  checked={skipSignature}
                  onCheckedChange={(v) => setSkipSignature(!!v)}
                />
                <FieldLabel htmlFor="skip-sig" className="font-normal">
                  Continue without a signed application
                </FieldLabel>
              </Field>
            )}
            <Button
              disabled={
                pending ||
                mode === "unconfigured" ||
                (!progress.signed && !skipSignature)
              }
              onClick={() =>
                run(
                  () => startCheckout(uuid, { withoutSignature: skipSignature }),
                  mode === "simulated" ? "Simulated checkout created" : "Checkout link created",
                )
              }
              className="self-start rounded-[8px] bg-[#07092D] text-white hover:bg-[#07092D]/90 dark:bg-[#19C19E] dark:text-[#07092D]"
            >
              <CreditCard data-icon="inline-start" />
              {mode === "simulated" ? "Create checkout (simulated)" : "Create Ascend checkout"}
            </Button>
            <p className="text-muted-foreground text-xs">
              Creates the Ascend program with one billable per option and a checkout link for the
              insured. Paying the link binds the policies automatically (Ascend webhook).
            </p>
          </div>
        ) : (
          <div className={cn("flex flex-col gap-3", pending && "opacity-60")}>
            <p className="flex items-center gap-2 text-sm font-medium">
              <span className="size-2 animate-pulse rounded-full bg-amber-500" />
              Waiting for the insured to pay
            </p>
            {proposal.simulatedProgram ? (
              <p className="text-muted-foreground text-sm">
                Simulated program — no link was sent. Mark it paid to run the same bind path as the
                Ascend webhook.
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {proposal.programCheckoutUrl && (
                  <LinkRow label="Ascend checkout" url={proposal.programCheckoutUrl} />
                )}
                <LinkRow label="Client proposal page" url={clientUrl} />
                {proposal.paymentProposalUrl && (
                  <LinkRow label="Payment proposal (PDF)" url={proposal.paymentProposalUrl} />
                )}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {proposal.simulatedProgram ? (
                <Button
                  size="sm"
                  disabled={pending}
                  className="rounded-[8px] bg-[#19C19E] text-[#07092D] hover:bg-[#19C19E]/90"
                  onClick={() => run(() => simulatePaymentReceived(uuid), "Payment recorded — policy bound")}
                >
                  <CreditCard data-icon="inline-start" />
                  Mark paid (simulate Ascend)
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  className="rounded-[8px]"
                  disabled={pending}
                  onClick={() => run(() => refreshPaymentStatus(uuid), "Payment status checked")}
                >
                  <RefreshCw data-icon="inline-start" />
                  Check payment status
                </Button>
              )}
              <Button
                size="sm"
                variant="ghost"
                className="rounded-[8px]"
                disabled={pending}
                onClick={() => run(() => cancelCheckout(uuid), "Checkout cancelled")}
              >
                <X data-icon="inline-start" />
                Cancel checkout
              </Button>
            </div>
          </div>
        )}
      </StepCard>
    </div>
  );
}

function Check2({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-2">
      {ok ? (
        <Check className="size-4 text-[#19C19E]" strokeWidth={3} />
      ) : (
        <TriangleAlert className="size-4 text-amber-600" />
      )}
      <span className={ok ? "" : "text-muted-foreground"}>{children}</span>
    </li>
  );
}

function LinkRow({ label, url }: { label: string; url: string }) {
  return (
    <div className="flex items-center gap-2 rounded-[8px] border px-3 py-2 text-sm">
      <span className="text-muted-foreground w-40 shrink-0 text-xs">{label}</span>
      <span className="truncate font-mono text-xs">{url}</span>
      <Button
        variant="ghost"
        size="icon-sm"
        className="ml-auto"
        aria-label={`Copy ${label}`}
        onClick={() => {
          void navigator.clipboard.writeText(url).then(() => toast.success("Link copied"));
        }}
      >
        <Copy />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Open ${label}`}
        nativeButton={false}
        render={<a href={url} target="_blank" rel="noreferrer" />}
      >
        <ExternalLink />
      </Button>
    </div>
  );
}

function ModeNotice({ mode, setup }: { mode: BindWorkspace["modes"]["ascend"]; setup: BindSetup }) {
  if (mode === "live") return null;
  return (
    <div
      className={cn(
        "flex gap-2 rounded-[8px] border px-3 py-2.5 text-sm",
        mode === "unconfigured"
          ? "border-amber-300/60 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
          : "bg-muted/50",
      )}
    >
      {mode === "unconfigured" ? <TriangleAlert className="mt-0.5 size-4 shrink-0" /> : <Info className="mt-0.5 size-4 shrink-0" />}
      <div className="flex flex-col gap-1">
        <p className="font-medium">Ascend not configured</p>
        <p className={mode === "unconfigured" ? "" : "text-muted-foreground"}>
          {mode === "unconfigured"
            ? "Payments are off for this deployment. Ask an admin to add the Ascend keys."
            : "Checkout is simulated on this machine — no Ascend program is created."}
        </p>
        {setup.isAdmin && setup.ascendMissing.length > 0 && (
          <p className="text-muted-foreground text-xs">Missing: {setup.ascendMissing.join(", ")}</p>
        )}
      </div>
    </div>
  );
}
