/**
 * A tactic in time: which stretch of the round clock a step covers, how long
 * it plays, and when each grenade leaves a hand and goes off. A step without
 * clocks still plays, with everything thrown as it starts.
 *
 * Pure module, covered by `npm run test:team`.
 */
import { wayClocks, type BoardNade, type BoardStep } from "./board";

/** How long a smoke and a fire last, seconds; the others are over at once. */
export const NADE_LIFE_S: Partial<Record<BoardNade["type"], number>> = { SMOKE: 18, MOLOTOV: 7 };
/** From the throw to the bang when nobody measured it: the median of 3,500 played throws. */
const AIR_S: Record<BoardNade["type"], number> = { SMOKE: 2.9, FLASH: 1.7, HE: 1.7, MOLOTOV: 1.8 };
export const airOf = (n: BoardNade) => n.air ?? AIR_S[n.type];

/** A grenade is thrown in the step that has it first; later steps only show what is left of it. */
export const thrownIn = (steps: BoardStep[], at: number, id: string) => !steps[at - 1]?.items.some((i) => i.kind === "util" && i.id === id);

/** This step's own grenades in the order they are thrown; the ones without a clock go with the start. */
export const throwsOf = (steps: BoardStep[], at: number): BoardNade[] =>
  steps[at].items
    .filter((i): i is BoardNade => i.kind === "util" && thrownIn(steps, at, i.id))
    .map((n, i) => ({ n, i }))
    .sort((a, b) => (b.n.clock ?? Infinity) - (a.n.clock ?? Infinity) || a.i - b.i)
    .map(({ n }) => n);

export interface StepWindow {
  /** Round clock at the start and the end, seconds left. */
  from: number;
  to: number;
  /** Something in it has its own clock. */
  timed: boolean;
}

/** The stretch of the round a step covers; null without clocks to tell. The last step ends with the last thing in it. */
export function stepWindow(steps: BoardStep[], at: number): StepWindow | null {
  const step = steps[at];
  const from = step?.clock;
  if (from == null) return null;
  const ends = step.items.flatMap((i): number[] => {
    if (i.kind === "util") return i.clock != null && thrownIn(steps, at, i.id) ? [i.clock - airOf(i)] : [];
    const clocks = i.kind === "arrow" ? wayClocks(i) : null;
    return clocks ? [clocks[clocks.length - 1]] : [];
  });
  const next = steps[at + 1]?.clock;
  const to = next != null && next < from ? next : ends.length > 0 ? Math.max(0, Math.min(from - 2, ...ends)) : from;
  return to < from ? { from, to, timed: ends.length > 0 } : null;
}

/** Playback time of a step. With real times in it about four times as fast as the round, else just long enough to follow the arrows. */
export function stepMs(steps: BoardStep[], at: number): number {
  const w = stepWindow(steps, at);
  if (!w) return 1700;
  const s = w.from - w.to;
  return Math.round(w.timed ? Math.min(9000, Math.max(1800, s * 260)) : Math.min(3600, Math.max(1100, 900 + s * 57)));
}

/** The round clock while a step is played, when it has one. */
export function playClock(steps: BoardStep[], at: number, t: number): number | null {
  const w = stepWindow(steps, at);
  return w ? w.from + (w.to - w.from) * t : (steps[at]?.clock ?? null);
}

/** A flight shorter than this can't be followed, ms. */
const LEAST_FLIGHT_MS = 420;
/** Share of the playback a grenade without a clock is in the air. */
const FLIGHT = 0.35;

/** When each of this step's grenades flies, as shares of the playback. */
export function flights(steps: BoardStep[], at: number): Map<string, { start: number; end: number }> {
  const w = stepWindow(steps, at);
  const least = LEAST_FLIGHT_MS / stepMs(steps, at);
  const nades = throwsOf(steps, at);
  const timed = nades.filter((n) => n.clock != null);
  return new Map(
    nades.map((n) => {
      if (n.clock == null) return [n.id, { start: 0, end: Math.max(least, FLIGHT) }];
      // Without a clock on the step the order is still known.
      const start = w ? (w.from - n.clock) / (w.from - w.to) : (timed.indexOf(n) / timed.length) * (1 - FLIGHT);
      const air = Math.min(0.9, Math.max(least, w ? airOf(n) / (w.from - w.to) : least));
      const from = Math.min(1 - air, Math.max(0, start));
      return [n.id, { start: from, end: from + air }];
    })
  );
}

/** Seconds a smoke or fire thrown earlier has left at the start of this step; null when it is thrown now or a clock is missing. */
export function nadeLeft(steps: BoardStep[], at: number, nade: BoardNade): number | null {
  const life = NADE_LIFE_S[nade.type];
  let born = at;
  while (born > 0 && !thrownIn(steps, born, nade.id)) born--;
  if (!life || born === at) return null;
  const thrown = steps[born].items.find((i): i is BoardNade => i.kind === "util" && i.id === nade.id);
  const from = thrown?.clock != null ? thrown.clock - airOf(thrown) : steps[born].clock;
  const now = steps[at].clock;
  if (from == null || now == null) return null;
  return Math.min(life, Math.max(0, Math.round(life - (from - now))));
}
