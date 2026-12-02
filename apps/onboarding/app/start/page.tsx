import { cleanAgentParam } from "@/lib/agent-link";
import { startFlow } from "@/lib/actions/submissions";

export const dynamic = "force-dynamic";

export default async function StartPage({
  searchParams,
}: {
  searchParams: Promise<{ agent?: string | string[] }>;
}) {
  await startFlow(cleanAgentParam((await searchParams).agent));
  // startFlow always redirects; this is unreachable.
  return null;
}
