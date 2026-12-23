/**
 * Where the utility target map draws things: the part of the map it opens on,
 * the rings and their captions. Pure (no React, no canvas); covered by
 * `npm run test:utility-verdict`.
 */
import type { Point3 } from "@/lib/analysis/utility";
import { MIN_JUDGED, sourceBeams, spreadCircles, wasteOf, type Circle, type SourceBeam, type Spread, type UtilityEvent, type UtilityTarget } from "./utility-targets";

type Box = [x0: number, y0: number, x1: number, y1: number];
type Project = (p: Point3) => { x: number; y: number };

/** The part of the picture on screen: its top-left corner and how much it is enlarged. */
export interface Camera {
  x: number;
  y: number;
  k: number;
}

export const WHOLE_MAP: Camera = { x: 0, y: 0, k: 1 };
/** Room left for captions on each side of the outermost ring, as a share of the view. */
const MARGIN = 0.17;
/** Zooming in by less is not worth hiding a part of the map. */
const MIN_ZOOM = 1.25;
const MAX_ZOOM = 2;

/** The view that holds all the points, or the whole map when they are spread over it. */
export function cameraOn(points: ReadonlyArray<{ x: number; y: number }>, size: number): Camera {
  if (points.length === 0) return WHOLE_MAP;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const k = Math.min(MAX_ZOOM, (size * (1 - 2 * MARGIN)) / Math.max(x1 - x0, y1 - y0, 1));
  if (k < MIN_ZOOM) return WHOLE_MAP;
  const side = size / k;
  const corner = (a: number, b: number) => Math.min(size - side, Math.max(0, (a + b) / 2 - side / 2));
  return { x: corner(x0, x1), y: corner(y0, y1), k };
}

export const inView = (p: { x: number; y: number }, size: number) => p.x >= 0 && p.y >= 0 && p.x <= size && p.y <= size;

/** A circle and the place it stands in: next to another one of that name a caption is still true. */
export type Named = Circle & { name?: string | null };

export interface TargetNode extends Spread<Named> {
  target: UtilityTarget;
  /** A ring with a number; the rest are dots. */
  big: boolean;
}

/** Ring radius in CSS px: from how many grenades were judged there, so it is the same in every mode. */
const ringRadius = (judged: number, narrow: boolean) => {
  if (judged < MIN_JUDGED) return narrow ? 10 : 12;
  return narrow ? 11 + Math.sqrt(judged) * 1.2 : 12 + Math.sqrt(judged) * 2.6;
};

/**
 * Rings for every target with `MIN_JUDGED` judged grenades, for every part of a
 * split one (they have to add up) and for the next busiest up to a limit, dots for the rest. Depends only on the targets and the
 * size of the map, never on the mode, the picked target or the order given, so
 * nothing jumps when those change. `px` is one CSS pixel in canvas units.
 */
export function layoutTargets(targets: readonly UtilityTarget[], project: Project, px: number, narrow: boolean, size: number): TargetNode[] {
  const limit = narrow ? 8 : 12;
  const nodes = [...targets]
    .sort((a, b) => b.judged - a.judged || b.neutral - a.neutral || a.key.localeCompare(b.key))
    .map((target, i) => ({ target, name: target.name, big: target.judged >= MIN_JUDGED || target.parent != null || i < limit, ...project(target.at) }))
    // What the view leaves out must not be pushed back to its edge.
    .filter((n) => inView(n, size))
    .map((n) => ({ ...n, r: (n.big ? ringRadius(n.target.judged, narrow) : 4) * px }));
  const big = spreadCircles(nodes.filter((n) => n.big), 4 * px, size);
  // A small dot under a ring would only be a smudge: the list still has it.
  const small = nodes.filter((n) => !n.big && big.every((b) => Math.hypot(b.x - n.x, b.y - n.y) > b.r + n.r));
  return [...big, ...small.map((n) => ({ ...n, home: { x: n.x, y: n.y } }))];
}

type Point = { x: number; y: number };

/** The shape of a beam: a slightly bent line that ends at the ring's edge. */
export function beamCurve(from: Point, to: Circle): { bend: Point; end: Point } {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const len = Math.hypot(dx, dy) || 1;
  const end = { x: to.x - (dx / len) * to.r, y: to.y - (dy / len) * to.r };
  return { bend: { x: (from.x + end.x) / 2 - dy * 0.1, y: (from.y + end.y) / 2 + dx * 0.1 }, end };
}

