/** Database side of /compare. Only the viewer's own uploads are ever read. */
import type { Team_Side } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { loadLiveStarts } from "@/lib/findings/persist";
import { fmtRoundTime } from "@/lib/findings/clock";
import { buildSituations } from "@/lib/findings/situations";
import { resolvePlayer } from "@/lib/progress/identity";
import type { CompareMatch, SharedMatch } from "@/lib/match/compare";
import { buildDuo, type DuoHalf } from "@/lib/match/duo";
import { TRADE_WINDOW_S } from "@/lib/analysis/tactics";
import { createSideResolver } from "@/lib/utils/sideSplit";

/** Shared matches read round by round; older ones are one line each. */
const DETAILED_MATCHES = 5;
/** Latest matches of each player whose other players stand on the axes. */
const CROWD_MATCHES = 10;

const ownUploads = (userId: string) => ({ upload: { kind: "PLAYER" as const, userId } });

export interface PlayerSummary {
  steamId: string;
  name: string;
  matches: number;
  kd: number;
  rating: number;
  /** Latest match they were seen in. */
  map: string;
  date: Date;
}

/** Everyone in the viewer's demos (the latest seen first, then the most frequent) and which of them is the viewer. */
export async function loadPlayers(user: {
  id: string;
  steamId: string | null;
  faceitNickname: string | null;
}): Promise<{ players: PlayerSummary[]; me: string | null }> {
  const rows = await prisma.matchPlayer.findMany({
    where: { match: ownUploads(user.id) },
    select: {
      steamId: true, name: true, kills: true, deaths: true, hltvRating: true,
      match: { select: { id: true, map: true, date: true } },
    },
    orderBy: { match: { date: "desc" } },
  });
  const players = new Map<string, PlayerSummary & { kills: number; deaths: number; ratings: number }>();
  for (const r of rows) {
    let p = players.get(r.steamId);
    if (!p) {
      p = {
        steamId: r.steamId, name: r.name, matches: 0, kd: 0, rating: 0,
        map: r.match.map, date: r.match.date, kills: 0, deaths: 0, ratings: 0,
      };
      players.set(r.steamId, p);
    }
    p.matches++;
    p.kills += r.kills;
    p.deaths += r.deaths;
    p.ratings += r.hltvRating;
  }
  const list = [...players.values()]
    .map(({ kills, deaths, ratings, ...p }) => ({ ...p, kd: kills / Math.max(1, deaths), rating: ratings / p.matches }))
    .sort((a, b) => b.date.getTime() - a.date.getTime() || b.matches - a.matches || a.name.localeCompare(b.name));
  const { steamId } = resolvePlayer({
    sessionSteamId: user.steamId,
    faceitNickname: user.faceitNickname,
    appearances: rows.map((r) => ({ steamId: r.steamId, name: r.name, date: r.match.date.toISOString() })),
    totalMatches: new Set(rows.map((r) => r.match.id)).size,
  });
  return { players: list, me: steamId };
}

const rowSelect = {
  steamId: true, name: true, team: true,
  kills: true, deaths: true, adr: true, hltvRating: true, hsPercent: true,
  utilityDamage: true, flashAssists: true, firstKills: true, firstDeaths: true,
  clutchWins: true, clutchAttempts: true,
  match: {
    select: {
      id: true, map: true, date: true, scoreCT: true, scoreT: true, findingsVersion: true, tickRate: true,
      _count: { select: { rounds: true } },
    },
  },
} as const;

async function loadRows(userId: string, steamIds: string[]) {
  return prisma.matchPlayer.findMany({
    where: { steamId: { in: steamIds }, match: ownUploads(userId) },
    select: rowSelect,
    orderBy: { match: { date: "desc" } },
  });
}
export type PlayerRow = Awaited<ReturnType<typeof loadRows>>[number];

/** Both players' matches in the viewer's library, latest first. */
export async function loadPair(userId: string, a: string, b: string): Promise<{ a: PlayerRow[]; b: PlayerRow[] }> {
  const rows = await loadRows(userId, [a, b]);
  return { a: rows.filter((r) => r.steamId === a), b: rows.filter((r) => r.steamId === b) };
}

