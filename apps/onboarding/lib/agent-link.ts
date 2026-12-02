/** Agent ids are Better Auth user ids (alphanumeric). Anything else is ignored. */
export function cleanAgentParam(v: string | string[] | undefined): string | null {
  const s = Array.isArray(v) ? v[0] : v;
  return s && /^[A-Za-z0-9]{8,64}$/.test(s) ? s : null;
}
