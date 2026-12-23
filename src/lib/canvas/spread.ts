/**
 * Motion helpers of the scene, in CSS pixels: a spring that glides offsets to
 * their new value, tokens pushed off each other, and seconds on smokes kept
 * clear of players. Pure.
 */

export interface Point {
  x: number;
  y: number;
}

export interface Circle extends Point {
  r: number;
}

/** 95% of the way in 0.18 s, without overshoot. */
const OMEGA = 4.74 / 0.18;

/** Critically damped offsets, one per key. `dt` 0 (paused, jump) lands at once. */
export class Springs {
  private state = new Map<string, { x: number; y: number; vx: number; vy: number }>();

  to(key: string, x: number, y: number, dt: number): Point {
    const s = this.state.get(key);
    if (!s || dt <= 0) {
      const at = { x, y, vx: 0, vy: 0 };
      this.state.set(key, at);
      return at;
    }
    const k = Math.exp(-OMEGA * dt);
    const dx = s.x - x;
    const dy = s.y - y;
    const qx = (s.vx + OMEGA * dx) * dt;
    const qy = (s.vy + OMEGA * dy) * dt;
    s.vx = (s.vx - OMEGA * qx) * k;
    s.vy = (s.vy - OMEGA * qy) * k;
    s.x = x + (dx + qx) * k;
    s.y = y + (dy + qy) * k;
    return s;
  }

  /** Sets where a key is now (its speed is kept). */
  set(key: string, x: number, y: number) {
    const s = this.state.get(key);
    if (s) {
      s.x = x;
      s.y = y;
    } else this.state.set(key, { x, y, vx: 0, vy: 0 });
  }

  keep(keys: Set<string>) {
    for (const k of this.state.keys()) if (!keys.has(k)) this.state.delete(k);
  }

  clear() {
    this.state.clear();
  }
}

/**
 * Pushes overlapping tokens of radius `r` apart (and off `fixed`), in place.
 * They move by about one radius; the scene marks the true spot with a dot.
 */
export function spreadTokens(tokens: Point[], r: number, fixed: Circle[]) {
  const need = r * 2.15;
  /** Moves `p` out of `q`; with `both`, each goes half the way. `n` picks a direction for two on one spot. */
  const push = (p: Point, q: Point, gap: number, both: boolean, n: number): boolean => {
    const d = Math.hypot(p.x - q.x, p.y - q.y);
    if (d >= gap) return false;
    const ux = d < 0.01 ? Math.cos(n * 2.4) : (p.x - q.x) / d;
    const uy = d < 0.01 ? Math.sin(n * 2.4) : (p.y - q.y) / d;
    const m = (gap - d) * (both ? 0.5 : 1);
    p.x += ux * m;
    p.y += uy * m;
    if (both) {
      q.x -= ux * m;
      q.y -= uy * m;
    }
    return true;
  };
  for (let n = 0; n < 12; n++) {
    let moved = false;
    for (let a = 0; a < tokens.length; a++) {
      for (let b = a + 1; b < tokens.length; b++) if (push(tokens[a], tokens[b], need, true, a * 3 + b)) moved = true;
      for (const f of fixed) if (push(tokens[a], f, r + f.r + 1, false, a)) moved = true;
    }
    if (!moved) return;
  }
}

/** Spots for a cloud's seconds, as shares of its radius: the middle first. */
const TIMER_SPOTS: Array<[number, number]> = [
  [0, 0], [0, -0.62], [0, 0.62], [-0.62, 0], [0.62, 0],
  [0.75, -0.75], [-0.75, -0.75], [0.75, 0.75], [-0.75, 0.75],
  [0, -1.25], [0, 1.25], [1.25, 0], [-1.25, 0],
];

/** Keeps the seconds of each smoke and fire off players, bodies and each other. */
export class TimerLayout {
  private spot = new Map<string, [number, number]>();
  private springs = new Springs();

  place(id: string, cloud: Circle, w: number, h: number, taken: Circle[], dt: number): Point {
    const busy = ([dx, dy]: [number, number], slack: number) =>
      taken.some(
        (t) =>
          Math.abs(t.x - cloud.x - dx * cloud.r) < t.r + w / 2 - slack &&
          Math.abs(t.y - cloud.y - dy * cloud.r) < t.r + h / 2 - slack
      );
    const old = this.spot.get(id);
    const spot = old && !busy(old, 1) ? old : TIMER_SPOTS.find((s) => !busy(s, 0)) ?? old ?? TIMER_SPOTS[0];
    this.spot.set(id, spot);
    const e = this.springs.to(id, spot[0] * cloud.r, spot[1] * cloud.r, dt);
    return { x: cloud.x + e.x, y: cloud.y + e.y };
  }

  reset() {
    this.spot.clear();
    this.springs.clear();
  }
}
