import Link from "next/link";
import {
  Briefcase,
  Building2,
  FileText,
  Layers,
  MapPin,
  Shield,
  ShieldCheck,
} from "lucide-react";

import {
  coveragesFor,
  formatDate,
  formatLimit,
  formatUSD,
  humanize,
  type PolicyCoverage,
  type PolicyDetail,
  type PolicyLine,
  type PolicyLocation,
  type PolicyTxn,
} from "@/components/policy/lines";
import { SectionCard } from "@/components/section-card";
import { Badge } from "@/components/ui/badge";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { formatAddress } from "@insureinvestorsv2/lib";

type Submission = NonNullable<PolicyDetail["submission"]>;

// -----------------------------------------------------------------------------
// Tab bodies
// -----------------------------------------------------------------------------

/**
 * Read-only body for one line-of-business tab. Property-type lines get the
 * building schedule + coverages, GL gets limits + classifications from the
 * bound submission, Package gets both, anything else gets the basics.
 */
export function LineTab({
  policy,
  line,
  lines,
  txn,
}: {
  policy: PolicyDetail;
  line: PolicyLine;
  /** Every line on the policy (Package rolls up its property lines). */
  lines: PolicyLine[];
  /** Transaction whose building coverages we show (latest in-force). */
  txn: PolicyTxn | undefined;
}) {
  const carrier = <PolicyCarrierSection policy={policy} line={line} />;

  if (line.kind === "property") {
    return (
      <div className="flex flex-col gap-4">
        {carrier}
        <PropertySchedule locations={policy.locations} />
        <CoveragesSection
          line={line}
          txn={txn}
          coverages={coveragesFor(txn, line.ids)}
        />
      </div>
    );
  }

  if (line.kind === "gl") {
    return (
      <div className="flex flex-col gap-4">
        {carrier}
        <GLSections submission={policy.submission} />
      </div>
    );
  }

  if (line.kind === "package") {
    // A package is property + GL under one form: show its own coverages plus
    // any the policy files under separate property lines.
    const propertyIds = lines
      .filter((l) => l.kind === "property")
      .flatMap((l) => l.ids);
    const coverages = coveragesFor(txn, [...line.ids, ...propertyIds]);
    return (
      <div className="flex flex-col gap-4">
        {carrier}
        <GroupHeading>Property</GroupHeading>
        <PropertySchedule locations={policy.locations} />
        <CoveragesSection line={line} txn={txn} coverages={coverages} />
        <GroupHeading>General Liability</GroupHeading>
        <GLSections submission={policy.submission} />
      </div>
    );
  }

  const coverages = coveragesFor(txn, line.ids);
  return (
    <div className="flex flex-col gap-4">
      {carrier}
      {coverages.length > 0 ? (
        <CoveragesSection line={line} txn={txn} coverages={coverages} />
      ) : (
        <SectionCard icon={ShieldCheck} title="Coverages">
          <Empty className="border border-dashed">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <ShieldCheck />
              </EmptyMedia>
              <EmptyTitle>No coverage detail for {line.name}</EmptyTitle>
              <EmptyDescription>
                Only the line and its term are on file. Premium for this policy
                is on the Overview tab&rsquo;s transaction history.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        </SectionCard>
      )}
    </div>
  );
}

