/**
 * Everyone's numbers, from stored rows: what `numbersInMatch` compares a
 * player with. Read after the match's findings, so the stats are never older
 * than the page.
 */
import type { PrismaClient } from "@prisma/client";
import { parseSampleKey, type SampleMetrics } from "@/lib/norms/norms";
import { NORMS_STAMP } from "@/lib/norms/persist";
import { METRIC_UNIT } from "@/lib/norms/view";
import { loadMatchRole } from "@/lib/roles/persist";
import type { Side } from "@/lib/utils/sideSplit";
import type { NumberMetric, PlayerNumbers } from "./numbers";
import { playerMetrics, type AimSummary } from "./report";
import { SIDES, sideMetrics } from "./side-numbers";

/** The other nine players of a match; `mate` = on the team of `steamId`. */
export async function loadOthersInMatch(
  prisma: PrismaClient,
  { matchId, steamId, players }: { matchId: string; steamId: string; players: Array<{ steamId: string; name: string; team: string }> }
): Promise<PlayerNumbers[]> {
  const where = { matchId, steamId: { not: steamId } };
  const [mech, aim, tactics, utility] = await Promise.all([
    prisma.mechanicsStats.findMany({ where, omit: { moments: true, weapons: true } }),
    prisma.aimStats.findMany({ where, omit: { moments: true, peekTypes: true } }),
    prisma.tacticsStats.findMany({ where, omit: { moments: true } }),
    prisma.utilityStats.findMany({ where, omit: { moments: true, throws: true } }),
  ]);
  const of = <R extends { steamId: string }>(rows: R[], id: string) => rows.find((r) => r.steamId === id) ?? null;
  const team = players.find((p) => p.steamId === steamId)?.team;
  return players
    .filter((p) => p.steamId !== steamId)
    .map((p) => ({
      steamId: p.steamId,
      name: p.name,
      mate: p.team === team,
      metrics: playerMetrics(of(mech, p.steamId), of(aim, p.steamId) as AimSummary | null, of(tactics, p.steamId), of(utility, p.steamId)),
    }));
}

/**
 * Everyone else in several matches, one entry per player and match, in one
 * query: the numbers stored for the norms (`NormSample`) are the report's own.
 */
export async function loadOthersInMatches(prisma: PrismaClient, matchIds: string[], steamId: string): Promise<PlayerNumbers[]> {
  const rows = await prisma.normSample.findMany({
    where: { matchId: { in: matchIds }, side: "all", steamId: { not: steamId } },
    select: { steamId: true, metrics: true },
  });
  return rows.map((r) => ({
    steamId: r.steamId,
    name: "",
    mate: false,
    metrics: Object.entries(r.metrics as SampleMetrics).flatMap(([key, [value, samples]]): NumberMetric[] => {
      const { metric, situation } = parseSampleKey(key);
      return situation === "all" && metric in METRIC_UNIT ? [{ key: metric, unit: METRIC_UNIT[metric], value, samples }] : [];
    }),
  }));
}

/**
 * Everyone's numbers on CT and on T, from the same stored rows; an older match
 * gets its rows rebuilt first. Empty lists when it has none.
 */
export async function loadSideNumbers(
  prisma: PrismaClient,
  { matchId, steamId, players }: Parameters<typeof loadOthersInMatch>[1]
): Promise<Record<Side, { mine: NumberMetric[]; others: PlayerNumbers[] }>> {
  await loadMatchRole(prisma, matchId, steamId);
  const rows = await prisma.normSample.findMany({
    where: { matchId, version: NORMS_STAMP, side: { in: [...SIDES] } },
    select: { steamId: true, side: true, metrics: true },
  });
  const team = players.find((p) => p.steamId === steamId)?.team;
  const of = (side: Side) => {
    const all = players.map((p): PlayerNumbers => {
      const row = rows.find((r) => r.steamId === p.steamId && r.side === side);
      return { steamId: p.steamId, name: p.name, mate: p.team === team, metrics: row ? sideMetrics(row.metrics as SampleMetrics, (m) => METRIC_UNIT[m]) : [] };
    });
    return { mine: all.find((p) => p.steamId === steamId)?.metrics ?? [], others: all.filter((p) => p.steamId !== steamId) };
  };
  return { CT: of("CT"), T: of("T") };
}
