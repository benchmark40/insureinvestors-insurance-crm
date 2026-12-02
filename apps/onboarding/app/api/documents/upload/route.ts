import { NextResponse } from "next/server";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";

import { db } from "@insureinvestorsv2/db";
import {
  blobStorageEnabled,
  submissionBlobPrefix,
} from "@insureinvestorsv2/lib/src/storage";

/**
 * Issues short-lived client tokens so the browser can upload an ACORD
 * application / SOV straight to the PRIVATE Vercel Blob store (bypassing the
 * ~4.5 MB function body limit). The token is scoped to this submission's
 * folder, to document types, and to MAX_BYTES. The upload is then recorded by
 * the recordClientDocument server action — no webhook needed.
 */

const MAX_BYTES = 25 * 1024 * 1024;
// Keep in sync with lib/actions/documents.ts.
const ALLOWED_TYPES = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel",
  "text/csv",
];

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
        if (!sub) throw new Error("Submission not found");
        if (!pathname.startsWith(submissionBlobPrefix(submissionUuid))) {
          throw new Error("Invalid upload path");
        }
        return {
          allowedContentTypes: ALLOWED_TYPES,
          maximumSizeInBytes: MAX_BYTES,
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
