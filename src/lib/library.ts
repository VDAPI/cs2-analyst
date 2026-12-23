/**
 * The analysis library: what the player keeps after their demos are gone.
 * Shared by the library API routes and the workers.
 */
import type { PrismaClient, UploadKind, UploadSource } from "@prisma/client";
import type { MatchResult } from "@/components/match";
import { ownScore } from "./match-score";
import { deleteStoredDemo } from "./storage/demo-store";
import { failureReason, needsNewFile, type FailureReason } from "./uploads/failure";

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
  /** Why it failed; null while it hasn't. */
  failure: FailureReason | null;
  /** "Retry" has something to run and could end differently; otherwise the player sends another file. */
  retryable: boolean;
  /** Where to send another file for the same match. */
  uploadHref: string;
  /** Analyses that go before this one; null when it isn't waiting for its turn. */
  ahead: number | null;
  /** Seconds until it should be ready; null when unknown (no recent analyses, or still downloading). */
  readyInS: number | null;
  /** Date of the FACEIT / Premier match, to tell two on one map apart. */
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

/** What needs a click first (newest first), then what is ready soonest. */
export function sortQueue<T extends Pick<QueueItem, "stage" | "createdAt" | "readyInS">>(items: T[]): T[] {
  const wait = (i: T) => (i.stage === "downloading" ? Number.MAX_VALUE : (i.readyInS ?? (i.stage === "parsing" ? 0 : 1e9)));
  return [...items].sort((a, b) => {
    if (a.stage === "failed" || b.stage === "failed") {
      return Number(b.stage === "failed") - Number(a.stage === "failed") || b.createdAt.localeCompare(a.createdAt);
    }
    return wait(a) - wait(b) || a.createdAt.localeCompare(b.createdAt);
  });
}

/** Analyses measured for the waiting time. */
const TYPICAL_SAMPLE = 20;

/**
 * Pure: place in the queue and time left for every waiting or running
 * analysis, oldest first, as run by `parallel` processes. A finished one ends
 * `typicalMs` after it started.
 */
export function queueForecast(
  line: Array<{ id: string; running: boolean; progress: number }>,
  typicalMs: number | null
): Map<string, { ahead: number | null; readyInS: number | null }> {
  const parallel = Math.max(1, line.filter((u) => u.running).length);
  const out = new Map<string, { ahead: number | null; readyInS: number | null }>();
  // When each process gets free, in ms from now.
  const free: number[] = [];
  for (const u of line) {
    if (!u.running) continue;
    const left = typicalMs === null ? 0 : typicalMs * (1 - Math.min(u.progress, 95) / 100);
    free.push(left);
    out.set(u.id, { ahead: null, readyInS: typicalMs === null ? null : Math.ceil(left / 1000) });
  }
  while (free.length < parallel) free.push(0);
  let ahead = 0;
  for (const u of line) {
    if (u.running) continue;
    free.sort((a, b) => a - b);
    free[0] += typicalMs ?? 0;
    out.set(u.id, { ahead, readyInS: typicalMs === null ? null : Math.ceil(free[0] / 1000) });
    ahead++;
  }
  return out;
}

