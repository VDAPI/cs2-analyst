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
import { TRADE_WINDOW_S } from "@/lib/analysis/tactics";
import { findingDef } from "@/lib/findings/catalog";
import { findingsStamp, getFindings } from "@/lib/findings/persist";
import { createSideResolver, otherSide, type ScoredRound, type Side } from "@/lib/utils/sideSplit";
import { TRADE_S, buyKind, type BuyKind } from "./antistrat";
import { canManageRivals, rivalSideInMatch, type FinalSide, type TeamRoleName } from "./roster";
import type { RivalRow } from "./rival-list";
import { afterPlant, isPistolRound, type Record2, type TeamFindingRow, type TeamFindingSummary, type TeamMatchInput } from "./stats";
import { PERCENT_FROM } from "./prep";
import { wilsonLow } from "./wilson";

/** Newest matches the overview and the roster read: about a month of a team's play. */
export const OVERVIEW_MATCHES = 15;
/** Tries both teams need before a difference is worth a training. */
export const MIN_TRIES = 20;
/** Behind the opponents by this share a small sample is worth a look, though it proves nothing. */
const CHECK_GAP = 0.15;
/** One-sided 90%: one training on a false alarm is cheap, never training the real one is not. */
const Z = 1.28;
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
 * Deaths to the enemy, and whether a teammate killed the killer in time. The
 * rule of `TacticsStats` (a player's report), so a team and its players read
 * the same number: exit frags after the round don't count.
 */
export function deathsOf(r: PlayedRound): Array<{ steamId: string; tick: number; traded: boolean }> {
  const kills = r.kills.filter((k) => k.tick <= r.endTick);
  return kills
    .filter((k) => r.us.has(k.victimSteamId) && r.them.has(k.attackerSteamId))
    .map((d) => ({
      steamId: d.victimSteamId,
      tick: d.tick,
      traded: kills.some((k) => k.victimSteamId === d.attackerSteamId && r.us.has(k.attackerSteamId) && k.tick > d.tick && k.tick - d.tick <= TRADE_WINDOW_S * r.tickRate),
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
    if (r.side === "T") out.push({ key: "postPlant", won: r.won, tick: r.plantTick });
    else {
      // The rule of `buildTeamDashboard`: a save or a round already lost 0v5 is no retake.
      const { aliveAtPlant, saved } = afterPlant(r.plantTick, r.kills, r.us);
      if (aliveAtPlant > 0 && (r.won || !saved)) out.push({ key: "retake", won: r.won, tick: r.plantTick });
    }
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

/** -1: we do it worse than our opponents by more than chance explains, 1: better, 0: can't tell. */
export function verdict(t: Topic): -1 | 0 | 1 {
  if (!testable(t)) return 0;
  const low = (r: Record2) => wilsonLow(r.won, r.played, Z);
  const high = (r: Record2) => 1 - wilsonLow(r.played - r.won, r.played, Z);
  if (ZERO_SUM.has(t.key)) return high(t.us) < 0.5 ? -1 : low(t.us) > 0.5 ? 1 : 0;
  // Newcombe: is the difference still there after both sides' margins?
  const beats = (a: Record2, b: Record2) => share(a) - share(b) > Math.hypot(share(a) - low(a), high(b) - share(b));
  return beats(t.them, t.us) ? -1 : beats(t.us, t.them) ? 1 : 0;
}

/** Better than them and more often than not: 10% of deaths traded is no strength, even when they trade 7%. */
export const isStrength = (t: Topic) => verdict(t) === 1 && share(t.us) >= 0.5;

/** How far behind our opponents we are; half of it in a duel, where every loss of ours is a win of theirs. */
const gap = (t: Topic) => (share(t.them) - share(t.us)) / (ZERO_SUM.has(t.key) ? 2 : 1);

/**
 * Up to three things to train, the biggest gap first. When nothing is certain,
 * `check` is the biggest gap that has too few tries to tell. The rest stay as
 * plain numbers: what can be compared first, then by how far behind we are.
 * Our post-plant is our opponents' retake seen from the other side, so the
 * same rounds never make two trainings.
 */
export function splitTopics(topics: Topic[], max = 3): { train: Topic[]; check: Topic | null; rest: Topic[] } {
  const worse = topics.filter((t) => verdict(t) === -1).sort((a, b) => gap(b) - gap(a));
  const train = worse.filter((t) => t.key !== "postPlant" || !worse.some((x) => x.key === "retake")).slice(0, max);
  const few = topics.filter((t) => !testable(t) && Math.min(t.us.played, t.them.played) >= PERCENT_FROM && gap(t) >= CHECK_GAP);
  const check = train.length > 0 ? null : (few.sort((a, b) => gap(b) - gap(a))[0] ?? null);
  const rest = topics.filter((t) => !train.includes(t) && t !== check && t.us.played > 0);
  return { train, check, rest: rest.sort((a, b) => Number(testable(b)) - Number(testable(a)) || gap(b) - gap(a)) };
}

/** Rounds to watch now: the misses of the newest matches that have any, up to `max`. */
export const newestMissed = (t: Topic, max = 8) => t.missed.slice(0, max);

export type MatchScores = Record<Side | "pistols", [won: number, lost: number]>;

/** Rounds won and lost on each side and in the pistols; null when the stored rounds don't add up to the score. */
export function sideScores(m: { teamSide: FinalSide; scoreCT: number; scoreT: number; rounds: ScoredRound[] }): MatchScores | null {
  const sideIn = createSideResolver(m.rounds);
  const out: MatchScores = { CT: [0, 0], T: [0, 0], pistols: [0, 0] };
  for (const r of m.rounds) {
    const side = sideIn(m.teamSide, r.number);
    const result = r.winner === side ? 0 : 1;
    out[side][result]++;
    if (isPistolRound(r.number)) out.pistols[result]++;
  }
  const [own, opp] = m.teamSide === "CT" ? [m.scoreCT, m.scoreT] : [m.scoreT, m.scoreCT];
  return out.CT[0] + out.T[0] === own && out.CT[1] + out.T[1] === opp ? out : null;
}

/** Clearly below the team's own average on that side, not just two unlucky rounds. */
export const clearlyBelow = (r: Record2, average: Record2) =>
  r.played > 0 && average.played > r.played && 1 - wilsonLow(r.played - r.won, r.played, Z) < share(average);

/**
 * The rival to get ready for: the newest demos of a team we haven't met since.
 * With nobody new, the last rival we have demos of.
 */
export function rivalToPrepare(rows: RivalRow[]): { rival: RivalRow; next: boolean } | null {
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
    const deaths = rounds.flatMap(deathsOf);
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
export async function loadCurrentFindings(prisma: PrismaClient, matchIds: string[]): Promise<Map<string, TeamFindingRow[]>> {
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
    select: { id: true, findings: { select: { steamId: true, type: true, category: true, severity: true, roundNumber: true } } },
  });
  return new Map(fresh.map((m) => [m.id, m.findings]));
}
