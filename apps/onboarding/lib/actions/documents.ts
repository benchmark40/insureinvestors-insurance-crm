"use server";

/**
 * Client-side document uploads (ACORD applications, statements of values) for
 * the onboarding flow. Files become SubmissionDocument rows, so they show up on
 * the broker's Documents tab and can be attached to carrier emails.
 *
 * Same trust model as the rest of onboarding: the submission UUID is the
 * capability. Uploads are limited by type, size and count per submission
 * (see lib/document-limits.ts); client files live under a "client/" folder.
 *
 * Production stores in a private Vercel Blob store: the browser uploads
 * straight to Blob (see app/api/documents/upload) and then calls
 * recordClientDocument. Local dev without a Blob token posts the file to
 * uploadClientDocumentLocal, which writes to data/uploads.
 *
 * Actions return { ok, ... } results instead of throwing: Next hides thrown
 * server-action messages in production, and the client needs the real reason.
 */

import { db } from "@insureinvestorsv2/db";
import {
  blobInfo,
  blobStorageEnabled,
  blobStoragePath,
  deleteDocument,
  documentUploadsAvailable,
  saveDocument,
  submissionBlobPrefix,
} from "@insureinvestorsv2/lib/src/storage";

import {
  ALLOWED_EXT,
  ALLOWED_TYPES,
  CLIENT_FOLDER,
  CLIENT_PATH_MARKER,
  MAX_CLIENT_FILES,
  MAX_LOCAL_BYTES,
} from "@/lib/document-limits";

export type UploadMode = "blob" | "local" | "unavailable";
export type ClientDocument = { id: number; filename: string; sizeBytes: number };
export type UploadResult = { ok: true; doc: ClientDocument } | { ok: false; error: string };

const clientDocsWhere = (submissionUuid: string) => ({
  submission: { uuid: submissionUuid },
  storagePath: { contains: CLIENT_PATH_MARKER },
});

export async function getUploadMode(): Promise<UploadMode> {
  if (blobStorageEnabled()) return "blob";
  return documentUploadsAvailable() ? "local" : "unavailable";
}

export async function listClientDocuments(submissionUuid: string): Promise<ClientDocument[]> {
  return db.submissionDocument.findMany({
    where: clientDocsWhere(submissionUuid),
    orderBy: { uploadedAt: "asc" },
    select: { id: true, filename: true, sizeBytes: true },
  });
}

/** Submission id, or an error when it doesn't exist / the client cap is reached. */
async function checkSubmission(
  submissionUuid: string,
): Promise<{ id: number } | { error: string }> {
  const sub = await db.submission.findUnique({ where: { uuid: submissionUuid }, select: { id: true } });
  if (!sub) return { error: "This quote could not be found." };
  const count = await db.submissionDocument.count({ where: clientDocsWhere(submissionUuid) });
  if (count >= MAX_CLIENT_FILES) {
    return { error: `You can attach up to ${MAX_CLIENT_FILES} files to a quote.` };
  }
  return sub;
}

/** After a direct-to-Blob upload: verify the blob and record it. */
export async function recordClientDocument(
  submissionUuid: string,
  pathname: string,
  filename: string,
): Promise<UploadResult> {
  const prefix = `${submissionBlobPrefix(submissionUuid)}${CLIENT_FOLDER}/`;
  if (!pathname.startsWith(prefix)) {
    return { ok: false, error: "That upload does not belong to this quote." };
  }
  const storagePath = blobStoragePath(pathname);

  const existing = await db.submissionDocument.findFirst({
    where: { submission: { uuid: submissionUuid }, storagePath },
    select: { id: true, filename: true, sizeBytes: true },
  });
  if (existing) return { ok: true, doc: existing };

  const sub = await checkSubmission(submissionUuid);
  if ("error" in sub) {
    await deleteDocument(storagePath); // don't leave an orphaned file behind
    return { ok: false, error: sub.error };
  }
  const info = await blobInfo(pathname);
  if (!info) return { ok: false, error: "The upload didn't finish. Please try again." };

  const doc = await db.submissionDocument.create({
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
  return { ok: true, doc };
}

/** Local-dev fallback (no Blob token): post the file through the server. */
export async function uploadClientDocumentLocal(formData: FormData): Promise<UploadResult> {
  try {
    const submissionUuid = String(formData.get("submissionUuid") ?? "");
    const file = formData.get("file");
    if (!(file instanceof File)) return { ok: false, error: "No file was received." };
    if (file.size === 0) return { ok: false, error: "That file is empty." };
    if (file.size > MAX_LOCAL_BYTES) return { ok: false, error: "That file is over the 4 MB limit." };
    if (!ALLOWED_EXT.test(file.name) || (file.type && !ALLOWED_TYPES.includes(file.type))) {
      return { ok: false, error: "Upload a PDF, Excel or CSV file." };
    }
    const sub = await checkSubmission(submissionUuid);
    if ("error" in sub) return { ok: false, error: sub.error };

    const storagePath = await saveDocument({
      submissionUuid,
      filename: file.name,
      contentType: file.type || "application/octet-stream",
      bytes: Buffer.from(await file.arrayBuffer()),
      folder: CLIENT_FOLDER,
    });
    const doc = await db.submissionDocument.create({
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
    return { ok: true, doc };
  } catch (e) {
    console.error("client document upload failed", e);
    return { ok: false, error: "The file couldn't be saved." };
  }
}
