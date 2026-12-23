"use client";

import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import type { MatchResult } from "./result";

const TONE: Record<MatchResult, string> = {
  W: "bg-[var(--accent-2-muted)] text-[var(--accent-2)]",
  L: "bg-[rgba(190,160,255,0.08)] text-[var(--text-secondary)]",
  D: "bg-[rgba(190,160,255,0.08)] text-[var(--text-tertiary)]",
};

/** W / P / R pill (Wygrana, Przegrana, Remis). `full` spells the word out. */
export function ResultBadge({ result, full, className }: { result: MatchResult; full?: boolean; className?: string }) {
  const t = useT();
  const label = t(`matchResult.${result}.label`);
  return (
    <span
      title={label}
      className={cn("inline-flex items-center rounded-full px-1.5 py-0.5 font-mono text-xs font-bold leading-none", TONE[result], className)}
    >
      {full ? label : t(`matchResult.${result}.short`)}
      {!full && <span className="sr-only"> ({label})</span>}
    </span>
  );
}
