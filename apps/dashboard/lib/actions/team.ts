"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";

import { db } from "@insureinvestorsv2/db";

import { requireAdmin, type Role } from "@/lib/require-auth";
import { isBootstrapAdmin } from "@/lib/team/admin-emails";
import {
  checkPassword,
  createCredentialUser,
  normalizeEmail,
} from "@/lib/team/accounts";
import { agentQuoteLink, dashboardOrigin } from "@/lib/team/links";

/*
 * Team management: invites, roles, deactivation and agent assignment.
 *
 * Roles live on existing User columns, so no schema change is needed:
 *   admin = isStaff   (sees every account, manages the team)
 *   agent = isAgent   (sees only customers whose defaultProducerId is them)
 * Pending invites are rows in Better Auth's Verification table, keyed
 * "team-invite:<token>", expiring after INVITE_DAYS.
 */

const INVITE_PREFIX = "team-invite:";
const INVITE_DAYS = 7;

type InvitePayload = {
  email: string;
  name: string;
  role: Role;
  brokerId: number;
  invitedById: string;
};

export type TeamMember = {
  id: string;
  name: string;
  email: string;
  role: Role | "none";
  isActive: boolean;
  isYou: boolean;
  accountCount: number;
  quoteLink: string | null;
  createdAt: string;
};

export type PendingInvite = {
  token: string;
  name: string;
  email: string;
  role: Role;
  url: string;
  expiresAt: string;
};

function roleOf(u: { isStaff: boolean; isAgent: boolean }): Role | "none" {
  if (u.isStaff) return "admin";
  if (u.isAgent) return "agent";
  return "none";
}

function roleFlags(role: Role | "none") {
  return { isStaff: role === "admin", isAgent: role === "agent" };
}

function parseInvite(value: string): InvitePayload | null {
  try {
    const v = JSON.parse(value) as InvitePayload;
    return v && typeof v.email === "string" ? v : null;
  } catch {
    return null;
  }
}

async function findInvite(token: string) {
  if (!/^[A-Za-z0-9_-]{20,}$/.test(token)) return null;
  const row = await db.verification.findFirst({
    where: { identifier: INVITE_PREFIX + token, expiresAt: { gt: new Date() } },
  });
  if (!row) return null;
  const payload = parseInvite(row.value);
  return payload ? { row, payload } : null;
}

/* ───────────────────────────── admin: read ───────────────────────────── */

export async function getTeam(): Promise<{
  members: TeamMember[];
  invites: PendingInvite[];
}> {
  const ctx = await requireAdmin();
  const origin = await dashboardOrigin();

  const users = await db.user.findMany({
    where: { brokerId: ctx.broker.id, isClient: false },
    orderBy: [{ isStaff: "desc" }, { createdAt: "asc" }],
    include: {
      _count: { select: { customersAsProducer: true } },
    },
  });

  const rows = await db.verification.findMany({
    where: { identifier: { startsWith: INVITE_PREFIX }, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
  });

  const invites: PendingInvite[] = [];
  for (const r of rows) {
    const p = parseInvite(r.value);
    if (!p || p.brokerId !== ctx.broker.id) continue;
    const token = r.identifier.slice(INVITE_PREFIX.length);
    invites.push({
      token,
      name: p.name,
      email: p.email,
      role: p.role,
      url: `${origin}/accept-invite/${token}`,
      expiresAt: r.expiresAt.toISOString(),
    });
  }

  return {
    members: users.map((u) => {
      const role = roleOf(u);
      return {
        id: u.id,
        name: u.name || [u.firstName, u.lastName].filter(Boolean).join(" ") || u.email,
        email: u.email,
        role,
        isActive: u.isActive,
        isYou: u.id === ctx.user.id,
        accountCount: u._count.customersAsProducer,
        quoteLink: role === "none" ? null : agentQuoteLink(u.id),
        createdAt: u.createdAt.toISOString(),
      };
    }),
    invites,
  };
}

/** People an admin can assign an account to (active admins and agents). */
export async function listAssignableAgents(): Promise<{ id: string; name: string }[]> {
  const ctx = await requireAdmin();
  const users = await db.user.findMany({
    where: {
      brokerId: ctx.broker.id,
      isActive: true,
      isClient: false,
      OR: [{ isAgent: true }, { isStaff: true }],
    },
    orderBy: { name: "asc" },
    select: { id: true, name: true, email: true },
  });
  return users.map((u) => ({ id: u.id, name: u.name || u.email }));
}

/* ──────────────────────────── admin: write ───────────────────────────── */

export async function inviteMember(input: {
  name: string;
  email: string;
  role: Role;
}): Promise<{ url: string }> {
  const ctx = await requireAdmin();
  const email = normalizeEmail(input.email);
  const name = input.name.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email.");
  if (input.role !== "admin" && input.role !== "agent") throw new Error("Pick a role.");

  const existing = await db.user.findUnique({ where: { email } });
  if (existing && existing.brokerId === ctx.broker.id && !existing.isClient && roleOf(existing) !== "none") {
    throw new Error(`${email} is already on the team.`);
  }

  // One live invite per email: replace any earlier one.
  const old = await db.verification.findMany({
    where: { identifier: { startsWith: INVITE_PREFIX } },
    select: { id: true, value: true },
  });
  const stale = old.filter((r) => parseInvite(r.value)?.email === email).map((r) => r.id);
  if (stale.length) await db.verification.deleteMany({ where: { id: { in: stale } } });

  const token = randomBytes(24).toString("base64url");
  const payload: InvitePayload = {
    email,
    name,
    role: input.role,
    brokerId: ctx.broker.id,
    invitedById: ctx.user.id,
  };
  await db.verification.create({
    data: {
      identifier: INVITE_PREFIX + token,
      value: JSON.stringify(payload),
      expiresAt: new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000),
    },
  });

  revalidatePath("/settings");
  return { url: `${await dashboardOrigin()}/accept-invite/${token}` };
}

