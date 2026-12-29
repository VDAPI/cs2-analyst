/**
 * The one number on an insight card. Which match metric stands behind a cause
 * is decided here and nowhere else; a cause without a rate of its own shows
 * how often it happened. Pure, covered by `npm run test:findings`.
 */
import type { Cause } from "@/lib/findings/causes";
import { UNJUDGED_METRICS } from "@/lib/findings/hidden";
import type { NumberRow } from "@/lib/findings/numbers";
import type { MessageKey, TFunction } from "@/lib/i18n/format";
import type { Locale } from "@/lib/i18n/config";
import { formatNormValue } from "@/lib/norms/view";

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

/** A player who beats more of the others than this is average: the number would point at a problem that isn't there. */
const LOW_SHARE = 30;
/** A share this few tries away from the others' could be one lucky round. */
const MIN_EVENTS = 2;

export interface InsightNumber {
  label: string;
  value: string;
  /** What stands next to it: "inni 20%", "pro 12%" or "w tym kosztownych 9". */
  beside: { label: string; value: string } | null;
}

export const num = (n: number, locale: Locale) => n.toLocaleString(locale === "en" ? "en-US" : "pl-PL", { maximumFractionDigits: 1 });

/** "5.3 ms" as the reader writes it: decimal comma in Polish, the unit never on its own line. */
export const localNumbers = (text: string, locale: Locale) =>
  text.replace(/\d+\.\d+/g, (d) => num(Number(d), locale)).replace(/(\d) (?=[a-zA-Z$])/g, "$1\u00a0");

/** Metric keys the cards of these causes need, so the page can skip the norms when there are none. */
export const metricOfCause = (cause: Cause): string | null => (CAUSE_METRIC as Partial<Record<Cause, string>>)[cause] ?? null;

/**
 * The number says the mistake is worse than usual, so it only shows when it
 * is: behind the measured pros, or without them among the last of the match.
 */
export function insightNumber(
  t: TFunction,
  locale: Locale,
  cause: Cause,
  { rowOf, times, costly }: {
    /** The metric among the players of the match (`numberRow`); null with too few tries to compare. */
    rowOf: (metric: string) => NumberRow | null;
    /** Mistakes of this cause in the whole match, and the costly ones. */
    times: number;
    costly: number;
  }
): InsightNumber | null {
  const key = metricOfCause(cause);
  const row = key && rowOf(key);
  if (!row) {
    // Every one of them was costly: the card already says how many.
    if (times === costly) return null;
    return {
      label: t("raport.gora.metric.inMatch"),
      value: String(times),
      beside: { label: t("raport.gora.metric.ofCostly"), value: String(costly) },
    };
  }
  if (row.axis.me == null || row.metric.value == null || UNJUDGED_METRICS.has(row.metric.key)) return null;
  const { me, pro, median } = row.axis;
  const than = pro ?? median;
  // Better is to the right on the axis.
  if (me >= than.pos || (!pro && row.standing.beats > LOW_SHARE)) return null;
  if (row.metric.unit === "%" && (Math.abs(row.metric.value - than.value) * row.metric.samples) / 100 < MIN_EVENTS) return null;
  const show = (v: number) => localNumbers(formatNormValue(v, row.metric.unit), locale);
  const [value, other] = [show(row.metric.value), show(than.value)];
  // Apart only behind the decimal point: nothing to see.
  if (value === other) return null;
  return {
    label: t(`raport.gora.metric.${row.metric.key}` as MessageKey),
    value,
    beside: { label: t(pro ? "raport.gora.metric.pro" : "raport.gora.metric.others"), value: other },
  };
}
