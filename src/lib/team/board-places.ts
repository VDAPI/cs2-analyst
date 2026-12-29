/**
 * Callouts for the tactic board: polygons in board coordinates in the order
 * they win a spot, so the browser can name what is under a token ("Con",
 * "Triple") without knowing the map. The team's zones win, then the shared
 * ones. Where nobody drew anything the ready-made names of zone-proposals and
 * the game's own callouts answer, the smaller area first: on Nuke the
 * proposals have one big "T Outside" over Lobby, Hut and Squeaky.
 */
import type { PrismaClient } from "@prisma/client";
import { PLACE_CELL, humanizePlace, type PlaceCell } from "@/lib/analysis/places";
import type { RadarConfig } from "@/lib/canvas/radar";
import { getMapConfig } from "@/lib/utils/maps";
import { worldToBoard, type XY } from "./board";
import type { BoardPlace } from "./board-place-name";
import { placeKey, shortPlace } from "./map-lanes";
import { loadZones } from "./map-lanes-load";
import { splitProposals, zoneProposals } from "./zone-proposals";
import { smallestFirst, zoneArea, type Zone } from "./zones";

type Area = Pick<Zone, "name" | "points" | "level">;

/** The game's callouts as rectangles of grid cells, one name per cell and floor. */
export function cellAreas(map: string, cells: PlaceCell[], lowerBelow?: number): Area[] {
  const votes = new Map<string, Map<string, number>>();
  for (const c of cells) {
    const low = lowerBelow != null && (c.cz + 0.5) * PLACE_CELL < lowerBelow;
    const key = `${low ? "lower" : "upper"}|${c.cy}|${c.cx}`;
    const names = votes.get(key) ?? new Map<string, number>();
    votes.set(key, names.set(c.place, (names.get(c.place) ?? 0) + c.count));
  }
  const named = new Map([...votes].map(([key, names]) => [key, shortPlace(map, humanizePlace([...names].sort((a, b) => b[1] - a[1])[0][0]))]));
  const out: Area[] = [];
  const used = new Set<string>();
  for (const [key, name] of [...named].sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (used.has(key)) continue;
    const [level, y0, x0] = [key.split("|")[0], Number(key.split("|")[1]), Number(key.split("|")[2])];
    const free = (x: number, y: number) => named.get(`${level}|${y}|${x}`) === name && !used.has(`${level}|${y}|${x}`);
    let x1 = x0;
    while (free(x1 + 1, y0)) x1++;
    let y1 = y0;
    while (Array.from({ length: x1 - x0 + 1 }, (_, i) => x0 + i).every((x) => free(x, y1 + 1))) y1++;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) used.add(`${level}|${y}|${x}`);
    const [l, t, r, b] = [x0, y0, x1 + 1, y1 + 1].map((v) => v * PLACE_CELL);
    out.push({ name, level: lowerBelow == null ? "" : level, points: [[l, t], [r, t], [r, b], [l, b]] });
  }
  return out;
}

/** What wins a spot nobody drew on: the smaller area of the two sources; a callout the proposals draw themselves only fills their gaps. */
export function undrawnAreas(proposals: Area[], callouts: Area[]): Area[] {
  const drawn = new Set(proposals.map((p) => placeKey(p.name)));
  const size = new Map<string, number>();
  for (const c of callouts) size.set(`${c.level}|${c.name}`, (size.get(`${c.level}|${c.name}`) ?? 0) + zoneArea(c.points));
  const own = callouts.filter((c) => !drawn.has(placeKey(c.name)));
  return [
    ...[...proposals.map((p) => ({ p, area: zoneArea(p.points) })), ...own.map((p) => ({ p, area: size.get(`${p.level}|${p.name}`)! }))].sort((a, b) => a.area - b.area).map((x) => x.p),
    ...callouts.filter((c) => drawn.has(placeKey(c.name))),
  ];
}

const onBoard = (config: RadarConfig, z: Area): BoardPlace => ({
  name: z.name,
  points: z.points.map(([x, y]): XY => {
    const p = worldToBoard(config, x, y, z.level === "lower" && config.lower ? config.lower.below - 1 : null);
    return [p.x, p.y];
  }),
});

export async function loadBoardPlaces(prisma: PrismaClient, map: string, teamId: string): Promise<BoardPlace[]> {
  const config = getMapConfig(map);
  if (!config) return [];
  const [drawn, cells] = await Promise.all([
    loadZones(prisma, map, teamId),
    prisma.mapPlaceCell.findMany({ where: { map }, select: { cx: true, cy: true, cz: true, place: true, count: true } }),
  ]);
  const ready = splitProposals(zoneProposals(map), drawn).ready;
  return [...smallestFirst(drawn), ...undrawnAreas(ready, cellAreas(map, cells, config.lower?.below))].map((z) => onBoard(config, z));
}
