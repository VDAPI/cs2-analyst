import type { BoardUtility } from "@/lib/team/board";

export interface AxisDot {
  /** Middle, px from the stop's own dot. */
  x: number;
  n: number;
  /** Null when grenades of different kinds share the mark. */
  type: BoardUtility | null;
}

/** Half of a single dot and of one with a number, px. */
const HALF = 4;
const HALF_N = 8;
const half = (n: number) => (n > 1 ? HALF_N : HALF);

/**
 * A step's grenades on the time axis. Marks that would touch become one with
 * their number, and none of them lies on the dot of a step (`from` / `to` =
 * where those end). Pure, covered by scripts/team-tests/tactics.ts.
 */
export function axisDots(throws: Array<{ x: number; type: BoardUtility }>, { from, to }: { from: number; to: number }): AxisDot[] {
  type Group = AxisDot & { sum: number };
  const place = (g: Group) => ({ ...g, x: Math.max(from + half(g.n), Math.min(to - half(g.n), g.sum / g.n)) });
  let out: Group[] = [...throws].sort((a, b) => a.x - b.x).map((t) => place({ x: t.x, sum: t.x, n: 1, type: t.type }));
  for (;;) {
    const at = out.findIndex((g, i) => i > 0 && g.x - out[i - 1].x < half(g.n) + half(out[i - 1].n) + 1);
    if (at < 0) return out.map(({ x, n, type }) => ({ x, n, type }));
    const [a, b] = [out[at - 1], out[at]];
    out = [...out.slice(0, at - 1), place({ x: 0, sum: a.sum + b.sum, n: a.n + b.n, type: a.type === b.type ? a.type : null }), ...out.slice(at + 1)];
  }
}
