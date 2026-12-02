import { headers } from "next/headers";
import { FileText } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { auth } from "@/lib/auth";
import { agentQuoteLink } from "@/lib/team/links";

export async function SiteHeader({ title = "Underwriting" }: { title?: string }) {
  // "New submission" opens the quote flow through the signed-in user's own
  // quote link, so whatever they start lands in their accounts.
  const session = await auth.api.getSession({ headers: await headers() });
  const href = session ? agentQuoteLink(session.user.id) : null;

  return (
    <header className="flex h-(--header-height) shrink-0 items-center gap-2 border-b transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-(--header-height)">
      <div className="flex w-full items-center gap-1 px-4 lg:gap-2 lg:px-6">
        <SidebarTrigger className="-ml-1" />
        <Separator
          orientation="vertical"
          className="mx-2 h-4 data-vertical:self-auto"
        />
        <h1 className="text-base font-medium">{title}</h1>
        {href && (
          <div className="ml-auto flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              nativeButton={false}
              render={<a href={href} target="_blank" rel="noopener" />}
            >
              <FileText data-icon="inline-start" />
              New submission
            </Button>
          </div>
        )}
      </div>
    </header>
  );
}
