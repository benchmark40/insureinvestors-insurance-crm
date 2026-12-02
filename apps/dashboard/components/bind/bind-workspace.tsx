"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { ArrowLeft, Check } from "lucide-react";

import { BindRail } from "@/components/bind/bind-rail";
import { ExploreOptions } from "@/components/bind/explore-options";
import { PayStep } from "@/components/bind/pay-step";
import { PolicyStep } from "@/components/bind/policy-step";
import { SubjectivitiesStep } from "@/components/bind/subjectivities-step";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { type BindDocKey } from "@/lib/bind/doc-labels";
import { type BindWorkspace } from "@/lib/bind/load";
import {
  BIND_STEPS,
  type BindProgress,
  type BindSetup,
  type BindStep,
} from "@/lib/bind/progress";
import { cn } from "@/lib/utils";


export function BindWorkspaceView({
  ws,
  step,
  progress,
  applicableDocs,
  setup,
}: {
  ws: BindWorkspace;
  step: BindStep;
  progress: BindProgress;
  applicableDocs: BindDocKey[];
  setup: BindSetup;
}) {
  const base = `/submissions/${ws.submission.uuid}/bind`;

  // Pin the step in the URL. Without it the page opens on the first unfinished
  // step, and every revalidation (e.g. selecting an option) would jump ahead.
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  useEffect(() => {
    if (!search.get("step")) {
      router.replace(`${pathname}?step=${step}`, { scroll: false });
    }
  }, [router, pathname, search, step]);
  const status = progress.bound
    ? "Bound"
    : progress.paid
      ? "Paid"
      : ws.proposal?.status === "presented"
        ? "Awaiting payment"
        : progress.envelopeOut
          ? "Out for signature"
          : ws.submission.status;

  return (
    <div className="flex flex-col gap-5 px-4 py-5 lg:px-6">
      <div className="flex flex-col gap-3 border-b pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1">
          <Button
            variant="ghost"
            size="sm"
            className="-ml-2 self-start"
            nativeButton={false}
            render={<Link href={`/submissions/${ws.submission.uuid}?tab=carriers`} />}
          >
            <ArrowLeft data-icon="inline-start" />
            Submission
          </Button>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight text-[#07092D] dark:text-white">
              {ws.submission.insuredName}
            </h1>
            <Badge variant="outline" className="rounded-[8px] uppercase">
              {status}
            </Badge>
          </div>
          <p className="text-muted-foreground text-sm">{ws.submission.productLabel}</p>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-6">
          <Stepper base={base} step={step} progress={progress} />

          {step === "options" && <ExploreOptions ws={ws} progress={progress} />}
          {step === "subjectivities" && (
            <SubjectivitiesStep
              ws={ws}
              progress={progress}
              applicableDocs={applicableDocs}
              setup={setup}
            />
          )}
          {step === "pay" && <PayStep ws={ws} progress={progress} setup={setup} />}
          {step === "policy" && <PolicyStep ws={ws} progress={progress} />}
        </div>

        <BindRail ws={ws} applicableDocs={applicableDocs} />
      </div>
    </div>
  );
}

function Stepper({
  base,
  step,
  progress,
}: {
  base: string;
  step: BindStep;
  progress: BindProgress;
}) {
  const currentIndex = BIND_STEPS.findIndex((s) => s.key === step);
  return (
    <nav aria-label="Bind steps" className="px-1">
      <ol className="flex items-start">
        {BIND_STEPS.map((s, i) => {
          const done = progress.done[s.key];
          const active = s.key === step;
          return (
            <li key={s.key} className="relative flex flex-1 flex-col items-center">
              {i > 0 && (
                <span
                  aria-hidden
                  className={cn(
                    "absolute top-3 right-1/2 h-0.5 w-full -translate-y-1/2",
                    i <= currentIndex || done
                      ? "bg-[#07092D] dark:bg-[#19C19E]"
                      : "bg-border",
                  )}
                />
              )}
              <Link
                href={`${base}?step=${s.key}`}
                aria-current={active ? "step" : undefined}
                className="group relative z-10 flex flex-col items-center gap-2 outline-none"
              >
                <span
                  className={cn(
                    "flex size-6 items-center justify-center rounded-full border-2 transition-colors",
                    done
                      ? "border-[#07092D] bg-[#07092D] text-white dark:border-[#19C19E] dark:bg-[#19C19E] dark:text-[#07092D]"
                      : active
                        ? "border-[#07092D] bg-background dark:border-[#19C19E]"
                        : "border-border bg-muted",
                    "group-focus-visible:ring-3 group-focus-visible:ring-[#19C19E]/40",
                  )}
                >
                  {done ? (
                    <Check className="size-3.5" strokeWidth={3} />
                  ) : active ? (
                    <span className="size-2 rounded-full bg-[#07092D] dark:bg-[#19C19E]" />
                  ) : null}
                </span>
                <span
                  className={cn(
                    "text-center text-xs sm:text-sm",
                    active
                      ? "font-semibold text-[#07092D] dark:text-white"
                      : "text-muted-foreground group-hover:text-foreground",
                    done && !active && "underline-offset-4 group-hover:underline",
                  )}
                >
                  {s.label}
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
