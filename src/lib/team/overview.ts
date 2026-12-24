/**
 * The team's overview: what to train this week. Everything the team does is
 * put next to what its opponents did in the same matches, read from the kills
 * and plants alone, so it needs no replay data and can't be out of date.
 *
 * A round is read twice, once from each team's side (`flip`), so both numbers
 * follow the same rule. Pure except the loaders at the end; covered by
 * scripts/team-tests/overview.ts.
 */
import type { PrismaClient } from "@prisma/client";
import { findingDef } from "@/lib/findings/catalog";
import { findingsStamp, getFindings } from "@/lib/findings/persist";
import { createSideResolver, otherSide, type Side } from "@/lib/utils/sideSplit";
import { TRADE_S, buyKind, type BuyKind } from "./antistrat";
import { canManageRivals, rivalSideInMatch, type FinalSide, type TeamRoleName } from "./roster";
import type { RivalRow } from "./rival-list";
import { PERCENT_FROM } from "./prep";
import { TEAM_DECISIONS, afterPlant, isPistolRound, type Record2, type TeamFindingRow, type TeamFindingSummary, type TeamMatchInput } from "./stats";
import { wilsonLow } from "./wilson";

/** Newest matches the overview and the roster read: about a month of a team's play. */
export const OVERVIEW_MATCHES = 15;
/** Tries both teams need before a difference is worth a training. */
export const MIN_TRIES = 20;
/** One-sided 90%: one training on a false alarm is cheap, never training the real one is not. */
const Z = 1.28;
/** One-sided 97.5% for a side of a single map. */
const Z_MAP = 1.96;
/** Seconds of play before the moment the replay opens at. */
const LEAD_S = 4;
/** Freeze time; the overview doesn't decode replay data just to find its exact end. */
const FREEZE_S = 15;
/** Players of advantage that should win a round. */
const BIG_LEAD = 2;

export type TopicKey = "retake" | "lead" | "firstKill" | "trade" | "pistol" | "force" | "postPlant";

/** A round as one of the two teams played it. */
export interface PlayedRound {
  matchId: string;
  number: number;
  side: Side;
  won: boolean;
  buy: BuyKind;
  theirBuy: BuyKind;
  tickRate: number;
  startTick: number;
  endTick: number;
  plantTick: number | null;
  us: ReadonlySet<string>;
  them: ReadonlySet<string>;
  /** In tick order. */
  kills: Array<{ tick: number; attackerSteamId: string; victimSteamId: string }>;
}

/** The same round as the other team played it. */
export const flip = (r: PlayedRound): PlayedRound => ({
  ...r,
  side: otherSide(r.side),
  won: !r.won,
  buy: r.theirBuy,
  theirBuy: r.buy,
  us: r.them,
  them: r.us,
});

/** One chance a team had in a round, whether it took it, and when it happened. */
export interface Try {
  key: TopicKey;
  won: boolean;
  tick: number;
}

/** When the team first led by `BIG_LEAD` players for longer than a trade takes; null = never. */
export function bigLeadTick(r: PlayedRound): number | null {
  const dead = new Set<string>();
  const lead = () => [...dead].reduce((n, id) => n + (r.them.has(id) ? 1 : -1), 0);
  let since: number | null = null;
  for (const k of r.kills) {
    if (since != null && k.tick - since >= TRADE_S * r.tickRate) return since;
    if (r.us.has(k.victimSteamId) || r.them.has(k.victimSteamId)) dead.add(k.victimSteamId);
    since = lead() >= BIG_LEAD ? (since ?? k.tick) : null;
  }
  return since != null && r.endTick - since >= TRADE_S * r.tickRate ? since : null;
}

/**
 * Deaths to the enemy, and whether a teammate killed the killer in time; exit
 * frags after the round don't count. Five seconds, as KAST, the loss reasons
 * and HLTV count a trade: pros come out near 20%, the number a coach knows.
 * A player's report counts the stricter `TRADE_WINDOW_S` (3 s).
 */
export function deathsOf(r: PlayedRound, windowS = TRADE_S): Array<{ steamId: string; tick: number; traded: boolean }> {
  const kills = r.kills.filter((k) => k.tick <= r.endTick);
  return kills
    .filter((k) => r.us.has(k.victimSteamId) && r.them.has(k.attackerSteamId))
    .map((d) => ({
      steamId: d.victimSteamId,
      tick: d.tick,
      traded: kills.some((k) => k.victimSteamId === d.attackerSteamId && r.us.has(k.attackerSteamId) && k.tick > d.tick && k.tick - d.tick <= windowS * r.tickRate),
    }));
}

