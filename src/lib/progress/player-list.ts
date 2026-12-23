/** The players list: averages per player and the order. Pure, covered by `npm run test:progress`. */

export interface PlayerRow {
  steamId: string;
  name: string;
  kills: number;
  deaths: number;
  adr: number;
  hltvRating: number;
  hsPercent: number;
  firstKills: number;
  firstDeaths: number;
}

export interface ListedPlayer {
  steamId: string;
  name: string;
  matches: number;
  /** Enough matches for the average to mean something; the others go below. */
  ranked: boolean;
  rating: number;
  kd: number;
  adr: number;
  kills: number;
  deaths: number;
  /** Share of all their kills, so a one-kill match weighs one kill. */
  hs: number;
  firstKills: number;
  firstDeaths: number;
}

export const MIN_RANKED_MATCHES = 3;

/** `rows` oldest match first (the last nickname wins). Ranked players by rating, then those with too few matches. */
export function listPlayers(rows: readonly PlayerRow[]): ListedPlayer[] {
  const byId = new Map<string, PlayerRow[]>();
  for (const r of rows) {
    const list = byId.get(r.steamId);
    if (list) list.push(r);
    else byId.set(r.steamId, [r]);
  }
  return [...byId.values()]
    .map((list): ListedPlayer => {
      const sum = (of: (r: PlayerRow) => number) => list.reduce((n, r) => n + of(r), 0);
      const n = list.length;
      const kills = sum((r) => r.kills);
      const deaths = sum((r) => r.deaths);
      return {
        steamId: list[0].steamId,
        name: list[n - 1].name,
        matches: n,
        ranked: n >= MIN_RANKED_MATCHES,
        rating: sum((r) => r.hltvRating) / n,
        kd: deaths > 0 ? kills / deaths : kills,
        adr: sum((r) => r.adr) / n,
        kills: kills / n,
        deaths: deaths / n,
        hs: kills > 0 ? sum((r) => r.hsPercent * r.kills) / kills : 0,
        firstKills: sum((r) => r.firstKills) / n,
        firstDeaths: sum((r) => r.firstDeaths) / n,
      };
    })
    .sort((a, b) => Number(b.ranked) - Number(a.ranked) || b.rating - a.rating);
}
