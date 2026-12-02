/**
 * ADMIN_EMAILS: comma-separated list of emails that are always admins.
 *
 * This is how the first admin gets in now that public signup is closed: an
 * email listed here may create an account on /signup, and an existing account
 * with that email is promoted to admin when it next signs in. Everyone else
 * joins through an invite from an admin.
 */
export function adminEmails(): string[] {
  return (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isBootstrapAdmin(email: string): boolean {
  return adminEmails().includes(email.trim().toLowerCase());
}
