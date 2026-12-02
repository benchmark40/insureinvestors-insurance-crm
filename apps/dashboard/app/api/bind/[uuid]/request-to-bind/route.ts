import { NextResponse } from "next/server";

import { renderBindDoc } from "@/lib/bind/documents";
import { loadBindWorkspace } from "@/lib/bind/load";
import { requireAuth } from "@/lib/require-auth";

/** Unsigned Request to Bind & Proposal for the current selection (preview). */
export async function GET(
  _req: Request,
  ctx: { params: Promise<{ uuid: string }> },
) {
  const { uuid } = await ctx.params;
  const auth = await requireAuth();
  const ws = await loadBindWorkspace(auth, uuid);
  if (!ws) {
    return NextResponse.json({ error: "Submission not found" }, { status: 404 });
  }
  const { name, pdf } = await renderBindDoc(
    auth,
    ws,
    "bind-request",
    ws.primaryContact.name,
  );
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${name.replace(/"/g, "")}"`,
      "Cache-Control": "no-store",
    },
  });
}
