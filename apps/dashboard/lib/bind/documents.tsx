/**
 * The documents the insured signs at bind: our Request to Bind (proposal +
 * acknowledgement, carrying the signature block) plus the auto-filled ACORD
 * applications and supplemental. Server-only.
 */

import { renderToBuffer } from "@react-pdf/renderer";

import { type BindWorkspace } from "@/lib/bind/load";
import { bindLineLabel, type BindLine } from "@/lib/bind/quote-details";
import { BindRequestDocument, type BindRequestData } from "@/lib/pdf/bind-request";
import { renderFormToBuffer, type FormType } from "@/lib/pdf/render";
import { type AuthContext } from "@/lib/require-auth";

import {
  BIND_DOCS,
  type BindDocKey,
} from "@/lib/bind/doc-labels";

export { BIND_DOCS, BIND_DOC_KEYS, isBindDocKey, type BindDocKey } from "@/lib/bind/doc-labels";

function selectedLines(ws: BindWorkspace): Set<BindLine> {
  return new Set(ws.quotes.filter((q) => q.selected).map((q) => q.details.line));
}

/** Which forms apply: the GL / property supplements follow the selected lines. */
export function applicableBindDocs(ws: BindWorkspace): BindDocKey[] {
  const lines = selectedLines(ws);
  const lobs = new Set(ws.submission.linesOfBusiness);
  const gl = lines.size
    ? ["package", "gl", "excess"].some((l) => lines.has(l as BindLine))
    : lobs.has("GL");
  const prop = lines.size
    ? ["package", "property", "wind"].some((l) => lines.has(l as BindLine))
    : lobs.has("PROP");
  const keys: BindDocKey[] = ["bind-request", "acord-125"];
  if (gl) keys.push("acord-126");
  if (prop) keys.push("acord-140");
  keys.push("supplemental");
  return keys;
}

const fmtDay = (d: string | null) =>
  d
    ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", {
        month: "2-digit",
        day: "2-digit",
        year: "numeric",
      })
    : "—";

export function buildBindRequestData(
  ws: BindWorkspace,
  signerName: string,
): BindRequestData {
  const selected = ws.quotes.filter((q) => q.selected);
  return {
    submissionUuid: ws.submission.uuid,
    insuredName: ws.submission.insuredName,
    mailingAddress: ws.submission.mailingAddress,
    signerName,
    producerName: ws.producer?.name ?? "",
    options: selected.map((q) => ({
      lineLabel: bindLineLabel(q.details.line),
      carrierName: q.carrierName,
      quoteNumber: q.quoteNumber,
      period: `${fmtDay(q.effectiveDate)} – ${fmtDay(q.expirationDate)}`,
      limits: [q.details.limits, q.details.limitsLabel].filter(Boolean).join(" "),
      deductible: q.details.deductible,
      premium: q.premium,
      fees: q.policyFee + q.otherFees + q.wholesalerFee,
      taxes: q.taxes,
      total: q.total,
    })),
    subjectivities: selected.flatMap((q) =>
      q.details.subjectivities
        .filter((s) => s.status !== "waived")
        .map((s) => ({ carrierName: q.carrierName, text: s.text, status: s.status })),
    ),
  };
}

const safe = (s: string) => s.replace(/[^A-Za-z0-9 _-]+/g, "").trim().slice(0, 40);

export async function renderBindDoc(
  ctx: AuthContext,
  ws: BindWorkspace,
  key: BindDocKey,
  signerName: string,
): Promise<{ name: string; pdf: Buffer }> {
  const insured = safe(ws.submission.insuredName) || "Insured";
  if (key === "bind-request") {
    const pdf = await renderToBuffer(
      <BindRequestDocument d={buildBindRequestData(ws, signerName)} />,
    );
    return { name: `Request to Bind - ${insured}.pdf`, pdf: Buffer.from(pdf) };
  }
  const rendered = await renderFormToBuffer(ctx, ws.submission.uuid, key as FormType);
  const label = BIND_DOCS[key].split(" — ")[0];
  return { name: `${label} - ${insured}.pdf`, pdf: rendered.bytes };
}
