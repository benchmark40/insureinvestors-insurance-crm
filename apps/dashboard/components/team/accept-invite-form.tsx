"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ShipIcon } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { acceptInvite } from "@/lib/actions/team";
import { signIn } from "@/lib/auth-client";

type Props = {
  token: string;
  invite: { email: string; name: string; role: "admin" | "agent" };
};

export function AcceptInviteForm({ token, invite }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [name, setName] = useState(invite.name);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 8) {
      toast.error("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      toast.error("Passwords don't match.");
      return;
    }
    startTransition(async () => {
      const res = await acceptInvite({ token, name, password });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      if (res.existing) {
        toast.success("You already had an account. Sign in with your existing password.");
        router.replace("/login");
        return;
      }
      const { error } = await signIn.email({ email: res.email, password });
      if (error) {
        toast.error("Account created. Please sign in.");
        router.replace("/login");
        return;
      }
      router.replace("/");
      router.refresh();
    });
  }

  return (
    <Card className="w-full max-w-sm">
      <CardHeader className="text-center">
        <div className="bg-primary/10 text-primary mx-auto mb-2 flex size-12 items-center justify-center rounded-lg">
          <ShipIcon className="size-6" />
        </div>
        <CardTitle className="text-2xl">Join InsureInvestors</CardTitle>
        <CardDescription>
          You&apos;ve been invited as {invite.role === "admin" ? "an admin" : "an agent"}.
          Set a password to finish.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit}>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="email">Email</FieldLabel>
              <Input id="email" type="email" value={invite.email} readOnly disabled />
            </Field>
            <Field>
              <FieldLabel htmlFor="name">Name</FieldLabel>
              <Input
                id="name"
                required
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="password">Password</FieldLabel>
              <Input
                id="password"
                type="password"
                required
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <FieldDescription>At least 8 characters.</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="confirm">Confirm password</FieldLabel>
              <Input
                id="confirm"
                type="password"
                required
                autoComplete="new-password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
              />
            </Field>
            <Button type="submit" disabled={isPending} className="w-full">
              {isPending && <Spinner data-icon="inline-start" />}
              {isPending ? "Setting up…" : "Create my login"}
            </Button>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
}
