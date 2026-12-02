"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, Check, Plus, Trash2 } from "lucide-react";

import { EsignPanel } from "@/components/bind/esign-panel";
import { useAction } from "@/components/bind/use-action";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  addSubjectivities,
  removeSubjectivity,
  saveInsuredContact,
  updateSubjectivity,
} from "@/lib/actions/bind";
import { type BindDocKey } from "@/lib/bind/doc-labels";
import { type BindQuote, type BindWorkspace } from "@/lib/bind/load";
import { type BindProgress, type BindSetup } from "@/lib/bind/progress";
import {
  bindLineLabel,
  COMMON_SUBJECTIVITIES,
  type Subjectivity,
  type SubjectivityStatus,
} from "@/lib/bind/quote-details";
import { cn } from "@/lib/utils";

export function SubjectivitiesStep({
  ws,
  progress,
  applicableDocs,
  setup,
}: {
  ws: BindWorkspace;
  progress: BindProgress;
  applicableDocs: BindDocKey[];
  setup: BindSetup;
}) {
  const selected = ws.quotes.filter((q) => q.selected);
  if (selected.length === 0) {
    return (
      <StepCard n={1} title="Pick coverage first">
        <p className="text-muted-foreground text-sm">
          Subjectivities come from the options you select.{" "}
          <Link className="underline underline-offset-4" href={`/submissions/${ws.submission.uuid}/bind?step=options`}>
            Explore options
          </Link>
          .
        </p>
      </StepCard>
    );
  }

  const effective = selected
    .map((q) => q.effectiveDate)
    .filter(Boolean)
    .sort()[0];

  return (
    <div className="flex flex-col gap-4">
      <StepCard
        n={1}
        title="Insured contact"
        done={!!ws.primaryContact.name && !!ws.primaryContact.email}
      >
        <ContactForm ws={ws} />
      </StepCard>

      <StepCard n={2} title="Confirm information" done>
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground text-xs">Requested effective date</dt>
            <dd className="font-medium">{effective ?? "Not set"}</dd>
            <dd className="text-muted-foreground mt-1 text-xs">
              Request to bind on or before this date so it can be honored.
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-xs">Signing producer</dt>
            <dd className="font-medium">{ws.producer?.name || "Unassigned"}</dd>
            {!ws.producer && (
              <dd className="text-muted-foreground mt-1 text-xs">
                Assign a producer on the submission&apos;s Overview tab.
              </dd>
            )}
          </div>
        </dl>
      </StepCard>

      <StepCard
        n={3}
        title="Carrier subjectivities"
        done={progress.totalSubjectivities > 0 && progress.openSubjectivities === 0}
        aside={
          progress.totalSubjectivities > 0
            ? `${progress.totalSubjectivities - progress.openSubjectivities}/${progress.totalSubjectivities} satisfied`
            : undefined
        }
      >
        <div className="flex flex-col gap-6">
          {selected.map((q) => (
            <QuoteSubjectivities key={q.id} q={q} />
          ))}
        </div>
      </StepCard>

      <StepCard n={4} title="Sign documents" done={progress.signed}>
        <EsignPanel ws={ws} progress={progress} applicableDocs={applicableDocs} setup={setup} />
      </StepCard>

      <div className="flex items-center justify-between gap-3 rounded-[16px] border bg-muted/30 px-4 py-3">
        <p className="text-muted-foreground text-sm">
          {progress.done.subjectivities
            ? "All set — collect payment next."
            : progress.openSubjectivities > 0
              ? `${progress.openSubjectivities} subjectivit${progress.openSubjectivities === 1 ? "y" : "ies"} still open.`
              : progress.signed
                ? "Ready for payment."
                : "Waiting on the insured's signature."}
        </p>
        <Button
          nativeButton={false}
          render={<Link href={`/submissions/${ws.submission.uuid}/bind?step=pay`} />}
          className="rounded-[8px] bg-[#07092D] text-white hover:bg-[#07092D]/90 dark:bg-[#19C19E] dark:text-[#07092D]"
        >
          Continue to pay
          <ArrowRight data-icon="inline-end" />
        </Button>
      </div>
    </div>
  );
}

export function StepCard({
  n,
  title,
  done,
  aside,
  children,
}: {
  n: number;
  title: string;
  done?: boolean;
  aside?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-[16px] border bg-card">
      <header className="flex items-center gap-3 border-b px-4 py-3">
        <span
          className={cn(
            "flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
            done
              ? "bg-[#19C19E] text-[#07092D]"
              : "bg-[#07092D]/5 text-[#07092D] dark:bg-white/10 dark:text-white",
          )}
        >
          {done ? <Check className="size-3.5" strokeWidth={3} /> : n}
        </span>
        <h2 className="font-semibold text-[#07092D] dark:text-white">{title}</h2>
        {aside && <span className="text-muted-foreground ml-auto text-xs tabular-nums">{aside}</span>}
      </header>
      <div className="p-4">{children}</div>
    </section>
  );
}

