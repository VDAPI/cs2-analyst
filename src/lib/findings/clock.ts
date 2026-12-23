/** The game clock on findings. Times are seconds since the round went live (freeze time over). */

/** Competitive round length and bomb timer, seconds. */
const ROUND_S = 115;
const BOMB_S = 40;

const mss = (s: number) => {
  const v = Math.max(0, Math.round(s));
  return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, "0")}`;
};

/** "1:29" left in the round, or "C4 0:31" once the bomb is down (`plantS`, same scale). */
export function fmtRoundTime(liveS: number, plantS: number | null = null): string {
  return plantS != null && liveS >= plantS ? `C4 ${mss(BOMB_S - (liveS - plantS))}` : mss(ROUND_S - liveS);
}
