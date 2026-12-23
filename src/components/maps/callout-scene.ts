/**
 * Everything /callouts draws, prepared in tool-canvas pixels (0–1024): the
 * floor, the area of every name, the outlines of the CT positions or T lanes
 * and their label spots. Browser only (Path2D, canvas).
 */
import type { CalloutCell, CalloutPlace, CalloutSide } from "./callout-types";
import { fillSmallGaps, labelPoint, type Mask, type Pt } from "@/lib/canvas/zone-mask";
import { gameRegions, groupAnchors, groupLoops, nearestOwner, withZoneRegions, type Anchor, type Box, type Regions } from "@/lib/canvas/zone-regions";
import { TOOL_CANVAS_SIZE } from "@/lib/canvas/radar";
import type { Plane } from "@/lib/canvas/zone-radar";
import { insidePolygon, smallestFirst, type Zone } from "@/lib/team/zones";

export const SIZE = TOOL_CANVAS_SIZE;
/** Props on the radar up to this many cells don't count as walls. */
const MAX_PROP = 420;
/** Raster for areas and outlines; the brush itself works at full SIZE. */
const AREA_SIZE = 512;
const K = SIZE / AREA_SIZE;

export interface FloorMasks {
  /** Walkable cells (the radar picture's alpha) at SIZE; null until the picture loads. */
  all: Mask | null;
  /** The same, limited to one floor, and that floor's whole half of the picture. */
  of: (level: string) => { floor: Mask | null; half: Mask | null };
  /** The walkable part of the picture: [x0, y0, x1, y1]. */
  box: [number, number, number, number];
}

export const makeFloors = (radar: HTMLImageElement | null, plane: Plane): FloorMasks => floorsOf(radar ? alphaMask(radar) : null, plane);

/** The same from a ready mask of the walkable cells. */
export function floorsOf(all: Mask | null, plane: Plane): FloorMasks {
  let box: FloorMasks["box"] = [0, 0, SIZE, SIZE];
  if (all) {
    let [x0, y0, x1, y1] = [SIZE, SIZE, 0, 0];
    for (let y = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++)
        if (all.data[y * SIZE + x]) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
    if (x1 > x0) box = [x0, y0, x1 + 1, y1 + 1];
  }
  const cache = new Map<string, { floor: Mask | null; half: Mask | null }>();
  return {
    all,
    box,
    of: (level) => {
      if (plane.mode !== "side") return { floor: all, half: null };
      const key = level || "upper";
      let hit = cache.get(key);
      if (!hit) {
        // The border between floors is far coarser than 4 px, so ask per 4×4 block.
        const half: Mask = { n: SIZE, data: new Uint8Array(SIZE * SIZE) };
        for (let y = 0; y < SIZE; y += 4)
          for (let x = 0; x < SIZE; x += 4)
            if (plane.toWorld([x + 2, y + 2]).level === key) for (let j = 0; j < 4; j++) half.data.fill(1, (y + j) * SIZE + x, (y + j) * SIZE + x + 4);
        const floor: Mask | null = all && { n: SIZE, data: all.data.map((v, i) => v & half.data[i]) };
        hit = { floor, half };
        cache.set(key, hit);
      }
      return hit;
    },
  };
}

function alphaMask(radar: HTMLImageElement): Mask | null {
  const c = document.createElement("canvas");
  c.width = c.height = SIZE;
  const g = c.getContext("2d", { willReadFrequently: true });
  if (!g) return null;
  g.drawImage(radar, 0, 0, SIZE, SIZE);
  const rgba = g.getImageData(0, 0, SIZE, SIZE).data;
  const data = new Uint8Array(SIZE * SIZE);
  for (let i = 0; i < data.length; i++) data[i] = rgba[i * 4 + 3] > 110 ? 1 : 0;
  return walkable({ n: SIZE, data });
}

/** The radar's opaque cells with the props on it filled in. */
export const walkable = (opaque: Mask): Mask => fillSmallGaps(opaque, MAX_PROP);

const half = (m: Mask | null): Mask | null => {
  if (!m) return null;
  const data = new Uint8Array(AREA_SIZE * AREA_SIZE);
  for (let y = 0; y < AREA_SIZE; y++) for (let x = 0; x < AREA_SIZE; x++) data[y * AREA_SIZE + x] = m.data[y * K * SIZE + x * K];
  return { n: AREA_SIZE, data };
};

/** The game's own names as areas; computed once per map. */
export interface GameLayer {
  regions: Regions;
  floor: Mask | null;
}

