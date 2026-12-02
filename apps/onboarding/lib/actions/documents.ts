"use server";

/**
 * Client-side document uploads (ACORD applications, statements of values) for
 * the onboarding flow. Files become SubmissionDocument rows, so they show up on
 * the broker's Documents tab and can be attached to carrier emails.
 *
 * Same trust model as the rest of onboarding: the submission UUID is the
 * capability. Uploads are limited by type, size and count per submission.
 *
 * Production stores in a private Vercel Blob store: the browser uploads
 * straight to Blob (see app/api/documents/upload) and then calls
 * recordClientDocument. Local dev without a Blob token posts the file to
 * uploadClientDocumentLocal, which writes to data/uploads.
 */

import { db } from "@insureinvestorsv2/db";
import {
  blobInfo,
  blobStorageEnabled,
  blobStoragePath,
  documentUploadsAvailable,
  saveDocument,
  submissionBlobPrefix,
} from "@insureinvestorsv2/lib/src/storage";

export type UploadMode = "blob" | "local" | "unavailable";
export type ClientDocument = { id: number; filename: string; sizeBytes: number };

/** Keep in sync with app/api/documents/upload/route.ts. */
const ALLOWED_TYPES = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel",
  "text/csv",
];
const ALLOWED_EXT = /\.(pdf|xlsx|xls|csv)$/i;
const MAX_FILES_PER_SUBMISSION = 10;
// Local fallback goes through a server action (body limit in next.config.ts).
const MAX_LOCAL_BYTES = 4 * 1024 * 1024;

export async function getUploadMode(): Promise<UploadMode> {
  if (blobStorageEnabled()) return "blob";
  return documentUploadsAvailable() ? "local" : "unavailable";
}

async function submissionFor(uuid: string) {
  const s = await db.submission.findUnique({
    where: { uuid },
    select: { id: true, _count: { select: { documents: true } } },
  });
  if (!s) throw new Error("Submission not found");
  if (s._count.documents >= MAX_FILES_PER_SUBMISSION) {
    throw new Error(`You can attach up to ${MAX_FILES_PER_SUBMISSION} files to a quote.`);
  }
  return s;
}

export async function listClientDocuments(submissionUuid: string): Promise<ClientDocument[]> {
  const docs = await db.submissionDocument.findMany({
    where: { submission: { uuid: submissionUuid }, uploadedById: null },
    orderBy: { uploadedAt: "asc" },
    select: { id: true, filename: true, sizeBytes: true },
  });
  return docs;
}

/** After a direct-to-Blob upload: verify the blob and record it. */
export async function recordClientDocument(
  submissionUuid: string,
  pathname: string,
  filename: string,
): Promise<ClientDocument> {
  const sub = await submissionFor(submissionUuid);
  if (!pathname.startsWith(submissionBlobPrefix(submissionUuid))) {
    throw new Error("Upload does not belong to this submission");
  }
  const info = await blobInfo(pathname);
  if (!info) throw new Error("Upload not found — please try again");

  const storagePath = blobStoragePath(pathname);
  const existing = await db.submissionDocument.findFirst({
    where: { submissionId: sub.id, storagePath },
    select: { id: true, filename: true, sizeBytes: true },
  });
  if (existing) return existing;

  return db.submissionDocument.create({
    data: {
      submissionId: sub.id,
      filename: filename.slice(0, 255) || "upload",
      mimeType: info.contentType || "application/octet-stream",
      sizeBytes: info.size,
      storagePath,
      uploadedById: null, // client upload (no staff user)
    },
    select: { id: true, filename: true, sizeBytes: true },
  });
}

/** Local-dev fallback (no Blob token): post the file through the server. */
export async function uploadClientDocumentLocal(formData: FormData): Promise<ClientDocument> {
  const submissionUuid = String(formData.get("submissionUuid") ?? "");
  const file = formData.get("file");
  if (!(file instanceof File)) throw new Error("No file provided");
  if (file.size === 0) throw new Error("That file is empty");
  if (file.size > MAX_LOCAL_BYTES) throw new Error("File is over the 4 MB limit");
  if (!ALLOWED_EXT.test(file.name) || (file.type && !ALLOWED_TYPES.includes(file.type))) {
    throw new Error("Upload a PDF, Excel or CSV file");
  }
  const sub = await submissionFor(submissionUuid);

  const storagePath = await saveDocument({
    submissionUuid,
    filename: file.name,
    contentType: file.type || "application/octet-stream",
    bytes: Buffer.from(await file.arrayBuffer()),
  });
  return db.submissionDocument.create({
    data: {
      submissionId: sub.id,
      filename: file.name.slice(0, 255),
      mimeType: file.type || "application/octet-stream",
      sizeBytes: file.size,
      storagePath,
      uploadedById: null,
    },
    select: { id: true, filename: true, sizeBytes: true },
  });
}
