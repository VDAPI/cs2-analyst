/**
 * The analysis library: what the player keeps after their demos are gone.
 * Shared by the library API routes and the workers.
 */
import type { PrismaClient, UploadKind, UploadSource } from "@prisma/client";
import type { MatchResult } from "@/components/match";
import { ownScore } from "./match-score";
import { deleteStoredDemo } from "./storage/demo-store";

/**
 * Delete an analysis: its match (rounds, events, replay data cascade), its
 * .dem, and the link to a FACEIT history entry, which becomes pickable again.
 * The upload row stays, marked deleted, so the monthly limit still counts it.
 */
export async function deleteAnalysis(prisma: PrismaClient, uploadId: string): Promise<void> {
  const upload = await prisma.demoUpload.findUnique({
    where: { id: uploadId },
    select: { fileUrl: true, matchId: true, demoDeletedAt: true },
  });
  if (!upload) return;

  if (!upload.demoDeletedAt) await deleteStoredDemo(upload.fileUrl);

  const now = new Date();
  await prisma.$transaction([
    prisma.faceitMatch.updateMany({
      where: { uploadId },
      data: { uploadId: null },
    }),
    prisma.steamMatch.updateMany({
      where: { uploadId },
      data: { uploadId: null },
    }),
    prisma.demoUpload.update({
      where: { id: uploadId },
      data: {
        deletedAt: now,
        demoDeletedAt: upload.demoDeletedAt ?? now,
        matchId: null,
        faceitMatchId: null,
        keepDemo: false,
      },
    }),
    ...(upload.matchId ? [prisma.match.delete({ where: { id: upload.matchId } })] : []),
  ]);
}

export type QueueStage = "queued" | "downloading" | "parsing" | "done" | "failed";

export function queueStage(status: string): QueueStage {
  switch (status) {
    case "DOWNLOADING":
      return "downloading";
    case "PARSING":
      return "parsing";
    case "COMPLETED":
      return "done";
    case "FAILED":
      return "failed";
    default:
      return "queued";
  }
}

/** Where the .dem of an analysis is, for the library's "demo" column. */
export type DemoState = "deleted" | "kept" | "pending_delete" | "stored";

export function demoState(u: {
  demoDeletedAt: Date | null;
  keepDemo: boolean;
  status: string;
}): DemoState {
  if (u.demoDeletedAt) return "deleted";
  if (u.keepDemo) return "kept";
  // Still on disk without "keep": analysis in flight, replay data failed to
  // store, retention set to keep, or an older analysis from before deletion.
  return u.status === "COMPLETED" ? "stored" : "pending_delete";
}

/** True when every round of the match has its replay data in the DB. */
export async function replayDataComplete(prisma: PrismaClient, matchId: string): Promise<boolean> {
  const [rounds, missing] = await Promise.all([
    prisma.round.count({ where: { matchId } }),
    prisma.round.count({ where: { matchId, ticks: null } }),
  ]);
  return rounds > 0 && missing === 0;
}

/** One upload that is not a finished match yet: waiting, running or failed. */
export interface QueueItem {
  id: string;
  fileName: string;
  map: string | null;
  source: UploadSource;
  /** TEAM demos end up in team analysis, not among the player's matches. */
  kind: UploadKind;
  stage: Exclude<QueueStage, "done">;
  progress: number;
  /** Failure reason; on a queued upload, why the last attempt is being repeated. */
  error: string | null;
  /** "Retry" has something to run: a stored demo or a source to download from. */
  retryable: boolean;
  /** FaceitMatch.id, to upload its demo by hand when it can't be retried. */
  faceitRef: string | null;
  matchDate: string | null;
  createdAt: string;
}

/** Same paths as retryUpload() (src/lib/retry.ts). */
export function canRetry(
  u: { fileUrl: string; demoDeletedAt: Date | null; faceitMatchId: string | null; steamMatch: { demoUrl: string | null } | null },
  faceitDownloads: boolean
): boolean {
  return Boolean((u.fileUrl && !u.demoDeletedAt) || (u.faceitMatchId && faceitDownloads) || u.steamMatch?.demoUrl);
}

const STAGE_ORDER: Record<QueueItem["stage"], number> = { parsing: 0, downloading: 1, queued: 2, failed: 3 };

