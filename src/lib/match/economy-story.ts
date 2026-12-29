/**
 * What the economy screen says in words (pure): one honest sentence about gear
 * and at most three places where the team's money went wrong.
 *
 * A break needs proof in the recorded money, never a guess: a weak buy counts
 * as a mistake only when saving would have paid for a full buy one round later
 * and the team really played that next round without one and lost it.
 */
import { RIFLE_PRICE } from "@/lib/analysis/money";
import { isLastOfHalf } from "@/lib/analysis/tactics";
import type { BuyTypeKey } from "@/lib/utils/buyType";
import { FULL_BUY_CASH, lossBonusAt, rivalsOnMatchPoint, STARTING_PISTOL, type Economy, type EconomyRound } from "./economy";

/** More than this and the list stops being a conclusion. */
const MAX_BREAKS = 3;
/** Fewer rounds with known gear than this: the result only, no conclusion. */
const MIN_ROUNDS = 10;
/** Fewer rounds than this on one side of the comparison prove nothing about gear. */
const MIN_GROUP = 5;

export interface GearVerdict {
  /**
   * few: too few rounds; richer / poorer: nearly every round on pricier or cheaper gear;
   * decided: they won far more often with pricier gear; even: about as often either way;
   * stolen: many rounds won on cheaper gear; wasted: many lost on pricier gear; full: the rounds with a full buy on both teams; CT / T: the same on one side, where most of them were lost; plain: just the result.
   */
  kind: "few" | "richer" | "poorer" | "decided" | "even" | "stolen" | "wasted" | "full" | "CT" | "T" | "plain";
  /** The gear itself made no difference; said next to a fact about one side. */
  even?: boolean;
  /** Won rounds out of the ones the sentence is about, as on the bars: the pricier ones for `decided`, `even` and `wasted`, the cheaper ones for `stolen`. */
  n: number;
  total: number;
}

/** Two-sided Fisher test: how likely is a difference this big between a/n and b/m by chance? */
export function fisher(a: number, n: number, b: number, m: number): number {
  const lf = (k: number) => {
    let s = 0;
    for (let i = 2; i <= k; i++) s += Math.log(i);
    return s;
  };
  const won = a + b;
  const p = (x: number) =>
    Math.exp(lf(n) + lf(m) + lf(won) + lf(n + m - won) - lf(n + m) - lf(x) - lf(n - x) - lf(won - x) - lf(m - won + x));
  const seen = p(a);
  let sum = 0;
  for (let x = Math.max(0, won - m); x <= Math.min(n, won); x++) if (p(x) <= seen * (1 + 1e-9)) sum += p(x);
  return Math.min(1, sum);
}

/** The side that lost at least two in three of its (8 or more) rounds with a full buy on both teams while the other one didn't: a fact, not a verdict. */
function lostSide(rounds: EconomyRound[]): GearVerdict | null {
  const even = evenRounds(rounds);
  if (!even) return null;
  const share = (side: "CT" | "T") => even[side].won / even[side].total;
  const side = share("CT") < share("T") ? "CT" : "T";
  const other = side === "CT" ? "T" : "CT";
  return even[side].total >= 8 && share(side) <= 1 / 3 && share(other) >= 0.5 ? { kind: side, n: even[side].won, total: even[side].total } : null;
}

/** Did gear decide the match? Says so only when the rounds prove it, otherwise states a plain fact. */
export function gearVerdict({ rounds, groups: { cheaper, similar, pricier } }: Economy): GearVerdict {
  const total = cheaper.total + similar.total + pricier.total;
  // The bare result counts every round, or it would not match the score.
  const result = { n: rounds.filter((r) => r.won).length, total: rounds.length };
  const wasted = pricier.total - pricier.won;
  const of = (kind: GearVerdict["kind"], g: { won: number; total: number }): GearVerdict => ({ kind, n: g.won, total: g.total });
  if (total < MIN_ROUNDS) return { kind: "few", ...result };
  if (pricier.total >= total * 0.75) return { kind: "richer", n: pricier.total, total };
  if (cheaper.total >= total * 0.75) return { kind: "poorer", n: cheaper.total, total };
  if (cheaper.total >= MIN_GROUP && pricier.total >= MIN_GROUP) {
    const gap = pricier.won / pricier.total - cheaper.won / cheaper.total;
    if (gap > 0 && fisher(pricier.won, pricier.total, cheaper.won, cheaper.total) <= 0.05) return of("decided", pricier);
    if (Math.abs(gap) <= 0.2) {
      const side = lostSide(rounds);
      return side ? { ...side, even: true } : of("even", pricier);
    }
  }
  if (cheaper.won >= 4 && cheaper.won >= wasted) return of("stolen", cheaper);
  if (wasted >= 4 && wasted >= pricier.total * 0.4) return of("wasted", pricier);
  // Few rounds won on cheap gear prove nothing by themselves: the biggest group of rounds with equal gear says more.
  const side = lostSide(rounds);
  if (side) return side;
  const even = evenRounds(rounds);
  if (even && even.CT.total + even.T.total >= MIN_ROUNDS) return { kind: "full", n: even.CT.won + even.T.won, total: even.CT.total + even.T.total };
  return { kind: "plain", ...result };
}

