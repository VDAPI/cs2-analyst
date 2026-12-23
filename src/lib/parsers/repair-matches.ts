/**
 * Corrections to matches analysed before a parser fix, made from what the DB
 * already holds (their .dem is gone). The parse worker runs them once per
 * start; each repair is remembered in AppSetting, so it runs once per database.
 */
import type { PrismaClient } from "@prisma/client";
import { teamASidesFromScores, type Side } from "@/lib/utils/sideSplit";
import { computeClutchStats } from "./demo-parser";
import { GRENADE_WEAPONS, linkThrows, type ThrownKind } from "./grenade-throws";
import { computeKast, matchRating } from "./rating";
import { resolveMatchDate } from "./resolve-match-date";

const REPAIRS: Array<{ key: string; run: (prisma: PrismaClient) => Promise<number> }> = [
  { key: "repair:grenade-throws:1", run: repairGrenadeThrows },
  { key: "repair:match-dates:1", run: repairMatchDates },
  { key: "repair:kast-rating:1", run: repairRatings },
];

export async function repairOldMatches(prisma: PrismaClient, log: (line: string) => void = console.log): Promise<void> {
  for (const { key, run } of REPAIRS) {
    if (await prisma.appSetting.findUnique({ where: { key } })) continue;
    const n = await run(prisma);
    await prisma.appSetting.upsert({ where: { key }, create: { key, value: String(n) }, update: { value: String(n) } });
    log(`${key}: ${n} corrected`);
  }
}

/** Throw tick and place of every stored grenade, from the match's own weapon_fire rows. */
export async function repairGrenadeThrows(prisma: PrismaClient): Promise<number> {
  const matches = await prisma.match.findMany({
    where: { rounds: { some: { grenades: { some: { throwTick: null } } } } },
    select: { id: true, tickRate: true },
  });
  let fixed = 0;
  for (const m of matches) {
    const inMatch = { round: { matchId: m.id } };
    const [grenades, throws] = await Promise.all([
      prisma.grenadeEvent.findMany({
        where: inMatch,
        select: { id: true, tick: true, throwerSteamId: true, grenadeType: true },
      }),
      prisma.shotEvent.findMany({
        where: { ...inMatch, weapon: { in: GRENADE_WEAPONS } },
        select: { tick: true, steamId: true, weapon: true, x: true, y: true, z: true },
      }),
    ]);
    const detonations = grenades.map((g) => ({
      id: g.id,
      tick: g.tick,
      throwerSteamId: g.throwerSteamId,
      type: (g.grenadeType === "INCENDIARY" ? "MOLOTOV" : g.grenadeType) as ThrownKind,
    }));
    const updates = [...linkThrows(throws, detonations, m.tickRate)].map(([d, t]) =>
      prisma.grenadeEvent.update({
        where: { id: d.id },
        data: { throwTick: t.tick, throwPosX: t.x, throwPosY: t.y, throwPosZ: t.z },
      })
    );
    if (updates.length > 0) await prisma.$transaction(updates);
    fixed += updates.length;
  }
  return fixed;
}

/** `Match.date` used to be the moment of the analysis; dates set since then are left alone. */
const ANALYSIS_STAMP_MS = 10 * 60 * 1000;

export async function repairMatchDates(prisma: PrismaClient): Promise<number> {
  const uploads = await prisma.demoUpload.findMany({
    where: { match: { isNot: null } },
    select: { id: true, match: { select: { id: true, date: true, createdAt: true } } },
  });
  let fixed = 0;
  for (const { id, match } of uploads) {
    if (!match || Math.abs(match.date.getTime() - match.createdAt.getTime()) > ANALYSIS_STAMP_MS) continue;
    const date = await resolveMatchDate(prisma, id, { online: false });
    if (date.getTime() === match.date.getTime()) continue;
    await prisma.match.update({ where: { id: match.id }, data: { date } });
    fixed++;
  }
  return fixed;
}

/** A round has two teams of five; more names in a team means a coach was stored as a player. */
const TEAM_SIZE = 5;

/**
 * KAST and the rating built on it (it used to assume 70% for everyone), and
 * clutches without the coach that was stored as a player who never dies.
 */
export async function repairRatings(prisma: PrismaClient): Promise<number> {
  const matches = await prisma.match.findMany({ where: { players: { some: { kast: null } } }, select: { id: true } });
  for (const { id: matchId } of matches) {
    const match = await prisma.match.findUniqueOrThrow({
      where: { id: matchId },
      select: {
        tickRate: true,
        players: true,
        rounds: {
          select: {
            number: true,
            winner: true,
            ctScore: true,
            tScore: true,
            kills: { select: { tick: true, attackerSteamId: true, victimSteamId: true, assisterSteamId: true }, orderBy: { tick: "asc" } },
          },
          orderBy: { number: "asc" },
        },
      },
    });
    const coaches = match.players.filter(
      (p) =>
        p.userId === null &&
        p.kills + p.deaths + p.assists + p.flashAssists + p.adr === 0 &&
        match.players.filter((o) => o.team === p.team).length > TEAM_SIZE
    );
    const players = match.players.filter((p) => !coaches.includes(p));
    const teamOf = new Map<string, Side>(players.map((p) => [p.steamId, p.team]));
    const kills = match.rounds.flatMap((r) => r.kills.map((k) => ({ ...k, roundNumber: r.number })));
    const rounds = match.rounds.map((r) => r.number);
    const kast = computeKast(rounds, kills, teamOf, match.tickRate);
    const clutches = computeClutchStats({
      rounds: match.rounds,
      kills,
      playerRoster: new Map(players.map((p) => [p.steamId, { team: p.team }])),
      teamASideByRound: teamASidesFromScores(match.rounds),
    });

    await prisma.$transaction([
      prisma.matchPlayer.deleteMany({ where: { id: { in: coaches.map((c) => c.id) } } }),
      ...players.map((p) => {
        const playerKast = kast.get(p.steamId) ?? 0;
        return prisma.matchPlayer.update({
          where: { id: p.id },
          data: {
            kast: Math.round(playerKast * 10) / 10,
            hltvRating: matchRating({
              kills: p.kills,
              deaths: p.deaths,
              assists: p.assists + p.flashAssists,
              adr: p.adr,
              kast: playerKast,
              rounds: rounds.length,
            }),
            clutchWins: clutches.get(p.steamId)?.wins ?? 0,
            clutchAttempts: clutches.get(p.steamId)?.attempts ?? 0,
          },
        });
      }),
    ]);
  }
  return matches.length;
}
