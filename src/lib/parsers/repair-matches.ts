/**
 * Corrections to matches analysed before a parser fix, made from what the DB
 * already holds (their .dem is gone). The parse worker runs them once per
 * start; each repair is remembered in AppSetting, so it runs once per database.
 */
import type { PrismaClient } from "@prisma/client";
import { GRENADE_WEAPONS, linkThrows, type ThrownKind } from "./grenade-throws";
import { resolveMatchDate } from "./resolve-match-date";

const REPAIRS: Array<{ key: string; run: (prisma: PrismaClient) => Promise<number> }> = [
  { key: "repair:grenade-throws:1", run: repairGrenadeThrows },
  { key: "repair:match-dates:1", run: repairMatchDates },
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
