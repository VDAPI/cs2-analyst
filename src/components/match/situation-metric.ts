/**
 * The one number on an insight card. Which match metric stands behind a cause
 * is decided here and nowhere else; a cause without a rate of its own shows
 * how often it happened. Pure, covered by `npm run test:findings`.
 */
import type { Cause } from "@/lib/findings/causes";
import { MIN_METRIC_SAMPLES, type ReportMetric } from "@/lib/findings/report";
import type { MessageKey, TFunction } from "@/lib/i18n/format";
import type { Locale } from "@/lib/i18n/config";
import { formatNormValue } from "@/lib/norms/view";
import type { ProNorm } from "@/lib/norms/norms";

const CAUSE_METRIC = {
  alone: "traded_deaths",
  movingShot: "moving_first",
  dryPeek: "dry_peek",
  crosshair: "crosshair",
  spray: "spray",
  missedTrade: "trades",
  unusedUtility: "unused_utility",
  teamNade: "team_flash",
  flash: "flash_follow",
  smoke: "smoke_wasted",
} as const satisfies Partial<Record<Cause, string>>;

/** Up to this many samples "5/14" says more than "36%". */
const MAX_FRACTION = 30;

export interface InsightNumber {
  label: string;
  value: string;
  /** What stands next to it: "pro 2/14" or "w tym kosztownych 9". */
  beside: { label: string; value: string } | null;
}

export const num = (n: number, locale: Locale) => n.toLocaleString(locale === "en" ? "en-US" : "pl-PL", { maximumFractionDigits: 1 });

/** "5.3 ms" as the reader writes it: decimal comma in Polish, the unit never on its own line. */
export const localNumbers = (text: string, locale: Locale) =>
  text.replace(/\d+\.\d+/g, (d) => num(Number(d), locale)).replace(/(\d) (?=[a-zA-Z$])/g, "$1\u00a0");

/** Metric keys the cards of these causes need, so the page can skip the norms when there are none. */
export const metricOfCause = (cause: Cause): string | null => (CAUSE_METRIC as Partial<Record<Cause, string>>)[cause] ?? null;

export function insightNumber(
  t: TFunction,
  locale: Locale,
  cause: Cause,
  { metrics, times, costly, proOf }: {
    metrics: ReportMetric[];
    /** Mistakes of this cause in the whole match, and the costly ones. */
    times: number;
    costly: number;
    proOf: (metric: string) => ProNorm | null;
  }
): InsightNumber | null {
  const key = metricOfCause(cause);
  const m = key ? metrics.find((x) => x.key === key) : undefined;
  if (!key || !m || m.value == null || m.samples === 0) {
    // Every one of them was costly: the card already says how many.
    if (times === costly) return null;
    return {
      label: t("raport.gora.metric.inMatch"),
      value: String(times),
      beside: { label: t("raport.gora.metric.ofCostly"), value: String(costly) },
    };
  }
  const fraction = m.unit === "%" && m.samples <= MAX_FRACTION;
  const show = (v: number) => (fraction ? `${Math.round((v * m.samples) / 100)}/${m.samples}` : localNumbers(formatNormValue(v, m.unit), locale));
  // Estimates don't agree with what our own code measures, so only norms measured on pro demos are shown.
  const norm = m.samples >= MIN_METRIC_SAMPLES ? proOf(key) : null;
  const pro = norm?.source === "pro" ? norm : null;
  return {
    label: t(`raport.gora.metric.${key}` as MessageKey),
    value: show(m.value),
    beside: pro
      ? { label: t("raport.gora.metric.pro"), value: show(pro.p50) }
      : null,
  };
}
