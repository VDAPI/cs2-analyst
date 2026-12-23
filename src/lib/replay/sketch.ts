/**
 * From a finger to a shape: smoothing and simplifying strokes, and when a
 * saved drawing is on the map. Pure, covered by scripts/test-replay-notes.ts.
 * Points are world coordinates; `unit` is world units per CSS pixel, so the
 * result feels the same at every zoom.
 */
import { countPoints, MAX_DRAWING_POINTS, MAX_POINTS, MAX_SHAPES, NOTE_WINDOW_S, type NoteColor, type NoteShape } from "./notes";
import { TICK_RATE } from "./types";

export type Pt = [number, number];
export type DrawTool = NoteShape["type"];

/** Samples closer than this (CSS px) are the hand trembling. */
const MIN_STEP_PX = 2;
/** How far (CSS px) the simplified line may be from the hand's. */
const TOLERANCE_PX = 1.2;
/** A stroke shorter than this is a tap, not a line. */
const MIN_LENGTH_PX = 10;
/** An arrow that bends less than this is meant to be straight. */
const STRAIGHT_PX = 7;
const STRAIGHT_SHARE = 0.06;

const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function pathLength(pts: Pt[]): number {
  let sum = 0;
  for (let i = 1; i < pts.length; i++) sum += dist(pts[i - 1], pts[i]);
  return sum;
}

function toSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** Ramer–Douglas–Peucker, without recursion. */
export function simplify(pts: Pt[], tolerance: number): Pt[] {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: Pt[] = [[0, pts.length - 1]];
  for (let range = stack.pop(); range; range = stack.pop()) {
    const [from, to] = range;
    let far = 0;
    let at = -1;
    for (let i = from + 1; i < to; i++) {
      const d = toSegment(pts[i], pts[from], pts[to]);
      if (d > far) {
        far = d;
        at = i;
      }
    }
    if (at > 0 && far > tolerance) {
      keep[at] = 1;
      stack.push([from, at], [at, to]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

/** Every point moves to the middle of its neighbours; the ends stay. */
export function smooth(pts: Pt[], passes = 2): Pt[] {
  let out = pts;
  for (let n = 0; n < passes && out.length > 2; n++) {
    const src = out;
    out = src.map((p, i) => {
      if (i === 0 || i === src.length - 1) return p;
      return [(src[i - 1][0] + 2 * p[0] + src[i + 1][0]) / 4, (src[i - 1][1] + 2 * p[1] + src[i + 1][1]) / 4];
    });
  }
  return out;
}

/** Whether the next sample is far enough from the last one to keep. */
export const farEnough = (last: Pt, next: Pt, unit: number) => dist(last, next) >= MIN_STEP_PX * unit;

/** The stroke as it is stored: smooth, at most `max` points, whole units. Null for a tap. */
export function finishStroke(raw: Pt[], unit: number, max = MAX_POINTS): Pt[] | null {
  if (raw.length < 2 || max < 2 || pathLength(raw) < MIN_LENGTH_PX * unit) return null;
  const line = smooth(raw);
  let tolerance = TOLERANCE_PX * unit;
  let out = simplify(line, tolerance);
  while (out.length > max) {
    tolerance *= 1.5;
    out = simplify(line, tolerance);
  }
  return out.map(([x, y]) => [Math.round(x), Math.round(y)]);
}

/** Drags of the arrow tool: straight when nearly so, otherwise the way it went. */
export function finishArrow(raw: Pt[], unit: number, max = MAX_POINTS): Pt[] | null {
  if (raw.length < 2) return null;
  const a = raw[0];
  const b = raw[raw.length - 1];
  // Back to where it started: there is no direction to point in.
  if (dist(a, b) < MIN_LENGTH_PX * unit) return null;
  const bend = Math.max(...raw.map((p) => toSegment(p, a, b)));
  if (bend <= Math.max(STRAIGHT_PX * unit, STRAIGHT_SHARE * dist(a, b))) {
    return [a, b].map(([x, y]) => [Math.round(x), Math.round(y)]);
  }
  return finishStroke(raw, unit, max);
}

/** The finished shape, or null when there is nothing to add (a tap, a full drawing). */
export function finishShape(
  tool: DrawTool,
  color: NoteColor,
  raw: Pt[],
  unit: number,
  shapes: readonly NoteShape[],
  z?: number
): NoteShape | null {
  if (raw.length === 0 || shapes.length >= MAX_SHAPES) return null;
  const level = z == null ? {} : { z: Math.round(z) };
  const room = MAX_DRAWING_POINTS - countPoints(shapes);
  if (tool === "pin") {
    const [x, y] = raw[raw.length - 1];
    return room > 0 ? { type: "pin", color, at: [Math.round(x), Math.round(y)], ...level } : null;
  }
  const max = Math.min(MAX_POINTS, room);
  const points = tool === "arrow" ? finishArrow(raw, unit, max) : finishStroke(raw, unit, max);
  return points && points.length >= 2 ? { type: tool, color, points, ...level } : null;
}

const WINDOW = NOTE_WINDOW_S * TICK_RATE;
const FADE = 0.4 * TICK_RATE;

/** A drawing's opacity at `tick`: there for ±3 s around its moment, with soft ends. */
export function noteAlpha(noteTick: number, tick: number): number {
  const left = WINDOW - Math.abs(tick - noteTick);
  return Math.max(0, Math.min(1, left / FADE));
}

/** Bézier control points of a smooth curve through `pts` (centripetal Catmull–Rom, so it never loops at tight corners). */
export function curveThrough(pts: Pt[]): Array<{ c1: Pt; c2: Pt; to: Pt }> {
  const out: Array<{ c1: Pt; c2: Pt; to: Pt }> = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p0 = pts[i - 1] ?? p1;
    const p3 = pts[i + 2] ?? p2;
    const d1 = Math.sqrt(dist(p0, p1));
    const d2 = Math.sqrt(dist(p1, p2));
    const d3 = Math.sqrt(dist(p2, p3));
    const control = (near: Pt, prev: Pt, next: Pt, dPrev: number, dNext: number): Pt => {
      if (dPrev < 1e-6 || dNext < 1e-6) return near;
      const a = 2 * dPrev * dPrev + 3 * dPrev * dNext + dNext * dNext;
      const n = 3 * dPrev * (dPrev + dNext);
      const at = (k: 0 | 1) => (near[k] * a - prev[k] * dNext * dNext + next[k] * dPrev * dPrev) / n;
      return [at(0), at(1)];
    };
    out.push({ c1: control(p1, p0, p2, d1, d2), c2: control(p2, p3, p1, d3, d2), to: p2 });
  }
  return out;
}
