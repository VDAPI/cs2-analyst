import { PERCENT_FROM } from "@/lib/team/prep";
import type { Record2 } from "@/lib/team/stats";
import { cn } from "@/lib/utils/cn";

const pct = (r: Record2) => (r.played > 0 ? (r.won / r.played) * 100 : 0);

/** "62%" once there are enough rounds for a percentage, "3/5" before that. */
export const shareText = (r: Record2) => (r.played === 0 ? "–" : r.played >= PERCENT_FROM ? `${Math.round(pct(r))}%` : `${r.won}/${r.played}`);

/** Thin bar of a share; the white tick marks what it is compared with. */
export function ShareBar({ value, mark, color, className }: { value: Record2; mark?: Record2; color: string; className?: string }) {
  return (
    <span aria-hidden className={cn("relative block h-1.5 rounded-full bg-[var(--surface-3)]", className)}>
      <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${pct(value)}%`, background: color }} />
      {mark && mark.played > 0 && <span className="absolute -inset-y-1 w-0.5 rounded-full bg-[var(--text-primary)]" style={{ left: `calc(${pct(mark)}% - 1px)` }} />}
    </span>
  );
}

/** The tick's legend. */
export function MarkLegend({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)]">
      <span aria-hidden className="h-3.5 w-0.5 rounded-full bg-[var(--text-primary)]" />
      {children}
    </span>
  );
}
