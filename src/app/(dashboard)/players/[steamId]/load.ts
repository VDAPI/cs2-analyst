import { after } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { resultFor } from "@/components/match";
import { findingsStamp, getFindings } from "@/lib/findings/persist";
import type { HistoryFinding, HistoryKill } from "@/lib/findings/player-history";
import { asRoleDefaults, resolve, type RoleCorrection } from "@/lib/roles/effective";
import type { Role, SideProfile } from "@/lib/roles/roles";
import { asProfile, asRole } from "@/lib/roles/view";
import { createSideResolver, type Side } from "@/lib/utils/sideSplit";

/** The only matches this page reads: the viewer's own, with this player in them. */
const playerMatches = (userId: string, steamId: string) => ({
  upload: { kind: "PLAYER" as const, userId },
  players: { some: { steamId } },
});

/** The player's scoreboard row of every match, newest first. */
export async function loadEntries(userId: string, steamId: string) {
  const rows = await prisma.matchPlayer.findMany({
    where: { steamId, match: playerMatches(userId, steamId) },
    include: {
      match: { select: { id: true, map: true, date: true, scoreCT: true, scoreT: true, _count: { select: { rounds: true } } } },
    },
    orderBy: { match: { date: "desc" } },
  });
  return rows.map(({ match, ...p }) => ({
    ...p,
    map: match.map,
    date: match.date,
    rounds: match._count.rounds,
    result: resultFor(p.team, match.scoreCT, match.scoreT),
    own: p.team === "CT" ? match.scoreCT : match.scoreT,
    enemy: p.team === "CT" ? match.scoreT : match.scoreCT,
  }));
}
export type Entry = Awaited<ReturnType<typeof loadEntries>>[number];

const ROUND = { id: true, number: true, winner: true, ctScore: true, tScore: true } as const;

/** Side of `steamId` per round, and whether two players were on one team. */
function sidesOf(rounds: Parameters<typeof createSideResolver>[0], players: Array<{ steamId: string; team: Side }>, steamId: string) {
  const team = new Map(players.map((p) => [p.steamId, p.team]));
  const sideAt = createSideResolver(rounds);
  const own = team.get(steamId) ?? "CT";
  return { team, sideAt, sideOf: (round: number) => sideAt(own, round) };
}

const vsEnemy = (team: Map<string, Side>, k: { attackerSteamId: string; victimSteamId: string }) =>
  k.attackerSteamId !== k.victimSteamId && team.get(k.attackerSteamId) !== team.get(k.victimSteamId);

const toHistoryKill = (
  roundNumber: number,
  k: {
    tick: number; attackerSteamId: string; attackerName: string; victimSteamId: string; victimName: string; weapon: string; headshot: boolean;
    attackerPosX: number; attackerPosY: number; attackerPosZ: number; victimPosX: number; victimPosY: number; victimPosZ: number;
  }
): HistoryKill => ({
  roundNumber,
  tick: k.tick,
  attackerSteamId: k.attackerSteamId,
  attackerName: k.attackerName,
  victimSteamId: k.victimSteamId,
  victimName: k.victimName,
  weapon: k.weapon,
  headshot: k.headshot,
  attackerPos: { x: k.attackerPosX, y: k.attackerPosY, z: k.attackerPosZ },
  victimPos: { x: k.victimPosX, y: k.victimPosY, z: k.victimPosZ },
});

const KILL = {
  tick: true, attackerSteamId: true, attackerName: true, victimSteamId: true, victimName: true, weapon: true, headshot: true,
  attackerPosX: true, attackerPosY: true, attackerPosZ: true, victimPosX: true, victimPosY: true, victimPosZ: true,
} as const satisfies Prisma.KillSelect;

const involving = (steamId: string) => ({ OR: [{ attackerSteamId: steamId }, { victimSteamId: steamId }] });

/**
 * The overview's matches with everything in it, from stored rows only.
 * Findings of an older analysis version are shown as they are (`stale`): a
 * rebuild takes seconds per match, so ten of them never run in one request.
 */
