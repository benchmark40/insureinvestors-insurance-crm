import { NextResponse } from "next/server";

import { db } from "@insureinvestorsv2/db";

import { readDocusignConfig } from "@/lib/esign/config";
import { verifyConnectSignature } from "@/lib/esign/docusign";
import { syncEnvelope } from "@/lib/esign/envelopes";

/**
 * DocuSign Connect (JSON, SIM delivery) — fires on envelope sent / delivered /
 * completed / declined / voided for envelopes created by the bind workspace.
 *
 * Security:
 *  - With DOCUSIGN_CONNECT_SECRET set (the Connect HMAC key), every request must
 *    carry a matching X-DocuSign-Signature-N header or it is rejected.
 *  - Either way the payload's status is not trusted: we only take the envelope
 *    id from it and re-read the envelope from DocuSign's authenticated API.
 *
 * DocuSign retries non-2xx responses, so unknown envelopes get a 200.
 */
export async function POST(req: Request) {
  const raw = await req.text();

  const cfg = readDocusignConfig();
  if (!cfg) {
    return NextResponse.json({ error: "docusign not configured" }, { status: 503 });
  }
  if (cfg.connectSecret && !verifyConnectSignature(raw, req.headers, cfg.connectSecret)) {
    return NextResponse.json({ error: "invalid signature" }, { status: 401 });
  }

  let envelopeId = "";
  try {
    const body = JSON.parse(raw) as {
      envelopeId?: string;
      data?: { envelopeId?: string; envelopeSummary?: { envelopeId?: string } };
    };
    envelopeId =
      body.data?.envelopeId ??
      body.data?.envelopeSummary?.envelopeId ??
      body.envelopeId ??
      "";
  } catch {
    // Legacy XML Connect format: pull the id out of the markup.
    envelopeId = raw.match(/<EnvelopeID>([^<]+)<\/EnvelopeID>/i)?.[1] ?? "";
  }
  if (!/^[0-9a-f-]{36}$/i.test(envelopeId)) {
    return NextResponse.json({ error: "no envelope id in payload" }, { status: 400 });
  }

  const known = await db.signatureEnvelope.findUnique({
    where: { envelopeId },
    select: { id: true },
  });
  if (!known) {
    return NextResponse.json({ ok: true, note: "envelope not tracked" });
  }

  try {
    const result = await syncEnvelope(envelopeId);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    console.error("DocuSign Connect sync failed", err);
    // 5xx so Connect retries (e.g. a transient download failure).
    return NextResponse.json({ error: "sync failed" }, { status: 502 });
  }
}