export function makeGameLayer(cells: CalloutCell[], places: CalloutPlace[], cellSize: number, plane: Plane, floors: FloorMasks): GameLayer {
  const index = new Map(places.map((p, i) => [p.raw, i]));
  const a = plane.toCanvas([0, 0], "upper");
  const b = plane.toCanvas([cellSize, 0], "upper");
  const floor = half(floors.all);
  const at = cells.map((c) => {
    const [x, y] = plane.toCanvas([c.x, c.y], c.level);
    return { x: x / K, y: y / K, place: index.get(c.place) ?? -1, count: c.count };
  });
  return { floor, regions: gameRegions(at.filter((c) => c.place >= 0), places.length, AREA_SIZE, Math.abs(b[0] - a[0]) / K, floor) };
}

export interface Area {
  key: string;
  label: string;
  /** Where the area counts for a T: "A", "B" or "A+B" (T view groups only). */
  sites?: string;
  path: Path2D;
  anchors: Anchor[];
  /** Owners in it (`Regions.own`). */
  ids: ReadonlySet<number>;
}

export interface Scene {
  regions: Regions;
  /** One area per name. */
  names: Area[];
  /** CT positions, or T lanes. */
  groups: Area[];
  /** Cells the draft really gets (a smaller zone inside it keeps its own). */
  draft: Path2D | null;
  /** Outline of one owner: the ground it really gets; null when it gets none (all of it under smaller zones, or outside the walls). */
  pathOf: (id: number) => Path2D | null;
  /** Owner id → what it is. */
  owners: Array<{ kind: "place"; place: CalloutPlace } | { kind: "zone"; zone: Zone } | { kind: "draft" }>;
}

export const polygonPath = (pts: Pt[]) => {
  const p = new Path2D();
  pts.forEach(([x, y], i) => (i === 0 ? p.moveTo(x, y) : p.lineTo(x, y)));
  p.closePath();
  return p;
};

function loopsPath(loops: Pt[][]): Path2D {
  const path = new Path2D();
  for (const l of loops) {
    l.forEach(([x, y], i) => (i === 0 ? path.moveTo(x * K, y * K) : path.lineTo(x * K, y * K)));
    path.closePath();
  }
  return path;
}

/** Outline of one owner, in tool-canvas pixels. */
export const ownerPath = (regions: Regions, id: number, floor: Mask | null) => loopsPath(groupLoops(regions, new Set([id]), floor, 10));

/** Drawn zones over the game's names, the smallest on top, as the analysis reads them. */
export function zoneRegions(layer: GameLayer, zones: Array<{ id: number; points: Pt[]; level?: string }>, plane: Plane): Regions {
  const painted = smallestFirst(zones)
    .reverse()
    .map((z) => ({
      id: z.id,
      polygons: plane.floorsOf(z.level).map((level) => z.points.map((p) => plane.toCanvas(p, level).map((v) => v / K) as Pt)),
    }));
  return withZoneRegions(layer.regions, painted, layer.floor);
}

type Grouping = { ctSpot: string; laneA: string; laneB: string };
/** The T view's group: a lane, and which site it leads to. */
const laneGroup = (g: Grouping) => {
  if (g.laneA && g.laneB && g.laneA === g.laneB) return { label: g.laneA, sites: "A+B" };
  if (g.laneA && g.laneB) return { label: `${g.laneA} / ${g.laneB}`, sites: "A+B" };
  return g.laneA ? { label: g.laneA, sites: "A" } : g.laneB ? { label: g.laneB, sites: "B" } : null;
};

interface Ground {
  level: string;
  x: number;
  y: number;
  cells: number;
}

/** Below this many cells (n = 512) there is nothing to put a name on. */
const MIN_GROUND = 40;

/** The middle of every owner's ground on each floor, raster coordinates. */
function groundOf({ n, own }: Regions, plane: Plane): Map<number, Ground[]> {
  const out = new Map<number, Ground[]>();
  for (let i = 0; i < own.length; i++) {
    if (own[i] < 0) continue;
    const [x, y] = [i % n, Math.floor(i / n)];
    const level = plane.toWorld([(x + 0.5) * K, (y + 0.5) * K]).level;
    let list = out.get(own[i]);
    if (!list) out.set(own[i], (list = []));
    let ground = list.find((g) => g.level === level);
    if (!ground) list.push((ground = { level, x: 0, y: 0, cells: 0 }));
    ground.x += x;
    ground.y += y;
    ground.cells++;
  }
  for (const list of out.values()) for (const g of list) [g.x, g.y] = [g.x / g.cells, g.y / g.cells];
  return out;
}

