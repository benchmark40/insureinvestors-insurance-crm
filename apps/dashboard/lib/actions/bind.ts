"use server";

import { randomUUID } from "node:crypto";

import { revalidatePath } from "next/cache";

import { acceptAndBindProposal, db, type Prisma } from "@insureinvestorsv2/db";

import { ascendMode, isSimulatedProgram, SIMULATED_PROGRAM_PREFIX } from "@/lib/ascend/mode";
import {
  cancelAscendProgram,
  fetchAscendProgramStatus,
  presentProposalOnAscend,
} from "@/lib/ascend/programs";
import {
  BIND_DOCS,
  isBindDocKey,
  renderBindDoc,
  type BindDocKey,
} from "@/lib/bind/documents";
import { asEnvelopeDocs, findBindProposal, loadBindWorkspace } from "@/lib/bind/load";
import {
  BIND_LINE_KEYS,
  PACKAGE_COVERS,
  parseQuoteDetails,
  type BindLine,
  type QuoteDetails,
  type Subjectivity,
  type SubjectivityStatus,
} from "@/lib/bind/quote-details";
import {
  resendProviderEnvelope,
  sendEnvelope,
  storeSignedDocuments,
  syncEnvelope,
  voidProviderEnvelope,
} from "@/lib/esign/envelopes";
import { requireAuth, type AuthContext } from "@/lib/require-auth";
import { assertOwnedQuote, assertOwnedSubmission } from "@/lib/scope";

function revalidate(uuid: string) {
  revalidatePath(`/submissions/${uuid}/bind`);
  revalidatePath(`/submissions/${uuid}`);
}

const OPEN_ENVELOPE = ["created", "sent", "delivered"] as const;

// =============================================================================
// Explore options — choose one option per line; the choice is the draft Proposal
// =============================================================================

function conflicts(a: BindLine, b: BindLine): boolean {
  if (a === b) return true;
  if (a === "package" && PACKAGE_COVERS.includes(b)) return true;
  if (b === "package" && PACKAGE_COVERS.includes(a)) return true;
  return false;
}

async function lockedProposalGuard(proposal: { status: string } | null) {
  if (proposal?.status === "accepted") {
    throw new Error("This submission is already paid and bound.");
  }
  if (proposal?.status === "presented") {
    throw new Error(
      "A checkout link is already out with these coverages. Cancel it on the Pay step before changing the selection.",
    );
  }
}

export async function selectBindOption(
  submissionUuid: string,
  quoteId: number,
): Promise<void> {
  const ctx = await requireAuth();
  const sub = await assertOwnedSubmission(ctx, submissionUuid);

  await db.$transaction(async (tx) => {
    const submission = await tx.submission.findUniqueOrThrow({
      where: { id: sub.id },
      select: { id: true, customerId: true, linesOfBusiness: true, namedInsured: true },
    });
    const lobs = (submission.linesOfBusiness as string[] | null) ?? [];
    const quote = await tx.carrierQuote.findFirst({
      where: { id: quoteId, submissionId: sub.id },
    });
    if (!quote) throw new Error("Quote not found");
    if (["rejected", "withdrawn", "expired"].includes(quote.status)) {
      throw new Error(`This quote is ${quote.status} and can't be selected.`);
    }

    let proposal = await findBindProposal(sub.id, tx);
    await lockedProposalGuard(proposal);
    if (!proposal) {
      proposal = await tx.proposal.create({
        data: {
          submissionId: sub.id,
          customerId: submission.customerId,
          title: `Bind — ${submission.namedInsured || "selected coverages"}`.slice(0, 120),
          createdById: ctx.user.id,
        },
        include: { quotes: { orderBy: { sortOrder: "asc" } } },
      });
    }

    const line = parseQuoteDetails(quote.coveragesSummary, lobs).line;
    const existing = await tx.carrierQuote.findMany({
      where: { id: { in: proposal.quotes.map((q) => q.carrierQuoteId) } },
      select: { id: true, coveragesSummary: true },
    });
    const drop = existing
      .filter(
        (q) =>
          q.id !== quoteId &&
          conflicts(line, parseQuoteDetails(q.coveragesSummary, lobs).line),
      )
      .map((q) => q.id);
    if (drop.length) {
      await tx.proposalQuote.deleteMany({
        where: { proposalId: proposal.id, carrierQuoteId: { in: drop } },
      });
    }

    if (quote.status === "received" || quote.status === "reviewing") {
      await tx.carrierQuote.update({
        where: { id: quote.id },
        data: { status: "accepted" },
      });
    }
    await tx.proposalQuote.upsert({
      where: {
        proposalId_carrierQuoteId: { proposalId: proposal.id, carrierQuoteId: quote.id },
      },
      create: {
        proposalId: proposal.id,
        carrierQuoteId: quote.id,
        sortOrder: Math.max(0, BIND_LINE_KEYS.indexOf(line)),
      },
      update: {},
    });
  });

  revalidate(submissionUuid);
}