/** The kill that opened the round; falls and team kills are nobody's. */
export const openingKill = (r: PlayedRound) =>
  r.kills.find((k) => (r.us.has(k.attackerSteamId) && r.them.has(k.victimSteamId)) || (r.them.has(k.attackerSteamId) && r.us.has(k.victimSteamId)));

/** The player's first duels of the round by side. */
export function openingsBySide(rounds: PlayedRound[], steamId: string): Record<Side, Record2> {
  const out = { CT: { played: 0, won: 0 }, T: { played: 0, won: 0 } };
  for (const r of rounds) {
    const k = openingKill(r);
    if (k?.attackerSteamId !== steamId && k?.victimSteamId !== steamId) continue;
    out[r.side].played++;
    if (k.attackerSteamId === steamId) out[r.side].won++;
  }
  return out;
}

export function triesOf(r: PlayedRound): Try[] {
  const out: Try[] = [];
  const live = r.startTick + FREEZE_S * r.tickRate;
  if (isPistolRound(r.number)) out.push({ key: "pistol", won: r.won, tick: live });
  if (r.buy === "force") out.push({ key: "force", won: r.won, tick: live });

  const first = openingKill(r);
  if (first) out.push({ key: "firstKill", won: r.us.has(first.attackerSteamId), tick: first.tick });
  for (const d of deathsOf(r)) out.push({ key: "trade", won: d.traded, tick: d.tick });
  const lead = bigLeadTick(r);
  if (lead != null) out.push({ key: "lead", won: r.won, tick: lead });

  if (r.plantTick != null) {
    // Two or more behind at the plant: the round was decided before it (the rule of `lossReason`). A save is no retake.
    const { aliveAtPlant, saved } = afterPlant(r.plantTick, r.kills, r.us);
    const inIt = aliveAtPlant > 0 && aliveAtPlant >= afterPlant(r.plantTick, r.kills, r.them).aliveAtPlant - 1;
    if (inIt && (r.side === "T" || r.won || !saved)) out.push({ key: r.side === "T" ? "postPlant" : "retake", won: r.won, tick: r.plantTick });
  }
  return out;
}

export interface Moment {
  matchId: string;
  round: number;
  tick: number;
}

export interface Topic {
  key: TopicKey;
  us: Record2;
  them: Record2;
  /** Our last five matches. */
  recent: Record2;
  /** Our maps, the weakest first. */
  maps: Array<Record2 & { map: string }>;
  /** Rounds where we missed it, newest match first, each once. */
  missed: Moment[];
}

export interface PlayedMatch {
  matchId: string;
  map: string;
  rounds: PlayedRound[];
}

const TOPICS: TopicKey[] = ["retake", "firstKill", "lead", "trade", "pistol", "force", "postPlant"];
const share = (r: Record2) => (r.played > 0 ? r.won / r.played : 0);
const add = (r: Record2, won: boolean) => {
  r.played++;
  if (won) r.won++;
};

/** `matches` newest first. */
export function buildTopics(matches: PlayedMatch[]): Topic[] {
  const topics = new Map(
    TOPICS.map((key) => [key, { key, us: { played: 0, won: 0 }, them: { played: 0, won: 0 }, recent: { played: 0, won: 0 }, maps: new Map<string, Record2>(), missed: [] as Moment[] }])
  );
  matches.forEach((m, i) => {
    for (const r of m.rounds) {
      for (const tr of triesOf(r)) {
        const topic = topics.get(tr.key)!;
        add(topic.us, tr.won);
        if (i < 5) add(topic.recent, tr.won);
        const map = topic.maps.get(m.map) ?? { played: 0, won: 0 };
        topic.maps.set(m.map, map);
        add(map, tr.won);
        if (!tr.won && !topic.missed.some((x) => x.matchId === m.matchId && x.round === r.number)) {
          topic.missed.push({ matchId: m.matchId, round: r.number, tick: Math.max(r.startTick, tr.tick - LEAD_S * r.tickRate) });
        }
      }
      for (const tr of triesOf(flip(r))) add(topics.get(tr.key)!.them, tr.won);
    }
  });
  return [...topics.values()].map((x) => ({
    ...x,
    maps: [...x.maps].map(([map, r]) => ({ map, ...r })).sort((a, b) => share(a) - share(b) || b.played - a.played),
  }));
}

