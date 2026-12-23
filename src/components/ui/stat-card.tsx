import { cn } from "@/lib/utils/cn";
import { Card } from "./card";

interface StatCardProps {
  label: string;
  value: string | number;
  trend?: number; // positive = good, negative = bad
  /** Colour with a meaning (side, grenade, good/bad): a small square by the label. */
  accentColor?: string;
  /** Marks the single best stat on a screen: the number is lime. */
  highlight?: boolean;
  /** Comparison or context beside the number. */
  hint?: string;
  className?: string;
}

/** Longer values ("461 / 330 / 12", a rank name) are set smaller so they stay on one line. */
const LONG_VALUE = 8;

export function StatCard({ label, value, trend, accentColor, highlight, hint, className }: StatCardProps) {
  return (
    <Card className={cn("px-3 py-2.5", className)}>
      <p className="flex items-start gap-1.5 text-xs font-medium text-[var(--text-tertiary)]">
        {accentColor && (
          <span aria-hidden className="mt-1 h-2 w-2 shrink-0 rounded-[2px]" style={{ backgroundColor: accentColor }} />
        )}
        <span className="min-w-0 break-words">{label}</span>
      </p>
      <div className="mt-1 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
        <p
          className={cn(
            "stat-number min-w-0 break-words",
            String(value).length > LONG_VALUE ? "text-lg" : "max-md:text-2xl",
            highlight ? "text-[var(--accent-2)]" : "text-[var(--text-primary)]"
          )}
        >
          {value}
        </p>
        {trend !== undefined && (
          <p
            className={cn(
              "font-mono text-[13px] font-semibold tabular-nums",
              trend >= 0 ? "text-[var(--good)]" : "text-[var(--mistake)]"
            )}
          >
            <span aria-hidden>{trend >= 0 ? "▲" : "▼"}</span>{" "}
            <span className="sr-only">{trend >= 0 ? "w górę" : "w dół"}</span>
            {Math.abs(trend).toFixed(1)}%
          </p>
        )}
        {hint && <p className="text-xs text-[var(--text-tertiary)]">{hint}</p>}
      </div>
    </Card>
  );
}
