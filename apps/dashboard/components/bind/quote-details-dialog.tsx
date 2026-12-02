"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";

import { useAction } from "@/components/bind/use-action";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { updateQuoteDetails } from "@/lib/actions/bind";
import { type BindQuote } from "@/lib/bind/load";
import { BIND_LINES, type BindLine } from "@/lib/bind/quote-details";
import { cn } from "@/lib/utils";

const TAG_SUGGESTIONS = [
  "Excludes wind",
  "Includes wind",
  "With modifications",
  "Excess coverage available",
  "Admitted",
  "Non-admitted",
  "TRIA available",
];

const LIMIT_LABELS = ["Per Occ/Gen agg", "Building limit", "Total insured value", "Each occurrence"];

export function QuoteDetailsDialog({
  quote,
  open,
  onOpenChange,
}: {
  quote: BindQuote;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [line, setLine] = useState<BindLine>(quote.details.line);
  const [limits, setLimits] = useState(quote.details.limits);
  const [limitsLabel, setLimitsLabel] = useState(quote.details.limitsLabel);
  const [deductible, setDeductible] = useState(quote.details.deductible);
  const [amBest, setAmBest] = useState(quote.details.amBestRating);
  const [tags, setTags] = useState<string[]>(quote.details.tags);
  const [tagDraft, setTagDraft] = useState("");
  const { pending, run } = useAction();

  useEffect(() => {
    if (!open) return;
    setLine(quote.details.line);
    setLimits(quote.details.limits);
    setLimitsLabel(quote.details.limitsLabel);
    setDeductible(quote.details.deductible);
    setAmBest(quote.details.amBestRating);
    setTags(quote.details.tags);
    setTagDraft("");
  }, [open, quote.details]);

  function addTag(t: string) {
    const v = t.trim();
    if (!v || tags.some((x) => x.toLowerCase() === v.toLowerCase())) return;
    setTags([...tags, v]);
    setTagDraft("");
  }

  function save(e: React.FormEvent) {
    e.preventDefault();
    run(
      () =>
        updateQuoteDetails(quote.id, {
          line,
          limits,
          limitsLabel,
          deductible,
          amBestRating: amBest,
          tags: tagDraft.trim() ? [...tags, tagDraft.trim()] : tags,
        }),
      "Option updated",
      () => onOpenChange(false),
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={save} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{quote.carrierName} option</DialogTitle>
            <DialogDescription>
              How this quote is grouped and described on the bind page and in the Request to Bind.
            </DialogDescription>
          </DialogHeader>

          <FieldGroup>
            <Field>
              <FieldLabel>Line</FieldLabel>
              <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Line">
                {BIND_LINES.map((l) => (
                  <button
                    key={l.key}
                    type="button"
                    role="radio"
                    aria-checked={line === l.key}
                    onClick={() => setLine(l.key)}
                    className={cn(
                      "rounded-[8px] border px-2.5 py-1 text-xs font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-[#19C19E]/40",
                      line === l.key
                        ? "border-[#07092D] bg-[#07092D] text-white dark:border-[#19C19E] dark:bg-[#19C19E] dark:text-[#07092D]"
                        : "hover:bg-accent",
                    )}
                  >
                    {l.short}
                  </button>
                ))}
              </div>
              <FieldDescription>
                Package replaces standalone GL and Property when selected, and vice versa.
              </FieldDescription>
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="qd-limits">Limits</FieldLabel>
                <Input id="qd-limits" value={limits} placeholder="$1M/$2M" onChange={(e) => setLimits(e.target.value)} />
              </Field>
              <Field>
                <FieldLabel htmlFor="qd-limits-label">Limits describe</FieldLabel>
                <Input
                  id="qd-limits-label"
                  value={limitsLabel}
                  list="qd-limit-labels"
                  placeholder="Per Occ/Gen agg"
                  onChange={(e) => setLimitsLabel(e.target.value)}
                />
                <datalist id="qd-limit-labels">
                  {LIMIT_LABELS.map((l) => (
                    <option key={l} value={l} />
                  ))}
                </datalist>
              </Field>
              <Field>
                <FieldLabel htmlFor="qd-ded">Deductible</FieldLabel>
                <Input id="qd-ded" value={deductible} placeholder="$1,000" onChange={(e) => setDeductible(e.target.value)} />
              </Field>
              <Field>
                <FieldLabel htmlFor="qd-ambest">AM Best rating</FieldLabel>
                <Input id="qd-ambest" value={amBest} placeholder="A+" onChange={(e) => setAmBest(e.target.value)} />
              </Field>
            </div>

            <Field>
              <FieldLabel htmlFor="qd-tag">Tags</FieldLabel>
              {tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {tags.map((t) => (
                    <span key={t} className="bg-muted inline-flex items-center gap-1 rounded-[8px] px-2 py-0.5 text-xs">
                      {t}
                      <button
                        type="button"
                        aria-label={`Remove ${t}`}
                        onClick={() => setTags(tags.filter((x) => x !== t))}
                        className="text-muted-foreground hover:text-foreground"
                      >
                        <X className="size-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <Input
                id="qd-tag"
                value={tagDraft}
                placeholder="Type a tag and press Enter"
                onChange={(e) => setTagDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addTag(tagDraft);
                  }
                }}
              />
              <div className="flex flex-wrap gap-1.5">
                {TAG_SUGGESTIONS.filter((s) => !tags.includes(s)).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => addTag(s)}
                    className="text-muted-foreground hover:border-[#19C19E] hover:text-foreground rounded-[8px] border border-dashed px-2 py-0.5 text-xs"
                  >
                    + {s}
                  </button>
                ))}
              </div>
            </Field>
          </FieldGroup>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={pending}
              className="bg-[#07092D] text-white hover:bg-[#07092D]/90 dark:bg-[#19C19E] dark:text-[#07092D]"
            >
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