/** One side's gain is the other's loss (a pistol, the first kill): compared with an even split. */
const ZERO_SUM: ReadonlySet<TopicKey> = new Set(["pistol", "firstKill"]);

/** Both teams had enough tries to compare them. */
export const testable = (t: Topic) => t.us.played >= MIN_TRIES && t.them.played >= MIN_TRIES;

/** Whether "no gap found" is an answer: at least half of the topics had enough tries on both sides. */
export const enoughRounds = (topics: Topic[]) => topics.filter(testable).length * 2 >= TOPICS.length;

const low = (r: Record2, z = Z) => wilsonLow(r.won, r.played, z);
const high = (r: Record2, z = Z) => 1 - wilsonLow(r.played - r.won, r.played, z);
/** Newcombe: is `a` still above `b` after both margins? */
const beats = (a: Record2, b: Record2, z = Z) => share(a) - share(b) > Math.hypot(share(a) - low(a, z), high(b, z) - share(b));

/** -1: we do it worse than our opponents by more than chance explains, 1: better, 0: can't tell. */
export function verdict(t: Topic): -1 | 0 | 1 {
  if (!testable(t)) return 0;
  if (ZERO_SUM.has(t.key)) return high(t.us) < 0.5 ? -1 : low(t.us) > 0.5 ? 1 : 0;
  return beats(t.them, t.us) ? -1 : beats(t.us, t.them) ? 1 : 0;
}

/** Better than them and more often than not: 10% of deaths traded is no strength, even when they trade 7%. */
export const isStrength = (t: Topic) => verdict(t) === 1 && share(t.us) >= 0.5;

/** How far behind our opponents we are; half of it in a duel, where every loss of ours is a win of theirs. */
const gap = (t: Topic) => (share(t.them) - share(t.us)) / (ZERO_SUM.has(t.key) ? 2 : 1);

/**
 * Up to three things to train, the biggest gap first; only what is certain.
 * The rest stay as plain numbers: what can be compared first, then by how far
 * behind we are. Our post-plant is our opponents' retake seen from the other
 * side, so the same rounds never make two trainings.
 */
export function splitTopics(topics: Topic[], max = 3): { train: Topic[]; rest: Topic[] } {
  const worse = topics.filter((t) => verdict(t) === -1).sort((a, b) => gap(b) - gap(a));
  const train = worse.filter((t) => t.key !== "postPlant" || !worse.some((x) => x.key === "retake")).slice(0, max);
  const rest = topics.filter((t) => !train.includes(t) && t.us.played > 0);
  return { train, rest: rest.sort((a, b) => Number(testable(b)) - Number(testable(a)) || gap(b) - gap(a)) };
}

export type StepKey = "firstKill" | "plant" | "postPlant" | "noPlant" | "retake";

/** A side, on every map or on one, that costs us the match. */
export interface SideLeak {
  side: Side;
  /** Null: on every map. */
  map: string | null;
  /** Rounds won on it, ours and our opponents' when they played it against us. */
  us: Record2;
  them: Record2;
  /** Our other side; of one map: the same side on our other maps. */
  other: Record2;
  /** Rounds we lost on it, of all we lost. */
  lost: { here: number; all: number };
  /** Lost rounds by when they were lost: before a bomb went down, or after it. */
  lostAt: { before: number; after: number };
  /** The round step by step; `worse` = surely behind our opponents in it. */
  steps: Array<{ key: StepKey; us: Record2; them: Record2; worse: boolean }>;
  maps: Array<Record2 & { map: string }>;
  /** Lost rounds we had money for, newest match first. */
  missed: Moment[];
}

const count = (rounds: PlayedRound[], won: (r: PlayedRound) => boolean): Record2 => ({ played: rounds.length, won: rounds.filter(won).length });
const triesIn = (rounds: PlayedRound[], key: TopicKey): Record2 => {
  const tries = rounds.flatMap(triesOf).filter((x) => x.key === key);
  return { played: tries.length, won: tries.filter((x) => x.won).length };
};

/** Where a lost round slipped: the last time the count of living players tipped to them. */
export function slipTick(r: PlayedRound): number {
  let lead = 0;
  let tick: number | null = null;
  for (const k of r.kills) {
    if (k.tick > r.endTick) break;
    if (r.us.has(k.victimSteamId)) lead--;
    else if (r.them.has(k.victimSteamId)) lead++;
    if (lead >= 0) tick = null;
    else tick ??= k.tick;
  }
  return tick ?? r.plantTick ?? r.startTick + FREEZE_S * r.tickRate;
}

