/**
 * Routes a single-field edit from the Forms tab to the existing server action
 * that owns that table, and applies the same change to the local copy of the
 * PDF data so completion updates immediately. No new write paths: every call
 * below is an action the other submission tabs already use, each of which
 * runs requireAuth() + the customerWhere ownership check.
 */

import { updateBuilding } from "@/lib/actions/buildings";
import { updateCustomer } from "@/lib/actions/customers";
import { upsertGLCoverage, updateGLClassification } from "@/lib/actions/gl-coverage";
import { updateLocation } from "@/lib/actions/locations";
import {
  updateSubmissionAdditionalInterest,
  updateSubmissionContact,
  updateSubmissionLossHistory,
  updateSubmissionOtherInsurance,
} from "@/lib/actions/submission-children";
import { updateSubmission } from "@/lib/actions/submissions";
import type { FieldKind, RowCollection, SingletonEntity } from "@/lib/forms/acord-spec";
import type { SubmissionForPdf } from "@/lib/pdf/shared";

import type { RawValue } from "./field-control";

export type Target =
  | { entity: SingletonEntity }
  | { entity: RowCollection; id: number }
  | { entity: "location"; id: number; uuid: string }
  | { entity: "building"; id: number; locationId: number };

type Converted =
  | { ok: true; patch: unknown; local: unknown }
  | { ok: false; error: string };

/** Defaults the DB applies when GL coverage is first created (schema.prisma). */
const GL_DEFAULTS: NonNullable<SubmissionForPdf["glCoverage"]> = {
  insuranceCarrier: "Atain Specialty Insurance Company",
  lineOfBusiness: "Commercial General Liability",
  formOfCoverage: "occurrence",
  carrierParticipationPct: "100",
  eachOccurrenceLimit: "1000000",
  generalAggregate: "2000000",
  productsCompletedOpsAggregate: "2000000",
  personalAdvertisingInjuryLimit: "1000000",
  medicalExpense: "5000",
  damageToRentedPremises: "100000",
  aggregateBasis: "policy",
};

/** Columns that are NOT NULL in the database, so blank isn't a valid save. */
const NON_NULLABLE = new Set([
  "claimsInLast5Years",
  "exposure",
  "carrierParticipationPct",
  "eachOccurrenceLimit",
  "generalAggregate",
  "productsCompletedOpsAggregate",
  "personalAdvertisingInjuryLimit",
  "medicalExpense",
  "damageToRentedPremises",
]);

export function convert(
  kind: FieldKind,
  column: string,
  raw: RawValue,
): Converted {
  if (kind === "bool") return { ok: true, patch: raw === true, local: raw === true };
  if (kind === "lob") {
    const arr = Array.isArray(raw) ? raw : [];
    return { ok: true, patch: arr, local: arr };
  }
  const str = typeof raw === "string" ? raw.trim() : "";
  if (kind === "date") {
    if (!str) return { ok: true, patch: null, local: null };
    const d = new Date(str);
    if (Number.isNaN(d.getTime())) return { ok: false, error: "Not a valid date" };
    return { ok: true, patch: d, local: d };
  }
  if (kind === "int" || kind === "money" || kind === "limit" || kind === "percent") {
    if (!str) {
      if (NON_NULLABLE.has(column)) return { ok: false, error: "This field can't be blank" };
      return { ok: true, patch: null, local: null };
    }
    const n = Number(str.replace(/[$,%\s]/g, ""));
    if (!Number.isFinite(n) || n < 0) return { ok: false, error: "Enter a positive number" };
    if (kind === "int") {
      if (!Number.isInteger(n)) return { ok: false, error: "Enter a whole number" };
      return { ok: true, patch: n, local: n };
    }
    if (kind === "percent" && n > 100) return { ok: false, error: "Enter 0–100" };
    // Decimal columns are carried as strings in SubmissionForPdf.
    return { ok: true, patch: n, local: String(n) };
  }
  return { ok: true, patch: str, local: str };
}

export async function persist(
  submissionUuid: string,
  s: SubmissionForPdf,
  target: Target,
  column: string,
  value: unknown,
): Promise<void> {
  // Patch types are validated by each action's zod schema on the server.
  const patch = { [column]: value } as never;
  switch (target.entity) {
    case "submission":
      return updateSubmission(submissionUuid, patch);
    case "customer":
      return updateCustomer(s.customer.uuid, patch);
    case "gl":
      return upsertGLCoverage(submissionUuid, patch);
    case "location":
      return updateLocation(target.uuid, patch);
    case "building":
      return updateBuilding(target.id, patch);
    case "contacts":
      return updateSubmissionContact(submissionUuid, target.id, patch);
    case "otherInsurance":
      return updateSubmissionOtherInsurance(submissionUuid, target.id, patch);
    case "lossHistory":
      return updateSubmissionLossHistory(submissionUuid, target.id, patch);
    case "additionalInterests":
      return updateSubmissionAdditionalInterest(submissionUuid, target.id, patch);
    case "glClassifications":
      return updateGLClassification(submissionUuid, target.id, patch);
  }
}

/** Immutable local update mirroring the write. */
export function applyLocal(
  s: SubmissionForPdf,
  target: Target,
  column: string,
  local: unknown,
): SubmissionForPdf {
  const set = <T extends object>(rec: T): T => ({ ...rec, [column]: local });
  switch (target.entity) {
    case "submission":
      return set(s);
    case "customer":
      return { ...s, customer: set(s.customer) };
    case "gl":
      return { ...s, glCoverage: set(s.glCoverage ?? GL_DEFAULTS) };
    case "location":
      return {
        ...s,
        locations: s.locations.map((l) => (l.id === target.id ? set(l) : l)),
      };
    case "building":
      return {
        ...s,
        locations: s.locations.map((l) =>
          l.id === target.locationId
            ? {
                ...l,
                buildings: l.buildings.map((b) =>
                  b.id === target.id ? set(b) : b,
                ),
              }
            : l,
        ),
      };
    default: {
      const key = target.entity;
      const rows = s[key] as Array<{ id: number }>;
      return {
        ...s,
        [key]: rows.map((r) => (r.id === target.id ? set(r) : r)),
      };
    }
  }
}
