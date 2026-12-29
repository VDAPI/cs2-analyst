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

/** Whether a radar pixel belongs to the drawing of the lower floor (Nuke, Vertigo). */
export function onLowerFloor(map: string): (p: XY) => boolean {
  const box = getMapConfig(map)?.lower?.box;
  return ([x, y]) => !!box && x >= box.x - 8 && x <= box.x + box.w + 8 && y >= box.y - 8 && y <= box.y + box.h + 8;
}

/**
 * A route in radar pixels cut where it changes floors: the two are drawn next
 * to each other, so the line between them would cross the whole map.
 */
export function splitByFloor(map: string, points: XY[]): XY[][] {
  const below = onLowerFloor(map);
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

/**
 * What a still map shows when nobody says otherwise: the whole map, or on a map
 * drawn as two floors (Nuke, Vertigo) the part around the marks, because half
 * of that picture is a floor nobody is on. Same shape either way, so stepping
 * from round to round never changes the picture's height.
 */
export function mapCrop(map: string, points: XY[]): RadarCrop {
  const whole = focusCrop(map, []);
  return getMapConfig(map)?.lower ? focusCrop(map, points, whole.w / whole.h) : whole;
}

export interface LabelAsk {
  /** The mark the label belongs to, in radar pixels. */
  at: XY;
  /** Label size and the mark's radius, in screen pixels. */
  w: number;
  h: number;
  r: number;
  /** Tries the mark itself first: a count written inside it. */
  on?: boolean;
  /** Right next to its mark or not at all: for a mark that means nothing without knowing which label is its. */
  near?: boolean;
  /** One of several marks shoulder to shoulder: further out, so the line back to its mark (`leaderOf`) can be seen. */
  far?: boolean;
  /** Other marks it may belong to instead: a route's count can sit anywhere along it. */
  or?: XY[];
}

/** Where a label goes: the point it hangs on and its centre from there, in screen pixels. */
export interface LabelSpot {
  at: XY;
  dx: number;
  dy: number;
}

type Rect = [number, number, number, number];

const overlap = (a: Rect, b: Rect) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));

/** Directions around a mark, the most readable first. */
const AROUND: XY[] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
/** Pixels between a mark and its label: next to it, then further out. */
const GAPS = [4, 14];
const FAR_GAPS = [10, 20, 32];
/** Share of a label another mark may cover before the label is better left out. */
const MAX_COVERED = 0.45;
/** A line to a label passes other dots at least this far (screen pixels) from their middle. */
const DOT_CLEAR = 9;
/** How far a point is from the line between two others. */
function nearLine([x, y]: XY, [x1, y1]: XY, [x2, y2]: XY): number {
  const len2 = (x2 - x1) ** 2 + (y2 - y1) ** 2 || 1;
  const k = Math.min(1, Math.max(0, ((x - x1) * (x2 - x1) + (y - y1) * (y2 - y1)) / len2));
  return Math.hypot(x - x1 - k * (x2 - x1), y - y1 - k * (y2 - y1));
}
/** Clear pixels between two labels in one line. */
const LABEL_GAP = 5;

/**
 * A place for every label of a picture `width` screen pixels wide, in order:
 * never cut by the edge, never on another label, off the marks where there is
 * room. Null = no such place; the list next to the map still says it.
 */
