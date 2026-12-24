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
   * stolen: rounds won on cheaper gear; helpless: hardly any; wasted: rounds lost on pricier gear; plain: just the result.
   */
  kind: "few" | "richer" | "poorer" | "decided" | "even" | "stolen" | "helpless" | "wasted" | "plain";
  /** The rounds the sentence counts: cheaper ones for `decided`, `stolen` and `helpless`, pricier ones for `even` and `wasted`. */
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

/** Did gear decide the match? Says so only when the rounds prove it, otherwise states a plain fact. */
export function gearVerdict({ rounds, groups: { cheaper, similar, pricier } }: Economy): GearVerdict {
  const total = cheaper.total + similar.total + pricier.total;
  // The bare result counts every round, or it would not match the score.
  const result = { n: rounds.filter((r) => r.won).length, total: rounds.length };
  const wasted = pricier.total - pricier.won;
  if (total < MIN_ROUNDS) return { kind: "few", ...result };
  if (pricier.total >= total * 0.75) return { kind: "richer", n: pricier.total, total };
  if (cheaper.total >= total * 0.75) return { kind: "poorer", n: cheaper.total, total };
  if (cheaper.total >= MIN_GROUP && pricier.total >= MIN_GROUP) {
    const gap = pricier.won / pricier.total - cheaper.won / cheaper.total;
    if (gap > 0 && fisher(pricier.won, pricier.total, cheaper.won, cheaper.total) <= 0.05) return { kind: "decided", n: cheaper.won, total: cheaper.total };
    if (Math.abs(gap) <= 0.2) return { kind: "even", n: wasted, total: pricier.total };
  }
  if (cheaper.won >= 4 && cheaper.won >= wasted) return { kind: "stolen", n: cheaper.won, total: cheaper.total };
  if (cheaper.total >= MIN_GROUP && cheaper.won <= cheaper.total / 4) return { kind: "helpless", n: cheaper.won, total: cheaper.total };
  if (wasted >= 4 && wasted >= pricier.total * 0.4) return { kind: "wasted", n: wasted, total: pricier.total };
  return { kind: "plain", ...result };
}

export type EconomyBreak = {
  /** Its lost rounds, in order: a streak, or for a player every round he did the same thing. */
  rounds: number[];
} & (
  | {
      /**
       * eco: a weak buy, although saving would have given a full buy next round;
       * unspent: a weak buy with enough cash for a full one.
       */
      kind: "eco" | "unspent";
      buy: "HALF_BUY" | "FORCE_BUY";
      afterPistol: boolean;
      /** The team's money: next round after an eco, or in this round before buying. */
      money: number;
      /** A full buy for everyone. */
      need: number;
    }
  /** A full buy lost to an eco or a half buy, and the next round went too. */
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

/** At most three breaks, the costliest ones, in match order. `died`: SteamIDs killed in each round. */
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
        const item: EconomyBreak = { kind: "player", rounds: [n] };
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
      found.push({ kind: "upset", rounds: run.map((x) => x.number), buy: them.buy, ours: us.gear, theirs: them.gear });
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
      rounds: run.map((x) => x.number),
      buy: us.buy,
      afterPistol: previous?.us?.buy === "PISTOL",
      money: now >= need ? now : saved,
      need,
    });
  });

  const teamFirst = (b: EconomyBreak) => (b.kind === "player" ? 1 : 0);
  return found
    .sort((a, b) => b.rounds.length - a.rounds.length || teamFirst(a) - teamFirst(b) || a.rounds[0] - b.rounds[0])
    .filter((b, i, all) => all.findIndex((x) => x.rounds[0] === b.rounds[0]) === i)
    .slice(0, MAX_BREAKS)
    .sort((a, b) => a.rounds[0] - b.rounds[0]);
}

/** "20–24" for a streak, "4, 6" for single rounds. */
export function roundsLabel(rounds: number[]): string {
  const [first, last] = [rounds[0], rounds[rounds.length - 1]];
  if (last - first === rounds.length - 1) return last > first ? `${first}–${last}` : String(first);
  return rounds.length > 2 ? `${first} +${rounds.length - 1}` : rounds.join(", ");
}
