import { CustomerDashboard } from "@/components/portal/customer-dashboard";
import { getMyDashboard } from "@/lib/actions/client";

import "./dashboard.css";

export const metadata = {
  title: "Your dashboard — Benchmark",
};

/**
 * Client portal home: the customer dashboard. Clients land here after
 * finishing a submission (`?submitted=<submission uuid>` shows a banner).
 */
export default async function PortalDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ submitted?: string }>;
}) {
  const { submitted } = await searchParams;
  const data = await getMyDashboard();
  // Only acknowledge a submission that is actually this client's.
  const justSubmitted = submitted
    ? (data.submissions.find((s) => s.uuid === submitted) ?? null)
    : null;

  return <CustomerDashboard data={data} justSubmitted={justSubmitted} />;
}
