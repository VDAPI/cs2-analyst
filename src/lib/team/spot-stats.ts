/**
 * A player's kills and deaths per position (player page → "Twoje pozycje"):
 * where the kills were made from and where the player died, per map and
 * side, named with the map's callouts, the admin's drawn zones and short
 * names (/callouts). Answers "which angles work for me and which don't".
 */
import type { PrismaClient } from "@prisma/client";
import { isUtilityKill, winShare, zoneVerdict } from "@/lib/analysis/duel-zones";
import { getPlaceLookup } from "@/lib/analysis/persist-utility";
import { loadMapLanes, positionsTeamId } from "./map-lanes-load";
import { lanesKey, shortPlace } from "./map-lanes";
import { withZones } from "./zones";
import { createSideResolver } from "@/lib/utils/sideSplit";

export interface SpotStat {
  map: string;
  side: "CT" | "T";
  place: string;
  kills: number;
  deaths: number;
}

/** The heatmap's rule: enough duels and surely better or worse than `mean`, the player's share of duels won on that map and side. */
export const spotVerdict = (s: Pick<SpotStat, "kills" | "deaths">, mean: number) => zoneVerdict(s.kills, s.deaths, mean);

/** Share of duels won per map and side: what one position is compared with. */
export function spotMeans(rows: SpotStat[]): (s: Pick<SpotStat, "map" | "side">) => number {
  const sums = new Map<string, { kills: number; deaths: number }>();
  for (const r of rows) {
    const sum = sums.get(`${r.map}|${r.side}`) ?? { kills: 0, deaths: 0 };
    sums.set(`${r.map}|${r.side}`, sum);
    sum.kills += r.kills;
    sum.deaths += r.deaths;
  }
  return ({ map, side }) => {
    const sum = sums.get(`${map}|${side}`);
    return sum ? winShare(sum.kills, sum.deaths) : 0;
  };
}

/** Kills and deaths of `steamId` per map, side and position over the user's own matches. */
export async function playerSpotStats(prisma: PrismaClient, userId: string, steamId: string): Promise<SpotStat[]> {
  const matches = await prisma.match.findMany({
    where: { upload: { kind: "PLAYER", userId, deletedAt: null }, players: { some: { steamId } } },
    orderBy: { date: "desc" },
    take: 60,
    select: {
      map: true,
      players: { select: { steamId: true, team: true } },
      rounds: {
        orderBy: { number: "asc" },
        select: {
          number: true,
          winner: true,
          ctScore: true,
          tScore: true,
          kills: {
            where: { OR: [{ attackerSteamId: steamId }, { victimSteamId: steamId }] },
            select: { weapon: true, attackerSteamId: true, victimSteamId: true, attackerPosX: true, attackerPosY: true, attackerPosZ: true, victimPosX: true, victimPosY: true, victimPosZ: true },
          },
        },
      },
    },
  });
  const lookups = new Map<string, (p: { x: number; y: number; z: number }) => string>();
  const teamId = await positionsTeamId(prisma, userId);
  for (const map of new Set(matches.map((m) => m.map))) {
    const [{ zones }, base] = await Promise.all([loadMapLanes(prisma, map, teamId), getPlaceLookup(prisma, map)]);
    const zoned = withZones(zones, base, map);
    lookups.set(map, (p) => {
      const name = zoned(p);
      return name ? shortPlace(lanesKey(map, teamId), name) : "?";
    });
  }
  const acc = new Map<string, SpotStat>();
  for (const m of matches) {
    const placeOf = lookups.get(m.map)!;
    const teamOf = new Map(m.players.map((p) => [p.steamId, p.team]));
    const finalSide = teamOf.get(steamId) ?? "CT";
    const sideOf = createSideResolver(m.rounds);
    for (const r of m.rounds) {
      const side = sideOf(finalSide, r.number);
      for (const k of r.kills) {
        // Suicides, team kills and grenades say nothing about holding a spot.
        if (teamOf.get(k.attackerSteamId) === teamOf.get(k.victimSteamId) || isUtilityKill(k.weapon)) continue;
        const killer = k.attackerSteamId === steamId;
        const place = killer
          ? placeOf({ x: k.attackerPosX, y: k.attackerPosY, z: k.attackerPosZ })
          : placeOf({ x: k.victimPosX, y: k.victimPosY, z: k.victimPosZ });
        const key = `${m.map}|${side}|${place}`;
        const s = acc.get(key) ?? { map: m.map, side, place, kills: 0, deaths: 0 };
        acc.set(key, s);
        if (killer) s.kills++;
        else s.deaths++;
      }
    }
  }
  return [...acc.values()].sort((a, b) => b.kills + b.deaths - (a.kills + a.deaths));
}
