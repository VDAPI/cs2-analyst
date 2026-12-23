import type { Marks, ViewData, ViewItem } from "@/lib/team/map-view";
import type { PlayMapProps } from "../play-map";

type Drawn = Pick<PlayMapProps, "players" | "routes" | "nades" | "lines" | "bomb">;

export const NADE_VAR: Record<string, string> = { SMOKE: "var(--smoke)", MOLOTOV: "var(--molotov)", FLASH: "var(--flash)", HE: "var(--he)" };

/** Number on a grenade's mark and in the list under the map: rounds seen, or its order in one round. */
export const nadeBadge = (marks: Marks, i: number) => marks.g?.[i].share ?? String(i + 1);

/** One entry's marks as `PlayMap` draws them. */
export function drawMarks(data: ViewData, item: ViewItem, marks: Marks): Drawn {
  const enemy = item.side === "CT" ? "T" : "CT";
  return {
    players: marks.p?.map(([x, y, name, dead]) => ({ x, y, side: item.side, name: data.names[name], state: dead ? "dead" : "alive" })),
    routes: marks.w?.map((w) => ({ points: w.pts, side: item.side, ...(w.n ? { badge: `×${w.n}` } : { faint: true }) })),
    nades: marks.g?.map((g, i) => ({
      type: g.type,
      x: g.at[0],
      y: g.at[1],
      from: g.from && { x: g.from[0], y: g.from[1] },
      badge: nadeBadge(marks, i),
    })),
    lines: marks.d?.map(([kx, ky, vx, vy, won]) => ({
      from: [kx, ky],
      to: [vx, vy],
      tone: won ? "good" : "mistake",
      cross: won ? enemy : item.side,
    })),
    bomb: marks.b,
  };
}
