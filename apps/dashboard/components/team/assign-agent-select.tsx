"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";

import { assignCustomerAgent } from "@/lib/actions/team";

export function AssignAgentSelect({
  customerUuid,
  customerName,
  value,
  agents,
}: {
  customerUuid: string;
  customerName: string;
  value: string | null;
  agents: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  return (
    <select
      aria-label={`Agent for ${customerName}`}
      className="border-input bg-background h-8 max-w-44 rounded-md border px-2 text-sm shadow-xs focus-visible:ring-ring/50 focus-visible:ring-[3px] focus-visible:outline-none disabled:opacity-50"
      value={value ?? ""}
      disabled={isPending}
      onChange={(e) => {
        const next = e.target.value || null;
        startTransition(async () => {
          try {
            await assignCustomerAgent(customerUuid, next);
            toast.success(next ? "Agent assigned" : "Unassigned");
            router.refresh();
          } catch (err) {
            toast.error(err instanceof Error ? err.message : "Couldn't assign");
          }
        });
      }}
    >
      <option value="">Unassigned</option>
      {agents.map((a) => (
        <option key={a.id} value={a.id}>
          {a.name}
        </option>
      ))}
    </select>
  );
}
