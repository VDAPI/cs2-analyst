/** One round out of the DB for a tactic: where the five were, twice a second, and when each grenade was really thrown. */
import type { PrismaClient } from "@prisma/client";
import { freezeEndTick, type TacticsFrame } from "@/lib/analysis/tactics";
import { decodeRoundTicksCached } from "@/lib/replay/decode-cache";
import type { PlayedRound } from "./board-play";
import { flatPoint } from "./play-map";

const EVERY_S = 0.5;

/** Null for matches without stored replay data. */
export async function loadPlayedRound(prisma: PrismaClient, matchId: string, map: string, round: number, team: string[]): Promise<PlayedRound | null> {
  const row = await prisma.round.findFirst({
    where: { matchId, number: round },
    select: {
      startTick: true,
      ticks: true,
      match: { select: { tickRate: true } },
      grenades: {
        where: { throwerSteamId: { in: team } },
        select: { tick: true, throwTick: true, throwerSteamId: true, grenadeType: true, throwPosX: true, throwPosY: true, throwPosZ: true, landPosX: true, landPosY: true, landPosZ: true },
      },
    },
  });
  if (!row?.ticks) return null;
  const rate = row.match.tickRate;
  const frames = decodeRoundTicksCached(row.ticks) as TacticsFrame[];
  // The same freeze end as in the round's breakdown, whose hit and plant times these are read against.
  const start = freezeEndTick({ startTick: row.startTick, frames }, rate);
  const flat = flatPoint(map);
  const tracks: PlayedRound["tracks"] = new Map(team.map((id) => [id, []]));
  let next = 0;
  for (const f of frames) {
    const s = (f.tick - start) / rate;
    if (s < next) continue;
    next = s + EVERY_S - 1e-6;
    for (const p of f.players) if (p.isAlive) tracks.get(p.steamId)?.push([...flat(p.x, p.y, p.z), Math.round(s * 10) / 10]);
  }
  return {
    tracks: new Map([...tracks].filter(([, t]) => t.length > 0)),
    throws: row.grenades.map((g) => {
      const [x, y] = flat(g.landPosX, g.landPosY, g.landPosZ);
      const thrown = g.throwTick ?? g.tick - 1.7 * rate;
      return {
        type: g.grenadeType,
        by: g.throwerSteamId,
        s: (thrown - start) / rate,
        ...(g.throwTick != null ? { air: (g.tick - g.throwTick) / rate } : {}),
        from: flat(g.throwPosX, g.throwPosY, g.throwPosZ),
        x,
        y,
      };
    }),
  };
}

/** The tick a round's clock starts from and its rate, to open the replay at any step of a tactic. */
export async function loadRoundStart(prisma: PrismaClient, matchId: string, round: number): Promise<{ tick: number; rate: number } | null> {
  const row = await prisma.round.findFirst({ where: { matchId, number: round }, select: { liveTick: true, startTick: true, match: { select: { tickRate: true } } } });
  if (!row) return null;
  return { tick: row.liveTick ?? row.startTick + 15 * row.match.tickRate, rate: row.match.tickRate };
}