export async function deselectBindOption(
  submissionUuid: string,
  quoteId: number,
): Promise<void> {
  const ctx = await requireAuth();
  const sub = await assertOwnedSubmission(ctx, submissionUuid);
  const proposal = await findBindProposal(sub.id);
  if (!proposal) return;
  await lockedProposalGuard(proposal);
  await db.proposalQuote.deleteMany({
    where: { proposalId: proposal.id, carrierQuoteId: quoteId },
  });
  revalidate(submissionUuid);
}

// =============================================================================
// Option details + subjectivities (CarrierQuote.coveragesSummary)
// =============================================================================

async function quoteForEdit(ctx: AuthContext, quoteId: number) {
  await assertOwnedQuote(ctx, quoteId);
  const q = await db.carrierQuote.findUniqueOrThrow({
    where: { id: quoteId },
    select: {
      id: true,
      coveragesSummary: true,
      submission: { select: { uuid: true, linesOfBusiness: true } },
    },
  });
  const raw =
    q.coveragesSummary && typeof q.coveragesSummary === "object" && !Array.isArray(q.coveragesSummary)
      ? (q.coveragesSummary as Record<string, unknown>)
      : {};
  const details = parseQuoteDetails(raw, (q.submission.linesOfBusiness as string[]) ?? []);
  return { q, raw, details };
}

async function writeDetails(
  quoteId: number,
  raw: Record<string, unknown>,
  details: QuoteDetails,
) {
  // Keep any keys we don't own (the column predates this feature).
  await db.carrierQuote.update({
    where: { id: quoteId },
    data: { coveragesSummary: { ...raw, ...details } as Prisma.InputJsonValue },
  });
}

export async function updateQuoteDetails(
  quoteId: number,
  patch: {
    line: BindLine;
    limits: string;
    limitsLabel: string;
    deductible: string;
    amBestRating: string;
    tags: string[];
  },
): Promise<void> {
  const ctx = await requireAuth();
  const { q, raw, details } = await quoteForEdit(ctx, quoteId);
  if (!BIND_LINE_KEYS.includes(patch.line)) throw new Error("Unknown line");

  const next = parseQuoteDetails(
    { ...details, ...patch, subjectivities: details.subjectivities },
    [],
  );

  // A selected option whose line changed may now clash with another selection.
  if (next.line !== details.line) {
    const proposal = await db.proposalQuote.findFirst({
      where: {
        carrierQuoteId: quoteId,
        proposal: { status: { in: ["presented", "accepted"] } },
      },
      select: { id: true },
    });
    if (proposal) {
      throw new Error("This option is part of a checkout already — its line can't change.");
    }
  }
  await writeDetails(quoteId, raw, next);
  revalidate(q.submission.uuid);
}

export async function addSubjectivities(
  quoteId: number,
  texts: string[],
): Promise<void> {
  const ctx = await requireAuth();
  const { q, raw, details } = await quoteForEdit(ctx, quoteId);
  const existing = new Set(details.subjectivities.map((s) => s.text.toLowerCase()));
  const added: Subjectivity[] = texts
    .map((t) => t.trim().slice(0, 500))
    .filter((t) => t && !existing.has(t.toLowerCase()))
    .map((text) => ({
      id: randomUUID().slice(0, 12),
      text,
      status: "open",
      note: "",
      updatedAt: null,
      updatedBy: null,
    }));
  if (!added.length) return;
  await writeDetails(quoteId, raw, {
    ...details,
    subjectivities: [...details.subjectivities, ...added].slice(0, 60),
  });
  revalidate(q.submission.uuid);
}

