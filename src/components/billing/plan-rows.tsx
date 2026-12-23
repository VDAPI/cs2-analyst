"use client";

import { useState, type ReactNode } from "react";
import type { Plan } from "@prisma/client";
import { ChevronRight } from "lucide-react";
import { Panel } from "@/components/studio";
import { Badge } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { formatMoney, isPaidPlan, type BillingInterval } from "@/lib/billing/prices";
import { ChoosePlan, switchesPeriod, type Buyer } from "./choose-plan";
import { IntervalSwitch } from "./interval-switch";

export interface PlanRow {
  plan: Plan;
  name: string;
  /** What the plan gives, in one short line. */
  summary: ReactNode;
  price: Record<BillingInterval, number>;
  yearlySave: number;
}

/** The "Change plan" panel of /billing: one compact row per plan. */
export function PlanRows({ rows, currentPlan, buyer, initialInterval, limits }: {
  rows: PlanRow[];
  currentPlan: Plan;
  buyer: Buyer;
  initialInterval: BillingInterval;
  /** The full comparison, folded under the rows. */
  limits: ReactNode;
}) {
  const t = useT();
  // Above the panel, so shutting it keeps the chosen period.
  const [interval, setBillingInterval] = useState<BillingInterval>(initialInterval);
  const paid = rows.filter((r) => isPaidPlan(r.plan));
  return (
    <Panel
      id="billing.zmiana"
      title={t("billing.plansTitle")}
      summary={paid.map((r) => (
        <span key={r.plan} className="whitespace-nowrap">
          <span className="font-sans font-normal text-[var(--text-secondary)]">{r.name}</span> {formatMoney(r.price[interval])}
        </span>
      ))}
      actions={
        <div className="ml-auto max-sm:w-full max-sm:pb-3 sm:py-1.5">
          <IntervalSwitch value={interval} onChange={setBillingInterval} yearlySave={Math.max(...rows.map((r) => r.yearlySave))} />
        </div>
      }
    >
      <ul className="divide-y divide-[var(--border)]">
        {rows.map((row) => (
          <li
            key={row.plan}
            data-plan={row.plan}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-3 py-3 sm:px-5 md:min-h-16 md:grid-cols-[190px_minmax(0,1fr)_100px_196px]"
          >
            <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
              <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">{row.name}</h3>
              {row.plan === currentPlan && <Badge variant="lime">{t("billing.current")}</Badge>}
            </div>
            <p className="text-[13px] text-[var(--text-secondary)] max-md:col-span-2 max-md:row-start-2">{row.summary}</p>
            <p className="whitespace-nowrap text-right">
              <span className="font-mono text-lg font-bold tabular-nums text-[var(--text-primary)]">{formatMoney(row.price[interval])}</span>
              {isPaidPlan(row.plan) && (
                <span className="ml-1 text-xs text-[var(--text-tertiary)]">
                  {t(interval === "month" ? "billing.perMonth" : "billing.perYear")}
                </span>
              )}
            </p>
            {isPaidPlan(row.plan) && (row.plan !== currentPlan || switchesPeriod(buyer, row.plan, interval)) && (
              <ChoosePlan plan={row.plan} interval={interval} buyer={buyer} className="w-full whitespace-nowrap max-md:col-span-2" />
            )}
          </li>
        ))}
      </ul>
      <details className="group border-t border-[var(--border)]">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-sm text-[var(--accent-hover)] hover:underline sm:px-5 [&::-webkit-details-marker]:hidden">
          <ChevronRight aria-hidden className="h-4 w-4 transition-transform group-open:rotate-90" />
          {t("billing.limitsTitle")}
        </summary>
        <div className="px-3 pb-3 sm:px-5">{limits}</div>
      </details>
    </Panel>
  );
}
