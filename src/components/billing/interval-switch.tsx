"use client";

import { useT } from "@/lib/i18n/client";
import { BILLING_INTERVALS, type BillingInterval } from "@/lib/billing/prices";
import { cn } from "@/lib/utils/cn";

interface Props {
  value: BillingInterval;
  onChange: (value: BillingInterval) => void;
  /** Percent saved by paying yearly. */
  yearlySave: number;
}

/** Monthly / yearly; full width on phones. */
export function IntervalSwitch({ value, onChange, yearlySave }: Props) {
  const t = useT();
  return (
    <div
      role="radiogroup"
      aria-label={t("billing.interval")}
      className="inline-flex shrink-0 rounded-lg border border-[var(--border)] bg-[var(--surface-1)] p-1 max-sm:w-full"
    >
      {BILLING_INTERVALS.map((iv) => (
        <button
          key={iv}
          type="button"
          role="radio"
          aria-checked={value === iv}
          onClick={() => onChange(iv)}
          className={cn(
            "inline-flex min-h-8 items-center justify-center gap-1.5 rounded-md px-3 text-[13px] font-semibold transition-colors max-md:min-h-11 max-sm:flex-1",
            value === iv
              ? "bg-[var(--accent)] text-[var(--on-accent)]"
              : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          )}
        >
          {t(iv === "month" ? "billing.monthly" : "billing.yearly")}
          {iv === "year" && (
            <span className={cn("font-mono text-xs", value !== iv && "text-[var(--accent-2)]")}>
              {t("billing.yearlySave", { percent: yearlySave })}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}
