"use server";

import { revalidatePath } from "next/cache";

import { db, type PolicyRoleType, type Prisma } from "@insureinvestorsv2/db";

import { requireAdmin, type AuthContext } from "@/lib/require-auth";

/*
 * Bulk representative assignment (admins only).
 *
 * Customers carry two default reps: the producer (Customer.defaultProducerId,
 * which is also the account owner an agent sees on their dashboard) and the
 * CSR (Customer.defaultCsrId). Policies carry dated PolicyRole rows; the
 * current holder of a role is the row with no endDate. Reassigning a policy
 * role closes the open row (endDate = today) and opens a new one, so the
 * history of who handled the policy is kept.
 */

export type CustomerRepRole = "producer" | "csr";
export type PolicyRepRole = Extract<PolicyRoleType, "producer" | "csr" | "account_exec">;

const CUSTOMER_ROLES: ReadonlySet<string> = new Set(["producer", "csr"]);
const POLICY_ROLES: ReadonlySet<string> = new Set(["producer", "csr", "account_exec"]);
const MAX_ROWS = 20_000;

function today(): Date {
  const d = new Date();
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
}

async function assertRep(ctx: AuthContext, userId: string | null) {
  if (!userId) return;
  const u = await db.user.findFirst({
    where: { id: userId, brokerId: ctx.broker.id, isClient: false, isActive: true },
    select: { isStaff: true, isAgent: true },
  });
  if (!u || (!u.isStaff && !u.isAgent)) {
    throw new Error("Only active admins and agents can be assigned.");
  }
}

function checkList(ids: string[]): string[] {
  const unique = [...new Set(ids.filter((s) => typeof s === "string" && s))];
  if (unique.length === 0) throw new Error("Select at least one row.");
  if (unique.length > MAX_ROWS) throw new Error(`Select at most ${MAX_ROWS.toLocaleString()} rows at a time.`);
  return unique;
}

/**
 * Point the open `role` on each policy at `userId` (or close it when null).
 * Policies already held by that user are left alone.
 */
async function setPolicyRole(
  tx: Prisma.TransactionClient,
  policyIds: number[],
  role: PolicyRepRole,
  userId: string | null,
): Promise<number> {
  if (policyIds.length === 0) return 0;
  const now = today();
  const open = await tx.policyRole.findMany({
    where: { policyId: { in: policyIds }, role, endDate: null },
    select: { id: true, policyId: true, userId: true, effectiveDate: true },
  });
  const alreadyHeld = new Set(open.filter((r) => r.userId === userId).map((r) => r.policyId));
  const toClose = open.filter((r) => r.userId !== userId);

  // A role opened today and replaced today never really took effect: drop it
  // instead of leaving a zero-length row behind.
  const sameDay = toClose.filter((r) => r.effectiveDate.getTime() >= now.getTime()).map((r) => r.id);
  const older = toClose.filter((r) => r.effectiveDate.getTime() < now.getTime()).map((r) => r.id);
  if (sameDay.length) await tx.policyRole.deleteMany({ where: { id: { in: sameDay } } });
  if (older.length) await tx.policyRole.updateMany({ where: { id: { in: older } }, data: { endDate: now } });

  if (!userId) return new Set(toClose.map((r) => r.policyId)).size;
  const toOpen = policyIds.filter((id) => !alreadyHeld.has(id));
  if (toOpen.length) {
    await tx.policyRole.createMany({
      data: toOpen.map((policyId) => ({ policyId, userId, role, effectiveDate: now })),
    });
  }
  return toOpen.length;
}

/**
 * Rows whose `field` is not already `userId`. SQL `col <> x` is never true for
 * NULL, so unassigned rows have to be matched explicitly.
 */
function differs(field: "defaultProducerId" | "defaultCsrId", userId: string | null): Prisma.CustomerWhereInput {
  return userId
    ? { OR: [{ [field]: null }, { [field]: { not: userId } }] }
    : { NOT: { [field]: null } };
}

