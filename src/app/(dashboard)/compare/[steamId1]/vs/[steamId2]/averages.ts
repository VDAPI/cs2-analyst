import type { PlayerRow } from "../../../load";

/** Scoreboard averages over some matches of one player (at least one). */
export function averages(rows: PlayerRow[]) {
  const sum = (pick: (r: PlayerRow) => number) => rows.reduce((s, r) => s + pick(r), 0);
  const n = rows.length;
  // Matches parsed before clutch attempts were stored have wins but no attempts.
  const clutch = rows.filter((r) => r.clutchAttempts > 0 || r.clutchWins === 0);
  const attempts = clutch.reduce((s, r) => s + r.clutchAttempts, 0);
  return {
    rating: sum((r) => r.hltvRating) / n,
    kd: sum((r) => r.kills) / Math.max(1, sum((r) => r.deaths)),
    adr: sum((r) => r.adr) / n,
    hs: sum((r) => r.hsPercent) / n,
    firstKills: sum((r) => r.firstKills) / n,
    clutch: attempts > 0 ? (clutch.reduce((s, r) => s + r.clutchWins, 0) / attempts) * 100 : null,
  };
}