export type EconomyBreak = {
  /** The rounds the mistake was made in: one, or for a player every round he did the same thing. */
  rounds: number[];
  /** What came of it: rounds of the same half lost in a row right after it. */
  lostAfter: number;
} & (
  | {
      /**
       * eco: a weak buy, although saving would have given a full buy next round;
       * unspent: a weak buy with enough cash for a full one.
       */
      kind: "eco" | "unspent";
      buy: "HALF_BUY" | "FORCE_BUY";
      afterPistol: boolean;
      /** The team's money in this round before buying. */
      cash: number;
      /** The same next round, had it saved. */
      saved: number;
      /** A full buy for everyone. */
      need: number;
    }
  /** A full buy lost to an eco or a half buy, and the next round went too. The amounts are both teams' gear. */
  | { kind: "upset"; buy: "ECO" | "HALF_BUY"; ours: number; theirs: number }
  /** One player bought against the team (`EconomyRound.advice` of each round). */
  | { kind: "player" }
);

/** Consecutive lost rounds of one half from index `i` on, while `holds`. */
function lostRun(rounds: EconomyRound[], i: number, holds: (r: EconomyRound) => boolean): EconomyRound[] {
  const run: EconomyRound[] = [];
  for (let j = i; j < rounds.length && rounds[j].half === rounds[i].half && !rounds[j].won && holds(rounds[j]); j++) run.push(rounds[j]);
  return run;
}

/**
 * The team's money had it bought nothing: what is left plus what was spent, plus
 * `bonus` for everyone. Whoever survived the round before may just carry his gear,
 * so it isn't money. One player covers himself and one dropped rifle, not more.
 */
function teamCash(round: EconomyRound, diedBefore: ReadonlySet<string> | null, bonus: number): number {
  const cap = FULL_BUY_CASH[round.side] + RIFLE_PRICE[round.side];
  return round.us!.players.reduce((sum, p) => {
    const spent = !diedBefore || diedBefore.has(p.steamId) ? Math.max(0, p.gear - STARTING_PISTOL) : 0;
    return sum + Math.min(cap, p.left + spent + bonus);
  }, 0);
}

/**
 * At most three breaks, the costliest ones, in match order. Only the round with
 * the mistake belongs to a break: what was lost later is its result, not another
 * mistake. `died`: SteamIDs killed in each round.
 */