export async function loadWindow(matchIds: string[], steamId: string) {
  const [matches, findings] = await Promise.all([
    prisma.match.findMany({
      where: { id: { in: matchIds } },
      select: {
        id: true,
        map: true,
        tickRate: true,
        findingsVersion: true,
        players: {
          select: { steamId: true, team: true, kills: true, deaths: true, adr: true, kast: true, hsPercent: true, firstKills: true, utilityDamage: true },
        },
        rounds: {
          select: {
            ...ROUND,
            kills: { where: involving(steamId), select: KILL },
            bombs: { where: { type: "PLANTED" }, select: { tick: true } },
            players: { where: { steamId }, select: { damage: true } },
          },
        },
        mechanics: { where: { steamId }, omit: { moments: true, weapons: true } },
        aim: { where: { steamId }, omit: { moments: true, peekTypes: true } },
        tactics: { where: { steamId }, omit: { moments: true } },
        utility: { where: { steamId }, omit: { moments: true, throws: true } },
      },
    }),
    prisma.finding.findMany({
      where: { matchId: { in: matchIds }, steamId },
      select: { matchId: true, id: true, type: true, steamId: true, roundNumber: true, tick: true, roundTime: true, costly: true, targetSteamId: true },
    }),
  ]);
  const findingsOf = new Map<string, HistoryFinding[]>();
  for (const { matchId, ...f } of findings) findingsOf.set(matchId, [...(findingsOf.get(matchId) ?? []), f]);

  const byId = new Map(
    matches.map((m) => {
      const { team, sideOf } = sidesOf(m.rounds, m.players, steamId);
      const stale = m.findingsVersion !== findingsStamp();
      return [
        m.id,
        {
          matchId: m.id,
          map: m.map,
          stale,
          findings: findingsOf.get(m.id) ?? (m.findingsVersion ? [] : null),
          match: {
            tickRate: m.tickRate,
            kills: m.rounds.flatMap((r) => r.kills.map((k) => toHistoryKill(r.number, k))),
            plants: new Map(m.rounds.flatMap((r) => r.bombs.map((b) => [r.number, b.tick] as const))),
          },
          sideOf,
          players: m.players,
          winners: new Map(m.rounds.map((r) => [r.number, r.winner as string])),
          rounds: m.rounds.map((r) => ({
            side: sideOf(r.number),
            won: r.winner === sideOf(r.number),
            damage: r.players[0]?.damage ?? 0,
            deaths: r.kills.filter((k) => k.victimSteamId === steamId).length,
            frags: r.kills.filter((k) => k.attackerSteamId === steamId && vsEnemy(team, k)),
          })),
          mech: m.mechanics[0] ?? null,
          aim: m.aim[0] ?? null,
          tactics: m.tactics[0] ?? null,
          utility: m.utility[0] ?? null,
        },
      ] as const;
    })
  );
  return matchIds.flatMap((id) => byId.get(id) ?? []);
}
export type WindowMatch = Awaited<ReturnType<typeof loadWindow>>[number];

/**
 * The player's role per side in each match, newest first as `matchIds`: the
 * viewer's corrections win over the detected ones, as in the report. Stored
 * samples only, also of an older version: a role isn't worth a rebuild here.
 */
export async function loadRoles(matchIds: string[], steamId: string, userId: string): Promise<Record<Side, Array<Role | null>>> {
  const where = { matchId: { in: matchIds }, steamId };
  const [samples, overrides, user] = await Promise.all([
    prisma.normSample.findMany({ where: { ...where, side: { in: ["CT", "T"] } }, select: { matchId: true, side: true, role: true } }),
    prisma.roleOverride.findMany({ where, select: { matchId: true, side: true, role: true } }),
    prisma.user.findUnique({ where: { id: userId }, select: { roleDefaults: true } }),
  ]);
  const defaults = asRoleDefaults(user?.roleDefaults);
  const roles = matchIds.map((id) => {
    const detected = (side: Side) => asRole(samples.find((s) => s.matchId === id && s.side === side)?.role);
    const corrections = overrides.flatMap((o): RoleCorrection[] => {
      const [side, role] = [o.side as Side, asRole(o.role)];
      return o.matchId === id && role ? [{ steamId, side, role }] : [];
    });
    return resolve(steamId, { CT: detected("CT"), T: detected("T") }, corrections, defaults).sides;
  });
  return { CT: roles.map((r) => r.CT), T: roles.map((r) => r.T) };
}

const rebuilding = new Set<string>();

/**
 * Brings one outdated match up to date once the page has been sent, so the
 * overview catches up by itself: one match per visit, newest first, never the
 * same one twice at a time.
 */
