/** The win-probability curve of a round: asked for by the layers menu and by the strip, fetched once. */
import type { RoundSeries } from "@/lib/winprob/series";

const known = new Map<string, Promise<RoundSeries | null>>();

/** Null when the round has no such data; a failed request is asked again next time. */
export function roundChance(matchId: string, round: number): Promise<RoundSeries | null> {
  const key = `${matchId}:${round}`;
  let series = known.get(key);
  if (!series) {
    series = fetch(`/api/matches/${matchId}/winprob?round=${round}`)
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        return ((await r.json()) as { series: RoundSeries | null }).series;
      })
      .catch(() => {
        known.delete(key);
        return null;
      });
    known.set(key, series);
  }
  return series;
}