export function economyBreaks(rounds: EconomyRound[], died: ReadonlyMap<number, readonly string[]>, early: boolean): EconomyBreak[] {
  const found: EconomyBreak[] = [];
  // One streak is one break, however often the same thing happens inside it.
  let weakUntil = 0;
  let upsetUntil = 0;
  const habits = new Map<string, EconomyBreak>();
  rounds.forEach((r, i) => {
    const { us, them, number: n } = r;
    if (!us || !them || r.won) return;
    if (r.advice) {
      // The same player keeping his cash again is one habit, not a second row.
      const { kind, steamId } = r.advice;
      const same = kind === "buy" && habits.get(steamId);
      if (same) same.rounds.push(n);
      else {
        const item: EconomyBreak = { kind: "player", rounds: [n], lostAfter: 0 };
        found.push(item);
        if (kind === "buy") habits.set(steamId, item);
      }
    }
    // Early records miss late purchases: a "weak buy" there may have been a full one.
    if (early || us.buy === "PISTOL" || us.players.length < 5) return;

    if (us.buy === "FULL_BUY" && (them.buy === "ECO" || them.buy === "HALF_BUY")) {
      const run = lostRun(rounds, i, () => true);
      if (n <= upsetUntil || run.length < 2) return;
      upsetUntil = run.at(-1)!.number;
      found.push({ kind: "upset", rounds: [n], lostAfter: run.length - 1, buy: them.buy, ours: us.gear, theirs: them.gear });
      return;
    }

    // Overtime starts with $10,000 and the last round of a half has nothing to save for.
    if ((us.buy !== "HALF_BUY" && us.buy !== "FORCE_BUY") || n <= weakUntil || n >= 24 || isLastOfHalf(n)) return;
    const run = lostRun(rounds, i, (x) => x.us !== null && x.us.buy !== "FULL_BUY");
    if (run.length < 2 || rivalsOnMatchPoint(rounds.slice(0, i).filter((x) => !x.won).length, n)) return;
    const previous = i > 0 && rounds[i - 1].half === r.half ? rounds[i - 1] : null;
    const diedBefore = previous && new Set(died.get(previous.number));
    const need = us.players.length * FULL_BUY_CASH[r.side];
    const now = teamCash(r, diedBefore, 0);
    const saved = teamCash(r, diedBefore, lossBonusAt(rounds, n));
    if (saved < need) return;
    weakUntil = run.at(-1)!.number;
    found.push({
      kind: now >= need ? "unspent" : "eco",
      rounds: [n],
      lostAfter: lostRun(rounds, i, () => true).length - 1,
      buy: us.buy,
      afterPistol: previous?.us?.buy === "PISTOL",
      cash: now,
      saved,
      need,
    });
  });

  const teamFirst = (b: EconomyBreak) => (b.kind === "player" ? 1 : 0);
  return found
    .sort((a, b) => breakCost(b) - breakCost(a) || teamFirst(a) - teamFirst(b) || a.rounds[0] - b.rounds[0])
    .filter((b, i, all) => all.findIndex((x) => x.rounds[0] === b.rounds[0]) === i)
    .slice(0, MAX_BREAKS)
    .sort((a, b) => a.rounds[0] - b.rounds[0]);
}

/** A lost full buy was still the right buy: the round weighed, nobody bought wrong. */
export const isMistake = (b: EconomyBreak): boolean => b.kind !== "upset";

/** Below this many rounds per side the split of even rounds is left out. */
const MIN_EVEN = 3;

/** Rounds with a full buy on both teams, by our side: what was left once gear was equal. Null when a side has hardly any. */
export function evenRounds(rounds: EconomyRound[]): Record<"CT" | "T", { won: number; total: number }> | null {
  const out = { CT: { won: 0, total: 0 }, T: { won: 0, total: 0 } };
  for (const { side, won, us, them } of rounds) {
    if (us?.buy !== "FULL_BUY" || them?.buy !== "FULL_BUY") continue;
    out[side].total++;
    if (won) out[side].won++;
  }
  return Math.min(out.CT.total, out.T.total) >= MIN_EVEN ? out : null;
}

/** Lost rounds a break stands for, its own ones and the streak after it. */
export const breakCost = (b: EconomyBreak): number => b.rounds.length + b.lostAfter;

export interface EconomySteal {
  round: number;
  buy: BuyTypeKey;
  ours: number;
  theirs: number;
}

/** The other side of the coin: the round won against a full buy with the smallest share of their gear, at most three quarters. */
export function bestSteal(rounds: EconomyRound[], early: boolean): EconomySteal | null {
  // In an early record cheap gear may only mean "not bought yet".
  if (early) return null;
  let best: EconomySteal | null = null;
  for (const { won, us, them, number } of rounds) {
    if (!won || !us || them?.buy !== "FULL_BUY" || us.buy === "FULL_BUY" || us.gear > them.gear * 0.75) continue;
    if (!best || us.gear / them.gear < best.ours / best.theirs) best = { round: number, buy: us.buy, ours: us.gear, theirs: them.gear };
  }
  return best;
}

/** A round won on an eco, half or force against a full buy. */
export const beatFull = ({ won, us, them }: EconomyRound): boolean =>
  won && them?.buy === "FULL_BUY" && (us?.buy === "ECO" || us?.buy === "HALF_BUY" || us?.buy === "FORCE_BUY");

/** "20", or for a habit "4, 6", "4–6" or "4 +2". */
export function roundsLabel(rounds: number[]): string {
  const [first, last] = [rounds[0], rounds[rounds.length - 1]];
  if (last - first === rounds.length - 1) return last > first ? `${first}–${last}` : String(first);
  return rounds.length > 2 ? `${first} +${rounds.length - 1}` : rounds.join(", ");
}