/** Rounds lost beyond an even split. */
const sideCost = (r: Record2) => (0.5 - share(r)) * r.played;

/**
 * The side that costs us the most rounds, when that is certain: surely under
 * half of its rounds, and surely worse than what we do elsewhere (our other
 * side; for one map, that side on the other maps). A single map has to pass a
 * stricter test: with ten of them compared, one is bound to look bad. Null
 * when nothing stands out or there are too few rounds to tell.
 */
export function sideLeak(matches: PlayedMatch[]): SideLeak | null {
  const all = matches.flatMap((m) => m.rounds.map((r) => ({ r, map: m.map })));
  const maps = [...new Set(matches.map((m) => m.map))];
  const won = (r: PlayedRound) => r.won;
  const on = (side: Side, map: string | null = null) => all.filter((x) => x.r.side === side && (!map || x.map === map)).map((x) => x.r);
  const found = (["T", "CT"] as const).flatMap((side) =>
    [null, ...(maps.length > 1 ? maps : [])].flatMap((map) => {
      const us = count(on(side, map), won);
      const other = map ? count(all.filter((x) => x.r.side === side && x.map !== map).map((x) => x.r), won) : count(on(otherSide(side)), won);
      const z = map ? Z_MAP : Z;
      const certain = us.played >= MIN_TRIES && other.played >= MIN_TRIES && high(us, z) < 0.5 && beats(other, us, z);
      return certain ? [{ side, map, us, other }] : [];
    })
  );
  const worst = found.sort((a, b) => sideCost(b.us) - sideCost(a.us))[0];
  if (!worst) return null;

  const { side, map, us } = worst;
  const ours = on(side, map);
  const theirs = on(otherSide(side), map).map(flip);
  const step = (key: StepKey, of: (rounds: PlayedRound[]) => Record2) => {
    const [mine, his] = [of(ours), of(theirs)];
    return { key, us: mine, them: his, worse: mine.played >= PERCENT_FROM && his.played >= PERCENT_FROM && beats(his, mine) };
  };
  const planted = (r: PlayedRound) => r.plantTick != null;
  const lostRounds = ours.filter((r) => !r.won);
  return {
    ...worst,
    them: count(theirs, won),
    lost: { here: us.played - us.won, all: all.filter((x) => !x.r.won).length },
    lostAt: { before: lostRounds.filter((r) => !planted(r)).length, after: lostRounds.filter(planted).length },
    steps: [
      step("firstKill", (rs) => triesIn(rs, "firstKill")),
      side === "T" ? step("plant", (rs) => count(rs, planted)) : step("noPlant", (rs) => count(rs, (r) => !planted(r))),
      side === "T" ? step("postPlant", (rs) => triesIn(rs, "postPlant")) : step("retake", (rs) => triesIn(rs, "retake")),
    ],
    maps: map ? [] : maps.map((m) => ({ map: m, ...count(on(side, m), won) })).sort((a, b) => share(a) - share(b) || b.played - a.played),
    missed: lostRounds
      .filter((r) => r.buy !== "eco")
      .map((r) => ({ matchId: r.matchId, round: r.number, tick: Math.max(r.startTick, slipTick(r) - LEAD_S * r.tickRate) })),
  };
}

/** Rounds a topic costs us next to our opponents; about four deaths make a round. */
const topicCost = (t: Topic) => gap(t) * t.us.played * (t.key === "trade" ? 0.25 : 1);

/** What costs us the most: a weak side when it takes more rounds than the first training does. */
export const leakLeads = (leak: SideLeak | null, train: Topic[]): boolean =>
  leak != null && (train.length === 0 || sideCost(leak.us) >= Math.max(...train.map(topicCost)));

/** Clearly below the team's own average on that side, not just two unlucky rounds. */
export const clearlyBelow = (r: Record2, average: Record2) =>
  r.played > 0 && average.played > r.played && 1 - wilsonLow(r.played - r.won, r.played, Z) < share(average);

/**
 * The rival to get ready for: the one the captain picked; without a pick the
 * newest demos of a team we haven't met since. With nobody new, the last rival
 * we have demos of.
 */
export function rivalToPrepare<T extends RivalRow>(rows: T[]): { rival: T; next: boolean } | null {
  const pinned = rows.find((r) => r.pinned);
  if (pinned) return { rival: pinned, next: true };
  const withDemos = rows.filter((r) => r.demos > 0 || r.busy > 0).sort((a, b) => (b.lastDemo ?? "").localeCompare(a.lastDemo ?? ""));
  const next = withDemos.find((r) => r.busy > 0 || !r.lastMeeting || (r.lastDemo ?? "") > r.lastMeeting.date);
  const rival = next ?? withDemos[0];
  return rival ? { rival, next: next != null } : null;
}

