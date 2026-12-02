"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { ArrowRight, Search } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { createBuilderSubmission, setSubmissionProduct } from "@/lib/actions/builder";
import { BASE_LINE_LABEL, type ProductSummary } from "@/lib/builder/logic";

/**
 * Pick the product (line-of-business combination for a segment) a submission
 * is built for. "new" mode also asks for the insured's name and creates the
 * submission; "assign" mode sets the product on an existing submission.
 */
export function ProductPicker({
  products,
  mode,
  submissionUuid,
}: {
  products: ProductSummary[];
  mode: "new" | "assign";
  submissionUuid?: string;
}) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [line, setLine] = useState<string>("all");
  const [picked, setPicked] = useState<ProductSummary | null>(null);
  const [name, setName] = useState("");
  const [pending, start] = useTransition();

  const lines = ["all", "GL", "PROPERTY", "PACKAGE", "EXCESS", "CYBER"];
  const shown = useMemo(
    () =>
      products.filter(
        (p) =>
          (line === "all" || p.baseLines.includes(line)) &&
          (!q.trim() || `${p.name} ${p.segment}`.toLowerCase().includes(q.trim().toLowerCase())),
      ),
    [products, q, line],
  );
  const bySegment = useMemo(() => {
    const m = new Map<string, ProductSummary[]>();
    for (const p of shown) m.set(p.segment || "Other", [...(m.get(p.segment || "Other") ?? []), p]);
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [shown]);

  function go(p: ProductSummary) {
    if (mode === "assign" && submissionUuid) {
      start(async () => {
        try {
          await setSubmissionProduct(submissionUuid, p.key);
          router.refresh();
        } catch (e) {
          toast.error(e instanceof Error ? e.message : "Couldn't set the product");
        }
      });
      return;
    }
    setPicked(p);
  }

  function create(e: React.FormEvent) {
    e.preventDefault();
    if (!picked) return;
    start(async () => {
      try {
        const { uuid } = await createBuilderSubmission({ productKey: picked.key, insuredName: name });
        router.push(`/submissions/${uuid}/builder`);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Couldn't start the submission");
      }
    });
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 lg:px-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          {mode === "new" ? "Start a submission" : "Choose the product for this submission"}
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Each product asks exactly the questions its carriers need. Pick the one that matches the risk.
        </p>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search products or segments" className="pl-9" />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {lines.map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => setLine(l)}
              aria-pressed={line === l}
              className={cn(
                "h-8 rounded-full border px-3 text-xs font-medium transition-colors",
                line === l ? "border-[#07092D] bg-[#07092D] text-white dark:border-[#19C19E] dark:bg-[#19C19E] dark:text-[#07092D]" : "hover:bg-accent",
              )}
            >
              {l === "all" ? "All lines" : BASE_LINE_LABEL[l]}
            </button>
          ))}
        </div>
      </div>

      {picked && (
        <form onSubmit={create} className="flex flex-col gap-3 rounded-[16px] border border-[#19C19E]/40 bg-[#19C19E]/5 p-4 sm:flex-row sm:items-end">
          <div className="flex-1 space-y-1.5">
            <label htmlFor="insured" className="text-sm font-medium">
              Named insured for <span className="text-[#0C7460]">{picked.name}</span>
            </label>
            <Input id="insured" autoFocus required value={name} onChange={(e) => setName(e.target.value)} placeholder="Business or person on the policy" />
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={() => setPicked(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending || !name.trim()}>
              {pending && <Spinner data-icon="inline-start" />}
              Start
              <ArrowRight data-icon="inline-end" />
            </Button>
          </div>
        </form>
      )}

      {bySegment.map(([segment, list]) => (
        <section key={segment} className="space-y-2.5">
          <h2 className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">{segment}</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {list.map((p) => (
              <button
                key={p.key}
                type="button"
                disabled={pending}
                onClick={() => go(p)}
                className={cn(
                  "group bg-card flex flex-col gap-2 rounded-[16px] border p-4 text-left shadow-[0_2px_8px_rgba(7,9,45,0.06)] transition-colors hover:border-[#19C19E]",
                  picked?.key === p.key && "border-[#19C19E] ring-2 ring-[#19C19E]/20",
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-sm leading-snug font-semibold">{p.name}</span>
                  <ArrowRight className="text-muted-foreground size-4 shrink-0 transition-transform group-hover:translate-x-0.5" />
                </div>
                <div className="flex flex-wrap gap-1">
                  {p.baseLines.map((b) => (
                    <Badge key={b} variant="secondary" className="text-[10px]">
                      {BASE_LINE_LABEL[b] ?? b}
                    </Badge>
                  ))}
                  {p.needsReview && (
                    <Badge variant="outline" className="border-amber-300 text-[10px] text-amber-800">
                      Needs review
                    </Badge>
                  )}
                </div>
                <p className="text-muted-foreground text-xs">
                  {p.sectionTitles.join(" · ")} · {p.requiredCount} required
                </p>
              </button>
            ))}
          </div>
        </section>
      ))}
      {shown.length === 0 && <p className="text-muted-foreground text-sm">No products match.</p>}
    </div>
  );
}
