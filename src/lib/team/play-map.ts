/**
 * Geometry of the still play maps on the team screens (`PlayMap`): world
 * units to radar pixels, the part of the radar worth showing, and labels that
 * don't cover each other. Everything is in pixels of the 1024 × 1024 radar.
 *
 * Pure module, covered by `npm run test:team`.
 */
import { floorOrigin, makeWorldToCanvas } from "@/lib/canvas/radar";
import { FULL_RADAR, radarCrop, type RadarCrop } from "@/lib/studio/radar-crop";
import { getMapConfig, radarConfigFor } from "@/lib/utils/maps";
import type { SiteCentres } from "@/lib/analysis/sites";
import type { RoundBreakdown } from "./antistrat";
import type { Play } from "./plays";

export type XY = [number, number];

/**
 * World point to a flat one, rounded. Nuke and Vertigo draw their two floors
 * next to each other: a point of the lower floor is moved to where the upper
 * floor's scale puts it on that drawing. Reports keep flat points, so nothing
 * after them needs the height, and two spots above each other stay apart.
 */
export function flatPoint(map: string): (x: number, y: number, z: number | null | undefined) => XY {
  const config = radarConfigFor(map);
  return (x, y, z) => {
    const o = config ? floorOrigin(config, z) : null;
    return o && config ? [Math.round(x + config.posX - o.posX), Math.round(y + config.posY - o.posY)] : [Math.round(x), Math.round(y)];
  };
}

/** Names of the bombsites where the map draws them. */
export function siteCallouts(map: string, sites: SiteCentres): Array<{ text: string; x: number; y: number }> {
  const flat = flatPoint(map);
  return (["A", "B"] as const).flatMap((text) => {
    const s = sites[text];
    if (!s) return [];
    const [x, y] = flat(s.x, s.y, s.z);
    return [{ text, x, y }];
  });
}

/**
 * A route in radar pixels cut where it changes floors: the two are drawn next
 * to each other, so the line between them would cross the whole map.
 */
export function splitByFloor(map: string, points: XY[]): XY[][] {
  const box = getMapConfig(map)?.lower?.box;
  if (!box) return [points];
  const below = ([x, y]: XY) => x >= box.x - 8 && x <= box.x + box.w + 8 && y >= box.y - 8 && y <= box.y + box.h + 8;
  const parts: XY[][] = [];
  points.forEach((p, i) => {
    if (i === 0 || below(p) !== below(points[i - 1])) parts.push([p]);
    else parts[parts.length - 1].push(p);
  });
  return parts;
}

/** Flat point (`flatPoint`) to radar pixel for `map` (the map's name, "de_mirage"). */
export function radarPoint(map: string): (x: number, y: number) => XY {
  const toCanvas = makeWorldToCanvas(radarConfigFor(map), 1024);
  return (x, y) => {
    const p = toCanvas(x, y);
    return [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10];
  };
}

/** Never zoom in further than this many radar pixels across: the viewer must still know where on the map it is. */
export const MIN_FOCUS = 420;
const FOCUS_PAD = 56;
/** Room for a whole mark past the edge of the drawn map, for one that stands right at it. */
const EDGE_PAD = 24;

/**
 * The part of the radar around `points` at `aspect` (width / height), inside
 * the map's drawn box. No points = the whole drawn map.
 */
export function focusCrop(map: string, points: XY[], aspect?: number): RadarCrop {
  const drawn = getMapConfig(map) ? radarCrop(map) : FULL_RADAR;
  if (points.length === 0) return drawn;
  const ratio = aspect ?? drawn.w / drawn.h;
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const left = Math.min(drawn.x, Math.min(...xs) - EDGE_PAD);
  const top = Math.min(drawn.y, Math.min(...ys) - EDGE_PAD);
  const full = {
    x: left,
    y: top,
    w: Math.max(drawn.x + drawn.w, Math.max(...xs) + EDGE_PAD) - left,
    h: Math.max(drawn.y + drawn.h, Math.max(...ys) + EDGE_PAD) - top,
  };
  const x0 = Math.min(...xs) - FOCUS_PAD;
  const x1 = Math.max(...xs) + FOCUS_PAD;
  const y0 = Math.min(...ys) - FOCUS_PAD;
  const y1 = Math.max(...ys) + FOCUS_PAD;
  let w = Math.max(x1 - x0, (y1 - y0) * ratio, MIN_FOCUS);
  let h = w / ratio;
  // Everything asked for fits, so a crop larger than the drawn map only happens when the marks span it.
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  if (w > full.w && h > full.h) {
    const k = Math.max(full.w / w, full.h / h);
    w *= k;
    h *= k;
  }
  const inside = (c: number, size: number, from: number, len: number) =>
    size >= len ? from + (len - size) / 2 : Math.min(Math.max(c - size / 2, from), from + len - size);
  const round = Math.round;
  return { x: round(inside(cx, w, full.x, full.w)), y: round(inside(cy, h, full.y, full.h)), w: round(w), h: round(h) };
}