/** Where the beam from a source outside the picture comes into sight, past the buttons in `boxes`. */
export function enterView(from: Point, to: Circle, boxes: readonly Box[], size: number): Point {
  const { bend, end } = beamCurve(from, to);
  for (let t = 0; t < 1; t += 0.01) {
    const at = (a: number, b: number, c: number) => (1 - t) ** 2 * a + 2 * t * (1 - t) * b + t ** 2 * c;
    const p = { x: at(from.x, bend.x, end.x), y: at(from.y, bend.y, end.y) };
    if (inView(p, size) && !boxes.some((b) => hits(b, [p.x, p.y, p.x, p.y]))) return p;
  }
  return end;
}

/** The number a target stands for: judged grenades, or the ones that gave nothing. */
export const countOf = (x: UtilityTarget, waste: boolean) => (waste ? wasteOf(x) : x.judged);

/** A dot that was picked grows into a ring where it stands. */
export const asRing = (n: TargetNode, px: number, narrow: boolean): TargetNode => (n.big ? n : { ...n, big: true, r: ringRadius(n.target.judged, narrow) * px });

/** Grenades from one place that earn a beam before a target is picked. */
const BEAM_MIN = 3;
/** Beams on the map before a target is picked. */
export const MAX_BEAMS = 3;

/** The busiest ways to all the targets together; every way to one target comes from `sourceBeams`. */
export function strongestBeams<T extends { events: readonly UtilityEvent[] }>(targets: readonly T[]): Array<{ to: T; beam: SourceBeam }> {
  return targets
    .flatMap((to) => sourceBeams(to.events).map((beam) => ({ to, beam })))
    .filter(({ beam }) => beam.count >= BEAM_MIN)
    .sort((a, b) => b.beam.count - a.beam.count)
    .slice(0, MAX_BEAMS);
}

export interface Caption {
  own: Named;
  /** Neighbours with the same name: one caption speaks for all of them. */
  twins?: readonly Circle[];
  w: number;
  /** Placed before the others, and never at their expense. */
  must?: boolean;
}

/** Same names this close (CSS px) share a caption… */
const SHARED = 80;
/** …and so do different ones when their dots touch: Heaven right above Rafters. */
const TOUCHING = 8;

/** Neighbours as one caption's circles, the first of them its own. */
export function shareNames<T extends Named>(circles: readonly T[], px: number): Array<{ names: string[]; own: T; twins: T[] }> {
  const out: Array<{ names: string[]; own: T; twins: T[] }> = [];
  for (const c of circles) {
    if (!c.name) continue;
    const { name } = c;
    const near = out.find((g) => [g.own, ...g.twins].some((o) => Math.hypot(o.x - c.x, o.y - c.y) < (o.name === name && g.names.length === 1 ? SHARED : TOUCHING) * px));
    if (!near) out.push({ names: [name], own: c, twins: [] });
    else {
      near.twins.push(c);
      if (!near.names.includes(name)) near.names.push(name);
    }
  }
  return out;
}

export interface PlacedCaption {
  box: Box;
  /** Thin lines to the circles it names, where it does not stand right beside them. */
  lines: Array<{ from: { x: number; y: number }; to: { x: number; y: number } }>;
}

/** Beside its circle a caption needs no line up to this gap (CSS px)… */
const BESIDE = 9;
/** …and when it is at least this much closer to it than to any other. */
const CLEAR_LEAD = 5;
/** What a place costs next to a clear one (in CSS px of distance): nearly as close to another ring, over a small dot. */
const UNCLEAR = 45;
const OVER_DOT = 25;
/** Never further than this from its circle. */
const CAPTION_REACH = 120;
/** Clear places beside a circle that are enough to choose from: no need to look further away. */
const ENOUGH = 60;
/** Rounds of letting the captions left without a place go first. */
const TURNS = 24;

const hits = (a: Box, b: Box) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
const nearest = (b: Box, c: Circle) => ({ x: Math.min(b[2], Math.max(b[0], c.x)), y: Math.min(b[3], Math.max(b[1], c.y)) });
const gapTo = (b: Box, c: Circle) => {
  const p = nearest(b, c);
  return Math.hypot(p.x - c.x, p.y - c.y) - c.r;
};

