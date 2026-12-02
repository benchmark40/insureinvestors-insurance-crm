"use server";

import { revalidatePath } from "next/cache";

import { db } from "@insureinvestorsv2/db";

import { requireAuth } from "@/lib/require-auth";
import { assertOwnedSubmission } from "@/lib/scope";
import {
  deleteDocument,
  saveDocument,
} from "@insureinvestorsv2/lib/src/storage";

// Matches serverActions.bodySizeLimit in next.config.ts (Vercel caps request
// bodies at ~4.5 MB for server actions).
const MAX_BYTES = 4 * 1024 * 1024; // 4MB
const ALLOWED_PREFIXES = ["application/", "image/", "text/"]; // generous; we're sandboxed

export async function uploadSubmissionDocument(formData: FormData): Promise<void> {
  const ctx = await requireAuth();
  const submissionUuid = String(formData.get("submissionUuid") ?? "");
  const sub = await assertOwnedSubmission(ctx, submissionUuid);

  const file = formData.get("file");
  if (!(file instanceof File)) throw new Error("No file provided");
  if (file.size === 0) throw new Error("Empty file");
  if (file.size > MAX_BYTES) throw new Error("File exceeds the 4 MB limit");
  if (
    file.type &&
    !ALLOWED_PREFIXES.some((p) => file.type.startsWith(p))
  ) {
    throw new Error(`Unsupported file type: ${file.type}`);
  }

  const storagePath = await saveDocument({
    submissionUuid,
    filename: file.name,
    contentType: file.type || "application/octet-stream",
    bytes: Buffer.from(await file.arrayBuffer()),
  });

  await db.submissionDocument.create({
    data: {
      submissionId: sub.id,
      filename: file.name,
      mimeType: file.type || "application/octet-stream",
      sizeBytes: file.size,
      storagePath,
      uploadedById: ctx.user.id,
    },
  });
  revalidatePath(`/submissions/${submissionUuid}`);
}

export async function deleteSubmissionDocument(id: number): Promise<void> {
  const ctx = await requireAuth();
  const doc = await db.submissionDocument.findFirst({
    where: {
      id,
      submission: { customer: { brokerId: ctx.broker.id } },
    },
    include: { submission: { select: { uuid: true } } },
  });
  if (!doc) throw new Error("Document not found");

  await deleteDocument(doc.storagePath);

  await db.submissionDocument.delete({ where: { id: doc.id } });
  revalidatePath(`/submissions/${doc.submission.uuid}`);
}
