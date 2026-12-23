/**
 * Is a change between two groups of matches real, or the player's usual ups
 * and downs? One rule for the metric list, the goals and the "improver" badge.
 * Dependency-free: client components import the badge rules. Covered by
 * `npm run test:progress`.
 */
import type { Direction } from "./metrics";

/** Smallest change that counts, as a share of the earlier value. */
const MIN_CHANGE = 0.05;

/**
 * Standard errors a change has to clear. The more comparisons stand side by
 * side, the more of them would move by chance alone, so the list of every
 * metric asks for more than the few goals of the week. The share of false
 * verdicts each gives is simulated in the test.
 */
export const SPREAD = { list: 2.9, week: 2.3 } as const;

export type FormVerdict = "better" | "worse" | "flat" | "swing";

/** Match-to-match variance, pooled over two groups of per-match values; null when neither tells. */
export function variance(a: number[], b: number[]): number | null {
  const squares = (xs: number[]) => {
    const mean = xs.reduce((s, v) => s + v, 0) / xs.length;
    return xs.reduce((s, v) => s + (v - mean) ** 2, 0);
  };
  const free = Math.max(0, a.length - 1) + Math.max(0, b.length - 1);
  return free > 0 ? (squares(a) + squares(b)) / free : null;
}

/** Standard error of the difference between two groups of per-match values. */
export const noise = (a: number[], b: number[]) =>
  a.length > 0 && b.length > 0 ? Math.sqrt((variance(a, b) ?? 0) * (1 / a.length + 1 / b.length)) : 0;

/** Verdict from two averages and the standard error of their difference. */
export function verdictOf(def: { direction: Direction; decimals: number }, before: number, now: number, error: number, spread: number): FormVerdict {
  const delta = now - before;
  // One shown unit has to move, with a hair of slack for floating point.
  if (delta === 0 || Math.abs(delta) < Math.max(Math.abs(before) * MIN_CHANGE, 10 ** -def.decimals) - 1e-9) return "flat";
  if (Math.abs(delta) < spread * error) return "swing";
  return delta > 0 === (def.direction === "higher") ? "better" : "worse";
}
