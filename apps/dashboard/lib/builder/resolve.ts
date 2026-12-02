import type { Answers, AnswerValue, BuilderProduct } from "./logic";

/**
 * Answers to show for a submission: what's been saved in the builder, with
 * blanks filled from existing columns (submissions started in the client
 * quote flow or edited on other tabs).
 */
export function resolveAnswers(
  product: BuilderProduct,
  s: {
    answers: unknown;
    namedInsured: string;
    businessEntity: string;
    businessDescription: string;
    annualRevenue: unknown;
    targetEffectiveDate: Date | null;
    customer: { businessName: string; dba: string; addressLine1: string; addressLine2: string; city: string; state: string; zipCode: string };
  },
): Answers {
  const saved = ((s.answers ?? {}) as Answers) || {};
  const fromColumns: Record<string, AnswerValue> = {
    namedInsured: s.namedInsured || s.customer.businessName || null,
    dba: s.customer.dba || null,
    mailingAddress: s.customer.addressLine1
      ? { line1: s.customer.addressLine1, line2: s.customer.addressLine2, city: s.customer.city, state: s.customer.state, zip: s.customer.zipCode }
      : null,
    entityType: s.businessEntity || null,
    businessDescription: s.businessDescription || null,
    projectedRevenue12mo: s.annualRevenue != null ? String(s.annualRevenue) : null,
    annualRevenue: s.annualRevenue != null ? String(s.annualRevenue) : null,
    policyPeriod: s.targetEffectiveDate ? s.targetEffectiveDate.toISOString().slice(0, 10) : null,
  };
  const out: Answers = {};
  for (const sec of product.sections) {
    out[sec.key] = { ...(saved[sec.key] ?? {}) };
    for (const f of sec.fields) {
      const cur = out[sec.key]![f.key];
      if ((cur === undefined || cur === null || cur === "") && fromColumns[f.key] != null) {
        out[sec.key]![f.key] = fromColumns[f.key]!;
      }
    }
  }
  return out;
}

