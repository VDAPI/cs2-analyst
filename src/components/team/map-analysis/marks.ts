import type { Marks, NadeMark, ViewData, ViewItem } from "@/lib/team/map-view";
import { radarPoint } from "@/lib/team/play-map";
import type { PlayMapProps } from "../play-map";

type Drawn = Pick<PlayMapProps, "players" | "routes" | "nades" | "lines" | "bomb">;

/** Number on a grenade's mark, the same in the list under the map: the entry's own with its landing ("2", "2b") or the order in the picture. */
export const nadeBadge = (item: ViewItem, nades: NadeMark[], i: number) => (item.nr == null ? String(i + 1) : `${item.nr}${nades[i].key ?? ""}`);

/** Marks this close (radar pixels) have no room for a number each: the first one carries them all, "2·3·4". */
const ONE_SPOT = 26;

function badges(map: string, item: ViewItem, nades: NadeMark[]): Array<string | undefined> {
  const at = radarPoint(map);
  const out: string[][] = [];
  const spots = nades.map((g) => at(g.at[0], g.at[1]));
  spots.forEach((p, i) => {
    const host = spots.findIndex((q, j) => j < i && out[j].length > 0 && Math.hypot(p[0] - q[0], p[1] - q[1]) < ONE_SPOT);
    out.push([]);
    const own = nadeBadge(item, nades, i);
    const list = out[host < 0 ? i : host];
    if (!list.includes(own)) list.push(own);
  });
  return out.map((x) => (x.length > 0 ? x.join("·") : undefined));
}

/** One entry's marks as `PlayMap` draws them. */
export function drawMarks(map: string, data: ViewData, item: ViewItem, marks: Marks): Drawn {
  const numbers = badges(map, item, marks.g ?? []);
  const enemy = item.side === "CT" ? "T" : "CT";
  return {
    players: marks.p?.map(([x, y, name, dead, foe]) => ({ x, y, side: foe ? enemy : item.side, name: data.names[name], state: dead ? "dead" : "alive" })),
    routes: marks.w?.map((w) => ({ points: w.pts, side: item.side, ...(w.n > 0 ? { badge: `×${w.n}` } : { faint: true }) })),
    nades: marks.g?.map((g, i) => ({
      type: g.type,
      x: g.at[0],
      y: g.at[1],
      from: g.from?.map(([x, y]) => ({ x, y })),
      badge: numbers[i],
    })),
    // Neutral lines: red is for mistakes, and the cross already says who fell.
    lines: marks.d?.map(([kx, ky, vx, vy, won]) => ({ from: [kx, ky], to: [vx, vy], cross: won ? enemy : item.side })),
    bomb: marks.b,
  };
}