export function layoutLabels(asks: LabelAsk[], crop: RadarCrop, width: number, taken: Array<{ at: XY; r: number }> = []): Array<LabelSpot | null> {
  const k = width / crop.w;
  const height = crop.h * k;
  const px = ([x, y]: XY): XY => [(x - crop.x) * k, (y - crop.y) * k];
  const square = (at: XY, r: number): Rect => {
    const [x, y] = px(at);
    return [x - r, y - r, x + r, y + r];
  };
  // A smoke with its count inside is an area, text over it stays readable.
  const own = asks.map((a) => square(a.at, a.on ? 0 : a.r));
  const others = taken.map((m) => square(m.at, m.r));
  const placed: Rect[] = [];
  const dots = asks.filter((a) => !a.on).map((a) => a.at);
  const away = (b: Rect, [x, y]: XY) => Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - y, 0, y - b[3]));
  return asks.map((a) => {
    const area = a.w * a.h;
    let best: { spot: LabelSpot; box: Rect; cost: number } | null = null;
    [a.at, ...(a.or ?? [])].forEach((at, nth) => {
      const [x, y] = px(at);
      // Off the picture (the other floor): its label would hang on the edge, next to nothing.
      if (x < 0 || y < 0 || x > width || y > height) return;
      const centres: XY[] = a.on ? [[0, 0]] : [];
      for (const gap of a.near ? GAPS.slice(0, 1) : a.far ? FAR_GAPS : GAPS) for (const [sx, sy] of AROUND) centres.push([sx * (a.w / 2 + a.r * (sx && sy ? 0.6 : 1) + gap), sy * (a.h / 2 + a.r * (sx && sy ? 0.6 : 1) + gap)]);
      centres.forEach(([ox, oy], j) => {
        // Slid back inside the picture: near an edge a label hangs a little off its mark's middle.
        const cx = Math.min(Math.max(x + ox, a.w / 2 + 2), width - a.w / 2 - 2);
        const cy = Math.min(Math.max(y + oy, a.h / 2 + 2), height - a.h / 2 - 2);
        if (a.near && Math.hypot(cx - x - ox, cy - y - oy) > a.h / 2) return;
        const box: Rect = [cx - a.w / 2, cy - a.h / 2, cx + a.w / 2, cy + a.h / 2];
        // Two numbers side by side read as one ("2" and "4" as 24).
        if (placed.some((p) => overlap([box[0] - LABEL_GAP, box[1], box[2] + LABEL_GAP, box[3]], p) > 1)) return;
        const covered = [...own, ...others].reduce((sum, m) => sum + overlap(box, m), 0) / area;
        // A name closer to somebody else's dot than to its own is read as his.
        const mine = away(box, [x, y]);
        const stolen = !a.on && dots.some((d) => d !== at && away(box, px(d)) < mine) ? 0.2 : 0;
        // Its line must not run over somebody else's dot on the way.
        const crossed = a.far && dots.some((d) => d !== at && nearLine(px(d), [x, y], [cx, cy]) < DOT_CLEAR) ? 0.6 : 0;
        const cost = covered + stolen + crossed + j * 0.004 + nth * 0.05;
        if (covered <= MAX_COVERED && (!best || cost < best.cost)) best = { spot: { at, dx: Math.round(cx - x), dy: Math.round(cy - y) }, box, cost };
      });
    });
    const found = best as { spot: LabelSpot; box: Rect } | null;
    if (found) placed.push(found.box);
    return found?.spot ?? null;
  });
}

/** A line shorter than this says nothing the label's place does not. */
const LEADER_FROM = 5;

/**
 * The line from a mark to its label, from the mark's edge to the box's, in
 * screen pixels from the mark; null when the label sits right at it.
 */
export function leaderOf(spot: LabelSpot, box: { w: number; h: number; r: number }): { from: XY; length: number; angle: number } | null {
  // The box's point closest to the mark.
  const edge = (d: number, half: number) => Math.min(Math.max(0, d - half), d + half);
  const end: XY = [edge(spot.dx, box.w / 2), edge(spot.dy, box.h / 2)];
  const reach = Math.hypot(end[0], end[1]);
  const length = reach - box.r;
  if (length < LEADER_FROM) return null;
  const k = box.r / reach;
  return { from: [end[0] * k, end[1] * k], length: Math.round(length), angle: Math.round((Math.atan2(end[1], end[0]) * 180) / Math.PI) };
}

