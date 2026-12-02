/**
 * Which e-signature backend this deployment uses.
 *
 *   "docusign"      every DOCUSIGN_* key needed for JWT auth is set
 *   "simulated"     keys are missing, but this is a local/dev build (or
 *                   ESIGN_SIMULATE=true): envelopes are recorded and can be
 *                   marked signed from the UI, nothing leaves the machine
 *   "unconfigured"  keys are missing in production — the UI says so and the
 *                   send button is disabled
 */

export type DocusignConfig = {
  integrationKey: string;
  userId: string;
  accountId: string;
  privateKey: string;
  basePath: string;
  oauthHost: string;
  connectSecret: string;
};

export type ESignMode = "docusign" | "simulated" | "unconfigured";

export const DOCUSIGN_ENV_VARS = [
  "DOCUSIGN_INTEGRATION_KEY",
  "DOCUSIGN_USER_ID",
  "DOCUSIGN_ACCOUNT_ID",
  "DOCUSIGN_PRIVATE_KEY",
] as const;

/** PEM from env: tolerate literal "\n" escapes and base64-wrapped PEM. */
function normalizePrivateKey(raw: string): string {
  let key = raw.trim();
  if (!key) return "";
  if (!key.includes("BEGIN")) {
    try {
      key = Buffer.from(key, "base64").toString("utf8");
    } catch {
      return "";
    }
  }
  return key.replace(/\\n/g, "\n");
}

function resolveBasePath(): string {
  return (
    process.env.DOCUSIGN_BASE_PATH?.trim() || "https://demo.docusign.net/restapi"
  ).replace(/\/$/, "");
}

/** account-d for the developer sandbox, account for production. */
function resolveOauthHost(basePath: string): string {
  return (
    process.env.DOCUSIGN_OAUTH_HOST?.trim() ||
    (basePath.includes("demo.docusign.net")
      ? "account-d.docusign.com"
      : "account.docusign.com")
  );
}

export function readDocusignConfig(): DocusignConfig | null {
  const integrationKey = process.env.DOCUSIGN_INTEGRATION_KEY?.trim() ?? "";
  const userId = process.env.DOCUSIGN_USER_ID?.trim() ?? "";
  const accountId = process.env.DOCUSIGN_ACCOUNT_ID?.trim() ?? "";
  const privateKey = normalizePrivateKey(process.env.DOCUSIGN_PRIVATE_KEY ?? "");
  if (!integrationKey || !userId || !accountId || !privateKey) return null;

  const basePath = resolveBasePath();
  const oauthHost = resolveOauthHost(basePath);

  return {
    integrationKey,
    userId,
    accountId,
    privateKey,
    basePath,
    oauthHost,
    connectSecret: process.env.DOCUSIGN_CONNECT_SECRET?.trim() ?? "",
  };
}

export function esignMode(): ESignMode {
  if (readDocusignConfig()) return "docusign";
  if (
    process.env.NODE_ENV !== "production" ||
    process.env.ESIGN_SIMULATE === "true"
  ) {
    return "simulated";
  }
  return "unconfigured";
}

export function missingDocusignVars(): string[] {
  return DOCUSIGN_ENV_VARS.filter((k) => !process.env[k]?.trim());
}

/** True when DocuSign points at its developer sandbox. */
export function docusignIsDemo(): boolean {
  const cfg = readDocusignConfig();
  return !cfg || cfg.basePath.includes("demo.docusign.net");
}

/** Public base URL of this dashboard, for Connect callbacks. */
export function dashboardBaseUrl(): string {
  const raw =
    process.env.DASHBOARD_BASE_URL ??
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : "http://localhost:3001");
  const withScheme = /^https?:\/\//.test(raw) ? raw : `https://${raw}`;
  return withScheme.replace(/\/$/, "");
}

/**
 * The per-envelope Connect URL, or null when the dashboard isn't reachable
 * from the internet (localhost) — then status comes from "Refresh status".
 */
export function connectWebhookUrl(): string | null {
  const base = dashboardBaseUrl();
  if (!base.startsWith("https://")) return null;
  return `${base}/api/webhooks/docusign`;
}

/**
 * One-time admin consent for JWT impersonation. The redirect URI must be one
 * of the integration key's registered redirect URIs.
 */
export function docusignConsentUrl(): string | null {
  const integrationKey = process.env.DOCUSIGN_INTEGRATION_KEY?.trim();
  if (!integrationKey) return null;
  const oauthHost = resolveOauthHost(resolveBasePath());
  const redirect =
    process.env.DOCUSIGN_CONSENT_REDIRECT_URI?.trim() ||
    `${dashboardBaseUrl()}/settings`;
  const qs = new URLSearchParams({
    response_type: "code",
    scope: "signature impersonation",
    client_id: integrationKey,
    redirect_uri: redirect,
  });
  return `https://${oauthHost}/oauth/auth?${qs.toString()}`;
}
