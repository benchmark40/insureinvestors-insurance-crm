"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";

import { db } from "@insureinvestorsv2/db";

import { auth } from "@/lib/auth";
import { requireClient } from "@/lib/require-client";

/**
 * Attach the signed-in client to a submission's customer. Called right after a
 * client signs up on the "submission received" page. Links the user to the
 * customer and aligns the customer email with the account email so the portal's
 * email-based lookup always includes this submission.
 */
export async function linkClientToSubmission(uuid: string): Promise<void> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) throw new Error("Not signed in");

  const submission = await db.submission.findUnique({
    where: { uuid },
    select: { customerId: true },
  });
  if (!submission) throw new Error("Submission not found");

  await db.$transaction([
    db.user.update({
      where: { id: session.user.id },
      data: { isClient: true, customerId: submission.customerId },
    }),
    db.customer.update({
      where: { id: submission.customerId },
      data: { email: session.user.email },
    }),
  ]);

  revalidatePath("/portal");
}

/**
 * Attach the signed-in client to a proposal's customer. Same idea as
 * {@link linkClientToSubmission} but keyed by the proposal token, for the
 * customer-facing proposal/checkout page.
 */
export async function linkClientToProposal(token: string): Promise<void> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) throw new Error("Not signed in");

  const proposal = await db.proposal.findUnique({
    where: { token },
    select: { customerId: true },
  });
  if (!proposal) throw new Error("Proposal not found");

  await db.$transaction([
    db.user.update({
      where: { id: session.user.id },
      data: { isClient: true, customerId: proposal.customerId },
    }),
    db.customer.update({
      where: { id: proposal.customerId },
      data: { email: session.user.email },
    }),
  ]);
}

/**
 * Account state for the client signup/login box. Tells the UI whether to show a
 * "create password", a "sign in", or a "you're signed in" view — and whether
 * the current visitor is signed in as a CLIENT (admin/underwriter sessions don't
 * count here; client accounts and staff accounts are deliberately separate).
 */
export async function getOnboardingAccountState(email: string): Promise<{
  exists: boolean;
  clientSession: { email: string } | null;
}> {
  const session = await auth.api.getSession({ headers: await headers() });

  let clientSession: { email: string } | null = null;
  if (session) {
    const user = await db.user.findUnique({
      where: { id: session.user.id },
      select: { email: true, isClient: true },
    });
    // Only a client account counts as "signed in" for this flow.
    if (user?.isClient) clientSession = { email: user.email };
  }

  const normalized = email.trim();
  const exists = normalized
    ? (await db.user.count({
        where: { email: { equals: normalized, mode: "insensitive" } },
      })) > 0
    : false;

  return { exists, clientSession };
}

/**
 * Every submission belonging to the signed-in client, newest first. Matched by
 * customer email == account email, which groups all of their quotes even though
 * each onboarding run creates a fresh placeholder customer.
 */
export async function getMySubmissions() {
  const { user } = await requireClient();

  return db.submission.findMany({
    where: { customer: { email: user.email } },
    orderBy: { createdAt: "desc" },
    include: {
      customer: true,
      _count: { select: { locations: true, boundPolicies: true } },
      locations: { select: { _count: { select: { buildings: true } } } },
      // Surface an actionable proposal (ready to pay) on the list.
      proposals: {
        where: { status: { in: ["presented", "accepted"] } },
        orderBy: { presentedAt: "desc" },
        select: { status: true, token: true },
      },
    },
  });
}

/* ---------------------------------------------------------------------------
 * Customer dashboard
 * ------------------------------------------------------------------------- */

export type DashboardSubmission = {
  uuid: string;
  ref: string;
  namedInsured: string;
  lines: string[];
  properties: number;
  effectiveDate: string | null;
  createdAt: string;
  status: string;
};

export type DashboardProposal = {
  token: string;
  ref: string;
  namedInsured: string;
  carriers: string[];
  effectiveDate: string | null;
  createdAt: string;
  totalPremium: number;
  status: string;
};

export type DashboardPolicy = {
  uuid: string;
  policyNumber: string;
  carrier: string;
  lines: string[];
  inceptionDate: string;
  expirationDate: string;
  status: "active" | "upcoming" | "expired";
};

