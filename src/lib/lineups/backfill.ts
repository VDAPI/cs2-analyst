/**
 * Matches whose throws are not in lineup groups yet (analysed before groups
 * existed, or by older rules). The parse worker catches all of them up when it
 * starts; the screen only ever does the one match it shows.
 */
import type { PrismaClient } from "@prisma/client";
import { getUtilityStats } from "@/lib/analysis/persist-utility";
import { LINEUPS_STAMP, trySyncMatchLineups } from "./persist";

const isCurrent = async (prisma: PrismaClient, matchId: string) =>
  (await prisma.match.findUnique({ where: { id: matchId }, select: { lineupsVersion: true } }))?.lineupsVersion === LINEUPS_STAMP;

/** Bring one match up to date. An analysis computed on the way puts its throws into groups itself. */
export async function ensureMatchLineups(prisma: PrismaClient, matchId: string): Promise<void> {
  if (await isCurrent(prisma, matchId)) return;
  try {
    await getUtilityStats(prisma, matchId);
  } catch (error) {
    console.error(`[lineups] utility analysis failed match=${matchId}:`, error);
    return;
  }
  if (!(await isCurrent(prisma, matchId))) await trySyncMatchLineups(prisma, matchId);
}

/** Every outdated match, newest first. Returns how many were brought up to date. */
export async function backfillLineups(prisma: PrismaClient, { limit = 500, log }: { limit?: number; log?: (line: string) => void } = {}): Promise<number> {
  const rows = await prisma.match.findMany({
    where: { upload: { status: "COMPLETED", deletedAt: null }, OR: [{ lineupsVersion: null }, { lineupsVersion: { not: LINEUPS_STAMP } }] },
    orderBy: { date: "desc" },
    select: { id: true },
    take: limit,
  });
  let done = 0;
  for (const m of rows) {
    await ensureMatchLineups(prisma, m.id);
    if (await isCurrent(prisma, m.id)) done++;
    else log?.(` match=${m.id} left for the next start`);
  }
  return done;
}
