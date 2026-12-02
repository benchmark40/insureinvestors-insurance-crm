/**
 * Which Ascend backend the bind workspace's Pay step uses.
 *
 *   "live"          ASCEND_API_KEY + producer/account-manager ids are set:
 *                   real program, billables and checkout link
 *   "simulated"     not configured, but a local/dev build (or
 *                   ASCEND_SIMULATE=true): a placeholder program is recorded and
 *                   payment can be marked received from the UI, which runs the
 *                   same accept-and-bind path as the Ascend webhook
 *   "unconfigured"  not configured in production — Pay is disabled with a note
 */

export type AscendMode = "live" | "simulated" | "unconfigured";

export const SIMULATED_PROGRAM_PREFIX = "sim_";

export function ascendMode(): AscendMode {
  const configured =
    !!process.env.ASCEND_API_KEY?.trim() &&
    !!process.env.ASCEND_PRODUCER_ID?.trim() &&
    !!process.env.ASCEND_ACCOUNT_MANAGER_ID?.trim();
  if (configured) return "live";
  if (
    process.env.NODE_ENV !== "production" ||
    process.env.ASCEND_SIMULATE === "true"
  ) {
    return "simulated";
  }
  return "unconfigured";
}

export function missingAscendVars(): string[] {
  return ["ASCEND_API_KEY", "ASCEND_PRODUCER_ID", "ASCEND_ACCOUNT_MANAGER_ID"].filter(
    (k) => !process.env[k]?.trim(),
  );
}

export function isSimulatedProgram(id: string | null | undefined): boolean {
  return !!id && id.startsWith(SIMULATED_PROGRAM_PREFIX);
}