/**
 * Where /team-analysis leads now: the rivals of a team whose owner or coach can
 * move the old folders in. Someone who can't move them keeps the old screen
 * (null), so nothing they have goes missing. `teams` newest first.
 */
export function oldScreenTarget(teams: Array<{ id: string; role: TeamRoleName }>, hasOld: boolean): string | null {
  const own = teams.find((x) => canManageRivals(x.role));
  if (own) return `/team/${own.id}/rivals`;
  if (hasOld) return null;
  return teams.length > 0 ? `/team/${teams[0].id}/rivals` : "/team";
}

/** A finding with the moment it happened at. */
export type TeamMoment = TeamFindingRow & { roundNumber: number; tick: number };

/**
 * The moments behind each line of the mistakes, newest match first: exactly
 * the ones `buildTeamDashboard` counts, so a decision of the whole team is
 * watched once. `matches` newest first.
 */
export function mistakeMoments(matches: PlayedMatch[], findings: ReadonlyMap<string, TeamMoment[]>, roster: string[]): Map<string, Moment[]> {
  const out = new Map<string, Moment[]>();
  const inRoster = new Set(roster);
  for (const m of matches) {
    const tickRate = m.rounds[0]?.tickRate ?? 64;
    const ours = m.rounds[0]?.us;
    const decided = new Set<string>();
    for (const f of [...(findings.get(m.matchId) ?? [])].sort((a, b) => a.tick - b.tick)) {
      if (!inRoster.has(f.steamId) || !ours?.has(f.steamId)) continue;
      if (TEAM_DECISIONS.has(f.type)) {
        const key = `${f.type}|${f.roundNumber}`;
        if (decided.has(key)) continue;
        decided.add(key);
      }
      out.set(f.type, [...(out.get(f.type) ?? []), { matchId: m.matchId, round: f.roundNumber, tick: Math.max(0, f.tick - LEAD_S * tickRate) }]);
    }
  }
  return out;
}

const TEAM_CATEGORIES = new Set(["teamplay", "utility", "economy", "positioning"]);

/** Mistakes a team fixes together first, then each player's own; by how much they cost and how often. */
export function rankMistakes(rows: TeamFindingSummary[]): TeamFindingSummary[] {
  const cost = (f: TeamFindingSummary) => f.count * findingDef(f.type).weight;
  return [...rows].sort((a, b) => Number(TEAM_CATEGORIES.has(b.category)) - Number(TEAM_CATEGORIES.has(a.category)) || cost(b) - cost(a));
}

// ─── From the DB ─────────────────────────────────────────

/** Name of the scouted rival on the other side, else the players' nicks. */
export function opponentOf(others: Array<{ steamId: string; name: string }>, rivals: Array<{ name: string; steamIds: string[] }>): { name: string; rival: boolean } {
  const players = others.map((p) => ({ steamId: p.steamId, team: "CT" as const }));
  const rival = rivals.find((r) => r.steamIds.length > 0 && rivalSideInMatch(players, r.steamIds));
  return rival ? { name: rival.name, rival: true } : { name: others.map((p) => p.name).join(", "), rival: false };
}

export interface OverviewMatch {
  input: TeamMatchInput;
  played: PlayedMatch;
  others: Array<{ steamId: string; name: string }>;
}

