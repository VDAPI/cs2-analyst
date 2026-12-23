import { Check } from "lucide-react";
import type { Plan } from "@prisma/client";
import { getT } from "@/lib/i18n/server";
import type { MessageKey } from "@/lib/i18n/translate";
import { PLAN_NAME, planOffers, type PlanOffer } from "@/lib/billing/plans";
import { cn } from "@/lib/utils/cn";

const ROWS: [MessageKey, (o: PlanOffer) => number | null][] = [
  ["billing.limitAnalyses", (o) => o.monthlyDemos],
  ["billing.limitKept", (o) => o.keptDemos],
  ["billing.limitBatch", (o) => o.batchSize],
  ["billing.limitFiles", (o) => o.uploadFiles],
  ["billing.limitSeats", (o) => o.seats],
  ["billing.limitMatches", (o) => o.team.matches],
  ["billing.limitRivals", (o) => o.team.rivals],
  ["billing.limitBoards", (o) => o.team.boards],
];

/** Every limit of the three plans side by side; `current` marks the viewer's own column. */
export async function LimitsTable({ current }: { current?: Plan }) {
  const { t } = await getT();
  const offers = Object.values(planOffers());
  const cell = (plan: Plan) =>
    cn("w-[17%] px-2 py-2 text-right font-mono tabular-nums sm:px-3", plan === current && "bg-[var(--accent-muted)]");

  return (
    <div className="min-w-0 space-y-3">
      <table className="w-full text-[13px] sm:text-sm">
        <thead>
          <tr className="font-display text-[var(--text-primary)]">
            <td />
            {offers.map((o) => (
              <th key={o.plan} scope="col" className={cn(cell(o.plan), "rounded-t-md font-display font-semibold")}>
                {t(PLAN_NAME[o.plan])}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ROWS.map(([label, value]) => (
            <tr key={label} className="border-t border-[var(--border)]">
              <th scope="row" className="py-2 pr-2 text-left font-normal text-[var(--text-secondary)]">
                {t(label)}
              </th>
              {offers.map((o) => (
                <td key={o.plan} className={cn(cell(o.plan), "text-[var(--text-primary)]")}>
                  {value(o) ?? <span className="font-sans">{t("billing.unlimited")}</span>}
                </td>
              ))}
            </tr>
          ))}
          <tr className="border-t border-[var(--border)]">
            <th scope="row" className="py-2 pr-2 text-left font-normal text-[var(--text-secondary)]">
              {t("billing.limitReport")}
            </th>
            {offers.map((o) => (
              <td key={o.plan} className={cell(o.plan)}>
                <Check className="ml-auto h-4 w-4 text-[var(--accent-2)]" aria-label={t("billing.included")} />
              </td>
            ))}
          </tr>
        </tbody>
      </table>
      <p className="text-[13px] text-[var(--text-tertiary)]">{t("billing.limitsNote")}</p>
    </div>
  );
}
