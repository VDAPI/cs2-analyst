"use client";

import { useEffect } from "react";
import { Panel, usePanel } from "@/components/studio";

/**
 * One section of the settings screen. A link to a row inside it
 * (/settings#discord) opens the section; the row does the rest once it is there.
 */
export function SettingsPanel({
  id,
  anchors,
  ...panel
}: {
  id: string;
  title: string;
  summary: React.ReactNode;
  stripSummary?: React.ReactNode;
  actions?: React.ReactNode;
  /** Ids of the rows inside that other screens link to. */
  anchors?: string[];
  children: React.ReactNode;
}) {
  const { show } = usePanel(id);

  useEffect(() => {
    if (anchors?.includes(window.location.hash.slice(1))) show();
    // Only on arrival: folding the section later must stay possible.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <Panel id={id} className="grow-0!" bodyClassName="divide-y divide-[var(--border)]" {...panel} />;
}
