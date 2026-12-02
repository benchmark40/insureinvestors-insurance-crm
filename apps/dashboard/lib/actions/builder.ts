"use server";

import { revalidatePath } from "next/cache";

import { Prisma } from "@prisma/client";
import { db } from "@insureinvestorsv2/db";

import { getProduct } from "@/lib/builder/catalog";
import {
  flatten,
  isVisible,
  lobCodes,
  propertyRequirements,
  sectionProgress,
  type Address,
  type Answers,
  type AnswerValue,
  type BuilderField,
} from "@/lib/builder/logic";
import { resolveAnswers } from "@/lib/builder/resolve";
import { requireAuth } from "@/lib/require-auth";
import { assertOwnedSubmission } from "@/lib/scope";

/*
 * Product submission builder (Pathpoint-style). Every answer is stored in
 * Submission.answers[sectionKey][fieldKey]. Answers that have a home in an
 * existing column are copied there too (MIRRORS), so the ACORD/supplemental
 * PDFs and the other submission tabs show them.
 */

const toDate = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00Z`);

/** "$1M" → 1000000, "$500K" → 500000, "$0 (excluded)" → 0. */
function money(s: string): number | null {
  const m = s.replace(/,/g, "").match(/\$?\s*([\d.]+)\s*([KkMm])?/);
  if (!m) return null;
  const n = Number(m[1]) * (m[2]?.toUpperCase() === "M" ? 1e6 : m[2]?.toUpperCase() === "K" ? 1e3 : 1);
  return Number.isFinite(n) ? n : null;
}
const num = (v: AnswerValue) => (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null);
const yes = (v: AnswerValue) => typeof v === "string" && v.toLowerCase() === "yes";

type Ids = { submissionId: number; customerId: number };
type Mirror = (v: AnswerValue, ids: Ids) => Promise<unknown>;

const sub = (ids: Ids, data: Prisma.SubmissionUpdateInput) => db.submission.update({ where: { id: ids.submissionId }, data });
const cust = (ids: Ids, data: Prisma.CustomerUpdateInput) => db.customer.update({ where: { id: ids.customerId }, data });
const gl = (ids: Ids, data: Prisma.SubmissionGLCoverageUncheckedUpdateInput) =>
  db.submissionGLCoverage.upsert({
    where: { submissionId: ids.submissionId },
    create: { submissionId: ids.submissionId, ...(data as object) } as Prisma.SubmissionGLCoverageUncheckedCreateInput,
    update: data,
  });

const MIRRORS: Record<string, Mirror> = {
  namedInsured: (v, ids) => sub(ids, { namedInsured: String(v ?? "") }),
  dba: (v, ids) => cust(ids, { dba: String(v ?? "") }),
  mailingAddress: (v, ids) => {
    const a = (v ?? {}) as Address;
    return cust(ids, {
      addressLine1: a.line1 ?? "",
      addressLine2: a.line2 ?? "",
      city: a.city ?? "",
      state: a.state ?? "",
      zipCode: a.zip ?? "",
    });
  },
  entityType: (v, ids) => sub(ids, { businessEntity: String(v ?? "") }),
  businessDescription: (v, ids) => sub(ids, { businessDescription: String(v ?? "") }),
  projectedRevenue12mo: (v, ids) => sub(ids, { annualRevenue: num(v) }),
  annualRevenue: (v, ids) => sub(ids, { annualRevenue: num(v) }),
  yearFounded: (v, ids) => {
    const y = num(v);
    return sub(ids, { yearsInBusiness: y ? Math.max(0, new Date().getFullYear() - y) : null });
  },
  hasWebsite: (v, ids) => sub(ids, { hasOnlinePresence: yes(v) }),
  otherBusinesses: (v, ids) => sub(ids, { operatesOtherBusinesses: yes(v) }),
  policyPeriod: (v, ids) => {
    if (typeof v !== "string" || !v) return sub(ids, { targetEffectiveDate: null, targetExpirationDate: null });
    const eff = toDate(v);
    const exp = new Date(eff);
    exp.setUTCFullYear(exp.getUTCFullYear() + 1);
    return sub(ids, { targetEffectiveDate: eff, targetExpirationDate: exp });
  },
  occAggLimit: (v, ids) => {
    const [occ, agg] = String(v ?? "").split("/").map((x) => money(x));
    return occ != null && agg != null ? gl(ids, { eachOccurrenceLimit: occ, generalAggregate: agg }) : Promise.resolve();
  },
  productsCompletedOpsLimit: (v, ids) => {
    const n = money(String(v ?? ""));
    return n != null ? gl(ids, { productsCompletedOpsAggregate: n }) : Promise.resolve();
  },
  personalAdvInjuryLimit: (v, ids) => {
    const n = money(String(v ?? ""));
    return n != null ? gl(ids, { personalAdvertisingInjuryLimit: n }) : Promise.resolve();
  },
  medicalExpenseLimit: (v, ids) => {
    const n = money(String(v ?? ""));
    return n != null ? gl(ids, { medicalExpense: n }) : Promise.resolve();
  },
  damageToRentedPremisesLimit: (v, ids) => {
    const n = money(String(v ?? ""));
    return n != null ? gl(ids, { damageToRentedPremises: n }) : Promise.resolve();
  },
};

/** Validates a value against the field's type before it's stored. */
function sanitize(f: BuilderField, v: unknown): AnswerValue {
  if (v === null || v === undefined) return null;
  switch (f.type) {
    case "address": {
      const a = (typeof v === "object" ? v : {}) as Record<string, unknown>;
      const s = (k: string) => (typeof a[k] === "string" ? (a[k] as string).slice(0, 200) : "");
      return { line1: s("line1"), line2: s("line2"), city: s("city"), state: s("state"), zip: s("zip") };
    }
    case "multiselect":
    case "classCode":
      return Array.isArray(v) ? v.filter((x) => typeof x === "string").map((x) => x.slice(0, 200)).slice(0, 100) : [];
    case "percentSplit": {
      if (typeof v !== "object" || Array.isArray(v)) return {};
      const out: Record<string, string> = {};
      for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
        if (typeof x === "string" || typeof x === "number") out[k.slice(0, 200)] = String(x).slice(0, 12);
      }
      return out;
    }
    case "yesno":
      return v === "yes" || v === "no" ? v : null;
    default:
      return typeof v === "string" ? v.slice(0, 5000) : String(v);
  }
}

async function loadOwned(uuid: string) {
  const ctx = await requireAuth();
  const owned = await assertOwnedSubmission(ctx, uuid);
  const s = await db.submission.findUniqueOrThrow({
    where: { id: owned.id },
    select: { id: true, uuid: true, customerId: true, productKey: true, answers: true },
  });
  return { ctx, s };
}

const bust = (uuid: string) => {
  revalidatePath(`/submissions/${uuid}`, "layout");
};

export async function saveBuilderAnswer(
  uuid: string,
  sectionKey: string,
  fieldKey: string,
  value: unknown,
): Promise<void> {
  const { s } = await loadOwned(uuid);
  const product = getProduct(s.productKey);
  if (!product) throw new Error("Pick a product for this submission first.");
  const field = product.sections.find((x) => x.key === sectionKey)?.fields.find((f) => f.key === fieldKey);
  if (!field) throw new Error("Unknown question");
  const clean = sanitize(field, value);

  const answers = ((s.answers ?? {}) as Answers) || {};
  answers[sectionKey] = { ...(answers[sectionKey] ?? {}), [fieldKey]: clean };
  await db.submission.update({ where: { id: s.id }, data: { answers: answers as Prisma.InputJsonValue } });

  const mirror = MIRRORS[fieldKey];
  if (mirror) await mirror(clean, { submissionId: s.id, customerId: s.customerId });
}

export async function setSubmissionProduct(uuid: string, productKey: string): Promise<void> {
  const { s } = await loadOwned(uuid);
  const product = getProduct(productKey);
  if (!product) throw new Error("Unknown product");
  await db.submission.update({
    where: { id: s.id },
    data: { productKey, linesOfBusiness: lobCodes(product.baseLines) },
  });
  bust(uuid);
}

/** Start a new submission for a product. Agents own what they create. */
export async function createBuilderSubmission(input: {
  productKey: string;
  insuredName: string;
}): Promise<{ uuid: string }> {
  const ctx = await requireAuth();
  const product = getProduct(input.productKey);
  if (!product) throw new Error("Unknown product");
  const name = input.insuredName.trim().slice(0, 200);
  if (!name) throw new Error("Enter the insured's name.");
  const owner = ctx.isAdmin ? null : ctx.user.id;

  const created = await db.$transaction(async (tx) => {
    const customer = await tx.customer.create({
      data: { brokerId: ctx.broker.id, businessName: name, defaultProducerId: owner },
    });
    return tx.submission.create({
      data: {
        customerId: customer.id,
        status: "draft",
        productKey: product.key,
        linesOfBusiness: lobCodes(product.baseLines),
        namedInsured: name,
        answers: { generalInformation: { namedInsured: name } } as Prisma.InputJsonValue,
        createdById: ctx.user.id,
        producerId: owner,
      },
      select: { uuid: true },
    });
  });
  revalidatePath("/", "layout");
  return created;
}

export type SubmitResult = { ok: true } | { ok: false; missing: { section: string; items: string[] }[] };

/** Mark the submission ready once every required question is answered. */
export async function submitBuilder(uuid: string): Promise<SubmitResult> {
  const ctx = await requireAuth();
  const owned = await assertOwnedSubmission(ctx, uuid);
  const s = await db.submission.findUniqueOrThrow({
    where: { id: owned.id },
    include: {
      customer: true,
      locations: { orderBy: { locationNumber: "asc" }, include: { buildings: { orderBy: { buildingNumber: "asc" } } } },
    },
  });
  const product = getProduct(s.productKey);
  if (!product) return { ok: false, missing: [{ section: "Product", items: ["Pick a product"] }] };
  const answers = await resolveAnswers(product, s);
  const flat = flatten(answers);
  const missing: { section: string; items: string[] }[] = [];
  for (const sec of product.sections) {
    const extra = sec.key === "propertyDetails" ? propertyRequirements(s.locations.map((l) => ({
      locationNumber: l.locationNumber,
      addressLine1: l.addressLine1,
      buildings: l.buildings.map((b) => ({
        buildingNumber: b.buildingNumber,
        yearBuilt: b.yearBuilt,
        totalSqft: b.totalSqft,
        constructionType: b.constructionType,
        insurableValue: b.insurableValue ? b.insurableValue.toString() : null,
      })),
    }))) : undefined;
    const p = sectionProgress(sec, answers, extra);
    const items = [...p.missing.filter((f) => isVisible(f, flat)).map((f) => f.label), ...p.extraMissing];
    if (items.length) missing.push({ section: sec.title, items });
  }
  if (missing.length) return { ok: false, missing };
  if (s.status === "draft") {
    await db.submission.update({ where: { id: s.id }, data: { status: "ready" } });
  }
  bust(uuid);
  return { ok: true };
}
