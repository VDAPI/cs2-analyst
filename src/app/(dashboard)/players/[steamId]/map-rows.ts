import type { Entry } from "./load";

export interface MapRow {
  map: string;
  matches: number;
  wins: number;
  losses: number;
  kd: number;
  adr: number;
  rating: number;
}

/** Results per map, most played first. */
export function mapRows(entries: Entry[]): MapRow[] {
  const maps = [...new Set(entries.map((e) => e.map))];
  return maps
    .map((map) => {
      const list = entries.filter((e) => e.map === map);
      const sum = (f: (e: Entry) => number) => list.reduce((s, e) => s + f(e), 0);
      const deaths = sum((e) => e.deaths);
      return {
        map,
        matches: list.length,
        wins: list.filter((e) => e.result === "W").length,
        losses: list.filter((e) => e.result === "L").length,
        kd: deaths > 0 ? sum((e) => e.kills) / deaths : sum((e) => e.kills),
        adr: sum((e) => e.adr) / list.length,
        rating: sum((e) => e.hltvRating) / list.length,
      };
    })
    .sort((a, b) => b.matches - a.matches || b.rating - a.rating);
}

/** Named only when two maps have at least two matches each. */
export function bestAndWorstMap(rows: MapRow[]): { best: string | null; worst: string | null } {
  const judged = rows.filter((r) => r.matches >= 2).sort((a, b) => b.rating - a.rating);
  return judged.length >= 2 ? { best: judged[0].map, worst: judged[judged.length - 1].map } : { best: null, worst: null };
}