export type CustomerDashboard = {
  email: string;
  submissions: DashboardSubmission[];
  proposals: DashboardProposal[];
  policies: DashboardPolicy[];
};

const isoDate = (d: Date | null | undefined) =>
  d ? d.toISOString().slice(0, 10) : null;
const num = (v: { toString(): string } | null | undefined) =>
  v == null ? 0 : Number(v.toString());

/**
 * Everything the signed-in client's dashboard shows, matched by account email
 * (same rule as getMySubmissions). Customer-facing only: no carrier quotes
 * that haven't been presented in a proposal, no commission/producer fields,
 * and draft/cancelled proposals stay internal.
 */
export async function getMyDashboard(): Promise<CustomerDashboard> {
  const { user } = await requireClient();
  const mine = { customer: { email: user.email } };

  const [submissions, proposals, policies] = await Promise.all([
    db.submission.findMany({
      where: mine,
      orderBy: { createdAt: "desc" },
      select: {
        uuid: true,
        status: true,
        namedInsured: true,
        linesOfBusiness: true,
        targetEffectiveDate: true,
        createdAt: true,
        customer: { select: { businessName: true } },
        _count: { select: { locations: true } },
      },
    }),
    db.proposal.findMany({
      where: { ...mine, status: { in: ["presented", "accepted", "declined", "expired"] } },
      orderBy: { createdAt: "desc" },
      select: {
        uuid: true,
        token: true,
        status: true,
        title: true,
        createdAt: true,
        presentedAt: true,
        submission: {
          select: {
            namedInsured: true,
            targetEffectiveDate: true,
            customer: { select: { businessName: true } },
          },
        },
        quotes: {
          select: {
            carrierQuote: {
              select: {
                premium: true,
                policyFee: true,
                otherFees: true,
                taxes: true,
                effectiveDate: true,
                carrier: { select: { name: true } },
              },
            },
          },
        },
      },
    }),
    db.policy.findMany({
      where: mine,
      orderBy: { inceptionDate: "desc" },
      select: {
        uuid: true,
        policyNumber: true,
        inceptionDate: true,
        expirationDate: true,
        carrier: { select: { name: true } },
        linesOfBusiness: { select: { code: true } },
      },
    }),
  ]);

  const today = new Date().toISOString().slice(0, 10);

  return {
    email: user.email,
    submissions: submissions.map((s) => ({
      uuid: s.uuid,
      ref: s.uuid.slice(0, 8).toUpperCase(),
      namedInsured: s.customer.businessName || s.namedInsured || "Untitled submission",
      lines: Array.isArray(s.linesOfBusiness) ? (s.linesOfBusiness as string[]) : [],
      properties: s._count.locations,
      effectiveDate: isoDate(s.targetEffectiveDate),
      createdAt: isoDate(s.createdAt)!,
      status: s.status,
    })),
    proposals: proposals.map((p) => {
      const cqs = p.quotes.map((q) => q.carrierQuote);
      const effective =
        isoDate(p.submission.targetEffectiveDate) ??
        isoDate(cqs.find((c) => c.effectiveDate)?.effectiveDate ?? null);
      return {
        token: p.token,
        ref: p.uuid.slice(0, 8).toUpperCase(),
        namedInsured:
          p.submission.customer.businessName || p.submission.namedInsured || p.title || "Proposal",
        carriers: Array.from(new Set(cqs.map((c) => c.carrier.name))),
        effectiveDate: effective,
        createdAt: isoDate(p.presentedAt ?? p.createdAt)!,
        totalPremium: cqs.reduce(
          (sum, c) => sum + num(c.premium) + num(c.policyFee) + num(c.otherFees) + num(c.taxes),
          0,
        ),
        status: p.status,
      };
    }),
    policies: policies.map((p) => {
      const start = isoDate(p.inceptionDate)!;
      const end = isoDate(p.expirationDate)!;
      return {
        uuid: p.uuid,
        policyNumber: p.policyNumber,
        carrier: p.carrier.name,
        lines: p.linesOfBusiness.map((l) => l.code),
        inceptionDate: start,
        expirationDate: end,
        status: end < today ? "expired" : start > today ? "upcoming" : "active",
      };
    }),
  };
}
