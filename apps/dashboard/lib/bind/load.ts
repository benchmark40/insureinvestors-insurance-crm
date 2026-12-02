/**
 * Everything the bind workspace (/submissions/[uuid]/bind) shows, scoped to the
 * signed-in user and serialized for client components (no Decimals or Dates).
 */

import { db, type Prisma } from "@insureinvestorsv2/db";

import { ascendMode, isSimulatedProgram, type AscendMode } from "@/lib/ascend/mode";
import {
  parseQuoteDetails,
  quoteTotal,
  type QuoteDetails,
} from "@/lib/bind/quote-details";
import { esignMode, type ESignMode } from "@/lib/esign/config";
import { type AuthContext } from "@/lib/require-auth";

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const day = (d: Date | null | undefined) =>
  d ? d.toISOString().slice(0, 10) : null;

export type BindQuote = {
  id: number;
  carrierName: string;
  wholesalerName: string | null;
  ascendMapped: boolean;
  quoteNumber: string;
  effectiveDate: string | null;
  expirationDate: string | null;
  premium: number;
  policyFee: number;
  otherFees: number;
  taxes: number;
  wholesalerFee: number;
  total: number;
  commissionPct: number;
  status: string;
  notes: string;
  details: QuoteDetails;
  documents: { id: number; filename: string; docType: string; fileUrl: string }[];
  selected: boolean;
};

export type BindProposal = {
  id: number;
  uuid: string;
  token: string;
  status: string;
  quoteIds: number[];
  ascendProgramId: string | null;
  simulatedProgram: boolean;
  programCheckoutUrl: string | null;
  paymentProposalUrl: string | null;
  presentedAt: string | null;
  acceptedAt: string | null;
};

export type EnvelopeDoc = { documentId: string; key: string; name: string };
export type SignedDoc = { submissionDocumentId: number; name: string };

export type BindEnvelope = {
  uuid: string;
  provider: string;
  envelopeId: string;
  status: string;
  signerName: string;
  signerEmail: string;
  documents: EnvelopeDoc[];
  signedDocuments: SignedDoc[];
  sentAt: string | null;
  deliveredAt: string | null;
  completedAt: string | null;
  declinedAt: string | null;
  voidedAt: string | null;
  statusMessage: string;
  createdAt: string;
};

export type BindPolicy = {
  uuid: string;
  policyNumber: string;
  carrierName: string;
  inceptionDate: string;
  expirationDate: string;
  lines: string[];
  boundQuoteId: number | null;
  premium: number;
  fees: number;
  taxes: number;
  invoice: {
    invoiceNumber: string;
    total: number;
    amountPaid: number;
    status: string;
    dueDate: string;
  } | null;
  createdAt: string;
};

export type BindWorkspace = {
  submission: {
    uuid: string;
    status: string;
    insuredName: string;
    linesOfBusiness: string[];
    productLabel: string;
    targetEffectiveDate: string | null;
    targetExpirationDate: string | null;
    mailingAddress: string;
  };
  primaryContact: { id: number | null; name: string; email: string; phone: string };
  producer: { name: string; email: string } | null;
  quotes: BindQuote[];
  proposal: BindProposal | null;
  envelopes: BindEnvelope[];
  policies: BindPolicy[];
  submissionDocuments: { id: number; filename: string; uploadedAt: string }[];
  modes: { esign: ESignMode; ascend: AscendMode };
};

const LOB_LABELS: Record<string, string> = {
  PROP: "Property",
  GL: "General Liability",
  UMB: "Umbrella",
  AUTO: "Commercial Auto",
  WC: "Workers' Comp",
  CRIME: "Crime",
};

/** Proposal states that still represent the bind in progress (or done). */
const LIVE_PROPOSAL_STATUSES = ["draft", "presented", "accepted"] as const;