export async function updateSubjectivity(
  quoteId: number,
  subjectivityId: string,
  patch: { status?: SubjectivityStatus; note?: string },
): Promise<void> {
  const ctx = await requireAuth();
  const { q, raw, details } = await quoteForEdit(ctx, quoteId);
  const who = ctx.user.name || ctx.user.email;
  const subjectivities = details.subjectivities.map((s) =>
    s.id === subjectivityId
      ? {
          ...s,
          status:
            patch.status && ["open", "received", "waived"].includes(patch.status)
              ? patch.status
              : s.status,
          note: patch.note !== undefined ? patch.note.slice(0, 500) : s.note,
          updatedAt: new Date().toISOString(),
          updatedBy: who,
        }
      : s,
  );
  await writeDetails(quoteId, raw, { ...details, subjectivities });
  revalidate(q.submission.uuid);
}

export async function removeSubjectivity(
  quoteId: number,
  subjectivityId: string,
): Promise<void> {
  const ctx = await requireAuth();
  const { q, raw, details } = await quoteForEdit(ctx, quoteId);
  await writeDetails(quoteId, raw, {
    ...details,
    subjectivities: details.subjectivities.filter((s) => s.id !== subjectivityId),
  });
  revalidate(q.submission.uuid);
}

// =============================================================================
// Insured contact — receives the e-sign envelope and the checkout link
// =============================================================================

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function saveInsuredContact(
  submissionUuid: string,
  input: { name: string; email: string; phone: string },
): Promise<void> {
  const ctx = await requireAuth();
  const sub = await assertOwnedSubmission(ctx, submissionUuid);
  const name = input.name.trim().slice(0, 120);
  const email = input.email.trim().slice(0, 200);
  const phone = input.phone.trim().slice(0, 40);
  if (!name) throw new Error("Enter the insured contact's name");
  if (!EMAIL_RE.test(email)) throw new Error("Enter a valid email address");

  const primary = await db.submissionContact.findFirst({
    where: { submissionId: sub.id, role: "primary" },
    orderBy: { id: "asc" },
  });
  if (primary) {
    await db.submissionContact.update({
      where: { id: primary.id },
      data: { name, email, phone },
    });
  } else {
    await db.submissionContact.create({
      data: { submissionId: sub.id, role: "primary", name, email, phone },
    });
  }
  revalidate(submissionUuid);
}

// =============================================================================
// E-sign — DocuSign envelope to the insured
// =============================================================================

export async function sendForSignature(
  submissionUuid: string,
  input: { documentKeys: string[]; message: string },
): Promise<void> {
  const ctx = await requireAuth();
  const sub = await assertOwnedSubmission(ctx, submissionUuid);
  const ws = await loadBindWorkspace(ctx, submissionUuid);
  if (!ws) throw new Error("Submission not found");

  if (!ws.quotes.some((q) => q.selected)) {
    throw new Error("Select at least one coverage option before sending for signature.");
  }
  const contact = ws.primaryContact;
  if (!contact.name || !EMAIL_RE.test(contact.email)) {
    throw new Error("Add the insured contact's name and email first.");
  }
  if (ws.envelopes.some((e) => (OPEN_ENVELOPE as readonly string[]).includes(e.status))) {
    throw new Error("An envelope is already out for signature. Void it before sending a new one.");
  }

  const keys = Array.from(new Set(input.documentKeys)).filter(isBindDocKey) as BindDocKey[];
  if (!keys.length) throw new Error("Pick at least one document to send.");
  // The request to bind carries the signature block; always lead with it.
  const ordered = (Object.keys(BIND_DOCS) as BindDocKey[]).filter((k) => keys.includes(k));

  const documents = [];
  for (const key of ordered) {
    const r = await renderBindDoc(ctx, ws, key, contact.name);
    documents.push({ key, name: r.name, pdf: r.pdf });
  }

  const sender = ctx.user.name || ctx.broker.name || "Your insurance broker";
  await sendEnvelope({
    submissionId: sub.id,
    proposalId: ws.proposal?.id ?? null,
    createdById: ctx.user.id,
    signer: { name: contact.name, email: contact.email },
    emailSubject: `Please sign to bind coverage — ${ws.submission.insuredName}`,
    emailBlurb:
      input.message.trim().slice(0, 2000) ||
      `Hi ${contact.name.split(" ")[0]},\n\nPlease review and sign the attached applications and request to bind so we can bind your coverage.\n\nThank you,\n${sender}`,
    documents,
  });
  revalidate(submissionUuid);
}