function ContactForm({ ws }: { ws: BindWorkspace }) {
  const c = ws.primaryContact;
  const [name, setName] = useState(c.name);
  const [email, setEmail] = useState(c.email);
  const [phone, setPhone] = useState(c.phone);
  const { pending, run } = useAction();
  useEffect(() => {
    setName(c.name);
    setEmail(c.email);
    setPhone(c.phone);
  }, [c.name, c.email, c.phone]);
  const dirty = name !== c.name || email !== c.email || phone !== c.phone;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(() => saveInsuredContact(ws.submission.uuid, { name, email, phone }), "Contact saved");
      }}
      className="flex flex-col gap-3"
    >
      <FieldDescription>
        This contact receives the DocuSign envelope and the payment link.
      </FieldDescription>
      <FieldGroup className="grid gap-3 sm:grid-cols-3">
        <Field>
          <FieldLabel htmlFor="ic-name">Name</FieldLabel>
          <Input id="ic-name" value={name} autoComplete="off" onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field>
          <FieldLabel htmlFor="ic-email">Email</FieldLabel>
          <Input id="ic-email" type="email" value={email} autoComplete="off" onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field>
          <FieldLabel htmlFor="ic-phone">Phone</FieldLabel>
          <Input id="ic-phone" type="tel" value={phone} autoComplete="off" onChange={(e) => setPhone(e.target.value)} />
        </Field>
      </FieldGroup>
      {dirty && (
        <div className="flex justify-end">
          <Button type="submit" size="sm" disabled={pending} className="rounded-[8px]">
            Save contact
          </Button>
        </div>
      )}
    </form>
  );
}

const STATUS_OPTIONS: { key: SubjectivityStatus; label: string }[] = [
  { key: "open", label: "Open" },
  { key: "received", label: "Received" },
  { key: "waived", label: "Waived" },
];

function QuoteSubjectivities({ q }: { q: BindQuote }) {
  const [draft, setDraft] = useState("");
  const { pending, run } = useAction();
  const subs = q.details.subjectivities;
  const suggestions = COMMON_SUBJECTIVITIES.filter(
    (s) => !subs.some((x) => x.text.toLowerCase() === s.toLowerCase()),
  );

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm font-medium">
        {q.carrierName}
        <span className="text-muted-foreground font-normal"> · {bindLineLabel(q.details.line)}</span>
      </p>

      {subs.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          No subjectivities recorded. Add the conditions from the carrier&apos;s quote letter.
        </p>
      ) : (
        <ol className="flex flex-col gap-2">
          {subs.map((s, i) => (
            <SubjectivityRow key={s.id} index={i + 1} s={s} quoteId={q.id} />
          ))}
        </ol>
      )}

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!draft.trim()) return;
          run(() => addSubjectivities(q.id, [draft]), undefined, () => setDraft(""));
        }}
      >
        <Input
          value={draft}
          placeholder="Add a subjectivity from the quote letter"
          aria-label={`Add a subjectivity for ${q.carrierName}`}
          onChange={(e) => setDraft(e.target.value)}
        />
        <Button type="submit" variant="outline" disabled={pending || !draft.trim()} className="rounded-[8px]">
          <Plus data-icon="inline-start" />
          Add
        </Button>
      </form>
      {suggestions.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {suggestions.map((s) => (
            <button
              key={s}
              type="button"
              disabled={pending}
              onClick={() => run(() => addSubjectivities(q.id, [s]))}
              className="text-muted-foreground hover:border-[#19C19E] hover:text-foreground rounded-[8px] border border-dashed px-2 py-0.5 text-xs"
            >
              + {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function SubjectivityRow({
  index,
  s,
  quoteId,
}: {
  index: number;
  s: Subjectivity;
  quoteId: number;
}) {
  const { pending, run } = useAction();
  const [note, setNote] = useState(s.note);
  useEffect(() => setNote(s.note), [s.note]);

  return (
    <li
      className={cn(
        "flex flex-col gap-2 rounded-[8px] border px-3 py-2.5",
        s.status !== "open" && "bg-muted/40",
        pending && "opacity-60",
      )}
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <p className={cn("flex-1 text-sm", s.status === "waived" && "text-muted-foreground line-through")}>
          <span className="text-muted-foreground mr-1.5 tabular-nums">{index}.</span>
          {s.text}
        </p>
        <div className="flex items-center gap-1">
          <div role="radiogroup" aria-label="Status" className="flex rounded-[8px] border p-0.5">
            {STATUS_OPTIONS.map((o) => (
              <button
                key={o.key}
                type="button"
                role="radio"
                aria-checked={s.status === o.key}
                disabled={pending}
                onClick={() =>
                  s.status !== o.key && run(() => updateSubjectivity(quoteId, s.id, { status: o.key }))
                }
                className={cn(
                  "rounded-[6px] px-2 py-0.5 text-xs font-medium transition-colors",
                  s.status === o.key
                    ? o.key === "open"
                      ? "bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200"
                      : "bg-[#19C19E]/15 text-[#0C7460] dark:text-[#19C19E]"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {o.label}
              </button>
            ))}
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Remove subjectivity"
            disabled={pending}
            onClick={() => run(() => removeSubjectivity(quoteId, s.id))}
          >
            <Trash2 />
          </Button>
        </div>
      </div>
      <Input
        value={note}
        placeholder="Note (optional)"
        aria-label="Note"
        className="h-8 text-xs"
        onChange={(e) => setNote(e.target.value)}
        onBlur={() => note !== s.note && run(() => updateSubjectivity(quoteId, s.id, { note }))}
      />
      {s.updatedBy && s.updatedAt && (
        <p className="text-muted-foreground text-[11px]">
          {s.status === "open" ? "Updated" : s.status === "received" ? "Marked received" : "Waived"} by {s.updatedBy} ·{" "}
          {new Date(s.updatedAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
        </p>
      )}
    </li>
  );
}