export async function revokeInvite(token: string): Promise<void> {
  const ctx = await requireAdmin();
  const found = await findInvite(token);
  if (!found || found.payload.brokerId !== ctx.broker.id) return;
  await db.verification.delete({ where: { id: found.row.id } });
  revalidatePath("/settings");
}

async function assertTeammate(brokerId: number, userId: string) {
  const u = await db.user.findFirst({
    where: { id: userId, brokerId, isClient: false },
  });
  if (!u) throw new Error("That person isn't on your team.");
  return u;
}

export async function setMemberRole(userId: string, role: Role | "none"): Promise<void> {
  const ctx = await requireAdmin();
  if (userId === ctx.user.id) throw new Error("You can't change your own role.");
  const u = await assertTeammate(ctx.broker.id, userId);
  if (role !== "admin" && isBootstrapAdmin(u.email)) {
    throw new Error("This email is listed in ADMIN_EMAILS, so it is always an admin.");
  }
  await db.user.update({ where: { id: userId }, data: roleFlags(role) });
  revalidatePath("/", "layout");
}

export async function setMemberActive(userId: string, active: boolean): Promise<void> {
  const ctx = await requireAdmin();
  if (userId === ctx.user.id) throw new Error("You can't deactivate yourself.");
  await assertTeammate(ctx.broker.id, userId);
  await db.$transaction([
    db.user.update({ where: { id: userId }, data: { isActive: active } }),
    // Signing them out everywhere makes deactivation take effect immediately.
    ...(active ? [] : [db.session.deleteMany({ where: { userId } })]),
  ]);
  revalidatePath("/settings");
}

/** Assign (or unassign, with null) the agent who owns a customer account. */
export async function assignCustomerAgent(
  customerUuid: string,
  agentId: string | null,
): Promise<void> {
  const ctx = await requireAdmin();
  const customer = await db.customer.findFirst({
    where: { uuid: customerUuid, brokerId: ctx.broker.id },
    select: { id: true },
  });
  if (!customer) throw new Error("Customer not found");

  if (agentId) {
    const agent = await assertTeammate(ctx.broker.id, agentId);
    if (!agent.isActive || roleOf(agent) === "none") {
      throw new Error("Only active admins and agents can own accounts.");
    }
  }

  await db.$transaction([
    db.customer.update({
      where: { id: customer.id },
      data: { defaultProducerId: agentId },
    }),
    db.submission.updateMany({
      where: { customerId: customer.id },
      data: { producerId: agentId },
    }),
  ]);
  revalidatePath("/", "layout");
}

/* ─────────────────────── public: invite acceptance ───────────────────── */

export async function getInvite(
  token: string,
): Promise<{ email: string; name: string; role: Role } | null> {
  const found = await findInvite(token);
  if (!found) return null;
  const { email, name, role } = found.payload;
  return { email, name, role };
}

/**
 * Accept an invite: create the login (or, if the email already has one, give
 * it the invited role) and consume the invite. The client then signs in with
 * the same email and password.
 */
export async function acceptInvite(input: {
  token: string;
  name: string;
  password: string;
}): Promise<{ ok: true; email: string; existing: boolean } | { ok: false; error: string }> {
  const found = await findInvite(input.token);
  if (!found) return { ok: false, error: "This invite link has expired or was already used." };
  const { payload, row } = found;

  const existing = await db.user.findUnique({ where: { email: payload.email } });
  if (existing) {
    await db.$transaction([
      db.user.update({
        where: { id: existing.id },
        data: {
          ...roleFlags(payload.role),
          brokerId: payload.brokerId,
          isActive: true,
          isClient: false,
        },
      }),
      db.verification.delete({ where: { id: row.id } }),
    ]);
    return { ok: true, email: payload.email, existing: true };
  }

  const pwError = checkPassword(input.password);
  if (pwError) return { ok: false, error: pwError };

  const user = await createCredentialUser({
    email: payload.email,
    name: input.name || payload.name,
    password: input.password,
  });
  await db.$transaction([
    db.user.update({
      where: { id: user.id },
      data: { ...roleFlags(payload.role), brokerId: payload.brokerId, isActive: true },
    }),
    db.verification.delete({ where: { id: row.id } }),
  ]);
  return { ok: true, email: payload.email, existing: false };
}

/**
 * First-admin setup: an email listed in ADMIN_EMAILS may create its own login.
 * Everyone else needs an invite.
 */
export async function bootstrapAdminSignup(input: {
  name: string;
  email: string;
  password: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const email = normalizeEmail(input.email);
  if (!isBootstrapAdmin(email)) {
    return {
      ok: false,
      error: "Accounts are invite-only. Ask an admin to send you an invite link.",
    };
  }
  if (await db.user.findUnique({ where: { email } })) {
    return { ok: false, error: "That email already has an account. Sign in instead." };
  }
  const pwError = checkPassword(input.password);
  if (pwError) return { ok: false, error: pwError };

  const user = await createCredentialUser({ email, name: input.name, password: input.password });
  await db.user.update({
    where: { id: user.id },
    data: { isStaff: true, isActive: true },
  });
  return { ok: true };
}