/** Running first, then the queue in the order it will run, failures (newest first) last. */
export function sortQueue<T extends Pick<QueueItem, "stage" | "createdAt">>(items: T[]): T[] {
  return [...items].sort(
    (a, b) =>
      STAGE_ORDER[a.stage] - STAGE_ORDER[b.stage] ||
      (a.stage === "failed" ? b.createdAt.localeCompare(a.createdAt) : a.createdAt.localeCompare(b.createdAt))
  );
}

/** Uploads above the match list: everything that isn't a finished analysis. */
export async function getQueueItems(prisma: PrismaClient, userId: string): Promise<QueueItem[]> {
  const uploads = await prisma.demoUpload.findMany({
    where: { userId, deletedAt: null, status: { not: "COMPLETED" } },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true,
      fileName: true,
      fileUrl: true,
      source: true,
      kind: true,
      status: true,
      progress: true,
      error: true,
      demoDeletedAt: true,
      faceitMatchId: true,
      createdAt: true,
      faceitMatch: { select: { id: true, map: true, date: true } },
      steamMatch: { select: { demoUrl: true } },
    },
  });
  // As faceitDownloadsEnabled(); importing it would open the job queues here too.
  const faceitDownloads = Boolean(process.env.FACEIT_DOWNLOADS_API_KEY);
  return sortQueue(
    uploads.map((u) => ({
      id: u.id,
      fileName: u.fileName,
      map: u.faceitMatch?.map ?? null,
      source: u.source,
      kind: u.kind,
      stage: queueStage(u.status) as QueueItem["stage"],
      progress: u.progress,
      error: u.error,
      retryable: canRetry(u, faceitDownloads),
      faceitRef: u.faceitMatch?.id ?? null,
      matchDate: u.faceitMatch?.date.toISOString() ?? null,
      createdAt: u.createdAt.toISOString(),
    }))
  );
}

/** One finished match on /matches. */
export interface MatchRow {
  uploadId: string;
  matchId: string;
  map: string;
  date: string;
  /** The player's team first; CT : T when they didn't play in it. */
  score: [number, number];
  result: MatchResult | null;
  rating: number | null;
  adr: number | null;
  source: UploadSource;
  fileSize: number;
  demo: DemoState;
  replayStored: boolean;
  players: number;
  mvp: { name: string; rating: number } | null;
  ace: { name: string; own: boolean; round: number } | null;
}

export interface MatchList {
  /** Over every match, whatever the map filter. `played` = the player was found in it. */
  summary: { total: number; played: number; wins: number; rating: number; adr: number };
  /** Maps to filter by, most played first. */
  maps: { map: string; matches: number }[];
  page: number;
  pages: number;
  rows: MatchRow[];
}

export const MATCHES_PER_PAGE = 15;

/** The player's own ace first, otherwise the earliest one. */
export function pickAce(
  aces: { attackerSteamId: string; name: string; round: number }[],
  steamId: string | null
): MatchRow["ace"] {
  const sorted = [...aces].sort((a, b) => a.round - b.round);
  const ace = sorted.find((a) => a.attackerSteamId === steamId) ?? sorted[0];
  return ace ? { name: ace.name, own: ace.attackerSteamId === steamId, round: ace.round } : null;
}

/** One page of the player's analysed matches; paging and totals are done by the database. */
export async function getMatchList(
  prisma: PrismaClient,
  opts: { userId: string; steamId: string | null; map?: string; page?: number }
): Promise<MatchList> {
  const { userId, steamId } = opts;
  const perMap = await prisma.$queryRaw<
    { map: string; matches: number; played: number; wins: number; rating: number; adr: number }[]
  >`
    SELECT m."map", count(*)::int AS matches, count(p."id")::int AS played,
      (count(*) FILTER (WHERE (p."team" = 'CT' AND m."scoreCT" > m."scoreT")
                           OR (p."team" = 'T' AND m."scoreT" > m."scoreCT")))::int AS wins,
      coalesce(sum(p."hltvRating"), 0) AS rating, coalesce(sum(p."adr"), 0) AS adr
    FROM "DemoUpload" u
    JOIN "Match" m ON m."id" = u."matchId"
    LEFT JOIN "MatchPlayer" p ON p."matchId" = m."id" AND p."steamId" = ${steamId ?? ""}
    WHERE u."userId" = ${userId} AND u."kind" = 'PLAYER' AND u."status" = 'COMPLETED' AND u."deletedAt" IS NULL
    GROUP BY m."map"
    ORDER BY matches DESC, m."map"`;

  const sum = (key: "matches" | "played" | "wins" | "rating" | "adr") => perMap.reduce((n, r) => n + r[key], 0);
  const played = sum("played");
  const total = sum("matches");
  const filtered = opts.map ? (perMap.find((r) => r.map === opts.map)?.matches ?? 0) : total;
  const pages = Math.max(1, Math.ceil(filtered / MATCHES_PER_PAGE));
  const page = Math.min(Math.max(1, Math.floor(opts.page ?? 1) || 1), pages);

  return {
    summary: {
      total,
      played,
      wins: sum("wins"),
      rating: played ? sum("rating") / played : 0,
      adr: played ? sum("adr") / played : 0,
    },
    maps: perMap.map(({ map, matches }) => ({ map, matches })),
    page,
    pages,
    rows: filtered > 0 ? await matchRows(prisma, { userId, steamId, map: opts.map, page }) : [],
  };
}