export function refreshOneStale(matches: WindowMatch[]) {
  const stale = matches.filter((m) => m.stale && !rebuilding.has(m.matchId));
  if (stale.length === 0 || rebuilding.size > 0) return;
  after(async () => {
    // Without replay data there is nothing to rebuild from, and the stamp would stay empty for good.
    const next = await prisma.match.findFirst({
      where: { id: { in: stale.map((m) => m.matchId) }, rounds: { some: { ticks: { isNot: null } } } },
      orderBy: { date: "desc" },
      select: { id: true },
    });
    if (!next || rebuilding.size > 0) return;
    rebuilding.add(next.id);
    try {
      await getFindings(prisma, next.id);
    } catch (err) {
      console.error(`[player] findings rebuild failed match=${next.id}:`, err);
    } finally {
      rebuilding.delete(next.id);
    }
  });
}

/** Matches read for the positions tab. */
const POSITION_MATCHES = 60;

/** The player's kills and deaths with positions, for the positions tab. */
export async function loadPositions(userId: string, steamId: string) {
  const matches = await prisma.match.findMany({
    where: playerMatches(userId, steamId),
    orderBy: { date: "desc" },
    take: POSITION_MATCHES,
    select: {
      id: true,
      map: true,
      players: { where: { steamId }, select: { steamId: true, team: true } },
      rounds: { select: { ...ROUND, kills: { where: involving(steamId), select: KILL } } },
    },
  });
  return matches.map((m) => ({
    matchId: m.id,
    map: m.map,
    sideOf: sidesOf(m.rounds, m.players, steamId).sideOf,
    kills: m.rounds.flatMap((r) => r.kills.map((k) => toHistoryKill(r.number, k))),
  }));
}

/** Every match with every kill, for the tabs about weapons, trades and clutches. */
export async function loadKills(userId: string, steamId: string) {
  const matches = await prisma.match.findMany({
    where: playerMatches(userId, steamId),
    orderBy: { date: "desc" },
    select: {
      id: true,
      map: true,
      date: true,
      tickRate: true,
      players: { select: { steamId: true, team: true } },
      rounds: {
        orderBy: { number: "asc" },
        select: {
          ...ROUND,
          kills: {
            orderBy: { tick: "asc" },
            select: {
              id: true, roundId: true, tick: true, attackerSteamId: true, victimSteamId: true, weapon: true,
              headshot: true, wallbang: true, throughSmoke: true, noScope: true,
            },
          },
        },
      },
    },
  });
  return matches.map((m) => {
    const sides = sidesOf(m.rounds, m.players, steamId);
    return { ...m, ...sides, isFrag: (k: { attackerSteamId: string; victimSteamId: string }) => k.attackerSteamId === steamId && vsEnemy(sides.team, k) };
  });
}
export type KillMatch = Awaited<ReturnType<typeof loadKills>>[number];

/** What everyone bought in every round the player played, on top of the kills. */
export async function loadBuys(matchIds: string[]) {
  const rows = await prisma.roundPlayer.findMany({
    where: { round: { matchId: { in: matchIds } } },
    select: { roundId: true, steamId: true, buyType: true, damage: true, equipValue: true },
  });
  const byRound = new Map<string, typeof rows>();
  for (const r of rows) {
    const list = byRound.get(r.roundId);
    if (list) list.push(r);
    else byRound.set(r.roundId, [r]);
  }
  return byRound;
}
export type Buys = Awaited<ReturnType<typeof loadBuys>>;

/** Thrown grenades by type, summed in the database. */
export function loadGrenades(userId: string, steamId: string) {
  return prisma.grenadeEvent.groupBy({
    by: ["grenadeType"],
    where: { throwerSteamId: steamId, round: { match: { upload: { kind: "PLAYER", userId } } } },
    _count: { _all: true },
    _sum: { damageDealt: true, playersFlashed: true },
  });
}

/** What the thrown grenades did, from the stored utility analysis. */
export function loadUtility(userId: string, steamId: string) {
  return prisma.utilityStats.findMany({
    where: { steamId, match: { upload: { kind: "PLAYER", userId } } },
    omit: { moments: true, throws: true },
  });
}

/** Timing and spacing per side of the latest matches. */
export async function loadProfiles(matchIds: string[], steamId: string): Promise<SideProfile[]> {
  const rows = await prisma.normSample.findMany({
    where: { matchId: { in: matchIds }, steamId, side: { in: ["CT", "T"] } },
    select: { profile: true },
  });
  return rows.flatMap((r) => asProfile(r.profile) ?? []);
}
