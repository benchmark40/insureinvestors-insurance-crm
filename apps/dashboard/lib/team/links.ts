import { headers } from "next/headers";

function withScheme(url: string): string {
  const trimmed = url.trim().replace(/\/+$/, "");
  return /^https?:\/\//.test(trimmed) ? trimmed : `https://${trimmed}`;
}

/** Public quote-flow origin that agent links point at. */
export function onboardingBaseUrl(): string {
  // Not ONBOARDING_BASE_URL: in production that points at
  // application.insureinvestors.com, which does not currently serve the app.
  const raw = process.env.AGENT_LINK_BASE_URL ?? "https://onboarding.insureinvestors.com";
  return withScheme(raw);
}

/** An agent's personal quote link. Clients who start there are assigned to them. */
export function agentQuoteLink(userId: string): string {
  return `${onboardingBaseUrl()}/?agent=${encodeURIComponent(userId)}`;
}

/** This dashboard's own origin, taken from the request so previews work too. */
export async function dashboardOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!host) return withScheme(process.env.DASHBOARD_BASE_URL ?? "http://localhost:3001");
  const proto =
    h.get("x-forwarded-proto") ??
    (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto}://${host}`;
}
