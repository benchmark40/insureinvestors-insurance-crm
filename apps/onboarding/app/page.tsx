import { IntroScreen } from "@/components/portfolio/intro-screen";
import { PortfolioShell } from "@/components/portfolio/shell";
import { cleanAgentParam } from "@/lib/agent-link";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ agent?: string | string[] }>;
}) {
  // An agent's quote link (/?agent=<id>) carries through to /start so the new
  // submission is assigned to that agent.
  const agent = cleanAgentParam((await searchParams).agent);
  return (
    <PortfolioShell>
      <IntroScreen startHref={agent ? `/start?agent=${agent}` : "/start"} />
    </PortfolioShell>
  );
}
