/**
 * The leader's pointer on a viewer's map: ten points a second become one
 * smooth way, and a pointer that left the map or rests for long fades out. Pure, covered by
 * scripts/test-replay-live.ts.
 */
import type { LiveCursor } from "./live";

/** At rest this long, the pointer starts to fade. A held finger repeats its place, so it stays. */
export const CURSOR_REST_MS = 5_000;
export const CURSOR_FADE_MS = 400;
/** A step takes as long as the last one took to arrive, within these limits. */
const GLIDE_MS = [60, 180] as const;

export interface CursorView extends LiveCursor {
  alpha: number;
  /** It looks the same for this long, ms: 0 while it moves or fades. */
  still: number;
}

export class CursorTrail {
  private from: LiveCursor | null = null;
  private to: LiveCursor | null = null;
  private start = 0;
  private glide: number = GLIDE_MS[0];
  /** When it starts to fade. */
  private until = 0;

  push(next: LiveCursor, now: number) {
    if (next.off) {
      this.until = Math.min(this.until, now);
      return;
    }
    const shown = this.at(now);
    // Out of nothing, or onto the other floor (drawn elsewhere): there at once.
    this.from = shown && shown.z === next.z ? { x: shown.x, y: shown.y, z: shown.z } : next;
    this.to = next;
    this.glide = Math.min(GLIDE_MS[1], Math.max(GLIDE_MS[0], now - this.start));
    this.start = now;
    this.until = now + CURSOR_REST_MS;
  }

  clear() {
    this.from = this.to = null;
  }

  at(now: number): CursorView | null {
    const { from, to } = this;
    if (!from || !to) return null;
    const age = now - this.start;
    const alpha = Math.min(1, 1 - (now - this.until) / CURSOR_FADE_MS);
    if (alpha <= 0) return null;
    const t = Math.min(1, Math.max(0, age / this.glide));
    return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, z: to.z, alpha, still: t < 1 ? 0 : Math.max(0, this.until - now) };
  }
}
