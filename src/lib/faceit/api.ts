import type {
  FaceitMatchHistoryResponse,
  FaceitMatchDetail,
  FaceitMatchRoom,
  FaceitMatchSummary,
  FaceitPlayer,
  FaceitPlayerGames,
  FaceitPlayerStats,
} from "./types";

const FACEIT_DATA_API = "https://open.faceit.com/data/v4";

function getApiKey(): string {
  const key = process.env.FACEIT_API_KEY;
  if (!key) throw new Error("FACEIT_API_KEY is not set");
  return key;
}

function headers(): HeadersInit {
  return {
    Authorization: `Bearer ${getApiKey()}`,
    Accept: "application/json",
  };
}

const HISTORY_PAGE = 50;

/**
 * A player's most recent CS2 matches, newest first, read page by page.
 * No "from" filter (unreliable).
 * @param playerId - FACEIT player UUID (guid)
 * @param max - Max matches to return
 */
export async function getMatchHistory(playerId: string, max = 100): Promise<FaceitMatchSummary[]> {
  const items: FaceitMatchSummary[] = [];
  while (items.length < max) {
    const limit = Math.min(HISTORY_PAGE, max - items.length);
    const page = await dataGet<FaceitMatchHistoryResponse>(
      `/players/${encodeURIComponent(playerId)}/history?game=cs2&offset=${items.length}&limit=${limit}`,
      RETRIES
    );
    const got = page.items ?? [];
    items.push(...got);
    if (got.length < limit) break;
  }
  return items;
}

/** Full match details including the demo URL. */
export function getMatchDetails(matchId: string): Promise<FaceitMatchDetail> {
  return dataGet(`/matches/${encodeURIComponent(matchId)}`, RETRIES);
}

/** A Data API call that failed; `status` lets callers tell 404 from an outage. */
export class FaceitApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = "FaceitApiError";
  }
}

/** Extra tries after a 429, for calls that run in bulk (history sync). */
const RETRIES = 2;

async function dataGet<T>(path: string, retries = 0): Promise<T> {
  const res = await fetch(`${FACEIT_DATA_API}${path}`, {
    headers: headers(),
    signal: AbortSignal.timeout(10_000),
  });
  if (res.status === 429 && retries > 0) {
    const seconds = Number(res.headers.get("retry-after")) || 1;
    await new Promise((resolve) => setTimeout(resolve, Math.min(seconds, 5) * 1000));
    return dataGet(path, retries - 1);
  }
  if (!res.ok) {
    throw new FaceitApiError(res.status, `FACEIT API error: ${res.status} ${res.statusText} (${path})`);
  }
  return (await res.json()) as T;
}

/** The match room (rosters, map veto) — works before, during and after the match. */
export function getMatchRoom(matchId: string): Promise<FaceitMatchRoom> {
  return dataGet(`/matches/${encodeURIComponent(matchId)}`);
}

/** Player profile with CS2 level and ELO. */
export function getPlayer(playerId: string): Promise<FaceitPlayer> {
  return dataGet(`/players/${encodeURIComponent(playerId)}`);
}

/** Lifetime CS2 stats with one segment per map. */
export function getPlayerStats(playerId: string): Promise<FaceitPlayerStats> {
  return dataGet(`/players/${encodeURIComponent(playerId)}/stats/cs2`);
}

/** Per-match stats of the player's most recent CS2 matches, newest first. */
export function getPlayerRecentGames(playerId: string, limit = 20): Promise<FaceitPlayerGames> {
  return dataGet(`/players/${encodeURIComponent(playerId)}/games/cs2/stats?offset=0&limit=${limit}`);
}
