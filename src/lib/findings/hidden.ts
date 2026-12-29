/**
 * Finding types and metrics that are measured but not shown.
 *
 * A type is hidden here while its metric stays when only the single moments
 * can't be trusted (crosshair, missed_trade: walls and callouts aren't in a
 * demo, and a blind review of 90 findings confirmed none of them).
 *
 * An audit judged 724 findings from six real demos one by one: 60% were false
 * alarms, and these types were wrong far more often than right (or can't be
 * measured from a demo at all, like reaction time: the game refreshes its
 * spotting only about twice a second). The detectors stay, so a type can come
 * back once a new rule proves itself with
 * `docs/zespol/dzialy/analiza/narzedzia/ocena.ts`: remove it here and bump
 * FINDINGS_VERSION.
 *
 * `detectFindings` and `playerMetrics` drop them, so nothing downstream
 * (report, replay, goals, challenges, norms, coach) sees them. Pure.
 */
import type { FindingType } from "./catalog";

export const HIDDEN_FINDING_TYPES: ReadonlySet<FindingType> = new Set<FindingType>([
  "noise",
  "jump",
  "air_shot",
  "reaction",
  "crosshair",
  "overflick",
  "missed_trade",
  "smoke_early",
  "smoke_void",
  "flash_no_peek",
  "he_no_effect",
  "molotov_no_effect",
  "lineup_miss",
  "early_rotation",
  "retake_solo",
  "predictable_position",
  "bad_force",
  "death_with_money",
]);

/** Keys of `playerMetrics` built on the same unreliable detections. */
export const HIDDEN_METRICS: ReadonlySet<string> = new Set([
  "noise",
  "jump",
  "reaction",
  "overflick",
  "smoke_wasted",
  "same_spot",
  "bad_force",
]);

/** Facts worth showing as a number, but not worth a "good" or "bad" (status "none"). */
export const UNJUDGED_METRICS: ReadonlySet<string> = new Set(["he_damage", "molotov_damage", "flash_follow", "team_flash", "ttd"]);

export const isHiddenType = (type: string): boolean => (HIDDEN_FINDING_TYPES as ReadonlySet<string>).has(type);
export const isHiddenMetric = (key: string): boolean => HIDDEN_METRICS.has(key);