async function currentForecast(prisma: PrismaClient): Promise<ReturnType<typeof queueForecast>> {
  const [line, recent] = await Promise.all([
    prisma.demoUpload.findMany({
      // A download still running has no file and no place in the queue yet.
      where: { deletedAt: null, status: { in: ["QUEUED", "PARSING"] }, OR: [{ fileUrl: { not: "" } }, { status: "PARSING" }] },
      select: { id: true, status: true, progress: true },
      // Last touched when it was put in the queue: a retried or downloaded demo goes to the end.
      orderBy: { updatedAt: "asc" },
    }),
    prisma.demoUpload.findMany({
      where: { status: "COMPLETED", parseMs: { not: null } },
      select: { parseMs: true },
      orderBy: { updatedAt: "desc" },
      take: TYPICAL_SAMPLE,
    }),
  ]);
  const times = recent.map((r) => r.parseMs!).sort((a, b) => a - b);
  return queueForecast(
    line.map((u) => ({ id: u.id, running: u.status === "PARSING", progress: u.progress })),
    times.length > 0 ? times[times.length >> 1] : null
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
      steamMatch: { select: { id: true, demoUrl: true, createdAt: true } },
    },
  });
  // As faceitDownloadsEnabled(); importing it would open the job queues here too.
  const faceitDownloads = Boolean(process.env.FACEIT_DOWNLOADS_API_KEY);
  const active = uploads.some((u) => u.status === "QUEUED" || u.status === "PARSING");
  const forecast = active ? await currentForecast(prisma) : null;
  return sortQueue(
    uploads.map((u) => {
      const failure = u.status === "FAILED" ? failureReason(u.error) : null;
      return {
        id: u.id,
        fileName: u.fileName,
        map: u.faceitMatch?.map ?? null,
        source: u.source,
        kind: u.kind,
        stage: queueStage(u.status) as QueueItem["stage"],
        progress: u.progress,
        failure,
        retryable: canRetry(u, faceitDownloads) && !(failure && needsNewFile(failure)),
        uploadHref: `/upload?tab=file${u.faceitMatch ? `&faceit=${u.faceitMatch.id}` : u.steamMatch ? `&steam=${u.steamMatch.id}` : ""}`,
        ahead: forecast?.get(u.id)?.ahead ?? null,
        readyInS: forecast?.get(u.id)?.readyInS ?? null,
        matchDate: (u.faceitMatch?.date ?? u.steamMatch?.createdAt)?.toISOString() ?? null,
        createdAt: u.createdAt.toISOString(),
      };
    })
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
  /** Matches on every map. */
  all: number;
  /** Over the matches the map filter leaves. `played` = the player was found in it. */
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

/** Of `matchIds`, those whose every round has replay data in the DB. */
async function replaysStored(prisma: PrismaClient, matchIds: string[]): Promise<Set<string>> {
  const rows = await prisma.$queryRaw<{ matchId: string; stored: boolean }[]>`
    SELECT r."matchId", count(t."id") = count(*) AS stored
    FROM "Round" r LEFT JOIN "RoundTicks" t ON t."roundId" = r."id"
    WHERE r."matchId" = ANY(${matchIds})
    GROUP BY r."matchId"`;
  return new Set(rows.filter((r) => r.stored).map((r) => r.matchId));
}

/** Of `matchIds`, those the 2D replay can't open: no stored data and no demo file left to read (`canReplay`). */
export async function withoutReplay(prisma: PrismaClient, matchIds: string[]): Promise<Set<string>> {
  if (matchIds.length === 0) return new Set();
  const [stored, deleted] = await Promise.all([
    replaysStored(prisma, matchIds),
    prisma.match.findMany({ where: { id: { in: matchIds }, upload: { demoDeletedAt: { not: null } } }, select: { id: true } }),
  ]);
  return new Set(deleted.map((m) => m.id).filter((id) => !stored.has(id)));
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

  const shown = opts.map ? perMap.filter((r) => r.map === opts.map) : perMap;
  const sum = (key: "matches" | "played" | "wins" | "rating" | "adr") => shown.reduce((n, r) => n + r[key], 0);
  const played = sum("played");
  const total = sum("matches");
  const pages = Math.max(1, Math.ceil(total / MATCHES_PER_PAGE));
  const page = Math.min(Math.max(1, Math.floor(opts.page ?? 1) || 1), pages);

  return {
    all: perMap.reduce((n, r) => n + r.matches, 0),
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
    rows: total > 0 ? await matchRows(prisma, { userId, steamId, map: opts.map, page }) : [],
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

  const [stored, aces] = await Promise.all([
    replaysStored(prisma, matchIds),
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
