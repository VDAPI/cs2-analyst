/**
 * The course of a match read from its rounds alone: the score after each one,
 * the one fact worth a sentence, and the round to open first. Only what the
 * score says, never a chance of winning. Pure, covered by `npm run test:findings`.
 */
import type { RoundView } from "./overview";
import type { Side } from "@/lib/utils/sideSplit";

/** Left team first, like the score in the header. */
export type Score = [number, number];

/** Score after each round, in order. */
export function runningScores(rounds: readonly Pick<RoundView, "won">[]): Score[] {
  const now: Score = [0, 0];
  return rounds.map((r) => {
    now[r.won ? 0 : 1]++;
    return [now[0], now[1]];
  });
}

/** Consecutive rounds on one side; an overtime has two or more of them. */
export function sideSpans(rounds: readonly Pick<RoundView, "side">[]): { side: Side; n: number }[] {
  const out: { side: Side; n: number }[] = [];
  for (const r of rounds) {
    const last = out[out.length - 1];
    if (last?.side === r.side) last.n++;
    else out.push({ side: r.side, n: 1 });
  }
  return out;
}

export interface MatchFact {
  /**
   * `sweep`: no round lost; `comeback`: won after being far behind; `run`: a
   * long row of rounds; `halves`: each team took one half clearly; `ahead`: the
   * winner led from the first round to the last.
   */
  kind: "sweep" | "comeback" | "run" | "halves" | "ahead";
  /** 0 = the team on the left. */
  team: 0 | 1;
  /** Score before and after; for `halves` the two halves themselves. */
  from: Score;
  to: Score;
  /** First and last round it covers. */
  rounds: [number, number];
}

/** Rounds behind that make a win a comeback; in an overtime two are half of all there is to lose. */
const COMEBACK = 4;
const OVERTIME_COMEBACK = 2;
const FIRST_OVERTIME_ROUND = 25;
/** Rounds in a row worth a sentence. */
const RUN = 5;
/** Margin of a half that was clearly won. */
const HALF_MARGIN = 3;
/** Shorter matches (a surrender) have no story of halves or of leading all the way. */
const FULL_MATCH = 13;

/** The most telling fact of the match, or null when the score has none. */
export function matchFact(rounds: readonly Pick<RoundView, "number" | "won">[]): MatchFact | null {
  if (rounds.length === 0) return null;
  const after = runningScores(rounds);
  const before = (i: number): Score => (i === 0 ? [0, 0] : after[i - 1]);
  const last = rounds.length - 1;
  const end = after[last];
  const span = (from: number, to: number): [number, number] => [rounds[from].number, rounds[to].number];
  const winner = end[0] === end[1] ? null : end[0] > end[1] ? 0 : 1;

  if (winner != null) {
    const other = winner === 0 ? 1 : 0;
    if (end[other] === 0) return { kind: "sweep", team: winner, from: [0, 0], to: end, rounds: span(0, last) };
    // The latest moment of the biggest gap: that is where it turned.
    let low = -1;
    let gap = 0;
    after.forEach((s, i) => {
      const behind = s[other] - s[winner];
      if (behind < Math.max(gap, rounds[i].number >= FIRST_OVERTIME_ROUND ? OVERTIME_COMEBACK : COMEBACK)) return;
      gap = behind;
      low = i;
    });
    if (low >= 0) return { kind: "comeback", team: winner, from: after[low], to: end, rounds: span(low + 1, last) };
  }

  let run: { from: number; to: number; byWinner: boolean } | null = null;
  for (let i = 0, start = 0; i <= last; i++) {
    if (i > 0 && rounds[i].won !== rounds[i - 1].won) start = i;
    const n = i - start + 1;
    if (n < RUN) continue;
    const byWinner = winner === (rounds[i].won ? 0 : 1);
    const longest = run ? run.to - run.from + 1 : 0;
    // On a tie the winner's, then the later one: it is closer to the result.
    if (n > longest || (n === longest && (byWinner || !run?.byWinner))) run = { from: start, to: i, byWinner };
  }
  if (run)
    return { kind: "run", team: rounds[run.from].won ? 0 : 1, from: before(run.from), to: after[run.to], rounds: span(run.from, run.to) };

  if (rounds.length < FULL_MATCH) return null;

  const first = after[11];
  const second: Score = [(after[23] ?? end)[0] - first[0], (after[23] ?? end)[1] - first[1]];
  const margin = [first[0] - first[1], second[0] - second[1]];
  if (margin[0] * margin[1] < 0 && margin.every((m) => Math.abs(m) >= HALF_MARGIN))
    return { kind: "halves", team: margin[0] > 0 ? 0 : 1, from: first, to: second, rounds: span(0, Math.min(23, last)) };

  if (winner != null && after.every((s) => s[winner] > s[winner === 0 ? 1 : 0]))
    return { kind: "ahead", team: winner, from: [0, 0], to: end, rounds: span(0, last) };
  return null;
}

/** How much a round deserves to be opened first. */
function interest(r: Pick<RoundView, "number" | "won" | "marks">, fact: MatchFact | null): number {
  // A play that helped to write the story of the match; `halves` belongs to both teams.
  const told =
    fact != null && fact.kind !== "halves" && r.number >= fact.rounds[0] && r.number <= fact.rounds[1] && r.won === (fact.team === 0);
  return Math.max(
    0,
    ...r.marks.map((m) => {
      if (m.won === false) return 0;
      const size = m.label === "ACE" ? 5 : Number.parseInt(m.label.replace("1v", ""), 10);
      return (m.won ? 40 + size * 15 : size * 20) + (m.me ? 25 : 0) + (told && m.own === r.won ? 25 : 0);
    })
  );
}

/**
 * The round the screen opens on: the rarest play of the match (won 1vX, ACE,
 * 4K, 3K; the viewer's own first, then those of the header's fact), on a tie
 * the later one. Without any, the round where the match turned, else the last one.
 */
export function featuredRound(rounds: readonly Pick<RoundView, "number" | "won" | "marks" | "events">[], fact: MatchFact | null): number | null {
  let best: { number: number; score: number } | null = null;
  for (const r of rounds) {
    const score = interest(r, fact);
    if (score > 0 && (!best || score >= best.score)) best = { number: r.number, score };
  }
  // A surrendered round holds nothing to look at.
  const played = rounds.filter((r) => r.events.length > 0);
  return best?.number ?? (fact && fact.kind !== "ahead" ? fact.rounds[0] : played[played.length - 1]?.number) ?? rounds[0]?.number ?? null;
}
