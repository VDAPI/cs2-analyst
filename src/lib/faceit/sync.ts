import type { DemoFetchStatus } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { FaceitApiError, getMatchHistory, getMatchDetails } from "./api";
import { isSteamId64 } from "@/lib/team/roster";
import type { FaceitMatchDetail, FaceitMatchSummary } from "./types";

const SYNC_COOLDOWN_MS = 60 * 60 * 1000; // 1 hour
/** How far back one sync looks, and how it paces the match-details calls. */
const SYNC_MATCHES = 100;
const SYNC_PARALLEL = 4;
/** After this many failed matches FACEIT is down: stop instead of waiting out every timeout. */
const SYNC_MAX_FAILED = 5;

/**
 * Pull the demo resource URL out of a Data API match-details payload.
 * Returns { demoResourceUrl, demoStatus } — AVAILABLE if a demo URL is
 * present, NOT_READY otherwise (fresh matches often have no demo yet).
 */
export function extractDemoResource(details: FaceitMatchDetail): {
  demoResourceUrl: string | null;
  demoStatus: DemoFetchStatus;
} {
  const demoUrl = details.demo_url?.[0];
  if (demoUrl && demoUrl.trim().length > 0) {
    return { demoResourceUrl: demoUrl, demoStatus: "AVAILABLE" };
  }
  return { demoResourceUrl: null, demoStatus: "NOT_READY" };
}

/**
 * Fetch match details from the Data API and persist the demo resource URL
 * + status onto the stored FaceitMatch. Used by both the sync loop and the
 * download job (which re-fetches when the resource URL is missing).
 * Returns the resolved demo resource info.
 */
export async function refreshDemoResource(faceitMatchId: string): Promise<{
  demoResourceUrl: string | null;
  demoStatus: DemoFetchStatus;
}> {
  const details = await getMatchDetails(faceitMatchId);
  const resource = extractDemoResource(details);
  // The demo URL is the same for everyone in the match: update every row.
  await prisma.faceitMatch.updateMany({
    where: { faceitMatchId },
    data: resource,
  });
  return resource;
}

/** The user's result in a match, from which faction's roster they were in. */
export function userResult(
  details: FaceitMatchDetail,
  faceitPlayerId: string
): "WIN" | "LOSS" | null {
  const winner = details.results?.winner;
  if (!winner) return null;
  for (const faction of ["faction1", "faction2"] as const) {
    const roster = details.teams?.[faction]?.roster ?? [];
    if (roster.some((p) => p.player_id === faceitPlayerId)) {
      return winner === faction ? "WIN" : "LOSS";
    }
  }
  return null;
}

/** SteamIDs of the user's side ("lineup 4/5" on the Add matches screen). */
export function ownSideSteamIds(details: FaceitMatchDetail, faceitPlayerId: string): string[] {
  const side = (["faction1", "faction2"] as const)
    .map((f) => details.teams?.[f]?.roster ?? [])
    .find((roster) => roster.some((p) => p.player_id === faceitPlayerId));
  return (side ?? []).map((p) => p.game_player_id).filter((id) => id && isSteamId64(id));
}

/** Rounds won as "faction1-faction2" (from the single map's result when FACEIT gives it). */
export function factionScore(details: FaceitMatchDetail): string {
  const maps = details.detailed_results ?? [];
  const map = maps.length === 1 ? maps[0].factions : undefined;
  const of = (f: "faction1" | "faction2") => map?.[f]?.score ?? details.results?.score?.[f] ?? 0;
  return `${of("faction1")}-${of("faction2")}`;
}

/** The stored fields of one FACEIT match, from its details (and the history entry when there is one). */
export function faceitMatchRow(
  details: FaceitMatchDetail,
  faceitPlayerId: string,
  summary?: Pick<FaceitMatchSummary, "match_id" | "finished_at" | "faceit_url" | "competition_name">
) {
  const matchId = summary?.match_id ?? details.match_id;
  const map = details.voting?.map?.pick?.[0] ?? "unknown";
  const finishedAt = summary?.finished_at ?? details.finished_at;

  // faceit_url from the API looks like https://www.faceit.com/{lang}/cs2/room/MATCH_ID
  let faceitUrl = summary?.faceit_url || details.faceit_url || "";
  if (!faceitUrl.startsWith("http")) faceitUrl = `https://www.faceit.com/en/cs2/room/${matchId}`;
  faceitUrl = faceitUrl.replace("{lang}", "en");

  return {
    faceitMatchId: matchId,
    map,
    score: factionScore(details),
    date: new Date((finishedAt || Date.now() / 1000) * 1000),
    faceitUrl,
    competition: summary?.competition_name ?? details.competition_name ?? null,
    result: userResult(details, faceitPlayerId),
    teamSteamIds: ownSideSteamIds(details, faceitPlayerId),
    ...extractDemoResource(details),
  };
}