/** Everyone else in the latest matches of either player, one list of matches per player. */
export async function loadCrowd(a: PlayerRow[], b: PlayerRow[]): Promise<CompareMatch[][]> {
  const matchIds = new Set([a, b].flatMap((rows) => rows.slice(0, CROWD_MATCHES).map((r) => r.match.id)));
  const rows = await prisma.matchPlayer.findMany({
    where: { matchId: { in: [...matchIds] }, steamId: { notIn: [a[0].steamId, b[0].steamId] } },
    select: rowSelect,
  });
  const matches = await loadCompareMatches(rows);
  const of = new Map<string, CompareMatch[]>();
  rows.forEach((r, i) => of.set(r.steamId, [...(of.get(r.steamId) ?? []), matches[i]]));
  return [...of.values()];
}

/** Adds the stored analyses to the scoreboard rows of any players; stored numbers are read as they are. */
export async function loadCompareMatches(rows: PlayerRow[]): Promise<CompareMatch[]> {
  if (rows.length === 0) return [];
  const where = {
    steamId: { in: [...new Set(rows.map((r) => r.steamId))] },
    matchId: { in: [...new Set(rows.map((r) => r.match.id))] },
  };
  const keyOf = (r: { matchId: string; steamId: string }) => `${r.matchId}:${r.steamId}`;
  const [mech, aim, tactics, findings] = await Promise.all([
    prisma.mechanicsStats.findMany({
      where,
      select: { matchId: true, steamId: true, firstShots: true, firstShotsMoving: true, firstShotHits: true, hits: true, headHits: true },
    }),
    prisma.aimStats.findMany({
      where,
      select: { matchId: true, steamId: true, crosshairSamples: true, crosshairMedianDeg: true, peeks: true, peeksWon: true },
    }),
    prisma.tacticsStats.findMany({
      where,
      select: { matchId: true, steamId: true, deaths: true, tradedDeaths: true, tradeChances: true, tradesMade: true },
    }),
    prisma.finding.findMany({
      where,
      select: { id: true, matchId: true, type: true, steamId: true, roundNumber: true, tick: true, roundTime: true, costly: true },
    }),
  ]);
  const byKey = <T extends { matchId: string; steamId: string }>(list: T[]) => new Map(list.map((x) => [keyOf(x), x]));
  const [mechOf, aimOf, tacticsOf] = [byKey(mech), byKey(aim), byKey(tactics)];
  const findingsOf = new Map<string, typeof findings>();
  for (const f of findings) findingsOf.set(keyOf(f), [...(findingsOf.get(keyOf(f)) ?? []), f]);

  return rows.map((r): CompareMatch => {
    const id = keyOf({ matchId: r.match.id, steamId: r.steamId });
    // Which situations were costly doesn't depend on the kills or plants.
    const situations = () =>
      buildSituations(findingsOf.get(id) ?? [], { tickRate: r.match.tickRate, kills: [], plants: new Map() }, r.steamId);
    return {
      rounds: r.match._count.rounds,
      kills: r.kills, deaths: r.deaths, adr: r.adr, utilityDamage: r.utilityDamage, flashAssists: r.flashAssists,
      firstKills: r.firstKills, firstDeaths: r.firstDeaths, clutchWins: r.clutchWins, clutchAttempts: r.clutchAttempts,
      costly: r.match.findingsVersion ? situations().costly.length : null,
      mech: mechOf.get(id) ?? null,
      aim: aimOf.get(id) ?? null,
      tactics: tacticsOf.get(id) ?? null,
    };
  });
}

export interface Duel {
  round: number;
  tick: number;
  /** Game clock ("1:15", "C4 0:31"); null when the match's findings are missing or out of date. */
  clock: string | null;
  weapon: string;
  headshot: boolean;
  winner: "a" | "b";
}

export interface SharedMatchView extends SharedMatch {
  id: string;
  map: string;
  date: Date;
  /** Final score from the first player's side. */
  score: { own: number; opp: number };
  /** Latest matches only: every round of both, and the duels when they were opponents. */
  detail: { halves: DuoHalf[]; duels: Duel[] } | null;
}

