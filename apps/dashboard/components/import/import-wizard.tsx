"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { FileSpreadsheet, Upload } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import {
  importChunk,
  type ChunkResult,
  type ImportOptions,
} from "@/lib/actions/import";
import {
  FIELDS,
  applyMapping,
  autoMap,
  type FieldKey,
  type Mapping,
} from "@/lib/import/fields";
import { carrierKey } from "@/lib/import/normalize";
import { readSpreadsheet, type ParsedSheet } from "@/lib/import/read-file";

const CHUNK = 200;

const selectClass =
  "border-input bg-background h-8 w-full rounded-md border px-2 text-sm shadow-xs focus-visible:ring-ring/50 focus-visible:ring-[3px] focus-visible:outline-none disabled:opacity-50";

type Summary = {
  rows: number;
  customersCreated: number;
  customersUpdated: number;
  policiesCreated: number;
  policiesUpdated: number;
  policiesSkipped: number;
  locationsCreated: number;
  locationsUpdated: number;
  locationsSkipped: number;
  rowsSkipped: number;
  newCarriers: string[];
  unmatchedProducers: [string, number][];
  assigned: [string, number][];
  issues: { line: number; message: string }[];
};

function summarize(results: ChunkResult[]): Summary {
  const created = new Set<string>();
  const updated = new Set<string>();
  const carriers = new Map<string, string>();
  const unmatched = new Map<string, number>();
  const assigned = new Map<string, number>();
  const s = {
    rows: 0, policiesCreated: 0, policiesUpdated: 0, policiesSkipped: 0, rowsSkipped: 0,
    locationsCreated: 0, locationsUpdated: 0, locationsSkipped: 0,
    issues: [] as Summary["issues"],
  };
  for (const r of results) {
    r.customersCreated.forEach((k) => created.add(k));
    r.customersUpdated.forEach((k) => updated.add(k));
    r.newCarriers.forEach((c) => { if (!carriers.has(carrierKey(c))) carriers.set(carrierKey(c), c); });
    for (const [k, v] of Object.entries(r.unmatchedProducers)) unmatched.set(k, (unmatched.get(k) ?? 0) + v);
    for (const [k, v] of Object.entries(r.assigned)) assigned.set(k, (assigned.get(k) ?? 0) + v);
    s.rows += r.rows;
    s.policiesCreated += r.policiesCreated;
    s.policiesUpdated += r.policiesUpdated;
    s.policiesSkipped += r.policiesSkipped;
    s.rowsSkipped += r.rowsSkipped;
    s.locationsCreated += r.locationsCreated;
    s.locationsUpdated += r.locationsUpdated;
    s.locationsSkipped += r.locationsSkipped;
    if (s.issues.length < 200) s.issues.push(...r.issues.slice(0, 200 - s.issues.length));
  }
  return {
    ...s,
    customersCreated: created.size,
    customersUpdated: [...updated].filter((k) => !created.has(k)).length,
    newCarriers: [...carriers.values()].sort((a, b) => a.localeCompare(b)),
    unmatchedProducers: [...unmatched].sort((a, b) => b[1] - a[1]),
    assigned: [...assigned].sort((a, b) => b[1] - a[1]),
  };
}

