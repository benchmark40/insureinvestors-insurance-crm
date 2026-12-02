/**
 * Stepper state for the bind workspace — pure, shared by the page and client.
 */

import { type BindWorkspace } from "@/lib/bind/load";

export const BIND_STEPS = [
  { key: "options", label: "Explore options" },
  { key: "subjectivities", label: "Subjectivities" },
  { key: "pay", label: "Pay" },
  { key: "policy", label: "Policy details" },
] as const;

export type BindStep = (typeof BIND_STEPS)[number]["key"];

export type BindProgress = {
  done: Record<BindStep, boolean>;
  firstOpen: BindStep;
  selectedCount: number;
  openSubjectivities: number;
  totalSubjectivities: number;
  signed: boolean;
  envelopeOut: boolean;
  paid: boolean;
  bound: boolean;
};

export function bindProgress(ws: BindWorkspace): BindProgress {
  const selected = ws.quotes.filter((q) => q.selected);
  const subs = selected.flatMap((q) => q.details.subjectivities);
  const openSubjectivities = subs.filter((s) => s.status === "open").length;
  const signed = ws.envelopes.some((e) => e.status === "completed");
  const envelopeOut = ws.envelopes.some((e) =>
    ["created", "sent", "delivered"].includes(e.status),
  );
  const paid = ws.proposal?.status === "accepted";
  const selectedIds = new Set(selected.map((q) => q.id));
  const bound =
    ws.policies.length > 0 &&
    (selectedIds.size === 0 ||
      [...selectedIds].every((id) => ws.policies.some((p) => p.boundQuoteId === id)));

  const done: Record<BindStep, boolean> = {
    options: selected.length > 0,
    subjectivities: selected.length > 0 && openSubjectivities === 0 && signed,
    pay: paid,
    policy: bound,
  };
  const firstOpen =
    BIND_STEPS.find((s) => !done[s.key])?.key ?? ("policy" as BindStep);

  return {
    done,
    firstOpen: bound ? "policy" : firstOpen,
    selectedCount: selected.length,
    openSubjectivities,
    totalSubjectivities: subs.length,
    signed,
    envelopeOut,
    paid,
    bound,
  };
}

/** Integration setup facts the page passes down (no secrets). */
export type BindSetup = {
  docusignMissing: string[];
  docusignDemo: boolean;
  docusignConsentUrl: string | null;
  docusignWebhook: boolean;
  ascendMissing: string[];
  /** Client-facing proposal page base (onboarding app). */
  onboardingBaseUrl: string;
  isAdmin: boolean;
};
