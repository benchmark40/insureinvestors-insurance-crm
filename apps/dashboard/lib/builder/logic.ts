/**
 * Product submission builder: shared types and rules. Pure, so both the server
 * (submit validation) and the browser (live completion counts) use the same
 * definitions.
 *
 * The product catalog (`catalog.json`) is compiled from the captured Pathpoint
 * builders by `docs/submission-builder/build_catalog.py`.
 */

export type BuilderFieldType =
  | "text"
  | "textarea"
  | "address"
  | "number"
  | "currency"
  | "percent"
  | "date"
  | "yesno"
  | "select"
  | "multiselect"
  | "classCode"
  | "percentSplit"
  | "file";

export type BuilderField = {
  key: string;
  label: string;
  type: BuilderFieldType;
  required: boolean;
  options?: string[];
  /** The captured option list is a sample; free entry is allowed. */
  openOptions?: boolean;
  helper?: string;
  /** "otherField = value" or "otherField includes value". */
  showIf?: string;
  group?: string;
};

export type BuilderSection = { key: string; title: string; fields: BuilderField[] };

export type BuilderProduct = {
  key: string;
  name: string;
  segment: string;
  baseLines: string[];
  derivedFrom: string | null;
  needsReview: boolean;
  note?: string;
  sections: BuilderSection[];
};

/** Lightweight card for the product picker. */
export type ProductSummary = Omit<BuilderProduct, "sections"> & {
  sectionTitles: string[];
  requiredCount: number;
};

export type Address = { line1?: string; line2?: string; city?: string; state?: string; zip?: string };
export type AnswerValue = string | string[] | Address | Record<string, string> | null;
/** answers[sectionKey][fieldKey] */
export type Answers = Record<string, Record<string, AnswerValue>>;

/** Answers across sections, keyed by field key, for showIf lookups. */
export function flatten(answers: Answers): Record<string, AnswerValue> {
  const out: Record<string, AnswerValue> = {};
  for (const sec of Object.values(answers ?? {})) Object.assign(out, sec);
  return out;
}

export function isVisible(f: BuilderField, flat: Record<string, AnswerValue>): boolean {
  if (!f.showIf) return true;
  const m = f.showIf.match(/^(\S+)\s+(=|includes)\s+(.+)$/);
  if (!m) return true;
  const [, ref, op, want] = m as unknown as [string, string, string, string];
  const v = flat[ref];
  if (op === "=") {
    if (Array.isArray(v)) return v.some((x) => eq(x, want));
    return typeof v === "string" && eq(v, want);
  }
  return Array.isArray(v) && v.some((x) => eq(x, want));
}

const eq = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Fields that can't be completed inside the builder (uploads) never block. */
export function counts(f: BuilderField): boolean {
  return f.required && f.type !== "file";
}

export function isAnswered(f: BuilderField, v: AnswerValue | undefined, ctx?: { splitTotal?: number }): boolean {
  if (v === null || v === undefined) return false;
  switch (f.type) {
    case "address": {
      const a = v as Address;
      return Boolean(a.line1?.trim() && a.city?.trim() && a.state?.trim() && a.zip?.trim());
    }
    case "multiselect":
    case "classCode":
      return Array.isArray(v) && v.length > 0;
    case "percentSplit": {
      if (typeof v !== "object" || Array.isArray(v)) return false;
      const total = ctx?.splitTotal ?? sumSplit(v as Record<string, string>);
      return Math.round(total) === 100;
    }
    default:
      return typeof v === "string" && v.trim() !== "";
  }
}

export function sumSplit(v: Record<string, string> | null | undefined): number {
  if (!v) return 0;
  return Object.values(v).reduce((s, x) => s + (Number(x) || 0), 0);
}

export type SectionProgress = { done: number; total: number; missing: BuilderField[] };

/**
 * Required, visible fields answered in a section. `extra` lets a section add
 * requirements that live outside `answers` (Property Details: locations and
 * buildings).
 */
export function sectionProgress(
  section: BuilderSection,
  answers: Answers,
  extra?: { done: number; total: number; missing?: string[] },
): SectionProgress & { extraMissing: string[] } {
  const flat = flatten(answers);
  const values = answers[section.key] ?? {};
  let done = 0;
  let total = 0;
  const missing: BuilderField[] = [];
  for (const f of section.fields) {
    if (!counts(f) || !isVisible(f, flat)) continue;
    // Property Details' per-building questions are covered by the location
    // editor's own requirements (see `extra`).
    if (section.key === "propertyDetails") continue;
    total++;
    if (isAnswered(f, values[f.key])) done++;
    else missing.push(f);
  }
  if (extra) {
    done += extra.done;
    total += extra.total;
  }
  return { done, total, missing, extraMissing: extra?.missing ?? [] };
}

/** Pathpoint's entity-type short codes, labelled. */
export const ENTITY_LABELS: Record<string, string> = {
  LLC: "LLC",
  CO: "Corporation",
  CP: "Co-ownership",
  IN: "Individual",
  IS: "Individual / sole proprietor",
  JV: "Joint venture",
  LP: "Limited partnership",
  MS: "Municipality / public entity",
  PT: "Partnership",
  TE: "Trust or estate",
  ASLURO: "Association / LLC / unincorporated",
  Other: "Other",
};

/** Base lines → the submission's linesOfBusiness codes (used by ACORD forms). */
export function lobCodes(baseLines: string[]): string[] {
  const out = new Set<string>();
  for (const b of baseLines) {
    if (b === "GL") out.add("GL");
    if (b === "PROPERTY" || b === "WIND") out.add("PROP");
    if (b === "PACKAGE") {
      out.add("GL");
      out.add("PROP");
    }
    if (b === "EXCESS") out.add("UMB");
  }
  return [...out];
}

export const BASE_LINE_LABEL: Record<string, string> = {
  GL: "General Liability",
  PROPERTY: "Property",
  PACKAGE: "Package",
  WIND: "Wind",
  EXCESS: "Excess",
  CYBER: "Cyber",
};

/** Minimal location/building shape for Property Details completion. */
export type PropertyLocation = {
  locationNumber: number;
  addressLine1: string;
  buildings: {
    buildingNumber: number;
    yearBuilt: number | null;
    totalSqft: number | null;
    constructionType: string;
    insurableValue: string | number | null;
  }[];
};

/**
 * Property Details is complete when there's at least one location, every
 * location has an address and at least one building, and every building has
 * the four facts carriers need to rate it.
 */
export function propertyRequirements(locations: PropertyLocation[]): {
  done: number;
  total: number;
  missing: string[];
} {
  const missing: string[] = [];
  let done = 0;
  let total = 1;
  if (locations.length > 0) done++;
  else missing.push("Add at least one location");
  for (const l of locations) {
    const tag = `Location ${l.locationNumber}`;
    total += 2;
    if (l.addressLine1.trim()) done++;
    else missing.push(`${tag}: address`);
    if (l.buildings.length > 0) done++;
    else missing.push(`${tag}: add a building`);
    for (const b of l.buildings) {
      const bt = `${tag}, building ${b.buildingNumber}`;
      const checks: [boolean, string][] = [
        [b.yearBuilt != null, "year built"],
        [b.totalSqft != null && b.totalSqft > 0, "square footage"],
        [Boolean(b.constructionType), "construction type"],
        [Number(b.insurableValue ?? 0) > 0, "insurable value"],
      ];
      for (const [ok, what] of checks) {
        total++;
        if (ok) done++;
        else missing.push(`${bt}: ${what}`);
      }
    }
  }
  return { done, total, missing };
}
