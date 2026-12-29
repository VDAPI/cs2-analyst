/**
 * The whole match of one player as one line: every round with its result, the
 * player's kills, the death and whether a costly mistake sits in it. The
 * report draws it above the causes, so the match is one picture.
 *
 * Pure (no DB), covered by `npm run test:findings`.
 */
import { halfIndex, type Side } from "@/lib/utils/sideSplit";
import type { PlayerDeath } from "./deaths";
import type { Situation, SituationKill, SituationMatch } from "./situations";

export interface LineRound {
  nr: number;
  won: boolean;
  /** Enemies the player killed. */
  kills: number;
  died: boolean;
  /** A costly situation happened here. */
  costly: boolean;
  /** Costly situations of the round, in time order. */
  situations: string[];
  /** Clip the round opens: its costly situation, else the death; null when neither happened. */
  clip: string | null;
  /** The death's clip, for the death list and map. */
  death: string | null;
}

/** Rounds the team played on one side in a row. */
export interface LineHalf {
  key: string;
  side: Side;
  overtime: boolean;
  won: number;
  lost: number;
  rounds: LineRound[];
}

export interface RoundResult {
  number: number;
  winner: string | null;
}

/** Kills of enemies; `teamOf` = the side everyone finished on, so a teammate is never counted. */
export const killsOf = (kills: SituationKill[], steamId: string, teamOf: Map<string, Side>): SituationKill[] =>
  kills
    .filter((k) => k.attackerSteamId === steamId && teamOf.has(k.victimSteamId) && teamOf.get(k.victimSteamId) !== teamOf.get(steamId))
    .sort((a, b) => a.tick - b.tick);

export function buildRoundLine(
  rounds: RoundResult[],
  match: SituationMatch,
  steamId: string,
  teamOf: Map<string, Side>,
  costly: Pick<Situation, "key" | "round">[],
  deaths: Pick<PlayerDeath, "key" | "kill">[]
): LineHalf[] {
  const team = teamOf.get(steamId) ?? "CT";
  const frags = killsOf(match.kills, steamId, teamOf);
  const halves = new Map<number, LineHalf>();
  for (const { number: nr, winner } of [...rounds].sort((a, b) => a.number - b.number)) {
    const side = match.sideAt?.(team, nr) ?? team;
    const half = halfIndex(nr);
    let group = halves.get(half);
    if (!group) halves.set(half, (group = { key: `h${half}`, side, overtime: half > 1, won: 0, lost: 0, rounds: [] }));
    const situations = costly.filter((s) => s.round === nr).map((s) => s.key);
    const death = deaths.find((d) => d.kill.roundNumber === nr)?.key ?? null;
    const won = winner === side;
    group[won ? "won" : "lost"]++;
    group.rounds.push({
      nr,
      won,
      kills: frags.filter((k) => k.roundNumber === nr).length,
      died: death != null,
      costly: situations.length > 0,
      situations,
      clip: situations[0] ?? death,
      death,
    });
  }
  return [...halves.values()];
}

/** Rounds in one row of the narrow line; a tail this short joins the row above instead of taking its own. */
const ROW_ROUNDS = 12;
const SHORT_TAIL = 3;

/** The halves by row of the narrow line: 12 rounds each, overtime halves side by side. */
export function lineRows(halves: LineHalf[]): Array<{ halves: LineHalf[]; rounds: number }> {
  const rows: Array<{ halves: LineHalf[]; rounds: number }> = [];
  for (const half of halves) {
    const last = rows.at(-1);
    if (last && last.rounds + half.rounds.length <= ROW_ROUNDS) {
      last.halves.push(half);
      last.rounds += half.rounds.length;
    } else rows.push({ halves: [half], rounds: half.rounds.length });
  }
  const tail = rows.at(-1);
  if (rows.length < 2 || !tail || tail.rounds > SHORT_TAIL) return rows;
  const above = rows[rows.length - 2];
  return [...rows.slice(0, -2), { halves: [...above.halves, ...tail.halves], rounds: above.rounds + tail.rounds }];
}

/** A round without a costly situation or a death opens the clip of its kills, when there is one. */
export const withClips = (halves: LineHalf[], clips: Array<{ round: number; key: string }>): LineHalf[] =>
  halves.map((h) => ({ ...h, rounds: h.rounds.map((r) => ({ ...r, clip: r.clip ?? clips.find((c) => c.round === r.nr)?.key ?? null })) }));

export interface BigRound {
  round: number;
  kills: SituationKill[];
  won: boolean;
}

/** Fewer kills than this are nothing to show off. */
const MIN_BIG_KILLS = 2;

/** The player's rounds with two kills or more: most kills first, a won one before a lost one, then the fastest. */
export function bigRounds(line: LineHalf[], kills: SituationKill[], steamId: string, teamOf: Map<string, Side>): BigRound[] {
  const mine = killsOf(kills, steamId, teamOf);
  const span = (r: BigRound) => r.kills[r.kills.length - 1].tick - r.kills[0].tick;
  return line
    .flatMap((h) => h.rounds)
    .filter((r) => r.kills >= MIN_BIG_KILLS)
    .map((r) => ({ round: r.nr, won: r.won, kills: mine.filter((k) => k.roundNumber === r.nr) }))
    .sort((a, b) => b.kills.length - a.kills.length || Number(b.won) - Number(a.won) || span(a) - span(b));
}

/** "AK-47 ×3, AWP": what the kills were made with, the most used first. */
export function weaponCounts(kills: Pick<SituationKill, "weapon">[], name: (weapon: string) => string): string {
  const by = new Map<string, number>();
  for (const k of kills) by.set(name(k.weapon), (by.get(name(k.weapon)) ?? 0) + 1);
  return [...by]
    .sort((a, b) => b[1] - a[1])
    .map(([weapon, n]) => (n > 1 ? `${weapon} ×${n}` : weapon))
    .join(", ");
}
