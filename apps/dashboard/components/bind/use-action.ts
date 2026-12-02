"use client";

import { useTransition } from "react";
import { toast } from "sonner";

/** Run a server action in a transition with success/error toasts. */
export function useAction() {
  const [pending, start] = useTransition();
  function run(fn: () => Promise<void>, success?: string, after?: () => void) {
    start(async () => {
      try {
        await fn();
        if (success) toast.success(success);
        after?.();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Something went wrong");
      }
    });
  }
  return { pending, run };
}
