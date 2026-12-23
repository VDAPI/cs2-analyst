import type { GrenadeKind, ThrowTechnique } from "@/lib/analysis/utility";
import type { ThrowVerdict } from "@/lib/analysis/utility-verdict";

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
  side: "CT" | "T" | "both";
  to: string | null;
  from: string | null;
  start: Px;
  land: Px;
  /** Null for throws made a different way every time. */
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
  players: Array<{ steamId: string; name: string; n: number }>;
  /** Worth adding to the set. */
  keep: boolean;
  /** Why it is suggested (practice after a mistake). */
  note?: string;
  inSet: boolean;
  mastered: boolean;
}