/** Connected pieces of ground, the biggest first; `group` = only these owners. Raster cells. */
function piecesOf({ n, own }: Regions, group?: ReadonlySet<number>): Array<{ id: number; cells: number[] }> {
  const seen = new Uint8Array(own.length);
  const out: Array<{ id: number; cells: number[] }> = [];
  const same = group ? (i: number) => group.has(own[i]) : (i: number, id: number) => own[i] === id;
  for (let start = 0; start < own.length; start++) {
    const id = own[start];
    if (seen[start] || id < 0 || !same(start, id)) continue;
    const cells = [start];
    seen[start] = 1;
    for (let q = 0; q < cells.length; q++) {
      const j = cells[q];
      const x = j % n;
      for (const i of [x > 0 ? j - 1 : -1, x < n - 1 ? j + 1 : -1, j - n, j + n]) {
        if (i < 0 || i >= own.length || seen[i] || !same(i, id)) continue;
        seen[i] = 1;
        cells.push(i);
      }
    }
    if (cells.length >= MIN_GROUND) out.push({ id, cells });
  }
  return out.sort((a, b) => b.cells.length - a.cells.length);
}

/** Owners with a piece big enough to light up, name and open in the editor. */
export const groundedOwners = (regions: Regions): Set<number> => new Set(piecesOf(regions).map((p) => p.id));

/** A piece of what is lit, tool-canvas pixels: where its name goes and what counts as its own ground. */
export interface Spot {
  x: number;
  y: number;
  box: Box;
  home: (x: number, y: number) => boolean;
  /** Where a plate can go when the name doesn't fit; without ground of its own there is no such place. */
  field?: Field;
}

/** One field on the raster, as the search for a plate's place asks about it. Tool-canvas pixels. */
export interface Field {
  /** Its own ground. */
  on: (x: number, y: number) => boolean;
  /** Somebody else's ground. */
  other: (x: number, y: number) => boolean;
  /** Nearer to this field than to any other. */
  near: (x: number, y: number) => boolean;
}

export function fieldOf(regions: Regions, ids: ReadonlySet<number>): Field {
  let nearest: Regions | null = null;
  return {
    on: (x, y) => ids.has(ownerIdAt(regions, x, y)),
    other: (x, y) => {
      const id = ownerIdAt(regions, x, y);
      return id >= 0 && !ids.has(id);
    },
    // Worked out once per map picture, and only when a name needs a plate.
    near: (x, y) => ids.has(ownerIdAt((nearest ??= { n: regions.n, own: nearestOwner(regions) }), x, y)),
  };
}

/** Name spots of a group's pieces: the biggest, and others of a similar size. */
export function spotsOf(regions: Regions, ids: ReadonlySet<number>): Spot[] {
  const { n } = regions;
  const anchors = groupAnchors(regions, ids);
  const home = (x: number, y: number) => ids.has(ownerIdAt(regions, x, y));
  return piecesOf(regions, ids)
    .filter((p, _, all) => p.cells.length > all[0].cells.length * 0.4)
    .map(({ cells }) => {
      const xs = cells.map((c) => c % n);
      const ys = cells.map((c) => Math.floor(c / n));
      const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
      const [mx, my] = [mean(xs), mean(ys)];
      // The usual place of the name, or in a small piece the cell nearest its middle.
      const own = new Set(cells);
      const at = anchors.find((a) => own.has(a.y * n + a.x)) ?? xs.map((x, i) => ({ x, y: ys[i] })).reduce((a, b) => (Math.hypot(b.x - mx, b.y - my) < Math.hypot(a.x - mx, a.y - my) ? b : a));
      const edge = (v: number[], pick: (a: number, b: number) => number) => v.reduce((a, b) => pick(a, b));
      return {
        x: (at.x + 0.5) * K,
        y: (at.y + 0.5) * K,
        box: [edge(xs, Math.min) * K, edge(ys, Math.min) * K, (edge(xs, Math.max) + 1) * K, (edge(ys, Math.max) + 1) * K],
        home,
        field: fieldOf(regions, ids),
      };
    });
}

/** The same for a shape that has no ground of its own (skipped, or all of it under smaller zones). */
export function polygonSpot(pts: Pt[]): Spot {
  const [x, y] = labelPoint(pts);
  const [xs, ys] = [pts.map((p) => p[0]), pts.map((p) => p[1])];
  return { x, y, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], home: (px, py) => insidePolygon(px, py, pts) };
}

/** What a pick lights up on the map, and its name. */
export interface Lit {
  name: string;
  /** What "Popraw" would change. */
  paths: Path2D[];
  /** Other pieces of the same name, lit weaker. */
  rest: Path2D[];
  spots: Spot[];
}