async function matchRows(
  prisma: PrismaClient,
  { userId, steamId, map, page }: { userId: string; steamId: string | null; map?: string; page: number }
): Promise<MatchRow[]> {
  const uploads = await prisma.demoUpload.findMany({
    where: { userId, kind: "PLAYER", status: "COMPLETED", deletedAt: null, match: map ? { map } : { isNot: null } },
    orderBy: [{ match: { date: "desc" } }, { id: "desc" }],
    skip: (page - 1) * MATCHES_PER_PAGE,
    take: MATCHES_PER_PAGE,
    select: {
      id: true,
      source: true,
      fileSize: true,
      keepDemo: true,
      demoDeletedAt: true,
      status: true,
      match: {
        select: {
          id: true,
          map: true,
          date: true,
          scoreCT: true,
          scoreT: true,
          players: { select: { steamId: true, name: true, team: true, hltvRating: true, adr: true } },
        },
      },
    },
  });
  const matches = uploads.flatMap((u) => (u.match ? [u.match] : []));
  if (matches.length === 0) return [];
  const matchIds = matches.map((m) => m.id);
  const steamIds = [...new Set(matches.flatMap((m) => m.players.map((p) => p.steamId)))];

  const [replay, aces] = await Promise.all([
    prisma.$queryRaw<{ matchId: string; stored: boolean }[]>`
      SELECT r."matchId", count(t."id") = count(*) AS stored
      FROM "Round" r LEFT JOIN "RoundTicks" t ON t."roundId" = r."id"
      WHERE r."matchId" = ANY(${matchIds})
      GROUP BY r."matchId"`,
    // Kill has no index on roundId, only on attackerSteamId: naming the
    // attackers keeps this off a scan of every player's kills.
    prisma.$queryRaw<{ matchId: string; round: number; attackerSteamId: string; name: string }[]>`
      SELECT r."matchId", r."number" AS round, k."attackerSteamId", min(k."attackerName") AS name
      FROM "Kill" k JOIN "Round" r ON r."id" = k."roundId"
      WHERE k."attackerSteamId" = ANY(${steamIds}) AND r."matchId" = ANY(${matchIds})
        AND k."attackerSteamId" <> k."victimSteamId"
      GROUP BY r."id", k."attackerSteamId"
      HAVING count(*) >= 5`,
  ]);
  const stored = new Set(replay.filter((r) => r.stored).map((r) => r.matchId));

  return uploads.flatMap((u) => {
    const m = u.match;
    if (!m) return [];
    const me = steamId ? m.players.find((p) => p.steamId === steamId) : undefined;
    const top = m.players.reduce<(typeof m.players)[number] | null>(
      (a, b) => (a && a.hltvRating >= b.hltvRating ? a : b),
      null
    );
    const score = me ? ownScore(me.team, m.scoreCT, m.scoreT) : ([m.scoreCT, m.scoreT] as [number, number]);
    return [
      {
        uploadId: u.id,
        matchId: m.id,
        map: m.map,
        date: m.date.toISOString(),
        score,
        result: me ? (score[0] > score[1] ? "W" : score[0] < score[1] ? "L" : "D") : null,
        rating: me?.hltvRating ?? null,
        adr: me?.adr ?? null,
        source: u.source,
        fileSize: u.fileSize,
        demo: demoState(u),
        replayStored: stored.has(m.id),
        players: m.players.length,
        mvp: top && { name: top.name, rating: top.hltvRating },
        ace: pickAce(aces.filter((a) => a.matchId === m.id), steamId),
      },
    ];
  });
}
