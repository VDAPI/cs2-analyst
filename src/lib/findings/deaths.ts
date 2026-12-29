/**
 * Every death of one player in a match, with the facts the demo is sure of.
 * Most deaths carry no detected mistake, and they are still what a player (or
 * a coach) goes through after a match, so the report lists all of them. Facts
 * only: nothing here says whether the death was a mistake. `deathPatterns` says
 * what the deaths have in common.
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
  /** Killed by an enemy, not by a teammate, the bomb or themselves. */
  byEnemy: boolean;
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
        byEnemy: teamOf.has(kill.attackerSteamId) && teamOf.get(kill.attackerSteamId) !== team,
        first: round.every((k) => k.tick >= kill.tick),
        tradedAfter: answer ? (answer.tick - kill.tick) / tickRate : null,
        situation: own != null,
      };
    });
}

/** One thing many of the deaths have in common. `keys` are the deaths it holds, for the filter. */
export type DeathPattern = { keys: string[] } & (
  | { kind: "killer"; name: string; /** The most kills any other opponent got on the player. */ rest: number | null }
  | { kind: "place"; name: string; next: { name: string; n: number } | null }
  /** `others`: first deaths per other player of the match. */
  | { kind: "first"; others: number }
  /** Shares of all deaths, 0–1: the player's and the other players' of the match. */
  | { kind: "untraded" | "smoke" | "wall"; share: number; others: number }
  | { kind: "mistake"; top: { name: string; n: number } }
);

/** What a death is filed under, in the reader's language. */
export interface DeathLabels {
  place: string | null;
  /** Name of the costly mistake that led to it. */
  mistake: string | null;
}

export const MAX_PATTERNS = 5;
/** Fewer deaths than this prove nothing: the list is the whole story. */
const MIN_DEATHS = 4;

/** Names by how often they come up, most first. */
function tally(deaths: PlayerDeath[], keyOf: (d: PlayerDeath) => { id: string; name: string } | null) {
  const by = new Map<string, { name: string; keys: string[] }>();
  for (const d of deaths) {
    const of = keyOf(d);
    if (!of) continue;
    const row = by.get(of.id) ?? { name: of.name, keys: [] };
    row.keys.push(d.key);
    by.set(of.id, row);
  }
  return [...by.values()].sort((a, b) => b.keys.length - a.keys.length);
}

/** This rare or rarer by luck alone is a pattern; anything likelier happens in every other match. */
const CHANCE = 0.05;

/** How likely `k` or more out of `n` are when each one comes up with probability `p`. */
export function chanceOf(k: number, n: number, p: number): number {
  let term = (1 - p) ** n;
  let below = 0;
  for (let i = 0; i < k; i++) {
    below += term;
    term *= ((n - i) / (i + 1)) * (p / (1 - p));
  }
  return p >= 1 ? 1 : Math.max(0, 1 - below);
}

/** The first row when it is clearly ahead: at least two deaths and half as many again as the next one. */
function leader<T extends { keys: string[] }>(rows: T[], least: number): T | null {
  const [top, next] = rows;
  const n = top?.keys.length ?? 0;
  const rest = next?.keys.length ?? 0;
  return n >= least && n - rest >= 2 && n >= rest * 1.5 ? top : null;
}

/**
 * What the deaths have in common, the most common first. Only what clearly
 * stands out: an opponent or a place well ahead of the rest, or something that
 * happened to this player more often than to the other players of the same
 * match (`others`, one list each) by more than luck. One death more than the
 * next opponent is not a pattern, and neither is 5 of 30 first deaths.
 */
export function deathPatterns(deaths: PlayerDeath[], labelsOf: (key: string) => DeathLabels, others: PlayerDeath[][]): DeathPattern[] {
  const all = deaths.length;
  if (all < MIN_DEATHS) return [];
  const out: DeathPattern[] = [];
  const keys = (is: (d: PlayerDeath) => boolean) => deaths.filter(is).map((d) => d.key);

  const killers = tally(deaths, (d) => (d.byEnemy ? { id: d.kill.attackerSteamId, name: d.kill.attackerName } : null));
  const killer = leader(killers, 3);
  // The others are both teams' players without this one, so half of everyone is the other team.
  const enemies = others.length > 0 ? Math.max(2, Math.round((others.length + 1) / 2)) : 5;
  const shot = killers.reduce((n, k) => n + k.keys.length, 0);
  if (killer && chanceOf(killer.keys.length, shot, 1 / enemies) <= CHANCE) {
    const rest = killers.slice(1).map((k) => k.keys.length);
    out.push({ kind: "killer", keys: killer.keys, name: killer.name, rest: rest.length > 0 ? Math.max(...rest) : null });
  }

  const places = tally(deaths, (d) => {
    const name = labelsOf(d.key).place;
    return name ? { id: name, name } : null;
  });
  const place = leader(places, 3);
  if (place && place.keys.length >= all * 0.25) {
    const next = places[1];
    out.push({ kind: "place", keys: place.keys, name: place.name, next: next && next.keys.length > 1 ? { name: next.name, n: next.keys.length } : null });
  }

  const pool = others.flat();
  const first = keys((d) => d.first);
  const restFirst = pool.filter((d) => d.first).length;
  // Somebody dies first in every round: with ten players each of them one time in ten.
  if (others.length > 0 && first.length >= 3 && chanceOf(first.length, first.length + restFirst, 1 / (others.length + 1)) <= CHANCE) {
    out.push({ kind: "first", keys: first, others: restFirst / others.length });
  }

  const compare = (kind: "untraded" | "smoke" | "wall", is: (d: PlayerDeath) => boolean, least: number) => {
    if (pool.length < MIN_DEATHS) return;
    const mine = keys(is);
    const share = mine.length / all;
    const rest = pool.filter(is).length / pool.length;
    if (mine.length >= least && chanceOf(mine.length, all, rest) <= CHANCE) out.push({ kind, keys: mine, share, others: rest });
  };
  compare("untraded", (d) => d.byEnemy && d.tradedAfter == null, 4);
  compare("smoke", (d) => d.kill.throughSmoke === true, 2);
  compare("wall", (d) => d.kill.wallbang === true, 2);

  const mistakes = tally(deaths, (d) => {
    const name = labelsOf(d.key).mistake;
    return name ? { id: name, name } : null;
  });
  const wrong = mistakes.reduce((n, m) => n + m.keys.length, 0);
  if (wrong >= 2) {
    const held = new Set(mistakes.flatMap((m) => m.keys));
    out.push({ kind: "mistake", keys: keys((d) => held.has(d.key)), top: { name: mistakes[0].name, n: mistakes[0].keys.length } });
  }

  // A tie keeps the order above.
  return out.sort((a, b) => b.keys.length - a.keys.length).slice(0, MAX_PATTERNS);
}

/** The patterns of the whole match and of each side, so the CT/T switch never shows a rule the side's own deaths don't meet. */
export type DeathPatterns = Record<"all" | "CT" | "T", DeathPattern[]>;

export function deathPatternsBySide(deaths: PlayerDeath[], labelsOf: (key: string) => DeathLabels, others: PlayerDeath[][]): DeathPatterns {
  const on = (side: "CT" | "T") =>
    deathPatterns(deaths.filter((d) => d.side === side), labelsOf, others.map((o) => o.filter((d) => d.side === side)));
  return { all: deathPatterns(deaths, labelsOf, others), CT: on("CT"), T: on("T") };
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
