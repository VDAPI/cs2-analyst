/**
 * KAST and the match rating. Pure, shared by the parser and the repair of old
 * matches (repair-matches.ts).
 */
import type { Side } from "@/lib/utils/sideSplit";

/** A death counts as traded when the killer dies to a teammate within this time. */
const KAST_TRADE_S = 5;

export interface KastKill {
  tick: number;
  roundNumber: number;
  attackerSteamId: string;
  victimSteamId: string;
  assisterSteamId?: string | null;
}

/** % of rounds in which each player got a kill or an assist, survived, or was traded. */
export function computeKast(
  roundNumbers: number[],
  kills: KastKill[],
  teamOf: Map<string, Side>,
  tickRate: number
): Map<string, number> {
  const byRound = new Map<number, KastKill[]>(roundNumbers.map((n) => [n, []]));
  for (const k of kills) byRound.get(k.roundNumber)?.push(k);
  const tradeTicks = KAST_TRADE_S * (tickRate > 0 ? tickRate : 64);
  const isEnemyKill = (k: KastKill) =>
    k.attackerSteamId !== k.victimSteamId && teamOf.get(k.attackerSteamId) !== teamOf.get(k.victimSteamId);

  const good = new Map<string, number>([...teamOf.keys()].map((id) => [id, 0]));
  for (const round of byRound.values()) {
    for (const [id, team] of teamOf) {
      const death = round.find((k) => k.victimSteamId === id);
      const counts =
        !death ||
        round.some((k) => isEnemyKill(k) && (k.attackerSteamId === id || k.assisterSteamId === id)) ||
        (isEnemyKill(death) &&
          round.some(
            (k) =>
              k.victimSteamId === death.attackerSteamId &&
              k.tick >= death.tick &&
              k.tick - death.tick <= tradeTicks &&
              teamOf.get(k.attackerSteamId) === team
          ));
      if (counts) good.set(id, good.get(id)! + 1);
    }
  }
  const rounds = roundNumbers.length || 1;
  return new Map([...good].map(([id, n]) => [id, (100 * n) / rounds]));
}

/**
 * Match rating around 1.0: the public approximation of HLTV 2.0 (their own
 * formula is not published). `assists` includes flash assists, as there.
 */
export function matchRating(s: {
  kills: number;
  deaths: number;
  assists: number;
  adr: number;
  kast: number;
  rounds: number;
}): number {
  if (s.rounds === 0) return 0;
  const kpr = s.kills / s.rounds;
  const impact = 2.13 * kpr + 0.42 * (s.assists / s.rounds) - 0.41;
  const rating =
    0.0073 * s.kast + 0.3591 * kpr - 0.5329 * (s.deaths / s.rounds) + 0.2372 * impact + 0.0032 * s.adr + 0.1587;
  return Math.round(Math.max(rating, 0) * 100) / 100;
}
