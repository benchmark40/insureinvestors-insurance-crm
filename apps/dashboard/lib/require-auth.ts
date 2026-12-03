import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { db, type Prisma } from "@insureinvestorsv2/db";

import { isBootstrapAdmin } from "@/lib/team/admin-emails";
import { auth } from "@/lib/auth";

export type Role = "admin" | "agent";

/**
 * Server-side auth gate. Use from server components, server actions, and route
 * handlers.
 *
 * - No session or no broker → /login. Deactivated → /no-access.
 * - Signed in but neither an admin (`isStaff`) nor an agent (`isAgent`) →
 *   /no-access. That covers accounts made before invites existed until an admin
 *   gives them a role on the Settings page.
 * - Emails listed in ADMIN_EMAILS are promoted to admin on first sign-in, which
 *   is how the very first admin gets in.
 *
 * `customerWhere` is the filter every query must use for Customer rows (and
 * anything reached through a customer). Admins see the whole broker; agents
 * see the customers they are the producer or CSR on, plus any customer with a
 * policy where they hold a current role (see lib/actions/assignments.ts).
 */
export async function requireAuth() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");

  const user = await db.user.findUnique({
    where: { id: session.user.id },
    include: { broker: true },
  });
  if (!user || !user.broker) {
    redirect("/login");
  }
  if (!user.isActive) redirect("/no-access");

  let isAdmin = user.isStaff;
  if (!isAdmin && isBootstrapAdmin(user.email)) {
    await db.user.update({ where: { id: user.id }, data: { isStaff: true } });
    isAdmin = true;
  }
  if (!isAdmin && !user.isAgent) redirect("/no-access");

  const broker = user.broker;
  const role: Role = isAdmin ? "admin" : "agent";
  const customerWhere: Prisma.CustomerWhereInput = isAdmin
    ? { brokerId: broker.id }
    : {
        brokerId: broker.id,
        OR: [
          { defaultProducerId: user.id },
          { defaultCsrId: user.id },
          { policies: { some: { roles: { some: { userId: user.id, endDate: null } } } } },
        ],
      };

  return { user, broker, role, isAdmin, customerWhere };
}

export type AuthContext = Awaited<ReturnType<typeof requireAuth>>;

/** Like requireAuth, but throws for anyone who isn't an admin (for server actions). */
export async function requireAdmin(): Promise<AuthContext> {
  const ctx = await requireAuth();
  if (!ctx.isAdmin) throw new Error("Only admins can do that.");
  return ctx;
}
