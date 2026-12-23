/**
 * The report's "Liczby" panel: which of the match's rates sit nearest to the
 * pro median and which farthest from it. A distance, not a verdict: "better /
 * worse than pros" waits until enough pro matches are measured (`canJudge`).
 *
 * Pure (no DB), covered by `npm run test:findings`.
 */
import { METRIC_DIRECTION, type ProNorm } from "@/lib/norms/norms";
import { UNJUDGED_METRICS } from "./hidden";
import type { ReportMetric } from "./report";

/** Under this many tries a rate says more about luck than about the player. */
export const MIN_NUMBER_SAMPLES = 8;
export const NUMBERS_SHOWN = 3;
/** Closer than this to the pro median (in pro spreads) is the pro level, on either side. */
const LEVEL = 0.25;

export interface NumberRow {
  metric: ReportMetric;
  pro: ProNorm;
  /** Distance from the pro median in pro spreads; above 0 = the better side. */
  score: number;
}

export function numbersVsPro(
  metrics: ReportMetric[],
  normOf: (metric: string) => ProNorm | null,
  shown = NUMBERS_SHOWN
): { near: NumberRow[]; far: NumberRow[] } {
  const rows = metrics
    .flatMap((metric): NumberRow[] => {
      const pro = normOf(metric.key);
      // Plain counts depend on how long the match was, so they aren't compared here.
      if (!pro || metric.value == null || metric.unit === "" || UNJUDGED_METRICS.has(metric.key) || metric.samples < MIN_NUMBER_SAMPLES) return [];
      const spread = pro.p75 - pro.p25 || Math.max(Math.abs(pro.p50) / 10, 1);
      const score = ((metric.value - pro.p50) / spread) * (METRIC_DIRECTION[metric.key] === "lower" ? -1 : 1);
      return [{ metric, pro, score }];
    })
    .sort((a, b) => b.score - a.score);
  return {
    near: rows.filter((r) => r.score >= -LEVEL).slice(0, shown),
    far: rows.filter((r) => r.score < -LEVEL).reverse().slice(0, shown),
  };
}