async function setCustomerRole(
  tx: Prisma.TransactionClient,
  customerIds: number[],
  role: CustomerRepRole,
  userId: string | null,
): Promise<number> {
  if (role === "producer") {
    const res = await tx.customer.updateMany({
      where: { id: { in: customerIds }, ...differs("defaultProducerId", userId) },
      data: { defaultProducerId: userId },
    });
    // Same as the single-row assign: the producer follows onto open work.
    await tx.submission.updateMany({
      where: { customerId: { in: customerIds } },
      data: { producerId: userId },
    });
    return res.count;
  }
  const res = await tx.customer.updateMany({
    where: { id: { in: customerIds }, ...differs("defaultCsrId", userId) },
    data: { defaultCsrId: userId },
  });
  return res.count;
}

/** Assign one rep role on many customers, optionally on all their policies too. */
export async function bulkAssignCustomers(input: {
  customerUuids: string[];
  role: CustomerRepRole;
  userId: string | null;
  includePolicies: boolean;
}): Promise<{ customers: number; policies: number }> {
  const ctx = await requireAdmin();
  if (!CUSTOMER_ROLES.has(input.role)) throw new Error("Pick producer or CSR.");
  const uuids = checkList(input.customerUuids);
  await assertRep(ctx, input.userId);

  const rows = await db.customer.findMany({
    where: { uuid: { in: uuids }, brokerId: ctx.broker.id },
    select: { id: true },
  });
  const customerIds = rows.map((r) => r.id);
  if (customerIds.length === 0) throw new Error("None of those customers were found.");

  const result = await db.$transaction(
    async (tx) => {
      const customers = await setCustomerRole(tx, customerIds, input.role, input.userId);
      let policies = 0;
      if (input.includePolicies) {
        const pols = await tx.policy.findMany({ where: { customerId: { in: customerIds } }, select: { id: true } });
        policies = await setPolicyRole(tx, pols.map((p) => p.id), input.role, input.userId);
      }
      return { customers, policies };
    },
    { timeout: 60_000 },
  );
  revalidatePath("/", "layout");
  return result;
}

/** Assign one rep role on many policies. */
export async function bulkAssignPolicies(input: {
  policyUuids: string[];
  role: PolicyRepRole;
  userId: string | null;
}): Promise<{ policies: number }> {
  const ctx = await requireAdmin();
  if (!POLICY_ROLES.has(input.role)) throw new Error("Pick a role.");
  const uuids = checkList(input.policyUuids);
  await assertRep(ctx, input.userId);

  const rows = await db.policy.findMany({
    where: { uuid: { in: uuids }, customer: { brokerId: ctx.broker.id } },
    select: { id: true },
  });
  if (rows.length === 0) throw new Error("None of those policies were found.");

  const policies = await db.$transaction(
    (tx) => setPolicyRole(tx, rows.map((r) => r.id), input.role, input.userId),
    { timeout: 60_000 },
  );
  revalidatePath("/", "layout");
  return { policies };
}

/**
 * Move a rep's whole book to someone else (or unassign it): every customer
 * where they hold `role`, and every policy where they hold the open `role`.
 */
export async function transferBook(input: {
  fromUserId: string;
  toUserId: string | null;
  role: CustomerRepRole;
  includePolicies: boolean;
}): Promise<{ customers: number; policies: number }> {
  const ctx = await requireAdmin();
  if (!CUSTOMER_ROLES.has(input.role)) throw new Error("Pick producer or CSR.");
  if (!input.fromUserId) throw new Error("Pick whose book to move.");
  if (input.fromUserId === input.toUserId) throw new Error("Pick two different people.");
  await assertRep(ctx, input.toUserId);

  const rows = await db.customer.findMany({
    where: {
      brokerId: ctx.broker.id,
      ...(input.role === "producer" ? { defaultProducerId: input.fromUserId } : { defaultCsrId: input.fromUserId }),
    },
    select: { id: true },
  });
  const customerIds = rows.map((r) => r.id);

  const result = await db.$transaction(
    async (tx) => {
      const customers = customerIds.length ? await setCustomerRole(tx, customerIds, input.role, input.toUserId) : 0;
      let policies = 0;
      if (input.includePolicies) {
        const pols = await tx.policyRole.findMany({
          where: {
            role: input.role,
            endDate: null,
            userId: input.fromUserId,
            policy: { customer: { brokerId: ctx.broker.id } },
          },
          select: { policyId: true },
        });
        policies = await setPolicyRole(tx, [...new Set(pols.map((p) => p.policyId))], input.role, input.toUserId);
      }
      return { customers, policies };
    },
    { timeout: 60_000 },
  );
  revalidatePath("/", "layout");
  return result;
}
