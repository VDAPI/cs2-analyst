import type { GrenadeKind, ThrowTechnique } from "@/lib/analysis/utility";
import type { ThrowVerdict } from "@/lib/analysis/utility-verdict";
import type { MessageKey } from "@/lib/i18n/translate";

/** Pixels of the 1024 × 1024 radar picture. */
export type Px = [number, number];

export interface ItemThrow {
  matchId: string;
  round: number;
  tick: number;
  clock: number | null;
  steamId: string;
  name: string;
  verdict: ThrowVerdict;
  start: Px;
}

/** One row of the list and one circle on the map (plain data from the server). */
export interface LineupItem {
  key: string;
  type: GrenadeKind;
  /** "#2": tells it from the others of its name, the same on every tab; null = the only one. */
  number: number | null;
  side: "CT" | "T" | "both";
  to: string | null;
  from: string | null;
  start: Px;
  land: Px;
  /** Null for throws made in several different ways. */
  way: { technique: ThrowTechnique; pitch: number; yaw: number } | null;
  techniques: Array<{ technique: ThrowTechnique; n: number }>;
  /** setpos/setang; null when one spot is not enough to repeat it (run-up, walk). */
  setpos: string | null;
  throws: ItemThrow[];
  effect: { worked: number; judged: number } | null;
  clock: { from: number; to: number } | null;
  /** In every match the viewer may see (base: in the whole base). */
  total: { throws: number; matches: number };
  /** Base only: thrown so many times in pro demos. */
  pros?: number;
  /** Base only: counted on the viewer's and their team's matches, nobody else sees it. */
  own?: boolean;
  /** `knows`: threw it the same way often enough; whether it works is `effect`. */
  players: Array<{ steamId: string; name: string; n: number; knows: boolean; effect: { worked: number; judged: number } | null }>;
  /** Worth adding to the set. */
  keep: boolean;
  /** So many judged throws and none worked; 0 = no advice. */
  change: number;
  /** Why it is suggested (practice after a mistake). */
  note?: string;
  inSet: boolean;
  mastered: boolean;
}

/** "Outside #2". */
export const placeName = (i: Pick<LineupItem, "to" | "number">) => [i.to, i.number && `#${i.number}`].filter(Boolean).join(" ");

export const VERDICT_KEY: Record<ThrowVerdict, MessageKey> = {
  worked: "lineups.worked",
  wasted: "lineups.wasted",
  team: "lineups.intoTeam",
  none: "lineups.unrated",
};
