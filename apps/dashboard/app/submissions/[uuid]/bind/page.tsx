import { notFound } from "next/navigation";

import { BindWorkspaceView } from "@/components/bind/bind-workspace";
import { PageShell } from "@/components/page-shell";
import { missingAscendVars } from "@/lib/ascend/mode";
import { applicableBindDocs } from "@/lib/bind/documents";
import { loadBindWorkspace } from "@/lib/bind/load";
import { bindProgress, BIND_STEPS, type BindStep } from "@/lib/bind/progress";
import {
  connectWebhookUrl,
  docusignConsentUrl,
  docusignIsDemo,
  missingDocusignVars,
} from "@/lib/esign/config";
import { requireAuth } from "@/lib/require-auth";

export const dynamic = "force-dynamic";

export default async function BindPage({
  params,
  searchParams,
}: {
  params: Promise<{ uuid: string }>;
  searchParams: Promise<{ step?: string }>;
}) {
  const { uuid } = await params;
  const { step } = await searchParams;
  const ctx = await requireAuth();
  const ws = await loadBindWorkspace(ctx, uuid);
  if (!ws) notFound();

  const progress = bindProgress(ws);
  const current: BindStep = BIND_STEPS.some((s) => s.key === step)
    ? (step as BindStep)
    : progress.firstOpen;

  return (
    <PageShell title="Bind">
      <BindWorkspaceView
        ws={ws}
        step={current}
        progress={progress}
        applicableDocs={applicableBindDocs(ws)}
        setup={{
          docusignMissing: missingDocusignVars(),
          docusignDemo: docusignIsDemo(),
          docusignConsentUrl: ctx.isAdmin ? docusignConsentUrl() : null,
          docusignWebhook: !!connectWebhookUrl(),
          ascendMissing: missingAscendVars(),
          onboardingBaseUrl: (process.env.ONBOARDING_BASE_URL ?? "http://localhost:3000").replace(/\/$/, ""),
          isAdmin: ctx.isAdmin,
        }}
      />
    </PageShell>
  );
}
