import type { TFunction } from "@/lib/i18n/translate";
import { parseRankBucket, PREMIER_BUCKET, SKILL_GROUPS, type Situation } from "@/lib/norms/norms";
import { metricLabel } from "./labels";

/** A metric's label without the "(na 24 rundy)" note, which "Ty vs pro" keeps under (i). */
export const shortMetricLabel = (t: TFunction, metric: string, situation: Situation = "all"): string =>
  metricLabel(t, metric, situation).replace(/ \([^)]*\)/, "");

/** A rank that fits on a button, the same everywhere on the screen: "FACEIT 7", "Premier 10–15k". */
export function shortRank(t: TFunction, bucket: string): string {
  const r = parseRankBucket(bucket);
  if (!r) return t("vsPro.rankAll");
  if (r.type === "faceit") return t("vsPro.rankFaceit", { value: r.value });
  if (r.type === "competitive") return SKILL_GROUPS[r.value - 1] ?? t("vsPro.rankAll");
  const from = r.value / 1000;
  return r.value >= 30000 ? t("vsPro.rankPremierTop", { from }) : t("vsPro.rankPremier", { from, to: (r.value + PREMIER_BUCKET) / 1000 });
}
