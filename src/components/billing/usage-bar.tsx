import type { ReactNode } from "react";
import { formatLimit } from "@/lib/limits";
import { cn } from "@/lib/utils/cn";

interface Props {
  label: ReactNode;
  used: number;
  /** Infinity = unlimited: the number alone, no bar. */
  limit: number;
  /** A full bar is good news (team seats) instead of a limit reached. */
  fullIsGood?: boolean;
  /** Small link under the bar. */
  action?: ReactNode;
}

/** One used / limit line with its bar (server component: formatLimit lives next to the DB code). */
export function UsageBar({ label, used, limit, fullIsGood, action }: Props) {
  const full = used >= limit;
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] content-start items-baseline gap-x-3 gap-y-2">
      <span className="truncate text-[13px] text-[var(--text-secondary)]">{label}</span>
      <span className="font-mono text-base font-semibold tabular-nums text-[var(--text-primary)]">
        {used}/{formatLimit(limit)}
      </span>
      {Number.isFinite(limit) && (
        <div aria-hidden className="col-span-2 h-1.5 overflow-hidden rounded-full bg-[var(--surface-4)]">
          <div
            className={cn("h-full rounded-full", !full ? "bg-[var(--accent)]" : fullIsGood ? "bg-[var(--accent-2)]" : "bg-[var(--warning)]")}
            style={{ width: `${full ? 100 : (used / limit) * 100}%` }}
          />
        </div>
      )}
      {action && <div className="col-span-2">{action}</div>}
    </div>
  );
}
