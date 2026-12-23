import { Badge, InfoPopover, type BadgeProps } from "@/components/ui";
import { MonoDigits } from "@/components/admin/mono-digits";
import type { AdminBilling } from "@/lib/admin/data";
import { formatMoney, PAID_PLANS, type PaidPlan } from "@/lib/billing/prices";
import type { Locale } from "@/lib/i18n/config";
import { getT } from "@/lib/i18n/server";
import type { MessageKey } from "@/lib/i18n/translate";

const MODE: Record<AdminBilling["mode"], { label: MessageKey; variant: BadgeProps["variant"] }> = {
  off: { label: "admin.subs.modeOff", variant: "neutral" },
  test: { label: "admin.subs.modeTest", variant: "neutral" },
  live: { label: "admin.subs.modeLive", variant: "success" },
};

const PLAN: Record<PaidPlan, { label: MessageKey; color: string }> = {
  TEAM: { label: "admin.subs.team", color: "var(--accent-2)" },
  PRO: { label: "admin.subs.pro", color: "var(--accent)" },
};
const PLANS = [...PAID_PLANS].reverse(); // Team first: the plan the product is sold on

const LABEL = "text-[var(--text-secondary)]";
const VALUE = "font-mono font-semibold tabular-nums text-[var(--text-primary)]";

export function moneyLabel(cents: number, locale: Locale, currency?: string): string {
  const s = formatMoney(cents, currency);
  return locale === "pl" ? s.replace(".", ",") : s;
}

export async function ModeBadge({ mode }: { mode: AdminBilling["mode"] }) {
  const { t } = await getT();
  return <Badge variant={MODE[mode].variant}>{t(MODE[mode].label)}</Badge>;
}

function Row({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex min-h-9 items-center justify-between gap-2 border-t border-[var(--divider)] text-sm max-sm:min-h-10">
      <dt className={LABEL}>{label}</dt>
      <dd className={VALUE}>{children}</dd>
    </div>
  );
}

/** Who pays, what it brings in a month, and what ends soon. */
export async function OverviewSubscriptions({ billing }: { billing: AdminBilling }) {
  const { t, locale } = await getT();
  const money = (cents: number, currency?: string) => moneyLabel(cents, locale, currency);
  const manual = PLANS.filter((p) => billing.manual[p] > 0);
  const plans = PLANS.filter((p) => billing.byPlan[p] > 0);

  return (
    <div className="px-3 pb-1 pt-3 sm:px-5">
      <div className="flex h-2.5 gap-0.5" aria-hidden>
        {plans.length === 0 ? (
          <span className="flex-1 rounded-[3px] bg-[var(--surface-3)]" />
        ) : (
          plans.map((p) => (
            <span key={p} className="rounded-[3px]" style={{ flexGrow: billing.byPlan[p], background: PLAN[p].color }} />
          ))
        )}
      </div>

      <dl>
        <div className="flex min-h-10 items-center justify-between gap-4 text-sm">
          {PLANS.map((p) => (
            <div key={p} className="flex items-center gap-2">
              <dt className={LABEL}>
                <span className="mr-2 inline-block h-2 w-2 rounded-[2px]" style={{ background: PLAN[p].color }} aria-hidden />
                {t(PLAN[p].label)}
              </dt>
              <dd className={VALUE}>{billing.byPlan[p]}</dd>
            </div>
          ))}
        </div>
        <Row
          label={
            <span className="inline-flex items-center gap-1">
              {t("admin.subs.monthly")}
              {billing.lines.length > 0 && (
                <InfoPopover label={t("admin.subs.monthlyInfo")}>
                  {billing.lines.map((l) => (
                    <span key={l.plan + l.interval} className="flex justify-between gap-4">
                      <span>
                        {t(l.interval === "year" ? "admin.subs.lineYear" : "admin.subs.lineMonth", { plan: t(PLAN[l.plan].label) })}
                      </span>
                      <span className="font-mono tabular-nums">
                        {l.count} × {money(l.cents)}
                        {l.interval === "year" && " / 12"}
                      </span>
                    </span>
                  ))}
                  <span className="mt-1.5 block text-[var(--text-secondary)]">{t("admin.subs.monthlyNote")}</span>
                </InfoPopover>
              )}
            </span>
          }
        >
          {money(billing.monthlyCents)}
        </Row>
        <Row label={t("admin.subs.paid")}>
          {billing.paid.length === 0 ? money(0) : billing.paid.map((m) => money(m.cents, m.currency)).join(" + ")}
        </Row>
        <Row label={<MonoDigits>{t("admin.subs.new")}</MonoDigits>}>{billing.new30d}</Row>
        <Row label={<MonoDigits>{t("admin.subs.ending")}</MonoDigits>}>{billing.ending30d}</Row>
        {manual.length > 0 && (
          <Row label={t("admin.subs.manual")}>
            {manual.map((p, i) => (
              <span key={p}>
                <span className="font-sans font-normal text-[var(--text-secondary)]">
                  {i > 0 && " · "}
                  {t(PLAN[p].label)}
                </span>{" "}
                {billing.manual[p]}
              </span>
            ))}
          </Row>
        )}
      </dl>
    </div>
  );
}
