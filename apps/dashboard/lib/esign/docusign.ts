/**
 * DocuSign eSignature REST API v2.1 over fetch, authenticated with the JWT
 * grant (service integration, impersonating DOCUSIGN_USER_ID). No SDK — the
 * JWT is signed with node:crypto.
 *
 * Server-only.
 */

import { createHmac, createSign, timingSafeEqual } from "node:crypto";

import { readDocusignConfig, type DocusignConfig } from "@/lib/esign/config";

export class DocusignError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "DocusignError";
    this.status = status;
    this.code = code;
  }
}

function requireConfig(): DocusignConfig {
  const cfg = readDocusignConfig();
  if (!cfg) {
    throw new DocusignError(
      0,
      "not_configured",
      "DocuSign is not configured — set DOCUSIGN_INTEGRATION_KEY, DOCUSIGN_USER_ID, DOCUSIGN_ACCOUNT_ID and DOCUSIGN_PRIVATE_KEY.",
    );
  }
  return cfg;
}

const b64url = (input: Buffer | string) =>
  Buffer.from(input)
    .toString("base64")
    .replace(/=+$/, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");

/** DOCUSIGN_OAUTH_HOST is normally a bare host; a full URL is accepted too. */
const oauthBase = (host: string) =>
  /^https?:\/\//.test(host) ? host.replace(/\/$/, "") : `https://${host}`;
const oauthAudience = (host: string) => new URL(oauthBase(host)).host;

let cachedToken: { token: string; expiresAt: number; key: string } | null =
  null;

/** Access token via the JWT bearer grant, cached until a minute before expiry. */
async function accessToken(cfg: DocusignConfig): Promise<string> {
  const cacheKey = `${cfg.integrationKey}:${cfg.userId}:${cfg.oauthHost}`;
  if (
    cachedToken &&
    cachedToken.key === cacheKey &&
    cachedToken.expiresAt > Date.now() + 60_000
  ) {
    return cachedToken.token;
  }

  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = b64url(
    JSON.stringify({
      iss: cfg.integrationKey,
      sub: cfg.userId,
      aud: oauthAudience(cfg.oauthHost),
      iat: now,
      exp: now + 3600,
      scope: "signature impersonation",
    }),
  );
  let signature: string;
  try {
    signature = b64url(
      createSign("RSA-SHA256")
        .update(`${header}.${payload}`)
        .sign(cfg.privateKey),
    );
  } catch {
    throw new DocusignError(
      0,
      "bad_private_key",
      "DOCUSIGN_PRIVATE_KEY could not be read as an RSA private key (PEM).",
    );
  }

  const res = await fetch(`${oauthBase(cfg.oauthHost)}/oauth/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${header}.${payload}.${signature}`,
    }),
    cache: "no-store",
  });
  const body = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };
  if (!res.ok || !body.access_token) {
    const code = body.error ?? "token_error";
    throw new DocusignError(
      res.status,
      code,
      code === "consent_required"
        ? "DocuSign needs one-time consent for this integration key — open the consent link from the Bind page (or the PR setup notes) as the DocuSign user in DOCUSIGN_USER_ID."
        : `DocuSign sign-in failed: ${body.error_description || code}`,
    );
  }
  cachedToken = {
    token: body.access_token,
    expiresAt: Date.now() + (body.expires_in ?? 3600) * 1000,
    key: cacheKey,
  };
  return body.access_token;
}

