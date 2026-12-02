import { auth } from "@/lib/auth";

export const MIN_PASSWORD = 8;
export const MAX_PASSWORD = 128;

export function checkPassword(password: string): string | null {
  if (password.length < MIN_PASSWORD) return `Password must be at least ${MIN_PASSWORD} characters.`;
  if (password.length > MAX_PASSWORD) return `Password must be at most ${MAX_PASSWORD} characters.`;
  return null;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Create an email + password login without going through the public sign-up
 * endpoint (which is disabled). Used by invite acceptance and by the
 * ADMIN_EMAILS bootstrap.
 */
export async function createCredentialUser(input: {
  email: string;
  name: string;
  password: string;
}) {
  const ctx = await auth.$context;
  const email = normalizeEmail(input.email);
  const user = await ctx.internalAdapter.createUser({
    email,
    name: input.name.trim() || email,
    emailVerified: true,
  });
  if (!user) throw new Error("Couldn't create the account.");
  const hash = await ctx.password.hash(input.password);
  await ctx.internalAdapter.linkAccount({
    accountId: user.id,
    providerId: "credential",
    password: hash,
    userId: user.id,
  });
  return user;
}