async function ownedEnvelope(ctx: AuthContext, envelopeUuid: string) {
  const env = await db.signatureEnvelope.findFirst({
    where: { uuid: envelopeUuid, submission: { customer: ctx.customerWhere } },
    include: { submission: { select: { id: true, uuid: true } } },
  });
  if (!env) throw new Error("Envelope not found");
  return env;
}

export async function refreshEnvelope(envelopeUuid: string): Promise<void> {
  const ctx = await requireAuth();
  const env = await ownedEnvelope(ctx, envelopeUuid);
  if (env.provider === "docusign") await syncEnvelope(env.envelopeId);
  revalidate(env.submission.uuid);
}

export async function resendSignatureEnvelope(envelopeUuid: string): Promise<void> {
  const ctx = await requireAuth();
  const env = await ownedEnvelope(ctx, envelopeUuid);
  if (!(OPEN_ENVELOPE as readonly string[]).includes(env.status)) {
    throw new Error(`This envelope is ${env.status} and can't be resent.`);
  }
  await resendProviderEnvelope(env.provider, env.envelopeId);
  revalidate(env.submission.uuid);
}

export async function voidSignatureEnvelope(
  envelopeUuid: string,
  reason: string,
): Promise<void> {
  const ctx = await requireAuth();
  const env = await ownedEnvelope(ctx, envelopeUuid);
  if (!(OPEN_ENVELOPE as readonly string[]).includes(env.status)) {
    throw new Error(`This envelope is ${env.status} and can't be voided.`);
  }
  const why = reason.trim() || "Voided by broker";
  await voidProviderEnvelope(env.provider, env.envelopeId, why);
  await db.signatureEnvelope.update({
    where: { id: env.id },
    data: { status: "voided", voidedAt: new Date(), statusMessage: `Voided: ${why}` },
  });
  revalidate(env.submission.uuid);
}

/** Local/dev only: act as the insured and "sign" a simulated envelope. */
export async function simulateEnvelopeSigned(envelopeUuid: string): Promise<void> {
  const ctx = await requireAuth();
  const env = await ownedEnvelope(ctx, envelopeUuid);
  if (env.provider !== "simulated") {
    throw new Error("Only simulated envelopes can be marked signed here.");
  }
  if (!(OPEN_ENVELOPE as readonly string[]).includes(env.status)) {
    throw new Error(`This envelope is ${env.status}.`);
  }
  const ws = await loadBindWorkspace(ctx, env.submission.uuid);
  if (!ws) throw new Error("Submission not found");

  await storeSignedDocuments(env.id, env.submission.id, env.submission.uuid, {
    completedAt: new Date(),
    documents: asEnvelopeDocs(env.documents),
    download: async (doc) =>
      isBindDocKey(doc.key)
        ? (await renderBindDoc(ctx, ws, doc.key, env.signerName)).pdf
        : Buffer.from(""),
    certificate: null,
    createdById: env.createdById,
    suffix: "signed - simulated",
  });
  revalidate(env.submission.uuid);
}

// =============================================================================
// Pay — Ascend program + billables + checkout link for the selected options
// =============================================================================

