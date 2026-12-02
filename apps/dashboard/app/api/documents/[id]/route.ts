import { NextResponse } from "next/server";

import { db } from "@insureinvestorsv2/db";
import { openDocument } from "@insureinvestorsv2/lib/src/storage";

import { requireAuth } from "@/lib/require-auth";

/**
 * Broker-scoped download of a submission document. Streams from wherever it
 * is stored (private Vercel Blob in production, local disk in dev) — the file
 * is never exposed by URL, only through this authenticated route.
 */
export async function GET(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id: rawId } = await ctx.params;
  const id = Number(rawId);
  if (!Number.isFinite(id)) {
    return NextResponse.json({ error: "Bad id" }, { status: 400 });
  }

  const auth = await requireAuth();
  const doc = await db.submissionDocument.findFirst({
    where: {
      id,
      submission: { customer: { brokerId: auth.broker.id } },
    },
  });
  if (!doc) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const opened = await openDocument(doc.storagePath);
  if (!opened) {
    return NextResponse.json({ error: "File missing" }, { status: 410 });
  }

  const headers: Record<string, string> = {
    "Content-Type": doc.mimeType || "application/octet-stream",
    "Content-Disposition": `attachment; filename="${doc.filename.replace(/"/g, "")}"`,
    "Cache-Control": "private, no-store",
  };
  if (opened.size != null) headers["Content-Length"] = String(opened.size);

  return new NextResponse(opened.stream, { headers });
}
