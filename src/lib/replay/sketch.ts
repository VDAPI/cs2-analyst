/**
 * A drawing on the map: when it is there and the curve through its points.
 * Pure, covered by scripts/test-replay-notes.ts.
 */
import { NOTE_WINDOW_S, type NoteShape } from "./notes";
import { TICK_RATE } from "./types";

export type Pt = [number, number];
export type DrawTool = NoteShape["type"];

export const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** `NOTE_WINDOW_S` in ticks. */
export const NOTE_WINDOW = NOTE_WINDOW_S * TICK_RATE;
const FADE = 0.4 * TICK_RATE;

/** A drawing's opacity at `tick`: there for ±3 s around its moment, with soft ends. */
export function noteAlpha(noteTick: number, tick: number): number {
  const left = NOTE_WINDOW - Math.abs(tick - noteTick);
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