/** The proposal the bind workspace drives: accepted, else the newest open one. */
export async function findBindProposal(
  submissionId: number,
  tx: Prisma.TransactionClient | typeof db = db,
) {
  const proposals = await tx.proposal.findMany({
    where: {
      submissionId,
      status: { in: [...LIVE_PROPOSAL_STATUSES] },
    },
    orderBy: { createdAt: "desc" },
    include: { quotes: { orderBy: { sortOrder: "asc" } } },
  });
  return (
    proposals.find((p) => p.status === "accepted") ??
    proposals.find((p) => p.status === "presented") ??
    proposals[0] ??
    null
  );
}

export function asEnvelopeDocs(v: Prisma.JsonValue): EnvelopeDoc[] {
  return Array.isArray(v)
    ? v.flatMap((d) => {
        const o = d as Record<string, unknown> | null;
        return o && typeof o.documentId === "string"
          ? [{ documentId: o.documentId, key: String(o.key ?? ""), name: String(o.name ?? "") }]
          : [];
      })
    : [];
}

export function asSignedDocs(v: Prisma.JsonValue): SignedDoc[] {
  return Array.isArray(v)
    ? v.flatMap((d) => {
        const o = d as Record<string, unknown> | null;
        return o && typeof o.submissionDocumentId === "number"
          ? [{ submissionDocumentId: o.submissionDocumentId, name: String(o.name ?? "") }]
          : [];
      })
    : [];
}