export function DocumentsTab({ submission }: { submission: Submission | null }) {
  const documents = submission?.documents ?? [];
  if (documents.length === 0) {
    return (
      <SectionCard icon={FileText} title="Documents">
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <FileText />
            </EmptyMedia>
            <EmptyTitle>No documents yet</EmptyTitle>
            <EmptyDescription>
              Dec pages, endorsements and certificates for this policy will
              show up here.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </SectionCard>
    );
  }
  return (
    <SectionCard
      icon={FileText}
      title="Documents"
      action={
        <span className="text-muted-foreground text-xs">
          From the bound submission
        </span>
      }
    >
      <DataTable>
        <thead className="bg-muted/40">
          <HeadRow>
            <Th>File</Th>
            <Th>Type</Th>
            <Th right>Size</Th>
            <Th right>Uploaded</Th>
          </HeadRow>
        </thead>
        <tbody className="divide-y">
          {documents.map((d) => (
            <tr key={d.id} className="hover:bg-accent/20">
              <Td>
                <a
                  href={`/api/documents/${d.id}`}
                  className="text-primary font-medium hover:underline"
                >
                  {d.filename}
                </a>
              </Td>
              <Td muted>{d.mimeType || "—"}</Td>
              <Td right>{formatBytes(d.sizeBytes)}</Td>
              <Td right>{formatDate(d.uploadedAt)}</Td>
            </tr>
          ))}
        </tbody>
      </DataTable>
    </SectionCard>
  );
}

// -----------------------------------------------------------------------------
// Sections
// -----------------------------------------------------------------------------

function PolicyCarrierSection({
  policy,
  line,
}: {
  policy: PolicyDetail;
  line: PolicyLine;
}) {
  const expiration = line.expirationDate ?? policy.expirationDate;
  return (
    <SectionCard
      icon={Briefcase}
      title="Policy & Carrier"
      action={
        <Badge variant="outline" className="font-mono text-xs">
          {line.code}
        </Badge>
      }
    >
      <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2 xl:grid-cols-4">
        <Detail label="Carrier" value={policy.carrier.name} />
        <Detail label="Writing company" value={line.writingCompany} />
        <Detail
          label="Term"
          value={`${formatDate(line.effectiveDate)} → ${formatDate(expiration)}`}
        />
        <Detail
          label="Policy number"
          value={policy.policyNumber}
          mono
          sub={
            policy.masterPolicyNumber
              ? `Master ${policy.masterPolicyNumber}`
              : undefined
          }
        />
      </dl>
    </SectionCard>
  );
}

