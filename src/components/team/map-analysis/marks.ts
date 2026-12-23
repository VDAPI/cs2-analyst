import type { Marks, ViewData, ViewItem } from "@/lib/team/map-view";
import type { PlayMapProps } from "../play-map";

type Drawn = Pick<PlayMapProps, "players" | "routes" | "nades" | "lines" | "bomb">;

/** Number on a grenade's mark and in the list under the map: rounds seen, or its order in one round. */
export const nadeBadge = (marks: Marks, i: number) => marks.g?.[i].share ?? String(i + 1);

/** Two shares closer than this (world units) cover each other on a phone's map. */
const BADGE_W = 380;
const BADGE_H = 200;

/** Badges worth drawing: "6/6" says nothing on the map of a play seen 6 times, and one on top of another says less. */
function mapBadges(marks: Marks): Array<string | undefined> {
  const drawn: Array<[number, number]> = [];
  return (marks.g ?? []).map((g, i) => {
    if (!g.share) return nadeBadge(marks, i);
    const [n, of] = g.share.split("/");
    // Small marks carry theirs above them.
    const [x, y] = [g.at[0], g.at[1] + (g.type === "FLASH" || g.type === "HE" ? BADGE_H : 0)];
    if (n === of || drawn.some((b) => Math.abs(b[0] - x) < BADGE_W && Math.abs(b[1] - y) < BADGE_H)) return undefined;
    drawn.push([x, y]);
    return g.share;
  });
}

/** One entry's marks as `PlayMap` draws them. */
export function drawMarks(data: ViewData, item: ViewItem, marks: Marks): Drawn {
  const enemy = item.side === "CT" ? "T" : "CT";
  const badges = mapBadges(marks);
  return {
    players: marks.p?.map(([x, y, name, dead, foe]) => ({ x, y, side: foe ? enemy : item.side, name: data.names[name], state: dead ? "dead" : "alive" })),
    routes: marks.w?.map((w) => ({ points: w.pts, side: item.side, ...(w.n > 1 ? { badge: `×${w.n}` } : { faint: w.n === 0 }) })),
    nades: marks.g?.map((g, i) => ({
      type: g.type,
      x: g.at[0],
      y: g.at[1],
      from: g.from && { x: g.from[0], y: g.from[1] },
      badge: badges[i],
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