/** How far a point is from a line between two others. */
function offLine(p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }) {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const at = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(a.x + at * dx - p.x, a.y + at * dy - p.y);
}

/** What captions keep off. */
interface Obstacles {
  /** Never covered, and never closer to a caption than the circle it names, unless they share the name. */
  circles: readonly Named[];
  /** Small dots without a caption: covered only as a last resort. */
  dots?: readonly Circle[];
  boxes?: readonly Box[];
}

/** Every place a caption may stand in, the best first: always closer to its own circle than to any other. */
function captionSpots({ own, twins = [], w }: Caption, { circles, dots = [], boxes = [] }: Obstacles, h: number, px: number, size: number): PlacedCaption[] {
  const named = [own, ...twins];
  const others = circles.filter((o) => !named.includes(o));
  // One of the same name can't mislead; under one that covers its circle no place could be nearer.
  const foreign = others.filter((o) => (!own.name || o.name !== own.name) && Math.hypot(o.x - own.x, o.y - own.y) > o.r);
  const loose = dots.filter((o) => !named.includes(o));
  const spots: Array<PlacedCaption & { cost: number }> = [];
  let free = 0;
  for (let d = 2 * px; d <= CAPTION_REACH * px && free < ENOUGH; d += 3 * px) {
    for (let i = 0; i < 24; i++) {
      const a = Math.PI / 2 + (i * Math.PI) / 12;
      const x = own.x + Math.cos(a) * (own.r + d + w / 2);
      const y = own.y + Math.sin(a) * (own.r + d + h / 2);
      const box: Box = [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
      if (box[0] < 2 || box[1] < 2 || box[2] > size - 2 || box[3] > size - 2 || boxes.some((b) => hits(b, box))) continue;
      const mine = Math.min(...named.map((c) => gapTo(box, c)));
      const lead = Math.min(Infinity, ...foreign.map((o) => gapTo(box, o))) - mine;
      if (mine < 0 || lead < px || others.some((o) => gapTo(box, o) < 0)) continue;
      const covered = loose.filter((o) => gapTo(box, o) < 0).length;
      const clear = lead >= CLEAR_LEAD * px;
      const lines = named.filter((c) => !clear || loose.some((o) => gapTo(box, o) < mine) || gapTo(box, c) > BESIDE * px).map((to) => ({ from: nearest(box, to), to }));
      if (lines.some((l) => foreign.some((o) => offLine(o, l.from, l.to) < o.r))) continue;
      if (clear && covered === 0) free++;
      const slanted = Math.abs(Math.cos(a)) > 0.2 && Math.abs(Math.sin(a)) > 0.2;
      spots.push({ box, lines, cost: mine / px + (slanted ? 3 : 0) + (Math.sin(a) < 0 ? 1 : 0) + (clear ? 0 : UNCLEAR) + covered * OVER_DOT });
    }
  }
  return spots.sort((a, b) => a.cost - b.cost);
}

/**
 * Places for captions of height `h`. One without a free spot goes first in the
 * next try, so a caption in a crowd is not lost to one that has room elsewhere;
 * null only where nothing fits.
 */
export function placeCaptions(captions: readonly Caption[], obstacles: Obstacles, h: number, px: number, size: number): Array<PlacedCaption | null> {
  const spots = captions.map((c) => captionSpots(c, obstacles, h, px, size));
  const missing = (list: ReadonlyArray<PlacedCaption | null>) => list.reduce((n, c, i) => n + (c ? 0 : captions[i].must ? 100 : 1), 0);
  let order = captions.map((_, i) => i).sort((a, b) => Number(captions[b].must ?? false) - Number(captions[a].must ?? false));
  let best: Array<PlacedCaption | null> = captions.map(() => null);
  for (let turn = 0; turn < TURNS; turn++) {
    const placed: Array<PlacedCaption | null> = captions.map(() => null);
    for (const i of order) placed[i] = spots[i].find((s) => !placed.some((p) => p && hits(p.box, s.box))) ?? null;
    if (missing(placed) < missing(best)) best = placed;
    const lost = order.filter((i) => !placed[i] && spots[i].length > 0);
    if (lost.length === 0) break;
    order = [...lost, ...order.filter((i) => !lost.includes(i))];
  }
  return best;
}
