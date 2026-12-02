import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { SignOutButton } from "@/components/team/sign-out-button";

export default function NoAccessPage() {
  return (
    <Card className="w-full max-w-sm">
      <CardHeader className="text-center">
        <CardTitle className="text-2xl">No access yet</CardTitle>
        <CardDescription>
          You&apos;re signed in, but your account doesn&apos;t have dashboard access
          right now. Ask an admin to give you a role (or reactivate you) on the
          Settings page.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex justify-center">
        <SignOutButton />
      </CardContent>
    </Card>
  );
}
