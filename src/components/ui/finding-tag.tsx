"use client";

import { AlertTriangle, CheckCircle2, Info, XOctagon } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { useT } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n/translate";

export type FindingSeverity = "high" | "medium" | "low" | "good";

const severityStyles: Record<
  FindingSeverity,
  { labelKey: MessageKey; className: string; icon: typeof Info }
> = {
  high: {
    labelKey: "common.severity.high",
    className: "bg-[var(--mistake-muted)] text-[var(--mistake)]",
    icon: XOctagon,
  },
  medium: {
    labelKey: "common.severity.medium",
    className: "bg-[var(--warning-muted)] text-[var(--warning)]",
    icon: AlertTriangle,
  },
  low: {
    labelKey: "common.severity.low",
    className: "bg-[var(--accent-muted)] text-[var(--accent-hover)]",
    icon: Info,
  },
  good: {
    labelKey: "common.severity.good",
    className: "bg-[var(--good-muted)] text-[var(--good)]",
    icon: CheckCircle2,
  },
};

interface FindingTagProps {
  severity: FindingSeverity;
  /** Overrides the default severity label (e.g. "Strzał w ruchu"). */
  children?: React.ReactNode;
  className?: string;
}

/** Severity tag for a detected mistake. Never colour-only: always icon + text. */
export function FindingTag({ severity, children, className }: FindingTagProps) {
  const t = useT();
  const style = severityStyles[severity];
  const Icon = style.icon;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-xs font-semibold",
        style.className,
        className
      )}
    >
      <Icon aria-hidden className="h-3.5 w-3.5" />
      {children ?? t(style.labelKey)}
    </span>
  );
}
