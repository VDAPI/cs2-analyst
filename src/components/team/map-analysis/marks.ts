import type { Marks, NadeMark, ViewData, ViewItem } from "@/lib/team/map-view";
import type { PlayMapProps } from "../play-map";

type Drawn = Pick<PlayMapProps, "players" | "routes" | "nades" | "lines" | "bomb">;

/** Number on a grenade's mark, the same in the list under the map: the entry's own ("2", in one round "2a", "2b") or the order in the picture. */
export const nadeBadge = (item: ViewItem, nades: NadeMark[], i: number) =>
  item.nr == null ? String(i + 1) : nades.length > 1 && !nades[i].share ? `${item.nr}${String.fromCharCode(97 + (i % 26))}` : String(item.nr);

/** One entry's marks as `PlayMap` draws them. */
export function drawMarks(data: ViewData, item: ViewItem, marks: Marks): Drawn {
  const enemy = item.side === "CT" ? "T" : "CT";
  return {
    players: marks.p?.map(([x, y, name, dead, foe]) => ({ x, y, side: foe ? enemy : item.side, name: data.names[name], state: dead ? "dead" : "alive" })),
    routes: marks.w?.map((w) => ({ points: w.pts, side: item.side, ...(w.n > 0 ? { badge: `×${w.n}` } : { faint: true }) })),
    nades: marks.g?.map((g, i, all) => ({
      type: g.type,
      x: g.at[0],
      y: g.at[1],
      from: g.from?.map(([x, y]) => ({ x, y })),
      badge: nadeBadge(item, all, i),
    })),
    // Neutral lines: red is for mistakes, and the cross already says who fell.
    lines: marks.d?.map(([kx, ky, vx, vy, won]) => ({ from: [kx, ky], to: [vx, vy], cross: won ? enemy : item.side })),
    bomb: marks.b,
  };
}