/** The matches with their rounds, newest first; no replay data is decoded. */
export async function loadOverviewMatches(prisma: PrismaClient, heads: Array<{ id: string; teamSide: FinalSide }>): Promise<OverviewMatch[]> {
  if (heads.length === 0) return [];
  const sideOf = new Map(heads.map((h) => [h.id, h.teamSide]));
  const rows = await prisma.match.findMany({
    where: { id: { in: [...sideOf.keys()] } },
    orderBy: { date: "desc" },
    select: {
      id: true,
      map: true,
      date: true,
      tickRate: true,
      scoreCT: true,
      scoreT: true,
      rounds: {
        orderBy: { number: "asc" },
        select: {
          number: true,
          winner: true,
          ctScore: true,
          tScore: true,
          startTick: true,
          endTick: true,
          ctEquipVal: true,
          tEquipVal: true,
          bombs: { where: { type: "PLANTED" }, orderBy: { tick: "asc" }, take: 1, select: { tick: true } },
          kills: { orderBy: { tick: "asc" }, select: { tick: true, attackerSteamId: true, victimSteamId: true } },
        },
      },
      players: {
        select: {
          steamId: true,
          name: true,
          team: true,
          kills: true,
          deaths: true,
          assists: true,
          adr: true,
          hltvRating: true,
          firstKills: true,
          firstDeaths: true,
          clutchWins: true,
          clutchAttempts: true,
          utilityDamage: true,
          flashAssists: true,
        },
      },
    },
  });
  return rows.map((m) => {
    const teamSide = sideOf.get(m.id)!;
    const ours = m.players.filter((p) => p.team === teamSide);
    const others = m.players.filter((p) => p.team !== teamSide);
    const us = new Set(ours.map((p) => p.steamId));
    const them = new Set(others.map((p) => p.steamId));
    const sideIn = createSideResolver(m.rounds);
    const rounds: PlayedRound[] = [];
    for (const r of m.rounds) {
      const side = sideIn(teamSide, r.number);
      const won = r.winner === side;
      const before = rounds.at(-1);
      const equip = (s: Side) => (s === "CT" ? r.ctEquipVal : r.tEquipVal) / 5;
      const wonPistol = (mine: boolean) => before?.number === r.number - 1 && before.buy === "pistol" && before.won === mine;
      rounds.push({
        matchId: m.id,
        number: r.number,
        side,
        won,
        buy: buyKind(r.number, equip(side), wonPistol(true)),
        theirBuy: buyKind(r.number, equip(otherSide(side)), wonPistol(false)),
        tickRate: m.tickRate,
        startTick: r.startTick,
        endTick: r.endTick,
        plantTick: r.bombs[0]?.tick ?? null,
        us,
        them,
        kills: r.kills,
      });
    }
    // One rule for the team's screens: the roster shows the same trades as the overview.
    const deaths = rounds.flatMap((r) => deathsOf(r));
    return {
      others: others.map(({ steamId, name }) => ({ steamId, name })),
      played: { matchId: m.id, map: m.map, rounds },
      input: {
        matchId: m.id,
        map: m.map,
        date: m.date.toISOString(),
        teamSide,
        scoreCT: m.scoreCT,
        scoreT: m.scoreT,
        rounds: m.rounds.map((r, i) => ({
          number: r.number,
          winner: r.winner,
          ctScore: r.ctScore,
          tScore: r.tScore,
          planted: r.bombs.length > 0,
          ...(r.bombs[0] && r.kills.length > 0 ? afterPlant(r.bombs[0].tick, r.kills, rounds[i].us) : {}),
        })),
        players: m.players,
        trades: ours.map((p) => {
          const mine = deaths.filter((d) => d.steamId === p.steamId);
          return { steamId: p.steamId, deaths: mine.length, tradedDeaths: mine.filter((d) => d.traded).length, tradeChances: 0, tradesMade: 0 };
        }),
        findings: [],
      },
    };
  });
}

/** Longest the mistakes wait for old matches to be analysed again; the next visit does the rest. */
const REFRESH_MS = 5_000;
/** Matches being rebuilt now: a rebuild decodes the whole replay, so teammates opening the screen share one. */
const rebuilding = new Map<string, Promise<unknown>>();

async function rebuild(prisma: PrismaClient, id: string): Promise<void> {
  const job =
    rebuilding.get(id) ??
    getFindings(prisma, id)
      .catch((err) => console.error(`[team] findings match=${id}`, err))
      .finally(() => rebuilding.delete(id));
  rebuilding.set(id, job);
  await job;
}

/**
 * Findings of the matches whose findings are current, by match. Outdated ones
 * are rebuilt first, as every report does; what doesn't fit in the time is
 * left out rather than shown with old numbers.
 */
export async function loadCurrentFindings(prisma: PrismaClient, matchIds: string[]): Promise<Map<string, TeamMoment[]>> {
  const isCurrent = { id: { in: matchIds }, findingsVersion: findingsStamp() };
  const current = new Set((await prisma.match.findMany({ where: isCurrent, select: { id: true } })).map((m) => m.id));
  const until = Date.now() + REFRESH_MS;
  for (const id of matchIds) {
    if (current.has(id)) continue;
    if (Date.now() > until) break;
    await rebuild(prisma, id);
  }
  const fresh = await prisma.match.findMany({
    where: isCurrent,
    select: { id: true, findings: { select: { steamId: true, type: true, category: true, severity: true, roundNumber: true, tick: true } } },
  });
  return new Map(fresh.map((m) => [m.id, m.findings]));
}
