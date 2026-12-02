/**
 * E-signature envelopes for the bind flow, behind one adapter:
 *
 *   docusign   real envelopes through the eSignature REST API (JWT auth)
 *   simulated  local/dev without keys — the row is recorded and "Mark signed"
 *              stores the generated PDFs as the signed copies
 *
 * Status is never taken from a webhook payload: syncEnvelope() re-reads the
 * envelope from DocuSign's authenticated API, then (once completed) downloads
 * the signed documents + certificate and saves them as SubmissionDocument rows.
 *
 * Server-only. syncEnvelope runs in system context (the Connect webhook); the
 * callers that act for a user check scope before calling in.
 */

import { randomUUID } from "node:crypto";

import { db, type SignatureEnvelopeStatus } from "@insureinvestorsv2/db";
import {
  deleteDocument,
  saveDocument,
} from "@insureinvestorsv2/lib/src/storage";

import {
  asEnvelopeDocs,
  asSignedDocs,
  type EnvelopeDoc,
  type SignedDoc,
} from "@/lib/bind/load";
import { connectWebhookUrl, esignMode } from "@/lib/esign/config";
import {
  createEnvelope,
  downloadDocument,
  getEnvelope,
  resendEnvelope,
  voidEnvelope,
  type DsEnvelope,
} from "@/lib/esign/docusign";

export const SIMULATED_PREFIX = "sim-";

export type OutgoingDoc = { key: string; name: string; pdf: Buffer };

/** Create the envelope at the provider and record it. Returns the row uuid. */
export async function sendEnvelope(input: {
  submissionId: number;
  proposalId: number | null;
  createdById: string;
  signer: { name: string; email: string };
  emailSubject: string;
  emailBlurb: string;
  documents: OutgoingDoc[];
}): Promise<string> {
  const mode = esignMode();
  if (mode === "unconfigured") {
    throw new Error(
      "DocuSign is not configured for this deployment. Ask an admin to set the DOCUSIGN_* environment variables.",
    );
  }

  const docs: EnvelopeDoc[] = input.documents.map((d, i) => ({
    documentId: String(i + 1),
    key: d.key,
    name: d.name,
  }));

  let envelopeId: string;
  let status: SignatureEnvelopeStatus = "sent";
  let provider: string;
  if (mode === "docusign") {
    const created = await createEnvelope({
      emailSubject: input.emailSubject,
      emailBlurb: input.emailBlurb,
      signer: input.signer,
      documents: input.documents.map((d, i) => ({
        documentId: String(i + 1),
        name: d.name,
        pdf: d.pdf,
      })),
      webhookUrl: connectWebhookUrl(),
    });
    envelopeId = created.envelopeId;
    status = mapStatus(created.status) ?? "sent";
    provider = "docusign";
  } else {
    envelopeId = `${SIMULATED_PREFIX}${randomUUID()}`;
    provider = "simulated";
  }

  const row = await db.signatureEnvelope.create({
    data: {
      submissionId: input.submissionId,
      proposalId: input.proposalId,
      provider,
      envelopeId,
      status,
      signerName: input.signer.name,
      signerEmail: input.signer.email,
      documents: docs,
      sentAt: new Date(),
      createdById: input.createdById,
      statusMessage:
        provider === "simulated"
          ? "Simulated envelope — DocuSign is not configured, nothing was emailed."
          : "",
    },
  });
  return row.uuid;
}

function mapStatus(s: string | undefined): SignatureEnvelopeStatus | null {
  switch (s) {
    case "created":
    case "sent":
    case "delivered":
    case "completed":
    case "declined":
    case "voided":
      return s;
    case "signed":
      return "delivered"; // all signed, DocuSign still finalizing
    case "deleted":
    case "timedout":
      return "voided";
    default:
      return null;
  }
}

const dt = (s: string | undefined) => (s ? new Date(s) : undefined);

/**
 * Bring a DocuSign envelope row up to date from the API. Idempotent and safe to
 * run concurrently (the webhook and a "Refresh" click): signed documents are
 * stored by whichever call claims the completion first.
 */
