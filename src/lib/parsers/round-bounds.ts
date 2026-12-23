/**
 * Which rounds a demo holds and which round an event belongs to. Pure.
 */
import { parseRoundWinner, parseWinReason, type ParsedWinReason } from "./round-end";

type Row = Record<string, unknown>;

export interface RoundBound {
  number: number;
  startTick: number;
  /** Null for a round without one (e.g. a surrender called in freezetime). */
  freezeEndTick: number | null;
  endTick: number;
  winner: "CT" | "T";
  winReason: ParsedWinReason;
}

/** Seconds after round_end that still belong to the round (the next one starts 7-9 s later). */
export const POST_ROUND_S = 15;
const POST_ROUND_TICKS = POST_ROUND_S * 64;

const tickOf = (e: Row) => Number(e.tick) || 0;

/**
 * Rounds with a winner after the match start. When the server goes back to an
 * earlier round (restored backup), the game counts its rounds again from
 * there: `total_rounds_played` drops, and the rounds played before the
 * restore from that number on are void.
 */
export function resolveRounds({
  roundEnds,
  roundStarts,
  freezeEnds,
  matchStartTick,
}: {
  /** round_end rows, with `total_rounds_played` when the parser can read it. */
  roundEnds: Row[];
  roundStarts: Row[];
  freezeEnds: Row[];
  matchStartTick: number;
}): RoundBound[] {
  const starts = roundStarts.map(tickOf).filter((t) => t >= matchStartTick).sort((a, b) => a - b);
  const freezes = freezeEnds.map(tickOf).filter((t) => t > matchStartTick).sort((a, b) => a - b);
  const ends = roundEnds
    .filter((e) => tickOf(e) > matchStartTick && parseRoundWinner(e.winner, e.message) !== null)
    .sort((a, b) => tickOf(a) - tickOf(b));

  const kept: Array<{ end: Row; played: number | null }> = [];
  for (const end of ends) {
    const played = typeof end.total_rounds_played === "number" ? end.total_rounds_played : null;
    if (played !== null) {
      while (kept.length > 0 && (kept[kept.length - 1].played ?? -1) >= played) kept.pop();
    }
    kept.push({ end, played });
  }

  return kept.map(({ end }, i) => {
    const endTick = tickOf(end);
    const startTick = starts.filter((t) => t < endTick).pop() ?? matchStartTick;
    return {
      number: i + 1,
      startTick,
      freezeEndTick: freezes.find((t) => t >= startTick && t < endTick) ?? null,
      endTick,
      winner: parseRoundWinner(end.winner, end.message) ?? "CT",
      winReason: parseWinReason(end.reason, end.message),
    };
  });
}

/**
 * Round an event belongs to: the last round started at or before it, so
 * events just after a round_end stay with their round. Null for warmup and
 * knife rounds, for a void round (played before the server went back, more
 * than `POST_ROUND_S` after the round it follows) and after the match:
 * `matchEndTick` when given (see `matchEndTickFor`), else the last round's end.
 */
export function roundForTick(
  tick: number,
  rounds: Array<{ number: number; startTick: number; endTick: number }>,
  matchEndTick?: number
): number | null {
  let found: (typeof rounds)[number] | null = null;
  let last: (typeof rounds)[number] | null = null;
  for (const r of rounds) {
    if (!last || r.startTick > last.startTick) last = r;
    if (r.startTick <= tick && (!found || r.startTick > found.startTick)) found = r;
  }
  if (!found) return null;
  const limit = found === last ? (matchEndTick ?? found.endTick) : found.endTick + POST_ROUND_TICKS;
  return tick > limit ? null : found.number;
}
