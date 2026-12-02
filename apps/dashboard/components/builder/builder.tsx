"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, CircleDashed, FileText, Info } from "lucide-react";
import { toast } from "sonner";

import { FieldInput } from "@/components/builder/field-input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { saveBuilderAnswer, submitBuilder } from "@/lib/actions/builder";
import {
  BASE_LINE_LABEL,
  counts,
  flatten,
  isAnswered,
  isVisible,
  sectionProgress,
  type Answers,
  type AnswerValue,
  type BuilderField,
  type BuilderSection,
} from "@/lib/builder/logic";

const REVIEW = "review";

function humanize(key: string) {
  return key
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/^./, (c) => c.toUpperCase());
}

export type PropertyProgress = { done: number; total: number; missing: string[] };

export function Builder({
  uuid,
  productName,
  baseLines,
  needsReview,
  derivedFrom,
  sections,
  initialAnswers,
  initialStep,
  status,
  propertySlot,
  propertyProgress,
}: {
  uuid: string;
  productName: string;
  baseLines: string[];
  needsReview: boolean;
  derivedFrom: string | null;
  sections: BuilderSection[];
  initialAnswers: Answers;
  initialStep: string;
  status: string;
  propertySlot?: React.ReactNode;
  propertyProgress?: PropertyProgress;
}) {
  const router = useRouter();
  const [answers, setAnswers] = useState<Answers>(initialAnswers);
  const [step, setStepState] = useState(
    initialStep === REVIEW || sections.some((s) => s.key === initialStep) ? initialStep : sections[0]?.key ?? REVIEW,
  );
  const [saving, startSaving] = useTransition();
  const [submitting, startSubmit] = useTransition();

  const flat = useMemo(() => flatten(answers), [answers]);
  const progress = useMemo(
    () =>
      Object.fromEntries(
        sections.map((s) => [
          s.key,
          sectionProgress(s, answers, s.key === "propertyDetails" ? propertyProgress : undefined),
        ]),
      ),
    [sections, answers, propertyProgress],
  );
  const totals = Object.values(progress).reduce((a, p) => ({ done: a.done + p.done, total: a.total + p.total }), { done: 0, total: 0 });
  const pct = totals.total ? Math.round((totals.done / totals.total) * 100) : 100;

  function setStep(next: string) {
    setStepState(next);
    const url = new URL(window.location.href);
    url.searchParams.set("step", next);
    window.history.replaceState(null, "", url);
    window.scrollTo({ top: 0 });
  }

  function commit(sectionKey: string, fieldKey: string, value: AnswerValue) {
    const prev = answers;
    setAnswers((a) => ({ ...a, [sectionKey]: { ...(a[sectionKey] ?? {}), [fieldKey]: value } }));
    startSaving(async () => {
      try {
        await saveBuilderAnswer(uuid, sectionKey, fieldKey, value);
      } catch (e) {
        setAnswers(prev);
        toast.error(e instanceof Error ? e.message : "Couldn't save that answer");
      }
    });
  }

  const order = [...sections.map((s) => s.key), REVIEW];
  const idx = order.indexOf(step);
  const current = sections.find((s) => s.key === step);

  function onSubmit() {
    startSubmit(async () => {
      const res = await submitBuilder(uuid);
      if (res.ok) {
        toast.success("Submission complete and ready for markets");
        router.push(`/submissions/${uuid}`);
        router.refresh();
      } else {
        toast.error("Some required questions are still missing");
      }
    });
  }

  return (
    <div className="flex flex-col gap-0 lg:flex-row">
      {/* Stepper */}
      <aside className="border-b lg:sticky lg:top-0 lg:h-[calc(100svh-var(--header-height))] lg:w-72 lg:shrink-0 lg:border-r lg:border-b-0">
        <div className="space-y-4 p-4 lg:p-5">
          <div>
            <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">New submission</p>
            <h2 className="mt-0.5 text-base leading-snug font-semibold">{productName}</h2>
            <div className="mt-2 flex flex-wrap gap-1">
              {baseLines.map((b) => (
                <Badge key={b} variant="secondary" className="text-[10px]">
                  {BASE_LINE_LABEL[b] ?? b}
                </Badge>
              ))}
            </div>
          </div>
          <div>
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="text-muted-foreground">Required answered</span>
              <span className="font-medium tabular-nums">
                {totals.done}/{totals.total}
              </span>
            </div>
            <div className="bg-muted h-1.5 overflow-hidden rounded-full">
              <div className="h-full rounded-full bg-[#19C19E] transition-all" style={{ width: `${pct}%` }} />
            </div>
          </div>
          <nav aria-label="Submission sections" className="-mx-2 flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">
            {sections.map((s) => {
              const p = progress[s.key]!;
              const complete = p.done === p.total;
              return (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => setStep(s.key)}
                  aria-current={step === s.key ? "step" : undefined}
                  className={cn(
                    "flex shrink-0 items-center gap-2.5 rounded-[8px] px-2.5 py-2 text-left text-sm transition-colors",
                    step === s.key ? "bg-[#07092D]/5 font-semibold dark:bg-white/10" : "hover:bg-accent",
                  )}
                >
                  {complete ? (
                    <CheckCircle2 className="size-4 shrink-0 text-[#19C19E]" />
                  ) : (
                    <CircleDashed className="text-muted-foreground size-4 shrink-0" />
                  )}
                  <span className="flex-1 whitespace-nowrap lg:whitespace-normal">{s.title}</span>
                  <span className={cn("text-xs tabular-nums", complete ? "text-[#0C7460]" : "text-muted-foreground")}>
                    {p.done}/{p.total}
                  </span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setStep(REVIEW)}
              aria-current={step === REVIEW ? "step" : undefined}
              className={cn(
                "flex shrink-0 items-center gap-2.5 rounded-[8px] px-2.5 py-2 text-left text-sm transition-colors",
                step === REVIEW ? "bg-[#07092D]/5 font-semibold dark:bg-white/10" : "hover:bg-accent",
              )}
            >
              <FileText className="text-muted-foreground size-4 shrink-0" />
              <span className="flex-1">Review &amp; submit</span>
            </button>
          </nav>
          <p className="text-muted-foreground hidden text-xs lg:block">
            {saving ? "Saving…" : "Answers save as you go."}
          </p>
        </div>
      </aside>

      {/* Section */}
      <main className="min-w-0 flex-1">
        <div className="mx-auto max-w-3xl px-4 py-6 lg:px-8 lg:py-8">
          {needsReview && (
            <div className="mb-5 flex gap-2 rounded-[8px] border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
              <Info className="mt-0.5 size-4 shrink-0" />
              <span>
                This product&apos;s questions were set up from <b>{derivedFrom}</b> and still need a review against the
                carrier&apos;s requirements.
              </span>
            </div>
          )}

          {current ? (
            <SectionForm
              section={current}
              answers={answers}
              flat={flat}
              onCommit={commit}
              propertySlot={current.key === "propertyDetails" ? propertySlot : undefined}
              propertyMissing={current.key === "propertyDetails" ? propertyProgress?.missing : undefined}
            />
          ) : (
            <Review
              sections={sections}
              progress={progress}
              flat={flat}
              status={status}
              uuid={uuid}
              onGo={setStep}
              onSubmit={onSubmit}
              submitting={submitting}
            />
          )}

          {current && (
            <div className="mt-10 flex items-center justify-between border-t pt-5">
              <Button variant="outline" disabled={idx <= 0} onClick={() => setStep(order[idx - 1]!)}>
                <ArrowLeft data-icon="inline-start" />
                Back
              </Button>
              <Button onClick={() => setStep(order[idx + 1]!)}>
                {order[idx + 1] === REVIEW ? "Review" : "Next"}
                <ArrowRight data-icon="inline-end" />
              </Button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

function SectionForm({
  section,
  answers,
  flat,
  onCommit,
  propertySlot,
  propertyMissing,
}: {
  section: BuilderSection;
  answers: Answers;
  flat: Record<string, AnswerValue>;
  onCommit: (sectionKey: string, fieldKey: string, value: AnswerValue) => void;
  propertySlot?: React.ReactNode;
  propertyMissing?: string[];
}) {
  const values = answers[section.key] ?? {};
  const isProperty = section.key === "propertyDetails";
  const fields = isProperty ? [] : section.fields.filter((f) => isVisible(f, flat));

  // Group consecutive fields by their `group`.
  const groups: { key: string; fields: BuilderField[] }[] = [];
  for (const f of fields) {
    const g = f.group ?? "";
    const last = groups[groups.length - 1];
    if (last && last.key === g) last.fields.push(f);
    else groups.push({ key: g, fields: [f] });
  }

  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">{section.title}</h1>
      {isProperty ? (
        <div className="mt-6 space-y-4">
          <p className="text-muted-foreground text-sm">
            Add each location and its buildings. Every building needs its year built, square footage, construction type
            and insurable value. Occupancy, safeguards, roof and system updates feed the ACORD 140.
          </p>
          {propertyMissing && propertyMissing.length > 0 && (
            <ul className="rounded-[8px] border border-amber-300 bg-amber-50/60 px-4 py-2.5 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
              {propertyMissing.slice(0, 6).map((m) => (
                <li key={m}>• {m}</li>
              ))}
              {propertyMissing.length > 6 && <li>• and {propertyMissing.length - 6} more</li>}
            </ul>
          )}
          {propertySlot}
        </div>
      ) : (
        <div className="mt-6 space-y-8">
          {groups.map((g, gi) => (
            <section key={`${g.key}-${gi}`} className="space-y-5">
              {g.key && groups.length > 1 && (
                <h2 className="border-b pb-2 text-sm font-semibold tracking-wide text-[#07092D] uppercase dark:text-white">
                  {humanize(g.key)}
                </h2>
              )}
              {g.fields.map((f) => {
                const id = `q-${section.key}-${f.key}`;
                const v = values[f.key];
                const missing = counts(f) && !isAnswered(f, v);
                const splitSource =
                  f.type === "percentSplit"
                    ? section.fields
                        .slice(0, section.fields.indexOf(f))
                        .reverse()
                        .find((x) => x.type === "multiselect")
                    : undefined;
                const splitItems = splitSource && Array.isArray(values[splitSource.key]) ? (values[splitSource.key] as string[]) : undefined;
                return (
                  <div key={f.key} className="space-y-1.5">
                    <label id={`${id}-label`} htmlFor={id} className="block text-sm font-medium">
                      {f.label}
                      {counts(f) && <span className="ml-0.5 text-red-600">*</span>}
                    </label>
                    {f.helper && !/pathpoint/i.test(f.helper) && (
                      <p className="text-muted-foreground -mt-0.5 text-xs">{f.helper}</p>
                    )}
                    <FieldInput
                      id={id}
                      field={f}
                      value={v}
                      missing={missing}
                      splitItems={splitItems}
                      onCommit={(nv) => onCommit(section.key, f.key, nv)}
                    />
                  </div>
                );
              })}
            </section>
          ))}
          {fields.length === 0 && <p className="text-muted-foreground text-sm">Nothing to answer here for this risk.</p>}
        </div>
      )}
    </div>
  );
}

function Review({
  sections,
  progress,
  flat,
  status,
  uuid,
  onGo,
  onSubmit,
  submitting,
}: {
  sections: BuilderSection[];
  progress: Record<string, ReturnType<typeof sectionProgress>>;
  flat: Record<string, AnswerValue>;
  status: string;
  uuid: string;
  onGo: (step: string) => void;
  onSubmit: () => void;
  submitting: boolean;
}) {
  const outstanding = sections
    .map((s) => {
      const p = progress[s.key]!;
      return {
        s,
        items: [...p.missing.filter((f) => isVisible(f, flat)).map((f) => f.label), ...p.extraMissing],
      };
    })
    .filter((x) => x.items.length > 0);
  const ready = outstanding.length === 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Review &amp; submit</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          {ready
            ? "Every required question is answered. Submitting marks this submission ready to send to markets."
            : "Finish these before submitting. Optional questions can be left blank."}
        </p>
      </div>

      {!ready && (
        <div className="rounded-[16px] border border-red-200 bg-red-50/70 p-4 dark:border-red-500/30 dark:bg-red-500/10">
          <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-red-800 dark:text-red-200">
            <AlertCircle className="size-4" />
            Required information is incomplete
          </p>
          <div className="space-y-3">
            {outstanding.map(({ s, items }) => (
              <div key={s.key} className="rounded-[8px] bg-white/80 p-3 dark:bg-black/20">
                <div className="mb-1.5 flex items-center justify-between gap-3">
                  <span className="text-sm font-medium">{s.title}</span>
                  <Button size="sm" variant="outline" onClick={() => onGo(s.key)}>
                    Finish {s.title}
                  </Button>
                </div>
                <ul className="text-muted-foreground space-y-0.5 text-xs">
                  {items.slice(0, 8).map((m) => (
                    <li key={m}>• {m}</li>
                  ))}
                  {items.length > 8 && <li>• and {items.length - 8} more</li>}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-2 sm:grid-cols-2">
        {sections.map((s) => {
          const p = progress[s.key]!;
          return (
            <button
              key={s.key}
              type="button"
              onClick={() => onGo(s.key)}
              className="hover:bg-accent flex items-center justify-between rounded-[8px] border px-3 py-2.5 text-left text-sm"
            >
              <span>{s.title}</span>
              <span className={cn("tabular-nums", p.done === p.total ? "text-[#0C7460]" : "text-muted-foreground")}>
                {p.done}/{p.total}
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-3 border-t pt-5">
        <Button onClick={onSubmit} disabled={!ready || submitting}>
          {submitting && <Spinner data-icon="inline-start" />}
          {status === "draft" ? "Submit" : "Save & return"}
        </Button>
        <Button variant="outline" nativeButton={false} render={<Link href={`/submissions/${uuid}?tab=forms`} />}>
          Preview ACORD forms
        </Button>
      </div>
    </div>
  );
}
