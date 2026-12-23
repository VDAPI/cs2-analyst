/**
 * One rule for a position's duels (player profile, team map): when a spot is
 * surely better or worse than the average it is compared with.
 */
import { winShare, zoneVerdict } from "@/lib/analysis/duel-zones";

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
