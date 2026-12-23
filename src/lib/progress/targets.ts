/**
 * The long-term goal of a metric, one rule for every screen (weekly plan,
 * goal suggestions, the coach): the player's own goal when they set one, else
 * the metric's default, never stricter than what a pro does in a normal match:
 * the same pro median the screens show (`proMedians`), or the reference value
 * until there are enough pro demos. Pure, covered by `npm run test:progress`.
 */
import { REFERENCE_NORMS } from "@/lib/norms/reference";
import { proNorm, type NormTable } from "@/lib/norms/norms";
import { PROGRESS_METRICS, type ProgressMetricDef } from "./metrics";

type GoalDef = Pick<ProgressMetricDef, "direction" | "decimals" | "goal"> & { key?: string };

/** Pro median per metric. */
export type ProMedians = Readonly<Record<string, number | undefined>>;

export function proMedians(norms: NormTable): ProMedians {
  return Object.fromEntries(PROGRESS_METRICS.map((d) => [d.key, proNorm(norms, d.key)?.p50]));
}

export function longTermGoal(def: GoalDef, own?: number | null, pros?: ProMedians): number | null {
  if (own != null) return own;
  if (def.goal == null) return null;
  const pro = def.key ? pros?.[def.key] ?? REFERENCE_NORMS[def.key]?.p50 : undefined;
  if (pro == null) return def.goal;
  return def.direction === "higher" ? Math.min(def.goal, pro) : Math.max(def.goal, pro);
}
