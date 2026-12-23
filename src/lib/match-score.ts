/**
 * Scores from the player's side: their team first ("9:13" for a loss).
 * Pure, covered by `npm run test:platform` and `test:integrations`.
 */

/** `[own, enemy]` for a player of `team` ("CT" = teamA, whose score is `scoreCT`). */
export function ownScore(team: string, scoreCT: number, scoreT: number): [number, number] {
  return team === "CT" ? [scoreCT, scoreT] : [scoreT, scoreCT];
}

/**
 * "own:enemy" for a notification, or null when the player isn't in the match
 * (or isn't recognised): no score is better than one that reads as a win.
 */
export function playerScore(
  match: { scoreCT: number; scoreT: number; players: { steamId: string; team: string }[] },
  steamId: string | null
): string | null {
  const me = steamId ? match.players.find((p) => p.steamId === steamId) : undefined;
  return me ? ownScore(me.team, match.scoreCT, match.scoreT).join(":") : null;
}

/**
 * `FaceitMatch.score` is stored as "faction1-faction2". The player's own score
 * follows from their result: the winner has the higher number.
 */
export function faceitOwnScore(score: string, result: "WIN" | "LOSS" | null): string {
  const [a, b] = score.split("-").map(Number);
  if (!result || !Number.isFinite(a) || !Number.isFinite(b)) return score;
  const [high, low] = [Math.max(a, b), Math.min(a, b)];
  return result === "WIN" ? `${high}-${low}` : `${low}-${high}`;
}