async function bindProposalFor(ctx: AuthContext, submissionUuid: string) {
  const sub = await assertOwnedSubmission(ctx, submissionUuid);
  const proposal = await findBindProposal(sub.id);
  return { sub, proposal };
}

export async function startCheckout(
  submissionUuid: string,
  opts: { withoutSignature?: boolean } = {},
): Promise<void> {
  const ctx = await requireAuth();
  const { sub, proposal } = await bindProposalFor(ctx, submissionUuid);
  if (!proposal || proposal.quotes.length === 0) {
    throw new Error("Select at least one coverage option first.");
  }
  if (proposal.status !== "draft") {
    throw new Error(`Checkout is already ${proposal.status === "accepted" ? "paid" : "created"}.`);
  }

  if (!opts.withoutSignature) {
    const signed = await db.signatureEnvelope.findFirst({
      where: { submissionId: sub.id, status: "completed" },
      select: { id: true },
    });
    if (!signed) {
      throw new Error(
        "The insured hasn't signed yet. Finish e-sign on the Subjectivities step, or tick “Continue without a signed application”.",
      );
    }
  }

  const mode = ascendMode();
  if (mode === "unconfigured") {
    throw new Error(
      "Ascend is not configured for this deployment (ASCEND_API_KEY, ASCEND_PRODUCER_ID, ASCEND_ACCOUNT_MANAGER_ID).",
    );
  }
  if (mode === "live") {
    await presentProposalOnAscend(proposal.id);
  } else {
    await db.proposal.update({
      where: { id: proposal.id },
      data: {
        ascendProgramId: `${SIMULATED_PROGRAM_PREFIX}${randomUUID()}`,
        status: "presented",
        presentedAt: new Date(),
      },
    });
  }
  revalidate(submissionUuid);
}

/** Pull the program status from Ascend (the webhook does this on its own too). */
export async function refreshPaymentStatus(submissionUuid: string): Promise<void> {
  const ctx = await requireAuth();
  const { proposal } = await bindProposalFor(ctx, submissionUuid);
  if (!proposal?.ascendProgramId || isSimulatedProgram(proposal.ascendProgramId)) return;
  const remote = await fetchAscendProgramStatus(proposal.ascendProgramId);
  if (remote.status === "purchased") {
    await acceptAndBindProposal(proposal.id);
  }
  revalidate(submissionUuid);
}

/** Local/dev only: record payment on a simulated program — same path as the webhook. */
export async function simulatePaymentReceived(submissionUuid: string): Promise<void> {
  const ctx = await requireAuth();
  const { proposal } = await bindProposalFor(ctx, submissionUuid);
  if (!proposal || !isSimulatedProgram(proposal.ascendProgramId)) {
    throw new Error("Only a simulated checkout can be marked paid here.");
  }
  await acceptAndBindProposal(proposal.id);
  revalidate(submissionUuid);
  revalidatePath("/policies");
}

/** Cancel the checkout link; the same options stay selected on a fresh draft. */
export async function cancelCheckout(submissionUuid: string): Promise<void> {
  const ctx = await requireAuth();
  const { sub, proposal } = await bindProposalFor(ctx, submissionUuid);
  if (!proposal || proposal.status !== "presented") {
    throw new Error("There's no open checkout to cancel.");
  }
  if (proposal.ascendProgramId && !isSimulatedProgram(proposal.ascendProgramId)) {
    await cancelAscendProgram(proposal.ascendProgramId);
  }
  await db.$transaction(async (tx) => {
    await tx.proposal.update({
      where: { id: proposal.id },
      data: { status: "cancelled", cancelledAt: new Date() },
    });
    await tx.proposal.create({
      data: {
        submissionId: sub.id,
        customerId: proposal.customerId,
        title: proposal.title,
        contactName: proposal.contactName,
        contactEmail: proposal.contactEmail,
        contactPhone: proposal.contactPhone,
        createdById: ctx.user.id,
        quotes: {
          create: proposal.quotes.map((q) => ({
            carrierQuoteId: q.carrierQuoteId,
            sortOrder: q.sortOrder,
            notes: q.notes,
          })),
        },
      },
    });
  });
  revalidate(submissionUuid);
}
