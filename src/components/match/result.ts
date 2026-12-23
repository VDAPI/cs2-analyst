export type MatchResult = "W" | "L" | "D";

/** Result color for borders and score digits. A win is lime, a loss neutral: green and red judge play (STYL.md §5). */
export const resultColor = (r: MatchResult | null | undefined) =>
  r === "W" ? "var(--accent-2)" : r === "L" ? "var(--text-secondary)" : "var(--text-tertiary)";

/** Result of `team` given the final score. */
export function resultFor(team: string, scoreCT: number, scoreT: number): MatchResult {
  const own = team === "CT" ? scoreCT : scoreT;
  const enemy = team === "CT" ? scoreT : scoreCT;
  return own > enemy ? "W" : own < enemy ? "L" : "D";
}