function PropertySchedule({ locations }: { locations: PolicyLocation[] }) {
  const buildings = locations.flatMap((l) => l.buildings);
  const totalInsurableValue = buildings.reduce(
    (sum, b) => sum + Number(b.insurableValue ?? 0),
    0,
  );

  return (
    <SectionCard
      icon={MapPin}
      title="Property Schedule"
      action={
        locations.length > 0 && (
          <div className="flex flex-wrap justify-end gap-1.5">
            <Badge variant="secondary">
              {locations.length} propert{locations.length === 1 ? "y" : "ies"}
            </Badge>
            <Badge variant="secondary">
              {buildings.length} building{buildings.length === 1 ? "" : "s"}
            </Badge>
            <Badge variant="secondary">
              {formatUSD(totalInsurableValue)} TIV
            </Badge>
          </div>
        )
      }
    >
      {locations.length === 0 ? (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <MapPin />
            </EmptyMedia>
            <EmptyTitle>No properties on this policy</EmptyTitle>
            <EmptyDescription>
              Locations attached to the policy will be scheduled here.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="flex flex-col gap-3">
          {locations.map((loc) => (
            <div
              key={loc.id}
              className="bg-card overflow-hidden rounded-lg border"
            >
              <div className="bg-muted/40 flex items-center gap-3 border-b px-4 py-3">
                <MapPin className="text-primary size-4 shrink-0" />
                <span className="shrink-0 text-sm font-semibold">
                  Property {loc.locationNumber}
                </span>
                <span className="text-muted-foreground min-w-0 truncate text-sm">
                  · {formatAddress(loc) || "No address"}
                </span>
                <Badge variant="outline" className="ml-auto shrink-0 text-xs">
                  {loc.buildings.length} building
                  {loc.buildings.length === 1 ? "" : "s"}
                </Badge>
              </div>
              {loc.namedInsured && (
                <div className="text-muted-foreground border-b px-4 py-2 text-xs">
                  Named insured:{" "}
                  <span className="text-foreground">{loc.namedInsured}</span>
                </div>
              )}
              <div className="bg-muted/20 flex items-center gap-2 border-b px-4 py-2.5">
                <Building2 className="text-muted-foreground size-3.5" />
                <h4 className="text-[11px] font-semibold uppercase tracking-wide">
                  Buildings ({loc.buildings.length})
                </h4>
              </div>
              {loc.buildings.length === 0 ? (
                <p className="text-muted-foreground px-4 py-3 text-xs">
                  No buildings recorded at this property.
                </p>
              ) : (
                <div className="divide-y">
                  {loc.buildings.map((b) => (
                    <div
                      key={b.id}
                      className="flex flex-col gap-2 px-4 py-3 lg:flex-row lg:items-center lg:gap-4"
                    >
                      <div className="flex items-center gap-3 lg:w-44 lg:shrink-0">
                        <span className="text-muted-foreground font-mono text-[11px]">
                          B{b.buildingNumber}
                        </span>
                        <span className="truncate text-xs font-medium">
                          {b.name || `Building ${b.buildingNumber}`}
                        </span>
                      </div>
                      <div className="grid flex-1 grid-cols-3 gap-x-3 gap-y-2 sm:grid-cols-5 xl:grid-cols-9">
                        <Stat label="Construction" value={b.constructionType} />
                        <Stat label="Year built" value={b.yearBuilt} />
                        <Stat
                          label="Sq ft"
                          value={b.totalSqft?.toLocaleString("en-US")}
                        />
                        <Stat label="Stories" value={b.numStories} />
                        <Stat
                          label="Roof"
                          value={[b.roofType, b.roofCoveringType]
                            .filter(Boolean)
                            .join(" · ")}
                        />
                        <Stat label="Roof year" value={b.roofCoveringYear} />
                        <Stat
                          label="Insurable value"
                          value={
                            b.insurableValue === null
                              ? null
                              : formatUSD(Number(b.insurableValue))
                          }
                          emphasize
                        />
                        <Stat
                          label="Sprinklered"
                          value={
                            b.sprinklered
                              ? b.sprinklerCoveragePct !== null
                                ? `Yes · ${Number(b.sprinklerCoveragePct)}%`
                                : "Yes"
                              : "No"
                          }
                        />
                        <Stat
                          label="Occupancy"
                          value={[
                            b.propertyUsage || loc.occupancy,
                            b.occupancyPercent !== null
                              ? `${Number(b.occupancyPercent)}%`
                              : "",
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </SectionCard>
  );
}

function CoveragesSection({
  line,
  txn,
  coverages,
}: {
  line: PolicyLine;
  txn: PolicyTxn | undefined;
  coverages: PolicyCoverage[];
}) {
  const showLine = new Set(coverages.map((c) => c.lineOfBusiness.code)).size > 1;
  const totalLimit = coverages.reduce((s, c) => s + Number(c.limit), 0);
  const totalPremium = coverages.reduce((s, c) => s + Number(c.premium), 0);
  const buildingCount = new Set(coverages.map((c) => c.buildingId)).size;

  return (
    <SectionCard
      icon={ShieldCheck}
      title="Coverages"
      action={
        txn && (
          <span className="text-muted-foreground text-xs">
            {humanize(txn.transactionType)} · eff.{" "}
            {formatDate(txn.effectiveDate)}
          </span>
        )
      }
    >
      {coverages.length === 0 ? (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ShieldCheck />
            </EmptyMedia>
            <EmptyTitle>No coverages on {line.name}</EmptyTitle>
            <EmptyDescription>
              {txn
                ? "The latest in-force transaction has no building coverages for this line. Imported policies carry premium on the transaction instead — see Overview."
                : "This policy has no transactions yet."}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          <DataTable>
            <thead className="bg-muted/40">
              <HeadRow>
                <Th>Building</Th>
                {showLine && <Th>Line</Th>}
                <Th>Coverage</Th>
                <Th right>Limit</Th>
                <Th right>Deductible</Th>
                <Th right>Coins.</Th>
                <Th>Valuation</Th>
                <Th right>Premium</Th>
              </HeadRow>
            </thead>
            <tbody className="divide-y">
              {coverages.map((c) => (
                <tr key={c.id} className="hover:bg-accent/20">
                  <Td>
                    <div className="flex items-center gap-2">
                      <Badge variant="secondary" className="text-[10px]">
                        L{c.building.location.locationNumber}·B
                        {c.building.buildingNumber}
                      </Badge>
                      <span className="truncate text-xs font-medium">
                        {c.building.name || `Building ${c.building.buildingNumber}`}
                      </span>
                    </div>
                    <div className="text-muted-foreground mt-0.5 max-w-[260px] truncate text-xs">
                      {formatAddress(c.building.location)}
                    </div>
                  </Td>
                  {showLine && (
                    <Td>
                      <Badge variant="outline" className="font-mono text-[10px]">
                        {c.lineOfBusiness.code}
                      </Badge>
                    </Td>
                  )}
                  <Td className="capitalize">{humanize(c.coverageType)}</Td>
                  <Td right>{formatUSD(Number(c.limit))}</Td>
                  <Td right>
                    {c.deductible === null ? "—" : formatUSD(Number(c.deductible))}
                  </Td>
                  <Td right>
                    {c.coinsurancePct === null ? "—" : `${c.coinsurancePct}%`}
                  </Td>
                  <Td muted className="capitalize">
                    {c.valuationBasis ? humanize(c.valuationBasis) : "—"}
                  </Td>
                  <Td right>{formatUSD(Number(c.premium))}</Td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-muted/20 border-t">
              <tr className="font-semibold">
                <Td colSpan={showLine ? 3 : 2}>Total</Td>
                <Td right>{formatUSD(totalLimit)}</Td>
                <Td colSpan={3} />
                <Td right>{formatUSD(totalPremium)}</Td>
              </tr>
            </tfoot>
          </DataTable>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <SummaryStat label="Coverages" value={String(coverages.length)} />
            <SummaryStat label="Buildings" value={String(buildingCount)} />
            <SummaryStat label="Total limit" value={formatUSD(totalLimit)} />
            <SummaryStat
              label="Premium"
              value={formatUSD(totalPremium)}
              accent
            />
          </div>
        </>
      )}
    </SectionCard>
  );
}

const BASIS_LABELS: Record<string, string> = {
  policy: "Per Policy",
  per_location: "Per Location",
  per_project: "Per Project",
};

const FORM_LABELS: Record<string, string> = {
  occurrence: "Occurrence",
  claims_made: "Claims-Made",
};

/** GL limits + classifications, read from the submission the policy was bound from. */
function GLSections({ submission }: { submission: Submission | null }) {
  const gl = submission?.glCoverage ?? null;
  const classifications = submission?.glClassifications ?? [];

  return (
    <>
      <SectionCard icon={Shield} title="GL Coverage Limits">
        {!gl ? (
          <Empty className="border border-dashed">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Shield />
              </EmptyMedia>
              <EmptyTitle>Limits weren&rsquo;t captured for this policy</EmptyTitle>
              <EmptyDescription>
                {submission ? (
                  <>
                    The submission this policy was bound from has no GL limits
                    saved.{" "}
                    <Link href={`/submissions/${submission.uuid}?tab=gl`}>
                      Open its General Liability tab
                    </Link>
                    .
                  </>
                ) : (
                  "This policy wasn't bound from a submission (it was likely imported), so there are no GL limits or class codes on file."
                )}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <>
            <div className="grid grid-cols-1 divide-x divide-y sm:grid-cols-2 sm:divide-x-0 sm:divide-y-0">
              <LimitStat label="Each Occurrence" value={gl.eachOccurrenceLimit} />
              <LimitStat label="General Aggregate" value={gl.generalAggregate} />
              <LimitStat
                label="Products & Completed Ops"
                value={gl.productsCompletedOpsAggregate}
              />
              <LimitStat
                label="Personal & Advertising Injury"
                value={gl.personalAdvertisingInjuryLimit}
              />
              <LimitStat
                label="Medical Expense (Any One Person)"
                value={gl.medicalExpense}
              />
              <LimitStat
                label="Damage to Rented Premises"
                value={gl.damageToRentedPremises}
              />
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <PillRow
                label="Aggregate Basis"
                options={BASIS_LABELS}
                value={gl.aggregateBasis}
              />
              <PillRow
                label="Form of Coverage"
                options={FORM_LABELS}
                value={gl.formOfCoverage}
              />
            </div>
          </>
        )}
      </SectionCard>

      {submission && (
        <ClassificationsSection classifications={classifications} />
      )}
    </>
  );
}

function ClassificationsSection({
  classifications,
}: {
  classifications: Submission["glClassifications"];
}) {
  const uniqueLocations = new Set(classifications.map((r) => r.locationId)).size;
  const totalExposure = classifications.reduce(
    (s, r) => s + Number(r.exposure),
    0,
  );
  const totalPremium = classifications.reduce(
    (s, r) => s + Number(r.premium),
    0,
  );

  return (
    <SectionCard icon={Layers} title="Classifications">
      {classifications.length === 0 ? (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Layers />
            </EmptyMedia>
            <EmptyTitle>No class codes on file</EmptyTitle>
            <EmptyDescription>
              The bound submission has no GL classifications.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          <DataTable>
            <thead className="bg-muted/40">
              <HeadRow>
                <Th>Loc</Th>
                <Th>Property Address</Th>
                <Th>Class Code</Th>
                <Th>Description</Th>
                <Th right>Exposure (Sq Ft)</Th>
                <Th right>Rate</Th>
                <Th right>Premium</Th>
              </HeadRow>
            </thead>
            <tbody className="divide-y">
              {classifications.map((row) => (
                <tr key={row.id} className="hover:bg-accent/20">
                  <Td>
                    <Badge variant="secondary" className="text-[10px]">
                      L{row.location.locationNumber}
                    </Badge>
                  </Td>
                  <Td muted className="max-w-[240px] truncate">
                    {formatAddress(row.location) || "—"}
                  </Td>
                  <Td>
                    <span className="text-primary bg-primary/10 rounded px-2 py-0.5 font-mono text-xs">
                      {row.classCode || "—"}
                    </span>
                  </Td>
                  <Td className="text-xs">{row.description || "—"}</Td>
                  <Td right>{Number(row.exposure).toLocaleString("en-US")}</Td>
                  <Td right className="font-mono text-xs">
                    {Number(row.rate) > 0 ? `$${Number(row.rate).toFixed(4)}` : "—"}
                  </Td>
                  <Td right>
                    {Number(row.premium) > 0 ? formatUSD(Number(row.premium)) : "—"}
                  </Td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-muted/20 border-t">
              <tr className="font-semibold">
                <Td colSpan={4}>Total</Td>
                <Td right>{totalExposure.toLocaleString("en-US")}</Td>
                <Td />
                <Td right>{totalPremium > 0 ? formatUSD(totalPremium) : "—"}</Td>
              </tr>
            </tfoot>
          </DataTable>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <SummaryStat label="Locations" value={String(uniqueLocations)} />
            <SummaryStat
              label="Classifications"
              value={String(classifications.length)}
            />
            <SummaryStat
              label="Total Exposure"
              value={`${totalExposure.toLocaleString("en-US")} sqft`}
            />
            <SummaryStat
              label="GL Premium"
              value={totalPremium > 0 ? formatUSD(totalPremium) : "—"}
              accent
            />
          </div>
        </>
      )}
    </SectionCard>
  );
}

// -----------------------------------------------------------------------------
// Primitives (read-only counterparts of the submission tab controls)
// -----------------------------------------------------------------------------

function GroupHeading({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="text-muted-foreground -mb-1 mt-2 text-xs font-semibold uppercase tracking-wide">
      {children}
    </h3>
  );
}

function Detail({
  label,
  value,
  sub,
  mono,
}: {
  label: string;
  value: string | null | undefined;
  sub?: string;
  mono?: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <dt className="text-muted-foreground text-[11px] font-medium uppercase tracking-wide">
        {label}
      </dt>
      <dd className={`break-words text-sm font-medium ${mono ? "font-mono" : ""}`}>
        {value || <span className="text-muted-foreground font-normal">—</span>}
        {sub && (
          <div className="text-muted-foreground truncate font-sans text-xs font-normal">
            {sub}
          </div>
        )}
      </dd>
    </div>
  );
}

/** Same compact label/value pair as the building rows on the properties tab. */
function Stat({
  label,
  value,
  emphasize,
}: {
  label: string;
  value: string | number | null | undefined;
  emphasize?: boolean;
}) {
  const empty = value === null || value === undefined || value === "";
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="text-muted-foreground text-[9px] font-semibold uppercase tracking-wide">
        {label}
      </span>
      <span
        className={
          empty
            ? "text-muted-foreground/60 text-xs tabular-nums"
            : emphasize
              ? "text-foreground line-clamp-2 break-words text-xs font-semibold tabular-nums"
              : "text-foreground line-clamp-2 break-words text-xs tabular-nums"
        }
        title={empty ? undefined : String(value)}
      >
        {empty ? "—" : value}
      </span>
    </div>
  );
}

/** Read-only LimitRow: the value sits where the select would be. */
function LimitStat({
  label,
  value,
}: {
  label: string;
  value: number | string | { toString(): string };
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-2.5">
      <span className="text-sm">{label}</span>
      <span className="bg-muted/30 flex h-8 w-32 items-center justify-end rounded-md border px-3 text-sm font-semibold tabular-nums">
        {formatLimit(Number(value.toString()))}
      </span>
    </div>
  );
}

function PillRow({
  label,
  options,
  value,
}: {
  label: string;
  options: Record<string, string>;
  value: string;
}) {
  return (
    <div className="bg-muted/20 flex flex-wrap items-center justify-between gap-2 rounded-md border px-4 py-3">
      <span className="text-sm font-medium">{label}</span>
      <div className="flex gap-1.5">
        {Object.entries(options).map(([key, text]) => (
          <span
            key={key}
            className={
              "rounded-full border px-3 py-1 text-xs font-medium " +
              (value === key
                ? "bg-primary text-primary-foreground border-primary"
                : "bg-background text-muted-foreground/60")
            }
          >
            {text}
          </span>
        ))}
      </div>
    </div>
  );
}

function SummaryStat({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <div className="bg-card flex flex-col rounded-md border px-3 py-2">
      <span className="text-muted-foreground text-[10px] font-semibold uppercase tracking-wide">
        {label}
      </span>
      <span
        className={
          "text-sm font-semibold tabular-nums " +
          (accent ? "text-primary" : "text-foreground")
        }
      >
        {value}
      </span>
    </div>
  );
}

function DataTable({ children }: { children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-md border">
      <table className="w-full text-sm">{children}</table>
    </div>
  );
}

function HeadRow({ children }: { children: React.ReactNode }) {
  return (
    <tr className="text-muted-foreground text-[10px] font-semibold uppercase tracking-wide">
      {children}
    </tr>
  );
}

function Th({ children, right }: { children: React.ReactNode; right?: boolean }) {
  return (
    <th className={`whitespace-nowrap px-3 py-2 ${right ? "text-right" : "text-left"}`}>
      {children}
    </th>
  );
}

function Td({
  children,
  right,
  muted,
  className = "",
  colSpan,
}: {
  children?: React.ReactNode;
  right?: boolean;
  muted?: boolean;
  className?: string;
  colSpan?: number;
}) {
  return (
    <td
      colSpan={colSpan}
      className={[
        "px-3 py-2",
        right ? "text-right tabular-nums" : "",
        muted ? "text-muted-foreground text-xs" : "",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {children}
    </td>
  );
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}
