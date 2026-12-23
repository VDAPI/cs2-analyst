/**
 * Every death of one player in a match, with the facts the demo is sure of.
 * Most deaths carry no detected mistake, and they are still what a player (or
 * a coach) goes through after a match, so the report lists all of them. Facts
 * only: nothing here says whether the death was a mistake.
 *
 * Pure (no DB), covered by `npm run test:findings`.
 */
import { TRADE_WINDOW_S } from "@/lib/analysis/tactics";
import type { Situation, SituationKill, SituationMatch } from "./situations";

export interface PlayerDeath {
  /** The situation that ends with this death, or its own key ("D4-31337"). */
  key: string;
  kill: SituationKill;
  /** The player's side in that round. */
  side: "CT" | "T";
  /** First kill of the round. */
  first: boolean;
  /** Metres to the killer; null without positions. */
  distance: number | null;
  /** Players alive right after it, own team first. */
  alive: [own: number, enemy: number];
  /** Enemies the player killed earlier in the round. */
  frags: number;
  /** Seconds until a teammate killed the killer, within the trade window. */
  tradedAfter: number | null;
  /** A mistake was found right before it. */
  situation: boolean;
}

/** Metres in one map unit (1 u = 1.905 cm). */
const UNIT_M = 0.01905;

export function playerDeaths(
  match: SituationMatch,
  steamId: string,
  /** SteamID → the side the player finished the match on. */
  teamOf: Map<string, "CT" | "T">,
  situations: Pick<Situation, "key" | "round" | "death">[]
): PlayerDeath[] {
  const { kills, tickRate } = match;
  const team = teamOf.get(steamId) ?? "CT";
  return kills
    .filter((k) => k.victimSteamId === steamId)
    .sort((a, b) => a.tick - b.tick)
    .map((kill) => {
      const round = kills.filter((k) => k.roundNumber === kill.roundNumber);
      const answer = round.find(
        (k) =>
          k.victimSteamId === kill.attackerSteamId &&
          k.tick > kill.tick &&
          k.tick <= kill.tick + TRADE_WINDOW_S * tickRate &&
          teamOf.get(k.attackerSteamId) === team
      );
      const own = situations.find((s) => s.round === kill.roundNumber && s.death?.tick === kill.tick);
      const sizeOf = (own: boolean) => [...teamOf.values()].filter((x) => (x === team) === own).length;
      const lost = (own: boolean) =>
        round.filter((k) => k.tick <= kill.tick && teamOf.has(k.victimSteamId) && (teamOf.get(k.victimSteamId) === team) === own).length;
      const [dx, dy] = [(kill.attackerPosX ?? NaN) - (kill.victimPosX ?? NaN), (kill.attackerPosY ?? NaN) - (kill.victimPosY ?? NaN)];
      const distance = Math.hypot(dx, dy, (kill.attackerPosZ ?? 0) - (kill.victimPosZ ?? 0)) * UNIT_M;
      return {
        distance: Number.isFinite(distance) ? distance : null,
        alive: [sizeOf(true) - lost(true), sizeOf(false) - lost(false)],
        frags: round.filter((k) => k.attackerSteamId === steamId && k.tick < kill.tick && teamOf.get(k.victimSteamId) !== team).length,
        key: own?.key ?? `D${kill.roundNumber}-${kill.tick}`,
        kill,
        side: match.sideAt?.(team, kill.roundNumber) ?? team,
        first: round.every((k) => k.tick >= kill.tick),
        tradedAfter: answer ? (answer.tick - kill.tick) / tickRate : null,
        situation: own != null,
      };
    });
}

/** Who killed the player at least three times and in half of the deaths: the duel to look at first. */
export function mainKiller(deaths: PlayerDeath[]): { name: string; n: number } | null {
  const by = new Map<string, { name: string; n: number }>();
  for (const { kill } of deaths) {
    const row = by.get(kill.attackerSteamId) ?? { name: kill.attackerName, n: 0 };
    row.n++;
    by.set(kill.attackerSteamId, row);
  }
  const top = [...by.values()].sort((a, b) => b.n - a.n)[0];
  return top && top.n >= 3 && top.n * 2 >= deaths.length ? top : null;
}

interface Spot {
  x: number;
  y: number;
}

/** Moves marks that would cover each other apart, as little as it takes; the others stay in place. */
export function spreadMarks(spots: Spot[], gap: number): Spot[] {
  const out = spots.map((p) => ({ ...p }));
  for (let pass = 0; pass < 30; pass++) {
    let moved = false;
    for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) {
        const [a, b] = [out[i], out[j]];
        const d = Math.hypot(b.x - a.x, b.y - a.y);
        if (d >= gap - 0.5) continue;
        // Two deaths on the very same spot: any fixed direction does.
        const angle = d > 0 ? Math.atan2(b.y - a.y, b.x - a.x) : i + j;
        const push = (gap - d) / 2;
        a.x -= Math.cos(angle) * push;
        a.y -= Math.sin(angle) * push;
        b.x += Math.cos(angle) * push;
        b.y += Math.sin(angle) * push;
        moved = true;
      }
    }
    if (!moved) break;
  }
  return out;
}
