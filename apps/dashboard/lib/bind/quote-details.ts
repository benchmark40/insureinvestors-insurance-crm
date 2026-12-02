/**
 * Bind-time details for a carrier quote, kept in CarrierQuote.coveragesSummary
 * (a JSON column that was otherwise unused). Pure helpers — safe to import from
 * client components.
 *
 *   line            which group the option is shown under (Package first, then
 *                   the "Alternative standalone options": GL, Property, Wind…)
 *   limits          display limits, e.g. "$1M/$2M"
 *   limitsLabel     what the limits mean, e.g. "Per Occ/Gen agg"
 *   deductible      display deductible
 *   amBestRating    the carrier's AM Best rating for this paper
 *   tags            short chips on the option card ("Excludes wind", …)
 *   subjectivities  the carrier's binding conditions, each tracked to done
 */

export const BIND_LINES = [
  { key: "package", label: "Package", short: "Package" },
  { key: "gl", label: "General Liability", short: "GL" },
  { key: "property", label: "Property", short: "Property" },
  { key: "wind", label: "Wind", short: "Wind" },
  { key: "excess", label: "Excess Liability", short: "Excess" },
  { key: "other", label: "Other", short: "Other" },
] as const;

export type BindLine = (typeof BIND_LINES)[number]["key"];

export const BIND_LINE_KEYS = BIND_LINES.map((l) => l.key) as BindLine[];

export function bindLineLabel(line: BindLine): string {
  return BIND_LINES.find((l) => l.key === line)?.label ?? line;
}

/** Lines a package already covers — picking a package replaces them, and vice versa. */
export const PACKAGE_COVERS: BindLine[] = ["gl", "property"];

export type SubjectivityStatus = "open" | "received" | "waived";

export type Subjectivity = {
  id: string;
  text: string;
  status: SubjectivityStatus;
  note: string;
  updatedAt: string | null;
  updatedBy: string | null;
};

export type QuoteDetails = {
  line: BindLine;
  limits: string;
  limitsLabel: string;
  deductible: string;
  amBestRating: string;
  tags: string[];
  subjectivities: Subjectivity[];
};

/**
 * Best guess at a quote's line when nobody has set one: a single-line
 * submission maps to that line; a GL + property submission is a package.
 */
export function inferLine(submissionLobs: string[]): BindLine {
  const lobs = new Set(submissionLobs.map((c) => c.toUpperCase()));
  const gl = lobs.has("GL");
  const prop = lobs.has("PROP");
  if (gl && prop) return "package";
  if (gl) return "gl";
  if (prop) return "property";
  if (lobs.has("UMB")) return "excess";
  return "other";
}

function str(v: unknown, max = 200): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

function parseSubjectivity(v: unknown): Subjectivity | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const text = str(o.text, 500);
  const id = str(o.id, 40);
  if (!text || !id) return null;
  const status: SubjectivityStatus =
    o.status === "received" || o.status === "waived" ? o.status : "open";
  return {
    id,
    text,
    status,
    note: str(o.note, 500),
    updatedAt: str(o.updatedAt, 40) || null,
    updatedBy: str(o.updatedBy, 120) || null,
  };
}

/** Read whatever is in coveragesSummary into a complete, typed QuoteDetails. */
export function parseQuoteDetails(
  raw: unknown,
  submissionLobs: string[],
): QuoteDetails {
  const o =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  const line = BIND_LINE_KEYS.includes(o.line as BindLine)
    ? (o.line as BindLine)
    : inferLine(submissionLobs);
  const tags = Array.isArray(o.tags)
    ? o.tags.map((t) => str(t, 60)).filter(Boolean).slice(0, 12)
    : [];
  const subjectivities = Array.isArray(o.subjectivities)
    ? o.subjectivities
        .map(parseSubjectivity)
        .filter((s): s is Subjectivity => !!s)
        .slice(0, 60)
    : [];
  return {
    line,
    limits: str(o.limits, 60),
    limitsLabel: str(o.limitsLabel, 60),
    deductible: str(o.deductible, 60),
    amBestRating: str(o.amBestRating, 20),
    tags,
    subjectivities,
  };
}

/** Total the insured pays for a quote (premium + every fee + taxes). */
export function quoteTotal(q: {
  premium: string | number;
  policyFee: string | number;
  otherFees: string | number;
  taxes: string | number;
  wholesalerFee: string | number;
}): number {
  return (
    Number(q.premium) +
    Number(q.policyFee) +
    Number(q.otherFees) +
    Number(q.taxes) +
    Number(q.wholesalerFee)
  );
}

export function formatUSD(n: number, cents = true): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: cents ? 2 : 0,
    maximumFractionDigits: cents ? 2 : 0,
  }).format(Number.isFinite(n) ? n : 0);
}

/** Typical lessor's-risk subjectivities, offered as one-click additions. */
export const COMMON_SUBJECTIVITIES = [
  "Signed and dated ACORD applications",
  "Signed No Known Loss letter",
  "Signed TRIA acceptance/rejection form",
  "Signed state surplus lines disclosure",
  "Mortgagee / additional insured name and address",
  "Satisfactory inspection within 30 days of binding",
  "Currently valued loss runs (3–5 years)",
  "Copy of current lease with hold-harmless wording",
];