export function ImportWizard({ team }: { team: string[] }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [sheets, setSheets] = useState<ParsedSheet[]>([]);
  const [sheetIdx, setSheetIdx] = useState(0);
  const [mapping, setMapping] = useState<Mapping>({});
  const [options, setOptions] = useState<ImportOptions>({
    includeProspects: false,
    overwriteAgents: false,
    createCarriers: true,
  });
  const [busy, setBusy] = useState<null | "reading" | "checking" | "importing">(null);
  const [progress, setProgress] = useState(0);
  const [preview, setPreview] = useState<Summary | null>(null);
  const [done, setDone] = useState<Summary | null>(null);

  const sheet = sheets[sheetIdx];
  const sample = sheet?.rows[0] ?? [];
  const rows = useMemo(
    () => (sheet ? applyMapping(sheet.rows, mapping, sheet.headerRow + 1) : []),
    [sheet, mapping],
  );

  function reset() {
    setPreview(null);
    setDone(null);
    setProgress(0);
  }

  async function onFile(f: File | undefined) {
    if (!f) return;
    reset();
    setBusy("reading");
    try {
      const parsed = await readSpreadsheet(f);
      if (!parsed.length) throw new Error("No table found in that file.");
      setFileName(f.name);
      setSheets(parsed);
      setSheetIdx(0);
      setMapping(autoMap(parsed[0]!.headers));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't read that file.");
    } finally {
      setBusy(null);
    }
  }

  function pickSheet(i: number) {
    setSheetIdx(i);
    setMapping(autoMap(sheets[i]!.headers));
    reset();
  }

  async function run(dryRun: boolean) {
    if (mapping.customerName === undefined && mapping.customerNumber === undefined) {
      toast.error("Map at least the customer name or customer number column.");
      return;
    }
    setBusy(dryRun ? "checking" : "importing");
    setProgress(0);
    const results: ChunkResult[] = [];
    try {
      for (let i = 0; i < rows.length; i += CHUNK) {
        results.push(await importChunk({ rows: rows.slice(i, i + CHUNK), options, dryRun }));
        setProgress(Math.min(rows.length, i + CHUNK) / rows.length);
      }
      const s = summarize(results);
      if (dryRun) setPreview(s);
      else {
        setDone(s);
        toast.success("Import finished");
      }
    } catch (e) {
      const at = results.length * CHUNK;
      toast.error(
        `${e instanceof Error ? e.message : "Import failed"}${dryRun ? "" : ` (stopped near row ${at + 1}; running the import again is safe)`}`,
      );
    } finally {
      setBusy(null);
    }
  }

  const mapped = (k: FieldKey) => mapping[k] !== undefined;

  return (
    <div className="space-y-8 px-6 py-6">
      {/* 1. file */}
      <section className="space-y-3">
        <h3 className="text-base font-semibold">1. Choose the export</h3>
        <p className="text-muted-foreground text-sm">
          In AMS360, run a customer or policy report (for example <b>Active Clients</b> or{" "}
          <b>Policy Expiration</b>, or <b>Policy Locations</b> for insured addresses) and save it as Excel
          or CSV. One row per customer, or one row
          per policy with the customer columns repeated, both work. Import the policy list
          first, then reports that add to it (premiums, locations): matching records are updated, not
          duplicated.
        </p>
        <input
          ref={fileRef}
          type="file"
          accept=".xlsx,.csv,.txt"
          className="hidden"
          onChange={(e) => {
            void onFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => fileRef.current?.click()} disabled={busy !== null}>
            {busy === "reading" ? <Spinner data-icon="inline-start" /> : <Upload data-icon="inline-start" />}
            {fileName ? "Choose another file" : "Choose file"}
          </Button>
          {fileName && (
            <span className="text-muted-foreground flex items-center gap-2 text-sm">
              <FileSpreadsheet className="size-4" />
              {fileName}
              {sheet && ` · ${sheet.rows.length.toLocaleString()} rows`}
            </span>
          )}
          {sheets.length > 1 && (
            <select
              aria-label="Sheet"
              className={`${selectClass} w-auto`}
              value={sheetIdx}
              onChange={(e) => pickSheet(Number(e.target.value))}
            >
              {sheets.map((s, i) => (
                <option key={s.name} value={i}>
                  Sheet: {s.name} ({s.rows.length} rows)
                </option>
              ))}
            </select>
          )}
        </div>
      </section>

      {sheet && (
        <>
          {/* 2. mapping */}
          <section className="space-y-3">
            <h3 className="text-base font-semibold">2. Check the columns</h3>
            <p className="text-muted-foreground text-sm">
              Columns were matched by name. Fix anything that&apos;s wrong; set a field to “Not
              imported” to leave it alone.
            </p>
            <div className="grid gap-x-8 gap-y-2 lg:grid-cols-2">
              {(["Customer", "Policy", "Location"] as const).map((group) => (
                <div key={group} className="overflow-hidden rounded-lg border">
                  <div className="bg-muted/50 border-b px-3 py-2 text-sm font-medium">{group}</div>
                  <div className="divide-y">
                    {FIELDS.filter((f) => f.group === group).map((f) => (
                      <div key={f.key} className="grid grid-cols-[9rem_1fr] items-center gap-3 px-3 py-2 sm:grid-cols-[10rem_1fr_9rem]">
                        <label htmlFor={`map-${f.key}`} className="text-sm" title={f.hint}>
                          {f.label}
                        </label>
                        <select
                          id={`map-${f.key}`}
                          className={selectClass}
                          value={mapping[f.key] ?? ""}
                          onChange={(e) => {
                            const v = e.target.value;
                            setMapping((m) => {
                              const next = { ...m };
                              if (v === "") delete next[f.key];
                              else next[f.key] = Number(v);
                              return next;
                            });
                            reset();
                          }}
                        >
                          <option value="">Not imported</option>
                          {sheet.headers.map((h, i) => (
                            <option key={i} value={i}>
                              {h}
                            </option>
                          ))}
                        </select>
                        <span className="text-muted-foreground hidden truncate text-xs sm:block">
                          {mapped(f.key) ? sample[mapping[f.key]!] || "—" : ""}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-2 pt-2 text-sm">
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={options.includeProspects}
                  onChange={(e) => { setOptions((o) => ({ ...o, includeProspects: e.target.checked })); reset(); }}
                />
                <span>
                  Include prospects and suspects that have no policy
                  <span className="text-muted-foreground block text-xs">Off: only customers, plus anyone with a policy.</span>
                </span>
              </label>
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={options.createCarriers}
                  onChange={(e) => { setOptions((o) => ({ ...o, createCarriers: e.target.checked })); reset(); }}
                />
                <span>
                  Add carriers that aren&apos;t in the Carriers list yet
                  <span className="text-muted-foreground block text-xs">Off: policies with an unknown carrier are skipped.</span>
                </span>
              </label>
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={options.overwriteAgents}
                  onChange={(e) => { setOptions((o) => ({ ...o, overwriteAgents: e.target.checked })); reset(); }}
                />
                <span>
                  Replace agent assignments that were already set
                  <span className="text-muted-foreground block text-xs">
                    Off: the file&apos;s producer only fills in accounts that have no agent.
                  </span>
                </span>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Button onClick={() => void run(true)} disabled={busy !== null}>
                {busy === "checking" && <Spinner data-icon="inline-start" />}
                {busy === "checking"
                  ? `Checking… ${Math.round(progress * 100)}%`
                  : `Check ${rows.length.toLocaleString()} rows`}
              </Button>
              <span className="text-muted-foreground text-xs">Nothing is saved until you import.</span>
            </div>
          </section>

          {/* 3. preview / result */}
          {(preview || done) && (
            <ResultPanel
              s={(done ?? preview)!}
              isDone={Boolean(done)}
              team={team}
              busy={busy}
              progress={progress}
              onImport={() => void run(false)}
            />
          )}
          {busy === "importing" && !preview && (
            <p className="text-sm">Importing… {Math.round(progress * 100)}%</p>
          )}
        </>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border px-4 py-3">
      <div className="text-muted-foreground text-xs">{label}</div>
      <div className="text-xl font-semibold tabular-nums">{value.toLocaleString()}</div>
    </div>
  );
}

function ResultPanel({
  s, isDone, team, busy, progress, onImport,
}: {
  s: Summary;
  isDone: boolean;
  team: string[];
  busy: string | null;
  progress: number;
  onImport: () => void;
}) {
  const unmatchedRows = s.unmatchedProducers.reduce((n, [, c]) => n + c, 0);
  return (
    <section className="space-y-4">
      <h3 className="text-base font-semibold">
        {isDone ? "Import complete" : "3. Review what will happen"}
      </h3>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label={isDone ? "Customers added" : "New customers"} value={s.customersCreated} />
        <Stat label={isDone ? "Customers updated" : "Existing customers updated"} value={s.customersUpdated} />
        <Stat label={isDone ? "Policies added" : "New policies"} value={s.policiesCreated} />
        <Stat label={isDone ? "Policies updated" : "Existing policies updated"} value={s.policiesUpdated} />
        {(s.locationsCreated > 0 || s.locationsUpdated > 0) && (
          <>
            <Stat label={isDone ? "Locations added" : "New locations"} value={s.locationsCreated} />
            <Stat label={isDone ? "Locations updated" : "Existing locations updated"} value={s.locationsUpdated} />
          </>
        )}
      </div>
      <ul className="text-muted-foreground list-inside list-disc space-y-1 text-sm">
        {s.rowsSkipped > 0 && <li>{s.rowsSkipped.toLocaleString()} rows skipped (prospects/suspects without a policy, or no customer name).</li>}
        {s.policiesSkipped > 0 && <li>{s.policiesSkipped.toLocaleString()} policies skipped (quotes, not taken, or missing date/carrier).</li>}
        {s.locationsSkipped > 0 && <li>{s.locationsSkipped.toLocaleString()} locations skipped because their policy isn&apos;t in the dashboard yet. Import the policy list (e.g. Active Clients) first, then this file again.</li>}
        {s.newCarriers.length > 0 && <li>{s.newCarriers.length} carriers {isDone ? "were" : "will be"} added to your Carriers list.</li>}
      </ul>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-lg border p-4">
          <h4 className="mb-2 text-sm font-medium">Agent assignment</h4>
          {s.assigned.length === 0 ? (
            <p className="text-muted-foreground text-sm">No accounts matched a team member.</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {s.assigned.map(([name, n]) => (
                <li key={name} className="flex justify-between gap-4">
                  <span>{name}</span>
                  <span className="tabular-nums">{n.toLocaleString()} accounts</span>
                </li>
              ))}
            </ul>
          )}
          {s.unmatchedProducers.length > 0 && (
            <div className="mt-3 border-t pt-3">
              <p className="text-sm">
                <Badge variant="secondary" className="mr-2">{unmatchedRows.toLocaleString()}</Badge>
                accounts have a producer who isn&apos;t on your team yet, so they&apos;ll be
                unassigned. Invite them from Settings → Team (same name as in AMS360), then
                import again to assign.
              </p>
              <ul className="text-muted-foreground mt-2 max-h-40 space-y-0.5 overflow-auto text-xs">
                {s.unmatchedProducers.map(([name, n]) => (
                  <li key={name} className="flex justify-between gap-4">
                    <span>{name}</span>
                    <span className="tabular-nums">{n}</span>
                  </li>
                ))}
              </ul>
              {team.length > 0 && (
                <p className="text-muted-foreground mt-2 text-xs">Team now: {team.join(", ")}</p>
              )}
            </div>
          )}
        </div>

        <div className="rounded-lg border p-4">
          <h4 className="mb-2 text-sm font-medium">Carriers {isDone ? "added" : "to add"}</h4>
          {s.newCarriers.length === 0 ? (
            <p className="text-muted-foreground text-sm">All carriers matched your list.</p>
          ) : (
            <ul className="text-muted-foreground max-h-56 space-y-0.5 overflow-auto text-xs">
              {s.newCarriers.map((c) => <li key={c}>{c}</li>)}
            </ul>
          )}
        </div>
      </div>

      {s.issues.length > 0 && (
        <div className="rounded-lg border p-4">
          <h4 className="mb-2 text-sm font-medium">Rows with problems ({s.issues.length}{s.issues.length >= 200 ? "+" : ""})</h4>
          <ul className="text-muted-foreground max-h-48 space-y-0.5 overflow-auto text-xs">
            {s.issues.map((i, n) => (
              <li key={n}>Row {i.line}: {i.message}</li>
            ))}
          </ul>
        </div>
      )}

      {isDone ? (
        <Button nativeButton={false} render={<Link href="/customers" />}>View customers</Button>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={onImport} disabled={busy !== null}>
            {busy === "importing" && <Spinner data-icon="inline-start" />}
            {busy === "importing" ? `Importing… ${Math.round(progress * 100)}%` : "Import now"}
          </Button>
          <span className="text-muted-foreground text-xs">
            Safe to run again: matching customers and policies are updated, not duplicated.
          </span>
        </div>
      )}
    </section>
  );
}