/** Matches both played, latest first. */
export async function loadShared(a: PlayerRow[], b: PlayerRow[]): Promise<SharedMatchView[]> {
  const other = new Map(b.map((r) => [r.match.id, r]));
  const pairs = a.flatMap((r) => {
    const o = other.get(r.match.id);
    return o ? [{ a: r, b: o }] : [];
  });
  if (pairs.length === 0) return [];
  const [idA, idB] = [pairs[0].a.steamId, pairs[0].b.steamId];
  const against = (p: { a: { team: Team_Side }; b: { team: Team_Side } }) => p.a.team !== p.b.team;
  const recent = pairs.slice(0, DETAILED_MATCHES).map((p) => p.a.match.id);
  const both = [idA, idB];

  const [duelKills, rounds, teams, clocks] = await Promise.all([
    prisma.kill.findMany({
      where: {
        attackerSteamId: { in: both },
        victimSteamId: { in: both },
        round: { matchId: { in: pairs.filter(against).map((p) => p.a.match.id) } },
      },
      select: { attackerSteamId: true, victimSteamId: true, round: { select: { matchId: true } } },
    }),
    prisma.round.findMany({
      where: { matchId: { in: recent } },
      orderBy: { number: "asc" },
      select: {
        matchId: true, number: true, winner: true, ctScore: true, tScore: true,
        kills: {
          where: { OR: [{ attackerSteamId: { in: both } }, { victimSteamId: { in: both } }] },
          orderBy: { tick: "asc" },
          select: { tick: true, attackerSteamId: true, victimSteamId: true, weapon: true, headshot: true, isFirstKill: true },
        },
        bombs: { where: { type: "PLANTED" }, select: { tick: true } },
      },
    }),
    prisma.matchPlayer.findMany({ where: { matchId: { in: recent } }, select: { matchId: true, steamId: true, team: true } }),
    Promise.all(
      pairs.slice(0, DETAILED_MATCHES).filter(against).map(async (p) => {
        const { id } = p.a.match;
        const duels = await prisma.round.findMany({
          where: { matchId: id, kills: { some: { attackerSteamId: { in: both }, victimSteamId: { in: both } } } },
          select: { number: true },
        });
        return [id, (await loadLiveStarts(prisma, id, duels.map((r) => r.number))).startOf] as const;
      })
    ),
  ]);
  const startsOf = new Map(clocks);
  const line = (r: PlayerRow) => ({ rating: r.hltvRating, kills: r.kills, deaths: r.deaths });

  return pairs.map((p): SharedMatchView => {
    const { id, map, date, scoreCT, scoreT, tickRate } = p.a.match;
    const mine = rounds.filter((r) => r.matchId === id);
    const killsOf = (attacker: string) =>
      duelKills.filter((k) => k.round.matchId === id && k.attackerSteamId === attacker && k.victimSteamId !== attacker).length;
    return {
      id, map, date,
      score: p.a.team === "CT" ? { own: scoreCT, opp: scoreT } : { own: scoreT, opp: scoreCT },
      a: line(p.a),
      b: line(p.b),
      opponents: against(p),
      duels: { a: killsOf(idA), b: killsOf(idB) },
      detail: !recent.includes(id)
        ? null
        : {
            duels: mine.flatMap((r) =>
              r.kills
                .filter((k) => k.attackerSteamId !== k.victimSteamId && both.includes(k.attackerSteamId) && both.includes(k.victimSteamId))
                .map((k): Duel => {
                  const start = startsOf.get(id)?.get(r.number);
                  const at = (tick: number) => (tick - (start ?? 0)) / tickRate;
                  return {
                    round: r.number, tick: k.tick, weapon: k.weapon, headshot: k.headshot,
                    clock: start != null ? fmtRoundTime(at(k.tick), r.bombs[0] ? at(r.bombs[0].tick) : null) : null,
                    winner: k.attackerSteamId === idA ? "a" : "b",
                  };
                })
            ),
            halves: buildDuo({
              tickRate, a: idA, b: idB, tradeWindow: TRADE_WINDOW_S, rounds: mine,
              teamOf: new Map(teams.filter((p) => p.matchId === id).map((p) => [p.steamId, p.team])),
              sideAt: createSideResolver(mine),
            }),
          },
    };
  });
}