async function dsFetch(
  method: "GET" | "POST" | "PUT",
  path: string,
  body?: unknown,
): Promise<Response> {
  const cfg = requireConfig();
  const token = await accessToken(cfg);
  const url = `${cfg.basePath}/v2.1/accounts/${cfg.accountId}${path}`;
  const res = await fetch(url, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      accept: "application/json",
      ...(body ? { "content-type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  if (!res.ok) {
    const text = await res.text();
    let code = "request_failed";
    let message = text.slice(0, 300);
    try {
      const j = JSON.parse(text) as { errorCode?: string; message?: string };
      code = j.errorCode ?? code;
      message = j.message ?? message;
    } catch {
      // not JSON
    }
    throw new DocusignError(res.status, code, `DocuSign ${res.status} ${code}: ${message}`);
  }
  return res;
}

export type DsDocument = { documentId: string; name: string; pdf: Buffer };

export type DsEnvelopeStatus =
  | "created"
  | "sent"
  | "delivered"
  | "completed"
  | "declined"
  | "voided"
  | "signed"
  | "correct"
  | "deleted"
  | "timedout"
  | "processing";

export type DsEnvelope = {
  envelopeId: string;
  status: DsEnvelopeStatus;
  sentDateTime?: string;
  deliveredDateTime?: string;
  completedDateTime?: string;
  declinedDateTime?: string;
  voidedDateTime?: string;
  voidedReason?: string;
  statusChangedDateTime?: string;
};

/**
 * Anchors placed on the documents we generate. The text is printed in white on
 * the signature block, so the insured never sees it; DocuSign finds it and puts
 * the tab there. ACORD forms are tried with their printed signature captions.
 */
const SIGN_ANCHORS = ["/sn1/", "APPLICANT'S SIGNATURE", "Applicant's Signature"];
const DATE_ANCHORS = ["/dt1/"];

function anchorTabs(anchors: string[], yOffset = "0") {
  return anchors.map((anchorString) => ({
    anchorString,
    anchorUnits: "pixels",
    anchorXOffset: "0",
    anchorYOffset: yOffset,
    anchorIgnoreIfNotPresent: "true",
    anchorMatchWholeWord: "true",
  }));
}

export async function createEnvelope(input: {
  emailSubject: string;
  emailBlurb: string;
  signer: { name: string; email: string };
  documents: DsDocument[];
  webhookUrl: string | null;
}): Promise<DsEnvelope> {
  const body: Record<string, unknown> = {
    emailSubject: input.emailSubject.slice(0, 100),
    emailBlurb: input.emailBlurb.slice(0, 10000),
    status: "sent",
    documents: input.documents.map((d) => ({
      documentId: d.documentId,
      name: d.name,
      fileExtension: "pdf",
      documentBase64: d.pdf.toString("base64"),
    })),
    recipients: {
      signers: [
        {
          recipientId: "1",
          routingOrder: "1",
          name: input.signer.name,
          email: input.signer.email,
          tabs: {
            signHereTabs: anchorTabs(SIGN_ANCHORS),
            dateSignedTabs: anchorTabs(DATE_ANCHORS),
          },
        },
      ],
    },
  };
  if (input.webhookUrl) {
    // Per-envelope Connect (no account-level Connect configuration needed).
    // HMAC is applied when the account has a Connect HMAC key.
    body.eventNotification = {
      url: input.webhookUrl,
      requireAcknowledgment: "true",
      loggingEnabled: "true",
      deliveryMode: "SIM",
      includeHMAC: "true",
      events: [
        "envelope-sent",
        "envelope-delivered",
        "envelope-completed",
        "envelope-declined",
        "envelope-voided",
      ],
      eventData: { version: "restv2.1", format: "json" },
    };
  }

  const res = await dsFetch("POST", "/envelopes", body);
  const created = (await res.json()) as { envelopeId: string; status: string };
  return { envelopeId: created.envelopeId, status: created.status as DsEnvelopeStatus };
}

export async function getEnvelope(envelopeId: string): Promise<DsEnvelope> {
  const res = await dsFetch("GET", `/envelopes/${encodeURIComponent(envelopeId)}`);
  return (await res.json()) as DsEnvelope;
}

/** One document of an envelope (signed copy once completed), or "certificate". */
export async function downloadDocument(
  envelopeId: string,
  documentId: string,
): Promise<Buffer> {
  const res = await dsFetch(
    "GET",
    `/envelopes/${encodeURIComponent(envelopeId)}/documents/${encodeURIComponent(documentId)}`,
  );
  return Buffer.from(await res.arrayBuffer());
}

export async function voidEnvelope(
  envelopeId: string,
  reason: string,
): Promise<void> {
  await dsFetch("PUT", `/envelopes/${encodeURIComponent(envelopeId)}`, {
    status: "voided",
    voidedReason: reason.slice(0, 200) || "Voided by broker",
  });
}

export async function resendEnvelope(envelopeId: string): Promise<void> {
  await dsFetch(
    "PUT",
    `/envelopes/${encodeURIComponent(envelopeId)}/recipients?resend_envelope=true`,
    { signers: [{ recipientId: "1" }] },
  );
}

/**
 * Connect HMAC: X-DocuSign-Signature-N = base64(HMAC-SHA256(key, raw body)).
 * DocuSign sends one header per active key; any match is enough.
 */
export function verifyConnectSignature(
  rawBody: string,
  headers: Headers,
  secret: string,
): boolean {
  const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest();
  for (let i = 1; i <= 100; i++) {
    const provided = headers.get(`x-docusign-signature-${i}`);
    if (!provided) break;
    const got = Buffer.from(provided, "base64");
    if (got.length === expected.length && timingSafeEqual(got, expected)) {
      return true;
    }
  }
  return false;
}
