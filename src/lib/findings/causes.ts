/**
 * Causes: the plain names a player reads. Several finding types are one habit
 * to the player ("entry without support" and "death without a trade" are both
 * dying alone), so the report counts causes, not types. Every finding type
 * belongs to exactly one cause (type-checked); names and the one short piece
 * of advice live in the dictionaries under `raport.przyczyny.<cause>`.
 */
import type { MessageKey } from "@/lib/i18n/format";
import { FINDING_TYPES, isFindingType, type FindingType } from "./catalog";

export const CAUSES = [
  "alone",
  "reload",
  "movingShot",
  "dryPeek",
  "crosshair",
  "spray",
  "postplant",
  "clutch",
  "missedTrade",
  "unusedUtility",
  "teamNade",
  "noise",
  "jump",
  "flash",
  "smoke",
  "nade",
  "rotation",
  "position",
  "economy",
] as const;
export type Cause = (typeof CAUSES)[number];

const CAUSE_OF: Record<FindingType, Cause> = {
  moving_shot: "movingShot",
  late_strafe: "movingShot",
  first_bullet: "movingShot",
  air_shot: "movingShot",
  spray: "spray",
  crosshair: "crosshair",
  preaim: "crosshair",
  reaction: "crosshair",
  overflick: "crosshair",
  ttd: "crosshair",
  headshots: "crosshair",
  dry_peek: "dryPeek",
  reload: "reload",
  noise: "noise",
  jump: "jump",
  smoke_early: "smoke",
  smoke_void: "smoke",
  lineup_miss: "smoke",
  flash_blind: "flash",
  flash_no_peek: "flash",
  team_flash: "teamNade",
  nade_team_damage: "teamNade",
  he_no_effect: "nade",
  molotov_no_effect: "nade",
  death_with_utility: "unusedUtility",
  untraded_death: "alone",
  entry_death: "alone",
  lurk_death: "alone",
  retake_solo: "alone",
  isolated_aggression: "alone",
  missed_trade: "missedTrade",
  early_rotation: "rotation",
  postplant_death: "postplant",
  bad_force: "economy",
  no_drop: "economy",
  death_with_money: "economy",
  predictable_position: "position",
  clutch_decision: "clutch",
};

/** The cause a finding type belongs to; null for a type this version doesn't know. */
export const causeOf = (type: string): Cause | null => (isFindingType(type) ? CAUSE_OF[type] : null);

/** How much a cause weighs when causes are ranked: its heaviest type. */
export const causeWeight = (cause: Cause): number =>
  Math.max(...(Object.keys(CAUSE_OF) as FindingType[]).filter((t) => CAUSE_OF[t] === cause).map((t) => FINDING_TYPES[t].weight));

export const causeName = (cause: Cause): MessageKey => `raport.przyczyny.${cause}.name`;
export const causeAdvice = (cause: Cause): MessageKey => `raport.przyczyny.${cause}.advice`;