/** `draft`: the zone being edited, with the fields typed so far; the stored one it stands for is left out. */
export function makeScene(
  layer: GameLayer,
  places: CalloutPlace[],
  zones: Zone[],
  plane: Plane,
  side: CalloutSide,
  draft: (Pick<Zone, "points" | "name" | "level"> & Grouping) | null
): Scene {
  const owners: Scene["owners"] = places.map((place) => ({ kind: "place", place }));
  const all: Array<{ id: number; points: Pt[]; level?: string }> = zones.map((zone) => {
    owners.push({ kind: "zone", zone });
    return { id: owners.length - 1, points: zone.points, level: zone.level };
  });
  let draftId = -1;
  if (draft && draft.points.length >= 3) {
    owners.push({ kind: "draft" });
    draftId = owners.length - 1;
    all.push({ id: draftId, points: draft.points, level: draft.level });
  }
  const regions = zoneRegions(layer, all, plane);

  const ground = groundOf(regions, plane);
  /** A label for the big pieces, and one on every floor the group is on, however small it is there (the vent over A on Nuke). */
  const anchorsOf = (ids: Set<number>): Anchor[] => {
    const anchors = groupAnchors(regions, ids);
    const missing = [...ids]
      .flatMap((id) => ground.get(id) ?? [])
      .filter((g) => g.cells >= MIN_GROUND)
      .sort((a, b) => b.cells - a.cells)
      .filter((g, i, all) => all.findIndex((o) => o.level === g.level) === i && !anchors.some((a) => plane.toWorld([a.x * K, a.y * K]).level === g.level));
    return [...anchors, ...missing.map((g) => ({ x: g.x, y: g.y, area: g.cells }))].map((a) => ({ x: a.x * K, y: a.y * K, area: a.area }));
  };

  const names = new Map<string, Set<number>>();
  const groups = new Map<string, { label: string; sites?: string; ids: Set<number> }>();
  owners.forEach((o, id) => {
    const [name, g]: [string, Grouping] = o.kind === "place" ? [o.place.short, o.place] : o.kind === "zone" ? [o.zone.name, o.zone] : [draft!.name.trim(), draft!];
    if (o.kind !== "draft") names.set(name, (names.get(name) ?? new Set()).add(id));
    const group = side === "CT" ? (g.ctSpot ? { label: g.ctSpot, sites: undefined } : null) : laneGroup(g);
    if (!group) return;
    const key = `${group.label}|${group.sites ?? ""}`;
    const entry = groups.get(key) ?? { ...group, ids: new Set<number>() };
    entry.ids.add(id);
    groups.set(key, entry);
  });
  const area = (key: string, label: string, ids: Set<number>, sites?: string): Area[] => {
    const loops = groupLoops(regions, ids, layer.floor);
    if (loops.length === 0) return [];
    return [{ key, label, sites, ids, path: loopsPath(loops), anchors: anchorsOf(ids) }];
  };
  return {
    regions,
    owners,
    pathOf: (id) => (ground.has(id) ? ownerPath(regions, id, layer.floor) : null),
    names: [...names].flatMap(([name, ids]) => area(name, name, ids)),
    groups: [...groups].flatMap(([key, g]) => area(key, g.label, g.ids, g.sites)),
    draft: draftId >= 0 ? ownerPath(regions, draftId, layer.floor) : null,
  };
}

/**
 * Bombsites a lane's label names. Pieces of one name can lead to different ones
 * (Ramp on Nuke: A and B upstairs, B downstairs), so the piece under the label
 * decides; off all of them it is every site of the name.
 */
export const sitesOf = (parts: Array<Pick<Area, "sites" | "ids">>, owner: number): string =>
  parts.find((a) => a.ids.has(owner))?.sites ?? [...new Set(parts.flatMap((a) => a.sites?.split("+") ?? []))].sort().join("+");

/** Owner id under a canvas point, -1 off every area. */
export function ownerIdAt({ own }: Regions, x: number, y: number): number {
  const cx = Math.floor(x / K);
  const cy = Math.floor(y / K);
  return cx < 0 || cy < 0 || cx >= AREA_SIZE || cy >= AREA_SIZE ? -1 : own[cy * AREA_SIZE + cx];
}

/** Owner under a canvas point, null off every area. */
export const ownerAt = (scene: Scene, [x, y]: Pt): Scene["owners"][number] | null => scene.owners[ownerIdAt(scene.regions, x, y)] ?? null;
