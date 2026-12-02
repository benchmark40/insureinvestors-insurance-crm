"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { CopyButton } from "@/components/team/copy-button";
import {
  inviteMember,
  revokeInvite,
  setMemberActive,
  setMemberRole,
  type PendingInvite,
  type TeamMember,
} from "@/lib/actions/team";

const selectClass =
  "border-input bg-background h-9 rounded-md border px-2 text-sm shadow-xs focus-visible:ring-ring/50 focus-visible:ring-[3px] focus-visible:outline-none disabled:opacity-50";

const ROLE_LABEL = { admin: "Admin", agent: "Agent", none: "No access" } as const;

function errMsg(e: unknown) {
  return e instanceof Error ? e.message : "Something went wrong";
}

export function TeamManager({
  members,
  invites,
}: {
  members: TeamMember[];
  invites: PendingInvite[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"agent" | "admin">("agent");
  const [lastLink, setLastLink] = useState<{ email: string; url: string } | null>(null);

  function run(fn: () => Promise<unknown>, ok?: string) {
    startTransition(async () => {
      try {
        await fn();
        if (ok) toast.success(ok);
        router.refresh();
      } catch (e) {
        toast.error(errMsg(e));
      }
    });
  }

  function onInvite(e: React.FormEvent) {
    e.preventDefault();
    const sentTo = email.trim();
    startTransition(async () => {
      try {
        const { url } = await inviteMember({ name, email: sentTo, role });
        setLastLink({ email: sentTo, url });
        setName("");
        setEmail("");
        router.refresh();
      } catch (err) {
        toast.error(errMsg(err));
      }
    });
  }

  return (
    <div className="space-y-8 px-6 py-6">
      <section className="space-y-3">
        <div>
          <h3 className="text-base font-semibold">Invite someone</h3>
          <p className="text-muted-foreground text-sm">
            Agents see only the accounts assigned to them. Admins see everything
            and manage the team. You&apos;ll get a one-time link to send them; it
            works for 7 days.
          </p>
        </div>
        <form onSubmit={onInvite}>
          <FieldGroup className="grid gap-3 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-end">
            <Field>
              <FieldLabel htmlFor="invite-name">Name</FieldLabel>
              <Input id="invite-name" required value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field>
              <FieldLabel htmlFor="invite-email">Email</FieldLabel>
              <Input
                id="invite-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="invite-role">Role</FieldLabel>
              <select
                id="invite-role"
                className={selectClass}
                value={role}
                onChange={(e) => setRole(e.target.value as "agent" | "admin")}
              >
                <option value="agent">Agent</option>
                <option value="admin">Admin</option>
              </select>
            </Field>
            <Button type="submit" disabled={isPending}>
              {isPending && <Spinner data-icon="inline-start" />}
              Create invite
            </Button>
          </FieldGroup>
        </form>
        {lastLink && (
          <div className="bg-muted/50 flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">Invite link for {lastLink.email}</p>
              <p className="text-muted-foreground truncate font-mono text-xs">{lastLink.url}</p>
            </div>
            <CopyButton value={lastLink.url} />
          </div>
        )}
      </section>

      {invites.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-base font-semibold">Pending invites</h3>
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Expires</TableHead>
                  <TableHead className="text-right">Link</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invites.map((i) => (
                  <TableRow key={i.token}>
                    <TableCell className="font-medium">{i.name || "—"}</TableCell>
                    <TableCell className="text-muted-foreground text-sm">{i.email}</TableCell>
                    <TableCell>{ROLE_LABEL[i.role]}</TableCell>
                    <TableCell className="text-muted-foreground text-sm">
                      {new Date(i.expiresAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                    </TableCell>
                    <TableCell className="space-x-2 text-right whitespace-nowrap">
                      <CopyButton value={i.url} />
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={isPending}
                        onClick={() => run(() => revokeInvite(i.token), "Invite revoked")}
                      >
                        Revoke
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </section>
      )}

      <section className="space-y-3">
        <div>
          <h3 className="text-base font-semibold">Team</h3>
          <p className="text-muted-foreground text-sm">
            Each person&apos;s quote link sends new clients straight to them. Share it
            in emails, on business cards or on their website.
          </p>
        </div>
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Role</TableHead>
                <TableHead className="text-right">Accounts</TableHead>
                <TableHead>Quote link</TableHead>
                <TableHead className="text-right">Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {members.map((m) => (
                <TableRow key={m.id} className={m.isActive ? undefined : "opacity-60"}>
                  <TableCell>
                    <div className="font-medium">
                      {m.name}
                      {m.isYou && (
                        <Badge variant="secondary" className="ml-2">
                          You
                        </Badge>
                      )}
                    </div>
                    <div className="text-muted-foreground text-xs">{m.email}</div>
                  </TableCell>
                  <TableCell>
                    {m.isYou ? (
                      ROLE_LABEL[m.role]
                    ) : (
                      <select
                        aria-label={`Role for ${m.name}`}
                        className={selectClass}
                        value={m.role}
                        disabled={isPending}
                        onChange={(e) =>
                          run(
                            () => setMemberRole(m.id, e.target.value as TeamMember["role"]),
                            "Role updated",
                          )
                        }
                      >
                        <option value="agent">Agent</option>
                        <option value="admin">Admin</option>
                        <option value="none">No access</option>
                      </select>
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{m.accountCount}</TableCell>
                  <TableCell>{m.quoteLink ? <CopyButton value={m.quoteLink} /> : "—"}</TableCell>
                  <TableCell className="text-right">
                    {m.isYou ? (
                      <span className="text-muted-foreground text-sm">Active</span>
                    ) : (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={isPending}
                        onClick={() =>
                          run(
                            () => setMemberActive(m.id, !m.isActive),
                            m.isActive ? "Deactivated" : "Reactivated",
                          )
                        }
                      >
                        {m.isActive ? "Deactivate" : "Reactivate"}
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>
    </div>
  );
}