export type LabelSide = "right" | "left" | "bottom" | "top";

export interface LabelBox {
  /** The mark the label belongs to. */
  at: XY;
  /** Label size and the mark's radius, in the same radar pixels. */
  w: number;
  h: number;
  r: number;
}

type Rect = [number, number, number, number];

const overlap = (a: Rect, b: Rect) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));

/**
 * A side for every label, in order: the one that covers the least of other
 * marks, labels already placed and the map's edge; right wins a tie.
 */
export function placeLabels(labels: LabelBox[], crop: RadarCrop, taken: Array<{ at: XY; r: number }> = []): LabelSide[] {
  const marks: Rect[] = [...labels.map((l) => ({ at: l.at, r: l.r })), ...taken].map(({ at, r }) => [at[0] - r, at[1] - r, at[0] + r, at[1] + r]);
  const placed: Rect[] = [];
  return labels.map((l, i) => {
    const [x, y] = l.at;
    const gap = l.r + 5;
    const options: Array<[LabelSide, Rect]> = [
      ["right", [x + gap, y - l.h / 2, x + gap + l.w, y + l.h / 2]],
      ["left", [x - gap - l.w, y - l.h / 2, x - gap, y + l.h / 2]],
      ["bottom", [x - l.w / 2, y + gap, x + l.w / 2, y + gap + l.h]],
      ["top", [x - l.w / 2, y - gap - l.h, x + l.w / 2, y - gap]],
    ];
    let best = options[0];
    let bestCost = Infinity;
    for (const o of options) {
      const [, box] = o;
      const area = l.w * l.h;
      const seen = overlap(box, [crop.x, crop.y, crop.x + crop.w, crop.y + crop.h]);
      let cost = (area - seen) * 3;
      marks.forEach((m, j) => {
        if (j !== i) cost += overlap(box, m);
      });
      for (const p of placed) cost += overlap(box, p) * 2;
      if (cost < bestCost - 1) {
        best = o;
        bestCost = cost;
      }
    }
    placed.push(best[1]);
    return best[0];
  });
}

/**
 * Where to write a route's "×3": two thirds of the way along it, past the
 * spawn stretch every lane shares and before the crowd at the site.
 */
export function routeMark(points: XY[]): XY {
  const parts = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]));
  let left = (parts.reduce((a, b) => a + b, 0) * 2) / 3;
  for (let i = 0; i < parts.length; i++) {
    if (left <= parts[i] && parts[i] > 0) {
      const k = left / parts[i];
      return [points[i][0] + (points[i + 1][0] - points[i][0]) * k, points[i][1] + (points[i + 1][1] - points[i][1]) * k];
    }
    left -= parts[i];
  }
  return points[points.length - 1] ?? [0, 0];
}

export interface LaneRoute {
  points: Array<[number, number, number]>;
  side: "T";
  badge?: string;
  faint?: boolean;
}

/**
 * A T round as one arrow per lane ("×3") instead of five near-identical
 * lines; everyone who did not go in is a faint line.
 */
export function laneRoutes(play: Play, r: Pick<RoundBreakdown, "paths">): LaneRoute[] {
  const path = new Map(r.paths.map((p) => [p.steamId, p]));
  const main = play.lanes.flatMap(({ ids }): LaneRoute[] => {
    const own = ids.flatMap((id) => path.get(id) ?? []).filter((p) => p.points.length > 1);
    // The one who got furthest stands for the lane: a route cut short by a death ends in the middle of nowhere.
    const best = own.sort((a, b) => Number(b.onSite) - Number(a.onSite) || b.points.length - a.points.length)[0];
    return best ? [{ points: best.points, side: "T", badge: `×${ids.length}` }] : [];
  });
  const rest = play.rest.flatMap(({ ids }) =>
    ids.flatMap((id): LaneRoute[] => {
      const p = path.get(id);
      return p && p.points.length > 1 ? [{ points: p.points, side: "T", faint: true }] : [];
    })
  );
  return [...rest, ...main];
}