export async function loadBindWorkspace(
  ctx: AuthContext,
  submissionUuid: string,
): Promise<BindWorkspace | null> {
  const s = await db.submission.findFirst({
    where: { uuid: submissionUuid, customer: ctx.customerWhere },
    include: {
      customer: true,
      producer: { select: { name: true, firstName: true, lastName: true, email: true } },
      contacts: { orderBy: { id: "asc" } },
      quotes: {
        where: { status: { notIn: ["rejected", "withdrawn"] } },
        orderBy: [{ premium: "asc" }],
        include: {
          carrier: { select: { name: true, ascendIdentifier: true } },
          wholesaler: { select: { name: true } },
          documents: { orderBy: { uploadedAt: "asc" } },
        },
      },
      signatureEnvelopes: { orderBy: { createdAt: "desc" } },
      boundPolicies: {
        orderBy: { createdAt: "asc" },
        include: {
          carrier: { select: { name: true } },
          linesOfBusiness: { select: { code: true } },
          transactions: {
            where: { transactionType: "new_business" },
            include: { invoice: true },
            take: 1,
          },
        },
      },
      documents: { orderBy: { uploadedAt: "desc" }, select: { id: true, filename: true, uploadedAt: true } },
    },
  });
  if (!s) return null;

  const lobs = ((s.linesOfBusiness as string[] | null) ?? []).filter(
    (c) => typeof c === "string",
  );
  const proposal = await findBindProposal(s.id);
  const selectedIds = new Set(proposal?.quotes.map((q) => q.carrierQuoteId) ?? []);

  const quotes: BindQuote[] = s.quotes.map((q) => {
    const money = {
      premium: Number(q.premium),
      policyFee: Number(q.policyFee),
      otherFees: Number(q.otherFees),
      taxes: Number(q.taxes),
      wholesalerFee: Number(q.wholesalerFee),
    };
    return {
      id: q.id,
      carrierName: q.carrier.name,
      wholesalerName: q.wholesaler?.name ?? null,
      ascendMapped: !!q.carrier.ascendIdentifier,
      quoteNumber: q.quoteNumber,
      effectiveDate: day(q.effectiveDate ?? s.targetEffectiveDate),
      expirationDate: day(q.expirationDate ?? s.targetExpirationDate),
      ...money,
      total: quoteTotal(money),
      commissionPct: Number(q.commissionPct),
      status: q.status,
      notes: q.notes,
      details: parseQuoteDetails(q.coveragesSummary, lobs),
      documents: q.documents.map((d) => ({
        id: d.id,
        filename: d.filename || d.docType.replace("_", " "),
        docType: d.docType,
        fileUrl: d.fileUrl,
      })),
      selected: selectedIds.has(q.id),
    };
  });

  const primary =
    s.contacts.find((c) => c.role === "primary") ?? s.contacts[0] ?? null;
  const customerName =
    s.customer.businessName ||
    `${s.customer.firstName ?? ""} ${s.customer.lastName ?? ""}`.trim();

  const producerName = s.producer
    ? s.producer.name ||
      `${s.producer.firstName ?? ""} ${s.producer.lastName ?? ""}`.trim() ||
      s.producer.email
    : null;

  return {
    submission: {
      uuid: s.uuid,
      status: s.status,
      insuredName: s.namedInsured || customerName || "Unnamed insured",
      linesOfBusiness: lobs,
      productLabel: lobs.map((c) => LOB_LABELS[c] ?? c).join(" & ") || "Commercial",
      targetEffectiveDate: day(s.targetEffectiveDate),
      targetExpirationDate: day(s.targetExpirationDate),
      mailingAddress: [
        s.customer.addressLine1,
        s.customer.city,
        [s.customer.state, s.customer.zipCode].filter(Boolean).join(" "),
      ]
        .filter(Boolean)
        .join(", "),
    },
    primaryContact: {
      id: primary?.id ?? null,
      name: primary?.name ?? "",
      email: primary?.email || s.customer.email || "",
      phone: primary?.phone || s.customer.phone || "",
    },
    producer: s.producer
      ? { name: producerName ?? "", email: s.producer.email }
      : null,
    quotes,
    proposal: proposal
      ? {
          id: proposal.id,
          uuid: proposal.uuid,
          token: proposal.token,
          status: proposal.status,
          quoteIds: proposal.quotes.map((q) => q.carrierQuoteId),
          ascendProgramId: proposal.ascendProgramId,
          simulatedProgram: isSimulatedProgram(proposal.ascendProgramId),
          programCheckoutUrl: proposal.programCheckoutUrl,
          paymentProposalUrl: proposal.paymentProposalUrl,
          presentedAt: iso(proposal.presentedAt),
          acceptedAt: iso(proposal.acceptedAt),
        }
      : null,
    envelopes: s.signatureEnvelopes.map((e) => ({
      uuid: e.uuid,
      provider: e.provider,
      envelopeId: e.envelopeId,
      status: e.status,
      signerName: e.signerName,
      signerEmail: e.signerEmail,
      documents: asEnvelopeDocs(e.documents),
      signedDocuments: asSignedDocs(e.signedDocuments),
      sentAt: iso(e.sentAt),
      deliveredAt: iso(e.deliveredAt),
      completedAt: iso(e.completedAt),
      declinedAt: iso(e.declinedAt),
      voidedAt: iso(e.voidedAt),
      statusMessage: e.statusMessage,
      createdAt: e.createdAt.toISOString(),
    })),
    policies: s.boundPolicies.map((p) => {
      const txn = p.transactions[0];
      return {
        uuid: p.uuid,
        policyNumber: p.policyNumber,
        carrierName: p.carrier.name,
        inceptionDate: p.inceptionDate.toISOString().slice(0, 10),
        expirationDate: p.expirationDate.toISOString().slice(0, 10),
        lines: p.linesOfBusiness.map((l) => LOB_LABELS[l.code] ?? l.code),
        boundQuoteId: p.boundQuoteId,
        premium: Number(txn?.premiumChange ?? 0),
        fees: Number(txn?.feeChange ?? 0),
        taxes: Number(txn?.taxChange ?? 0),
        invoice: txn?.invoice
          ? {
              invoiceNumber: txn.invoice.invoiceNumber,
              total: Number(txn.invoice.total),
              amountPaid: Number(txn.invoice.amountPaid),
              status: txn.invoice.status,
              dueDate: txn.invoice.dueDate.toISOString().slice(0, 10),
            }
          : null,
        createdAt: p.createdAt.toISOString(),
      };
    }),
    submissionDocuments: s.documents.map((d) => ({
      id: d.id,
      filename: d.filename,
      uploadedAt: d.uploadedAt.toISOString(),
    })),
    modes: { esign: esignMode(), ascend: ascendMode() },
  };
}
