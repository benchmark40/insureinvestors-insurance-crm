/** Labels for the bind documents — client-safe (no PDF rendering imports). */

export const BIND_DOCS = {
  "bind-request": "Request to Bind & Proposal",
  "acord-125": "ACORD 125 — Commercial Application",
  "acord-126": "ACORD 126 — General Liability",
  "acord-140": "ACORD 140 — Property",
  supplemental: "Supplemental Application",
} as const;

export type BindDocKey = keyof typeof BIND_DOCS;

export const BIND_DOC_KEYS = Object.keys(BIND_DOCS) as BindDocKey[];

export function isBindDocKey(k: string): k is BindDocKey {
  return k in BIND_DOCS;
}

/** Where an authenticated user downloads the unsigned document. */
export function bindDocHref(submissionUuid: string, key: BindDocKey): string {
  return key === "bind-request"
    ? `/api/bind/${submissionUuid}/request-to-bind`
    : `/api/forms/${key}/${submissionUuid}`;
}