/** The point this far along a line, 0–1. */
export function alongRoute(points: XY[], share: number): XY {
  const parts = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]));
  let left = parts.reduce((a, b) => a + b, 0) * share;
  for (let i = 0; i < parts.length; i++) {
    if (left <= parts[i] && parts[i] > 0) {
      const k = left / parts[i];
      return [points[i][0] + (points[i + 1][0] - points[i][0]) * k, points[i][1] + (points[i + 1][1] - points[i][1]) * k];
    }
    left -= parts[i];
  }
  return points[points.length - 1] ?? [0, 0];
}

/** Coming back this close (radar pixels) to where the route already was makes a loop. */
const LOOP_PX = 22;
/** Corners flatter than this are the player's wobble, not the way. */
const FLAT_PX = 7;
const ROUND_PX = 16;

/** The way without the walking about: loops cut out, wobble straightened. */
export function cleanRoute(points: XY[]): XY[] {
  // Even steps, so two stretches that cross meet in some point of both.
  const dense: XY[] = [];
  points.forEach((p, i) => {
    const q = points[i - 1];
    if (q) {
      const n = Math.max(1, Math.round(Math.hypot(p[0] - q[0], p[1] - q[1]) / (LOOP_PX / 2)));
      for (let j = 1; j < n; j++) dense.push([q[0] + ((p[0] - q[0]) * j) / n, q[1] + ((p[1] - q[1]) * j) / n]);
    }
    dense.push(p);
  });
  const way: XY[] = [];
  for (let i = 0; i < dense.length; i++) {
    let back = i;
    for (let j = dense.length - 1; j > i + 4; j--)
      if (Math.hypot(dense[j][0] - dense[i][0], dense[j][1] - dense[i][1]) < LOOP_PX) {
        back = j;
        break;
      }
    way.push(dense[i]);
    // The last point stays: it is where he got to.
    i = back === dense.length - 1 && back > i ? back - 1 : back;
  }
  return straighten(way);
}

function straighten(points: XY[]): XY[] {
  if (points.length <= 2) return points;
  const [a, b] = [points[0], points[points.length - 1]];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  let far = 0;
  let at = 0;
  points.forEach((p, i) => {
    const d = len === 0 ? Math.hypot(p[0] - a[0], p[1] - a[1]) : Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / len;
    if (d > far) {
      far = d;
      at = i;
    }
  });
  if (far <= FLAT_PX) return [a, b];
  return [...straighten(points.slice(0, at + 1)).slice(0, -1), ...straighten(points.slice(at))];
}

/** SVG path of a route with its corners rounded. */
export function routePath(points: XY[]): string {
  const f = (n: number) => String(Math.round(n * 10) / 10);
  const towards = (from: XY, to: XY, by: number): XY => {
    const len = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
    const k = Math.min(by, len / 2) / len;
    return [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k];
  };
  return points
    .map((p, i) => {
      if (i === 0) return `M${f(p[0])} ${f(p[1])}`;
      if (i === points.length - 1) return `L${f(p[0])} ${f(p[1])}`;
      const [a, b] = [towards(p, points[i - 1], ROUND_PX), towards(p, points[i + 1], ROUND_PX)];
      return `L${f(a[0])} ${f(a[1])}Q${f(p[0])} ${f(p[1])} ${f(b[0])} ${f(b[1])}`;
    })
    .join("");
}

export interface LaneRoute {
  points: Array<[number, number, number]>;
  side: "T";
  badge?: string;
  faint?: boolean;
}

/** The part of a route drawn before the hit. */
const APPROACH_S = 25;

/**
 * A T round as one arrow per lane ("×3") instead of five near-identical
 * lines; everyone who did not go in is a faint line.
 */
export function laneRoutes(play: Play, r: Pick<RoundBreakdown, "paths"> & { hitS?: number | null }): LaneRoute[] {
  // A default walks about for a minute first: the arrow is the way in, not the waiting.
  const from = play.lanes.length > 0 && r.hitS != null ? r.hitS - APPROACH_S : -Infinity;
  const path = new Map(
    r.paths.map((p) => {
      const last = p.points.filter((x) => x[2] >= from);
      return [p.steamId, { ...p, points: last.length > 1 ? last : p.points.slice(-2) }];
    })
  );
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
