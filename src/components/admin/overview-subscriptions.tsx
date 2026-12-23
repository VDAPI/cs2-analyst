import { Info } from "lucide-react";
import { Badge, Card, type BadgeProps } from "@/components/ui";
import { MonoDigits } from "@/components/admin/mono-digits";
import type { AdminBilling } from "@/lib/admin/data";
import { formatMoney, PAID_PLANS, type PaidPlan } from "@/lib/billing/prices";
import { getT } from "@/lib/i18n/server";
import type { MessageKey } from "@/lib/i18n/translate";

const MODE: Record<AdminBilling["mode"], { label: MessageKey; variant: BadgeProps["variant"] }> = {
  off: { label: "admin.subs.modeOff", variant: "neutral" },
  test: { label: "admin.subs.modeTest", variant: "default" },
  live: { label: "admin.subs.modeLive", variant: "success" },
};

const PLAN: Record<PaidPlan, { label: MessageKey; color: string }> = {
  TEAM: { label: "admin.subs.team", color: "var(--accent-2)" },
  PRO: { label: "admin.subs.pro", color: "var(--accent)" },
};
const PLANS = [...PAID_PLANS].reverse(); // Team first: the plan the product is sold on

const ROW = "flex min-h-[42px] flex-1 items-center justify-between gap-2 border-t border-[var(--divider)] text-sm";
const LABEL = "text-[var(--text-secondary)]";
const VALUE = "font-mono font-semibold tabular-nums text-[var(--text-primary)]";

/** Who pays, what it brings in a month, and what ends soon. */
export async function OverviewSubscriptions({ billing }: { billing: AdminBilling }) {
  const { t, locale } = await getT();
  const money = (cents: number, currency?: string) => {
    const s = formatMoney(cents, currency);
    return locale === "pl" ? s.replace(".", ",") : s;
  };
  const subscribed = billing.byPlan.TEAM + billing.byPlan.PRO;
  const manual = PLANS.filter((p) => billing.manual[p] > 0);

  return (
    <Card className="flex flex-col">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">{t("admin.subs.title")}</h2>
        <Badge variant={MODE[billing.mode].variant}>{t(MODE[billing.mode].label)}</Badge>
      </div>

      <div className="mb-2 flex h-3.5 gap-0.5" aria-hidden>
        {subscribed === 0 ? (
          <span className="flex-1 rounded bg-[var(--surface-3)]" />
        ) : (
          PLANS.filter((p) => billing.byPlan[p] > 0).map((p) => (
            <span key={p} className="rounded" style={{ flexGrow: billing.byPlan[p], background: PLAN[p].color }} />
          ))
        )}
      </div>

      <dl className="flex flex-1 flex-col">
        <div className="flex justify-between gap-4 md:flex-[2] md:flex-col md:gap-0">
          {PLANS.map((p, i) => (
            <div
              key={p}
              className={`flex min-h-[34px] items-center gap-2 text-sm md:min-h-[42px] md:flex-1 md:justify-between ${i ? "md:border-t md:border-[var(--divider)]" : ""}`}
            >
              <dt className={LABEL}>
                <span className="mr-2 inline-block h-2 w-2 rounded-[2px]" style={{ background: PLAN[p].color }} aria-hidden />
                {t(PLAN[p].label)}
              </dt>
              <dd className={VALUE}>{billing.byPlan[p]}</dd>
            </div>
          ))}
        </div>

        {billing.lines.length === 0 ? (
          <div className={ROW}>
            <dt className={LABEL}>{t("admin.subs.monthly")}</dt>
            <dd className={VALUE}>{money(0)}</dd>
          </div>
        ) : (
          // The whole row opens it, so the (i) works by touch and keyboard.
          <details className="flex-1 border-t border-[var(--divider)] text-sm">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded focus-visible:outline-none focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] md:min-h-[42px] [&::-webkit-details-marker]:hidden">
              <span className={`inline-flex items-center gap-1.5 ${LABEL}`}>
                {t("admin.subs.monthly")}
                <Info className="h-4 w-4 text-[var(--text-tertiary)]" aria-hidden />
              </span>
              <span className={VALUE}>{money(billing.monthlyCents)}</span>
            </summary>
            <div className="space-y-1 pb-3 text-xs text-[var(--text-tertiary)]">
              {billing.lines.map((l) => (
                <p key={l.plan + l.interval} className="flex justify-between gap-2">
                  <span>
                    {t(l.interval === "year" ? "admin.subs.lineYear" : "admin.subs.lineMonth", {
                      plan: t(PLAN[l.plan].label),
                    })}
                  </span>
                  <span className="font-mono tabular-nums">
                    {l.count} × {money(l.cents)}
                    {l.interval === "year" && " / 12"}
                  </span>
                </p>
              ))}
              <p>{t("admin.subs.monthlyNote")}</p>
            </div>
          </details>
        )}

        <div className={ROW}>
          <dt className={LABEL}>{t("admin.subs.paid")}</dt>
          <dd className={VALUE}>
            {billing.paid.length === 0 ? money(0) : billing.paid.map((m) => money(m.cents, m.currency)).join(" + ")}
          </dd>
        </div>
        <div className={ROW}>
          <dt className={LABEL}><MonoDigits>{t("admin.subs.ending")}</MonoDigits></dt>
          <dd className={VALUE}>{billing.ending30d}</dd>
        </div>
        {manual.length > 0 && (
          <div className={ROW}>
            <dt className={LABEL}>{t("admin.subs.manual")}</dt>
            <dd className={LABEL}>
              {manual.map((p, i) => (
                <span key={p}>
                  {i > 0 && " · "}
                  {t(PLAN[p].label)} <span className={VALUE}>{billing.manual[p]}</span>
                </span>
              ))}
            </dd>
          </div>
        )}
      </dl>
    </Card>
  );
}
