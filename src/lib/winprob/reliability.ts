/**
 * May the app show win-probability numbers? The shipped model was fitted on
 * CS:GO, so every number stays hidden until the active model has been checked
 * on CS2 matches it was not trained on:
 *
 * - overall: at least MIN_TEST_MATCHES matches and a calibration error of at
 *   most MAX_ECE,
 * - per situation (1v1, 5v5, eco, after the plant): at least MIN_SLICE_ROUNDS
 *   rounds and an error of at most MAX_SLICE_ERROR. A state that belongs to a
 *   situation that failed, or has too few rounds, gets no number.
 *
 * Pro and player matches are checked apart: a model can fit one and not the other.
 *
 * Pure module, covered by `npm run test:winprob`; persist.ts stores the result.
 */
import { calibrationReport, snapshotPoints, type CalibrationPoint, type StoredSnapshots } from "./calibration";
import type { WpFeatures } from "./features";
import type { WinProbModelSpec } from "./model";

export const MIN_TEST_MATCHES = 50;
export const MAX_ECE = 0.03;
export const MIN_SLICE_ROUNDS = 200;
export const MAX_SLICE_ERROR = 0.05;
/** A situation that has passed stays passed up to this much above its limit, so numbers do not flicker. */
const KEEP_FACTOR = 1.3;
/** Two models disagreeing by more than this on a cost: no number. */
export const MAX_MODEL_GAP = 0.05;

export const SLICES = ["1v1", "5v5", "eco", "post_plant"] as const;
export type Slice = (typeof SLICES)[number];
export const POOLS = ["player", "pro"] as const;
export type Pool = (typeof POOLS)[number];

/** Average equipment (k$) that counts as an eco / a full buy. */
const ECO = 2;
const FULL_BUY = 3.5;

/** The situations a state belongs to (none, one or several). */
export function slicesOf(f: Partial<WpFeatures> | Record<string, number>): Slice[] {
  const v = f as Record<string, number>;
  const out: Slice[] = [];
  if (v.t_alive === 1 && v.ct_alive === 1) out.push("1v1");
  if (v.t_alive === 5 && v.ct_alive === 5) out.push("5v5");
  // A side with nobody alive has no equipment to compare (NaN: never an eco).
  const t = v.t_equip / (v.t_alive || NaN);
  const ct = v.ct_equip / (v.ct_alive || NaN);
  if (Math.min(t, ct) < ECO && Math.max(t, ct) >= FULL_BUY) out.push("eco");
  if (v.planted === 1) out.push("post_plant");
  return out;
}

export type Verdict = "ok" | "off" | "few";

export interface SliceCheck {
  rounds: number;
  /** Calibration error, 0–1; null without data. */
  error: number | null;
  verdict: Verdict;
}

export interface PoolCheck {
  matches: number;
  overall: SliceCheck;
  slices: Record<Slice, SliceCheck>;
}

export interface Reliability {
  modelId: string;
  pools: Record<Pool, PoolCheck>;
}

/**
 * Calibration error with its sampling noise taken out: over a few hundred
 * rounds the plain error is several pp even for a perfect model. Root mean
 * square over five bins, minus the variance expected from each bin's rounds.
 */
export function debiasedError(points: Array<CalibrationPoint & { round: string }>): number | null {
  const bins = Array.from({ length: 5 }, () => ({ w: 0, p: 0, y: 0, rounds: new Set<string>() }));
  let total = 0;
  for (const pt of points) {
    const b = bins[Math.min(4, Math.floor(pt.p * 5))];
    b.w += pt.w;
    b.p += pt.w * pt.p;
    b.y += pt.w * pt.y;
    b.rounds.add(pt.round);
    total += pt.w;
  }
  if (total === 0) return null;
  let sum = 0;
  for (const b of bins) {
    if (b.w === 0) continue;
    const p = b.p / b.w;
    sum += (b.w / total) * ((p - b.y / b.w) ** 2 - (p * (1 - p)) / b.rounds.size);
  }
  return Math.sqrt(Math.max(0, sum));
}

const emptyCheck = (): SliceCheck => ({ rounds: 0, error: null, verdict: "few" });

const verdict = (error: number, limit: number, before?: SliceCheck): Verdict =>
  error <= limit * (before?.verdict === "ok" ? KEEP_FACTOR : 1) ? "ok" : "off";

/**
 * Check a model on one pool's stored snapshots (each match once). Below
 * MIN_TEST_MATCHES nothing is scored. `before` is the same model's last check.
 */
export function checkPool(sets: StoredSnapshots[], model: WinProbModelSpec, before?: PoolCheck): PoolCheck {
  const slices = Object.fromEntries(SLICES.map((s) => [s, emptyCheck()])) as Record<Slice, SliceCheck>;
  if (sets.length < MIN_TEST_MATCHES) return { matches: sets.length, overall: emptyCheck(), slices };

  const all: CalibrationPoint[] = [];
  let rounds = 0;
  const bySlice = new Map<Slice, Array<CalibrationPoint & { round: string }>>(SLICES.map((s) => [s, []]));
  sets.forEach((set, match) => {
    const scored = snapshotPoints([set], model);
    rounds += scored.rounds;
    set.rows.forEach((row, i) => {
      const point = scored.points[i];
      all.push(point);
      const f = Object.fromEntries(set.features.map((name, j) => [name, row[j + 3] ?? NaN]));
      for (const s of slicesOf(f)) bySlice.get(s)!.push({ ...point, round: `${match}:${row[0]}` });
    });
  });
  const { ece } = calibrationReport(all, rounds);
  for (const s of SLICES) {
    const points = bySlice.get(s)!;
    const n = new Set(points.map((p) => p.round)).size;
    const error = debiasedError(points);
    slices[s] = {
      rounds: n,
      error,
      verdict: n < MIN_SLICE_ROUNDS || error == null ? "few" : verdict(error, MAX_SLICE_ERROR, before?.slices[s]),
    };
  }
  const overall = { rounds, error: ece, verdict: verdict(ece, MAX_ECE, before?.overall) };
  return { matches: sets.length, overall, slices };
}

/** The situations with numbers, or null when the pool shows none at all. */
export function openSlices(rel: Reliability | null, pool: Pool, modelId: string): Set<Slice> | null {
  if (!rel || rel.modelId !== modelId) return null;
  const p = rel.pools[pool];
  if (p.overall.verdict !== "ok") return null;
  return new Set(SLICES.filter((s) => p.slices[s].verdict === "ok"));
}

/** May a number be shown for this state? */
export function numberAllowed(open: Set<Slice> | null, f: Partial<WpFeatures> | Record<string, number>): boolean {
  return open != null && slicesOf(f).every((s) => open.has(s));
}
