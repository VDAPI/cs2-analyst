/**
 * Two players in the rounds they both played (/compare): what each of them did
 * in every round and the facts that add up to who played how. Only what
 * happened, counted; which difference is real is decided in `compare.ts`.
 *
 * Pure (no DB), covered by `npm run test:findings`.
 */
import { halfIndex, type Side as TeamSide } from "@/lib/utils/sideSplit";
import type { Side } from "./compare";

/**
 * duel: killed the other one · carry: the round won with two kills more than
 * the partner · opened / firstDeath: the first kill of the round · trade:
 * killed the partner's killer in time · multi: 3 kills or more · survived.
 */
export type DuoFactKey = "duel" | "carry" | "opened" | "firstDeath" | "trade" | "multi" | "survived";

export interface DuoKill {
  tick: number;
  attackerSteamId: string;
  victimSteamId: string;
  isFirstKill: boolean;
}

export interface DuoMatchInput {
  tickRate: number;
  a: string;
  b: string;
  /** Side everyone finished on; a kill of a teammate is never counted. */
  teamOf: Map<string, TeamSide>;
  /** Kills made or suffered by either player, in time order. */
  rounds: { number: number; winner: string; kills: DuoKill[] }[];
  /** Side of a team (named by its final side) in a round. */
  sideAt: (team: TeamSide, round: number) => TeamSide;
  /** Seconds in which killing the killer is a trade. */
  tradeWindow: number;
}

export interface DuoLine {
  kills: number;
  died: boolean;
  /** Facts of this round with the tick to open the replay at; null = the whole round. */
  facts: Partial<Record<DuoFactKey, number | null>>;
}

export interface DuoRound {
  nr: number;
  /** The first player's team won. */
  won: boolean;
  a: DuoLine;
  b: DuoLine;
}

/** Rounds the first player's team played on one side in a row. */
export interface DuoHalf {
  key: string;
  side: TeamSide;
  won: number;
  lost: number;
  rounds: DuoRound[];
}

const CARRY_KILLS = 2;
const MULTI_KILLS = 3;

export function buildDuo({ tickRate, a, b, teamOf, rounds, sideAt, tradeWindow }: DuoMatchInput): DuoHalf[] {
  const opponents = teamOf.get(a) !== teamOf.get(b);
  const team = teamOf.get(a) ?? "CT";
  const enemies = (k: DuoKill) => teamOf.has(k.attackerSteamId) && teamOf.get(k.attackerSteamId) !== teamOf.get(k.victimSteamId);

  const halves = new Map<number, DuoHalf>();
  for (const { number: nr, winner, kills } of rounds) {
    const side = sideAt(team, nr);
    const won = winner === side;
    const fragsOf = (id: string) => kills.filter((k) => k.attackerSteamId === id && enemies(k));

    const line = (me: string, other: string): DuoLine => {
      const mine = fragsOf(me);
      const death = kills.find((k) => k.victimSteamId === me);
      const facts: DuoLine["facts"] = {};
      const opened = mine.find((k) => k.isFirstKill);
      if (opened) facts.opened = opened.tick;
      if (death?.isFirstKill && enemies(death)) facts.firstDeath = death.tick;
      if (mine.length >= MULTI_KILLS) facts.multi = mine[0].tick;
      if (!death) facts.survived = null;
      if (opponents) {
        const duel = mine.find((k) => k.victimSteamId === other);
        if (duel) facts.duel = duel.tick;
      } else {
        const lost = kills.find((k) => k.victimSteamId === other && enemies(k));
        const trade =
          lost && mine.find((k) => k.victimSteamId === lost.attackerSteamId && k.tick >= lost.tick && k.tick - lost.tick <= tradeWindow * tickRate);
        if (trade) facts.trade = trade.tick;
        if (won && mine.length - fragsOf(other).length >= CARRY_KILLS) facts.carry = mine[0].tick;
      }
      return { kills: mine.length, died: death != null, facts };
    };

    const key = halfIndex(nr);
    let half = halves.get(key);
    if (!half) halves.set(key, (half = { key: `h${key}`, side, won: 0, lost: 0, rounds: [] }));
    half[won ? "won" : "lost"]++;
    half.rounds.push({ nr, won, a: line(a, b), b: line(b, a) });
  }
  return [...halves.values()];
}

