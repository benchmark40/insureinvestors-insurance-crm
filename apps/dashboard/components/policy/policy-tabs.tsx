"use client";

import { useState, type ReactNode } from "react";

import { Tabs } from "@/components/ui/tabs";

/**
 * Policy-page twin of SubmissionTabs: mirrors the active tab into `?tab=` with
 * history.replaceState (no server roundtrip on a force-dynamic page). The
 * server reads the param on a hard refresh, so links like `?tab=gl` deep-link.
 */
export function PolicyTabs({
  initialTab,
  children,
}: {
  initialTab: string;
  children: ReactNode;
}) {
  const [tab, setTab] = useState(initialTab);
  return (
    <Tabs
      value={tab}
      onValueChange={(value) => {
        const next = String(value);
        setTab(next);
        const url = new URL(window.location.href);
        url.searchParams.set("tab", next);
        window.history.replaceState(null, "", url);
      }}
      className="px-4 lg:px-6"
    >
      {children}
    </Tabs>
  );
}
