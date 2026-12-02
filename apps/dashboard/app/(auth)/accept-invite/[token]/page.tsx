import Link from "next/link";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { AcceptInviteForm } from "@/components/team/accept-invite-form";
import { getInvite } from "@/lib/actions/team";

export const dynamic = "force-dynamic";

export default async function AcceptInvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const invite = await getInvite(token);

  if (!invite) {
    return (
      <Card className="w-full max-w-sm">
        <CardHeader className="text-center">
          <CardTitle className="text-2xl">Invite not valid</CardTitle>
          <CardDescription>
            This link has expired or was already used. Ask your admin for a new
            invite.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-center text-sm">
          <Link href="/login" className="hover:underline">
            Go to sign in
          </Link>
        </CardContent>
      </Card>
    );
  }

  return <AcceptInviteForm token={token} invite={invite} />;
}
