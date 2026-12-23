/**
 * Where the utility target map draws things: the part of the map it opens on,
 * the rings and their captions. Pure (no React, no canvas); covered by
 * `npm run test:utility-verdict`.
 */
import type { Point3 } from "@/lib/analysis/utility";
import { MIN_JUDGED, placeCaption, sourceBeams, spreadCircles, type Circle, type SourceBeam, type Spread, type UtilityEvent, type UtilityTarget } from "./utility-targets";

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

export interface TargetNode extends Spread<Circle> {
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
 * Rings for every target with `MIN_JUDGED` judged grenades and for the next
 * busiest up to a limit, dots for the rest. Depends only on the targets and the
 * size of the map, never on the mode, the picked target or the order given, so
 * nothing jumps when those change. `px` is one CSS pixel in canvas units.
 */
export function layoutTargets(targets: readonly UtilityTarget[], project: Project, px: number, narrow: boolean, size: number): TargetNode[] {
  const limit = narrow ? 8 : 12;
  const nodes = [...targets]
    .sort((a, b) => b.judged - a.judged || b.neutral - a.neutral || a.key.localeCompare(b.key))
    .map((target, i) => ({ target, big: target.judged >= MIN_JUDGED || i < limit, ...project(target.at) }))
    // What the view leaves out must not be pushed back to its edge.
    .filter((n) => inView(n, size))
    .map((n) => ({ ...n, r: (n.big ? ringRadius(n.target.judged, narrow) : 4) * px }));
  const big = spreadCircles(nodes.filter((n) => n.big), 4 * px, size);
  // A small dot under a ring would only be a smudge: the list still has it.
  const small = nodes.filter((n) => !n.big && big.every((b) => Math.hypot(b.x - n.x, b.y - n.y) > b.r + n.r));
  return [...big, ...small.map((n) => ({ ...n, home: { x: n.x, y: n.y } }))];
}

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
  own: Circle;
  w: number;
  /** Has to be shown: with no room beside its circle it goes further away, on a line. */
  must: boolean;
}

export interface PlacedCaption {
  box: Box;
  /** Too far to be read as the circle's own without a line. */
  line: boolean;
}

/** Places for captions of height `h`, null where there is none. Adds the boxes to `taken`. */
export function placeCaptions(captions: readonly Caption[], circles: readonly Circle[], taken: Box[], h: number, px: number, size: number): Array<PlacedCaption | null> {
  const out = captions.map((): PlacedCaption | null => null);
  const place = (must: boolean, reach: number, line: boolean) =>
    captions.forEach((c, i) => {
      if (out[i] || c.must !== must) return;
      const box = placeCaption(c.own, c.w, h, line ? [] : circles.filter((o) => o !== c.own), taken, size, reach * px);
      if (box) out[i] = { box, line };
    });
  place(true, 26, false);
  place(true, 90, true);
  place(true, 220, true);
  place(false, 26, false);
  return out;
}

/** Where a line from the caption to its circle starts and ends. */
export function captionLine([x0, y0, x1, y1]: Box, c: Circle): { from: { x: number; y: number }; to: { x: number; y: number } } {
  const from = { x: Math.min(x1, Math.max(x0, c.x)), y: Math.min(y1, Math.max(y0, c.y)) };
  const d = Math.hypot(from.x - c.x, from.y - c.y) || 1;
  return { from, to: { x: c.x + ((from.x - c.x) / d) * c.r, y: c.y + ((from.y - c.y) / d) * c.r } };
}
