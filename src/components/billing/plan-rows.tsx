"use client";

import { useState, type ReactNode } from "react";
import type { Plan } from "@prisma/client";
import { Badge } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { formatMoney, isPaidPlan, type BillingInterval } from "@/lib/billing/prices";
import { ChoosePlan, type Buyer } from "./choose-plan";
import { IntervalSwitch } from "./interval-switch";

export interface PlanRow {
  plan: Plan;
  name: string;
  /** What the plan gives, in one short line. */
  summary: ReactNode;
  price: Record<BillingInterval, number>;
  yearlySave: number;
}

/** Changing the plan on /billing: one compact row per plan. */
export function PlanRows({ title, rows, currentPlan, buyer, initialInterval }: {
  title: string;
  rows: PlanRow[];
  currentPlan: Plan;
  buyer: Buyer;
  initialInterval: BillingInterval;
}) {
  const t = useT();
  const [interval, setBillingInterval] = useState<BillingInterval>(initialInterval);
  return (
    <section aria-labelledby="plans-title" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="plans-title" className="font-display text-lg font-semibold text-[var(--text-primary)]">{title}</h2>
        <IntervalSwitch value={interval} onChange={setBillingInterval} yearlySave={Math.max(...rows.map((r) => r.yearlySave))} />
      </div>
      <ul className="divide-y divide-[var(--border)] overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface-1)]">
        {rows.map((row) => (
          <li
            key={row.plan}
            data-plan={row.plan}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-3 md:min-h-16 md:grid-cols-[140px_minmax(0,1fr)_120px_170px] md:px-5"
          >
            <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">{row.name}</h3>
            <p className="text-[13px] text-[var(--text-secondary)] max-md:col-span-2 max-md:row-start-2">{row.summary}</p>
            <p className="whitespace-nowrap text-right">
              <span className="font-mono text-lg font-bold tabular-nums text-[var(--text-primary)]">{formatMoney(row.price[interval])}</span>
              {isPaidPlan(row.plan) && (
                <span className="ml-1 text-xs text-[var(--text-tertiary)]">
                  {t(interval === "month" ? "billing.perMonth" : "billing.perYear")}
                </span>
              )}
            </p>
            {row.plan === currentPlan ? (
              <Badge variant="lime" className="justify-self-start md:justify-self-center">{t("billing.current")}</Badge>
            ) : isPaidPlan(row.plan) ? (
              <ChoosePlan plan={row.plan} interval={interval} buyer={buyer} className="w-full max-md:col-span-2" />
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