export interface DuoFact {
  key: DuoFactKey;
  /** Rounds in which it happened. */
  a: number;
  b: number;
  /** Who did it clearly more often in these rounds. */
  lead: Side | null;
}

/** Clearly more often: this many rounds more, and this many times as often. */
const LEAD_ROUNDS = 3;
const LEAD_TIMES = 1.25;

const leadOf = (a: number, b: number): Side | null => {
  const [more, less] = [Math.max(a, b), Math.min(a, b)];
  return more - less >= LEAD_ROUNDS && more >= less * LEAD_TIMES ? (a > b ? "a" : "b") : null;
};
/** How lopsided a split is, for ordering only. */
const tilt = (f: Pick<DuoFact, "a" | "b">) => (f.a + f.b === 0 ? 0 : Math.abs(f.a - f.b) / Math.sqrt(f.a + f.b));

const TOGETHER: DuoFactKey[] = ["carry", "opened", "firstDeath", "trade", "survived"];
const AGAINST: DuoFactKey[] = ["duel", "opened", "firstDeath", "multi", "survived"];
const MIXED: DuoFactKey[] = ["duel", "carry", "opened", "firstDeath", "trade", "survived"];

/** The facts of the shared rounds in a fixed order; one that never happened is left out. */
export function duoFacts(matches: { opponents: boolean; halves: DuoHalf[] }[]): DuoFact[] {
  const against = matches.filter((m) => m.opponents).length;
  const keys = against === 0 ? TOGETHER : against === matches.length ? AGAINST : MIXED;
  const rounds = matches.flatMap((m) => m.halves.flatMap((h) => h.rounds));
  return keys
    .map((key): DuoFact => {
      const count = (side: Side) => rounds.filter((r) => r[side].facts[key] !== undefined).length;
      const [a, b] = [count("a"), count("b")];
      return { key, a, b, lead: leadOf(a, b) };
    })
    .filter((f) => f.a + f.b > 0);
}

/** `contact`: in the first duel of the round, whichever way it went. */
export type DuoTraitKey = DuoFactKey | "contact";
export type DuoTrait = Omit<DuoFact, "key"> & { key: DuoTraitKey };

/** What each of them clearly did more often, the most lopsided first; null = nothing. */
export function duoTraits(facts: DuoFact[]): Record<Side, DuoTrait | null> {
  const [opened, died] = [facts.find((f) => f.key === "opened"), facts.find((f) => f.key === "firstDeath")];
  const [a, b] = [(opened?.a ?? 0) + (died?.a ?? 0), (opened?.b ?? 0) + (died?.b ?? 0)];
  const all: DuoTrait[] = [{ key: "contact", a, b, lead: leadOf(a, b) }, ...facts];
  const best = (side: Side) => all.filter((f) => f.lead === side).sort((x, y) => tilt(y) - tilt(x))[0] ?? null;
  return { a: best("a"), b: best("b") };
}

export interface BestRound {
  /** Index of the match it was in. */
  match: number;
  nr: number;
  kills: number;
}

/** A player's round with the most kills, a won one before a lost one, then the first found; null = never two. */
export function bestRound(matches: { opponents: boolean; halves: DuoHalf[] }[], side: Side): BestRound | null {
  const rounds = matches.flatMap((m, match) =>
    m.halves.flatMap((h) =>
      h.rounds.map((r) => ({ match, nr: r.nr, kills: r[side].kills, won: m.opponents && side === "b" ? !r.won : r.won }))
    )
  );
  const [best] = rounds.filter((r) => r.kills >= 2).sort((x, y) => y.kills - x.kills || Number(y.won) - Number(x.won));
  return best ? { match: best.match, nr: best.nr, kills: best.kills } : null;
}

/** The fact marked on the rounds first: duels when they met, else the most lopsided one. */
export const openingFact = (facts: DuoFact[]): DuoFactKey | null =>
  facts.find((f) => f.key === "duel")?.key ?? [...facts].sort((x, y) => tilt(y) - tilt(x))[0]?.key ?? null;
