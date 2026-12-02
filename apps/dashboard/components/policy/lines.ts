import type { getPolicyByUuid } from "@/lib/actions/policies";

export type PolicyDetail = NonNullable<Awaited<ReturnType<typeof getPolicyByUuid>>>;
export type PolicyLobRow = PolicyDetail["linesOfBusiness"][number];
export type PolicyTxn = PolicyDetail["transactions"][number];
export type PolicyCoverage = PolicyTxn["buildingCoverages"][number];
export type PolicyLocation = PolicyDetail["locations"][number];

/** Lines that insure buildings: they get the property schedule + coverages. */
export const PROPERTY_LINE_CODES = [
  "PROP",
  "BOP",
  "DFIRE",
  "HOME",
  "FLOOD",
  "WIND",
  "EQ",
  "BR",
] as const;

export type LineKind = "package" | "property" | "gl" | "other";

export function lineKind(code: string): LineKind {
  if (code === "PKG") return "package";
  if (code === "GL") return "gl";
  if ((PROPERTY_LINE_CODES as readonly string[]).includes(code)) {
    return "property";
  }
  return "other";
}

/** One tab per distinct code (the importer can store GL twice, e.g. CGL + BOPGL). */
export type PolicyLine = {
  /** `?tab=` value. */
  tab: string;
  code: string;
  name: string;
  kind: LineKind;
  /** Every PolicyLineOfBusiness row id that shares this code. */
  ids: number[];
  effectiveDate: Date;
  expirationDate: Date | null;
  writingCompany: string | null;
};

export const RESERVED_TABS = ["overview", "documents"] as const;

function rank(code: string): number {
  const kind = lineKind(code);
  if (kind === "package") return 0;
  if (kind === "property") {
    return 1 + (PROPERTY_LINE_CODES as readonly string[]).indexOf(code);
  }
  if (kind === "gl") return 100;
  return 200;
}

/**
 * De-duplicates the policy's lines by code and orders them: Package, the
 * property-type lines, GL, then everything else in the order they were added.
 */
export function groupPolicyLines(rows: PolicyLobRow[]): PolicyLine[] {
  const byCode = new Map<string, PolicyLine>();
  for (const row of rows) {
    const code = row.code.trim().toUpperCase() || "OTHER";
    const existing = byCode.get(code);
    if (!existing) {
      const slug = code.toLowerCase();
      byCode.set(code, {
        tab: (RESERVED_TABS as readonly string[]).includes(slug)
          ? `line-${slug}`
          : slug,
        code,
        name: row.name || code,
        kind: lineKind(code),
        ids: [row.id],
        effectiveDate: row.effectiveDate,
        expirationDate: row.expirationDate,
        writingCompany: row.writingCompany?.name ?? null,
      });
      continue;
    }
    existing.ids.push(row.id);
    // "General Liability" reads better than "General Liability (BOP)".
    if (row.name && row.name.length < existing.name.length) {
      existing.name = row.name;
    }
    if (row.effectiveDate < existing.effectiveDate) {
      existing.effectiveDate = row.effectiveDate;
    }
    if (
      row.expirationDate &&
      (!existing.expirationDate || row.expirationDate > existing.expirationDate)
    ) {
      existing.expirationDate = row.expirationDate;
    }
    existing.writingCompany ??= row.writingCompany?.name ?? null;
  }
  // Map preserves insertion order, and Array.sort is stable, so "other" lines
  // keep the order they were added in.
  return [...byCode.values()].sort((a, b) => rank(a.code) - rank(b.code));
}

/** Coverages on the given line ids, ordered by location → building. */
export function coveragesFor(
  txn: PolicyTxn | undefined,
  lineIds: number[],
): PolicyCoverage[] {
  if (!txn) return [];
  const ids = new Set(lineIds);
  return txn.buildingCoverages
    .filter((c) => ids.has(c.lineOfBusinessId))
    .sort(
      (a, b) =>
        a.building.location.locationNumber - b.building.location.locationNumber ||
        a.building.buildingNumber - b.building.buildingNumber ||
        a.sortOrder - b.sortOrder ||
        a.id - b.id,
    );
}

export function formatUSD(n: number | string | null | undefined) {
  if (n === null || n === undefined) return "—";
  const v = typeof n === "string" ? Number(n) : n;
  if (Number.isNaN(v)) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(v);
}

/**
 * Policy dates are Postgres `date` columns, which Prisma hands back as UTC
 * midnight — format in UTC so they don't slip a day in US time zones.
 */
export function formatDate(d: Date | null | undefined) {
  if (!d) return "—";
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** $1M / $250K style, for liability limits. */
export function formatLimit(v: number | string | null | undefined): string {
  if (v === null || v === undefined) return "—";
  const n = Number(v);
  if (!Number.isFinite(n)) return "—";
  if (n >= 1_000_000) return `$${n / 1_000_000}M`;
  if (n >= 1_000) return `$${n / 1_000}K`;
  return `$${n}`;
}

export function humanize(s: string): string {
  return s.replace(/_/g, " ");
}
