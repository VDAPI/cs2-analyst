/**
 * Rounds and insights of one match (style A). Pure: the insight list, the round
 * axis and the preview all read one selection, so they never talk about
 * different rounds.
 */
export type Side = "CT" | "T";
export type InsightTone = "mistake" | "warning" | "good";
/** Pistol, eco, force, full buy. */
export type BuyType = "P" | "E" | "S" | "F";

export interface Insight {
  /** Number shown on the badge, from 1. */
  nr: number;
  tone: InsightTone;
  title: string;
  /** The one number that matters ("4", "4/5"). */
  value: string;
  /** Comparison under the number ("pro 1"). */
  compare?: string;
  side?: Side;
  /** Who it is about ("kuba 3 · vex 1"). */
  who?: string;
  rounds: number[];
  /** One piece of advice, shown under (i). */
  advice?: string;
}

export interface AxisRound {
  nr: number;
  /** The side the viewer's team played in this round. */
  side: Side;
  won: boolean;
  buy?: BuyType;
}

export interface AxisHalf {
  key: string;
  /** Side of a regulation half; null in overtime, where sides swap inside the row. */
  side: Side | null;
  won: number;
  lost: number;
  rounds: AxisRound[];
}

export const REGULATION_HALF = 12;
const OVERTIME_ROUNDS = 6;

/** Rows of the axis: two halves of 12, then one row per overtime (6 rounds). */
export function splitHalves(rounds: readonly AxisRound[]): AxisHalf[] {
  const rows = new Map<string, AxisRound[]>();
  for (const r of [...rounds].sort((a, b) => a.nr - b.nr)) {
    const key =
      r.nr <= REGULATION_HALF
        ? "1"
        : r.nr <= REGULATION_HALF * 2
          ? "2"
          : `ot${Math.floor((r.nr - REGULATION_HALF * 2 - 1) / OVERTIME_ROUNDS) + 1}`;
    const row = rows.get(key);
    if (row) row.push(r);
    else rows.set(key, [r]);
  }
  return [...rows].map(([key, list]) => {
    const won = list.filter((r) => r.won).length;
    return { key, side: key.startsWith("ot") ? null : list[0].side, won, lost: list.length - won, rounds: list };
  });
}

export function insightsOfRound(insights: readonly Insight[], round: number): Insight[] {
  return insights.filter((i) => i.rounds.includes(round));
}

export interface RoundSelection {
  round: number;
  /** Badge number of the open insight, or null. */
  insight: number | null;
}

/**
 * Picking a round while an insight is open keeps that insight if it covers the
 * round, switches to one that does, or closes it.
 */
export function selectRound(
  insights: readonly Insight[],
  current: RoundSelection,
  round: number,
  insight: number | null = current.insight
): RoundSelection {
  if (insight === null) return { round, insight: null };
  const covering = insightsOfRound(insights, round);
  if (covering.some((i) => i.nr === insight)) return { round, insight };
  return { round, insight: covering[0]?.nr ?? null };
}

/** Opening an insight jumps to its first round unless the current one already belongs to it. */
export function selectInsight(insights: readonly Insight[], current: RoundSelection, insight: number | null): RoundSelection {
  const picked = insights.find((i) => i.nr === insight);
  if (!picked) return { round: current.round, insight: null };
  const round = picked.rounds.includes(current.round) ? current.round : (picked.rounds[0] ?? current.round);
  return { round, insight: picked.nr };
}