/**
 * One match from the browser extension's "Analyze" (S26): stores it in the
 * player's history when they played in it and it has finished, so it can be
 * picked like a synced match. Never starts a download. Returns the
 * FaceitMatch id, or null (not linked, not their match, not finished).
 */
export async function importFaceitMatch(userId: string, faceitMatchId: string): Promise<string | null> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { faceitId: true } });
  if (!user?.faceitId) return null;
  const existing = await prisma.faceitMatch.findUnique({
    where: { userId_faceitMatchId: { userId, faceitMatchId } },
    select: { id: true },
  });
  if (existing) return existing.id;

  const details = await getMatchDetails(faceitMatchId);
  if (details.status?.toLowerCase() !== "finished") return null;
  const played = (["faction1", "faction2"] as const).some((f) =>
    (details.teams?.[f]?.roster ?? []).some((p) => p.player_id === user.faceitId)
  );
  if (!played) return null;

  const row = await prisma.faceitMatch.upsert({
    where: { userId_faceitMatchId: { userId, faceitMatchId } },
    create: { userId, ...faceitMatchRow(details, user.faceitId), faceitMatchId },
    update: {},
    select: { id: true },
  });
  return row.id;
}

export interface SyncResult {
  synced: number;
  /** Matches FACEIT didn't give details for; the next sync tries them again. */
  failed: number;
  /** Set when the history itself couldn't be read. */
  error: "rate_limited" | "unavailable" | null;
}

export async function syncFaceitMatches(userId: string, force = false): Promise<SyncResult> {
  const result: SyncResult = { synced: 0, failed: 0, error: null };

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { faceitId: true, lastFaceitSync: true },
  });
  if (!user?.faceitId) return result;
  const faceitId = user.faceitId;

  // Throttle unless forced
  if (!force && user.lastFaceitSync && Date.now() - user.lastFaceitSync.getTime() < SYNC_COOLDOWN_MS) {
    return result;
  }

  let history: FaceitMatchSummary[];
  try {
    history = await getMatchHistory(faceitId, SYNC_MATCHES);
  } catch (err) {
    console.error("[FACEIT Sync] History error:", err);
    result.error = err instanceof FaceitApiError && err.status === 429 ? "rate_limited" : "unavailable";
    return result;
  }

  // A match can shift onto the next page while we read: keep each one once.
  const finished = [
    ...new Map(
      history.filter((m) => m.status.toLowerCase() === "finished").map((m) => [m.match_id, m])
    ).values(),
  ];
  const stored = new Map(
    (
      await prisma.faceitMatch.findMany({
        where: { userId, faceitMatchId: { in: finished.map((m) => m.match_id) } },
        select: { faceitMatchId: true, result: true, score: true, teamSteamIds: true },
      })
    ).map((m) => [m.faceitMatchId, m])
  );
  // New matches, plus stored ones without a result, a lineup, or with maps ("1-0") instead of rounds.
  const queue = finished.filter((m) => {
    const row = stored.get(m.match_id);
    return !row || !row.result || row.teamSteamIds.length === 0 || /^[01]-[01]$/.test(row.score);
  });

  const worker = async () => {
    while (result.failed < SYNC_MAX_FAILED) {
      const match = queue.shift();
      if (!match) return;
      try {
        const row = faceitMatchRow(await getMatchDetails(match.match_id), faceitId, match);
        await prisma.faceitMatch.upsert({
          where: { userId_faceitMatchId: { userId, faceitMatchId: match.match_id } },
          create: { userId, ...row },
          update: { score: row.score, result: row.result, teamSteamIds: row.teamSteamIds },
        });
        if (!stored.has(match.match_id)) result.synced++;
      } catch (err) {
        console.error("[FACEIT Sync] Error processing match", match.match_id, err);
        result.failed++;
      }
    }
  };
  await Promise.all(Array.from({ length: SYNC_PARALLEL }, worker));
  result.failed += queue.length; // left out when we stopped early

  await prisma.user.update({
    where: { id: userId },
    data: { lastFaceitSync: new Date() },
  });

  return result;
}