export async function syncEnvelope(envelopeId: string): Promise<{
  status: SignatureEnvelopeStatus;
  changed: boolean;
}> {
  const row = await db.signatureEnvelope.findUnique({
    where: { envelopeId },
    include: { submission: { select: { uuid: true } } },
  });
  if (!row) throw new Error("Envelope not found");
  if (row.provider !== "docusign") {
    return { status: row.status, changed: false };
  }

  const remote: DsEnvelope = await getEnvelope(envelopeId);
  const next = mapStatus(remote.status) ?? row.status;

  if (next === "completed" && asSignedDocs(row.signedDocuments).length === 0) {
    await storeSignedDocuments(row.id, row.submissionId, row.submission.uuid, {
      completedAt: dt(remote.completedDateTime) ?? new Date(),
      download: async (doc) => downloadDocument(envelopeId, doc.documentId),
      documents: asEnvelopeDocs(row.documents),
      createdById: row.createdById,
      certificate: () => downloadDocument(envelopeId, "certificate"),
      suffix: "signed",
    });
    return { status: "completed", changed: true };
  }

  if (next === row.status && next !== "completed") {
    return { status: next, changed: false };
  }
  // Never move a completed envelope backwards.
  if (row.status === "completed") return { status: "completed", changed: false };

  await db.signatureEnvelope.update({
    where: { id: row.id },
    data: {
      status: next,
      deliveredAt: dt(remote.deliveredDateTime) ?? row.deliveredAt,
      declinedAt: dt(remote.declinedDateTime) ?? row.declinedAt,
      voidedAt: dt(remote.voidedDateTime) ?? row.voidedAt,
      statusMessage:
        next === "voided" && remote.voidedReason
          ? `Voided: ${remote.voidedReason}`
          : next === "declined"
            ? "The insured declined to sign."
            : row.statusMessage,
    },
  });
  return { status: next, changed: true };
}

/**
 * Save signed PDFs (+ completion certificate) on the submission and flip the
 * envelope to completed. The claim (completedAt still null) and the document
 * rows commit together, so a concurrent caller can't store a second copy.
 */
export async function storeSignedDocuments(
  envelopeRowId: number,
  submissionId: number,
  submissionUuid: string,
  opts: {
    completedAt: Date;
    documents: EnvelopeDoc[];
    download: (doc: EnvelopeDoc) => Promise<Buffer>;
    certificate: (() => Promise<Buffer>) | null;
    createdById: string | null;
    suffix: string;
  },
): Promise<void> {
  const files: { name: string; pdf: Buffer }[] = [];
  for (const doc of opts.documents) {
    files.push({
      name: doc.name.replace(/\.pdf$/i, "") + ` (${opts.suffix}).pdf`,
      pdf: await opts.download(doc),
    });
  }
  if (opts.certificate) {
    try {
      files.push({
        name: "DocuSign Certificate of Completion.pdf",
        pdf: await opts.certificate(),
      });
    } catch (err) {
      console.warn("DocuSign certificate download failed", err);
    }
  }

  const stored: { name: string; storagePath: string; size: number }[] = [];
  try {
    for (const f of files) {
      const storagePath = await saveDocument({
        submissionUuid,
        filename: f.name,
        contentType: "application/pdf",
        bytes: f.pdf,
        folder: "signed",
      });
      stored.push({ name: f.name, storagePath, size: f.pdf.length });
    }

    await db.$transaction(async (tx) => {
      const signed: SignedDoc[] = [];
      for (const s of stored) {
        const doc = await tx.submissionDocument.create({
          data: {
            submissionId,
            filename: s.name,
            mimeType: "application/pdf",
            sizeBytes: s.size,
            storagePath: s.storagePath,
            uploadedById: opts.createdById,
          },
        });
        signed.push({ submissionDocumentId: doc.id, name: s.name });
      }
      const claim = await tx.signatureEnvelope.updateMany({
        where: { id: envelopeRowId, completedAt: null },
        data: {
          status: "completed",
          completedAt: opts.completedAt,
          signedDocuments: signed,
        },
      });
      if (claim.count === 0) throw new AlreadyStored();
    });
  } catch (err) {
    await Promise.all(stored.map((s) => deleteDocument(s.storagePath)));
    if (err instanceof AlreadyStored) return;
    throw err;
  }
}

class AlreadyStored extends Error {}

export async function voidProviderEnvelope(
  provider: string,
  envelopeId: string,
  reason: string,
): Promise<void> {
  if (provider === "docusign") await voidEnvelope(envelopeId, reason);
}

export async function resendProviderEnvelope(
  provider: string,
  envelopeId: string,
): Promise<void> {
  if (provider === "docusign") await resendEnvelope(envelopeId);
}
