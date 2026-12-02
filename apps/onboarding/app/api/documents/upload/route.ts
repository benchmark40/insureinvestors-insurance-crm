import { NextResponse } from "next/server";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";

import { db } from "@insureinvestorsv2/db";
import {
  blobStorageEnabled,
  submissionBlobPrefix,
} from "@insureinvestorsv2/lib/src/storage";

import {
  ALLOWED_TYPES,
  CLIENT_FOLDER,
  CLIENT_PATH_MARKER,
  MAX_CLIENT_FILES,
  MAX_UPLOAD_BYTES,
} from "@/lib/document-limits";

/**
 * Issues short-lived client tokens so the browser can upload an ACORD
 * application / SOV straight to the PRIVATE Vercel Blob store (bypassing the
 * ~4.5 MB function body limit). The token is scoped to this submission's
 * client folder, to document types and to MAX_UPLOAD_BYTES, and is refused
 * once the submission has MAX_CLIENT_FILES client uploads — so the cap is
 * enforced before any bytes are stored. The upload is then recorded by the
 * recordClientDocument server action (no webhook needed).
 */
export async function POST(request: Request): Promise<NextResponse> {
  if (!blobStorageEnabled()) {
    return NextResponse.json({ error: "Document storage is not configured" }, { status: 503 });
  }
  const body = (await request.json()) as HandleUploadBody;
  try {
    const result = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        const { submissionUuid } = JSON.parse(clientPayload || "{}") as {
          submissionUuid?: string;
        };
        if (!submissionUuid) throw new Error("Missing submission");
        const sub = await db.submission.findUnique({
          where: { uuid: submissionUuid },
          select: { id: true },
        });
        if (!sub) throw new Error("This quote could not be found.");
        if (!pathname.startsWith(`${submissionBlobPrefix(submissionUuid)}${CLIENT_FOLDER}/`)) {
          throw new Error("Invalid upload path");
        }
        const count = await db.submissionDocument.count({
          where: { submissionId: sub.id, storagePath: { contains: CLIENT_PATH_MARKER } },
        });
        if (count >= MAX_CLIENT_FILES) {
          throw new Error(`You can attach up to ${MAX_CLIENT_FILES} files to a quote.`);
        }
        return {
          allowedContentTypes: ALLOWED_TYPES,
          maximumSizeInBytes: MAX_UPLOAD_BYTES,
          addRandomSuffix: true,
          tokenPayload: JSON.stringify({ submissionUuid }),
        };
      },
    });
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Upload failed" },
      { status: 400 },
    );
  }
}
