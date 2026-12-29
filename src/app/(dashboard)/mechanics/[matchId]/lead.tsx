"use client";

import { Fragment, createContext, useContext, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { X } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";

interface Lead {
  /** Metrics the top of the screen shows now. */
  shown: string[];
  picked: boolean;
  pick: (key: string | null) => void;
}

const LeadContext = createContext<Lead>({ shown: [], picked: false, pick: () => {} });

/** The table steers the top of the screen: one metric picked there takes the place of what the match itself put first. */
export function LeadProvider({ initial, children }: { initial: string[]; children: ReactNode }) {
  const [key, setKey] = useState<string | null>(null);
  const value = useMemo<Lead>(
    () => ({
      shown: key ? [key] : initial,
      picked: key != null,
      // The same row again, or the one row that opened the screen: back to the start.
      pick: (next) => setKey((was) => (next === was || (initial.length === 1 && next === initial[0]) ? null : next)),
    }),
    [key, initial]
  );
  return <LeadContext.Provider value={value}>{children}</LeadContext.Provider>;
}

/** The top itself, one ready view per metric. */
export function LeadTop({ initial, views }: { initial: ReactNode; views: Record<string, ReactNode> }) {
  const { shown, picked } = useContext(LeadContext);
  const root = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  const key = picked ? shown[0] : null;
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    // A row far down the table changes something above the fold: bring it back into view.
    const box = root.current?.getBoundingClientRect();
    if (box && box.top < 0) {
      root.current?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }
  }, [key]);
  return (
    <div ref={root} className="scroll-mt-16 lg:scroll-mt-0">
      {(key && views[key]) || initial}
    </div>
  );
}

/** One metric's row; a click anywhere on it that isn't a link or a button picks it. */
export function LeadRow({ metric, className, children }: { metric: string; className?: string; children: ReactNode }) {
  const { shown, pick } = useContext(LeadContext);
  const on = shown.includes(metric);
  return (
    <tr
      data-on={on}
      onClick={(e: MouseEvent) => !(e.target as Element).closest("a, button, [popover]") && pick(metric)}
      className={cn("group/row cursor-pointer", on ? "bg-[var(--accent-muted)]" : "hover:bg-[var(--surface-2)]", className)}
    >
      {/* The key keeps this fragment, so late cells suspend it and not the row (React #418, see report-body.tsx). */}
      <Fragment key="cells">{children}</Fragment>
    </tr>
  );
}

/** The metric's name as the row's button, for the keyboard and screen readers. */
export function LeadButton({ metric, className, children }: { metric: string; className?: string; children: ReactNode }) {
  const { shown, pick } = useContext(LeadContext);
  return (
    <button type="button" aria-pressed={shown.includes(metric)} onClick={() => pick(metric)} className={cn("rounded text-left focus-visible:shadow-[0_0_0_2px_var(--accent)] focus-visible:outline-none", className)}>
      {children}
    </button>
  );
}

/** What a row says only while the top doesn't already say it. */
export function UnlessLead({ metric, instead = null, children }: { metric: string; instead?: ReactNode; children: ReactNode }) {
  return useContext(LeadContext).shown.includes(metric) ? instead : children;
}

/** Back to what the match put first; only while a row is picked. */
export function LeadReset() {
  const { picked, pick } = useContext(LeadContext);
  const t = useT();
  if (!picked) return null;
  const label = t("raport.mechanika.backToLead");
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => pick(null)}
      className="-my-2 -mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)] focus-visible:shadow-[0_0_0_2px_var(--accent)] focus-visible:outline-none"
    >
      <X className="h-5 w-5" aria-hidden />
    </button>
  );
}
