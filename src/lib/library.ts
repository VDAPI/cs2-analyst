/**
 * The analysis library: what the player keeps after their demos are gone.
 * Shared by the library API routes and the workers.
 */
import type { PrismaClient } from "@prisma/client";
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

export interface QueueItem {
  id: string;
  /** The file's name, or the service the match comes from. */
  label: string;
  map: string | null;
  /** Date of the FACEIT / Premier match, to tell two on one map apart. */
  matchDate: string | null;
  /** Where to send another file for the same match. */
  uploadHref: string;
  source: "MANUAL" | "FACEIT" | "STEAM";
  stage: QueueStage;
  progress: number;
  /** Why it failed; null while it hasn't. */
  failure: FailureReason | null;
  /** Running the same file again would fail the same way. */
  needsNewFile: boolean;
  /** Analyses that go before this one; null when it isn't waiting for its turn. */
  ahead: number | null;
  /** Seconds until it should be ready; null when unknown (no recent analyses, or still downloading). */
  readyInS: number | null;
  matchId: string | null;
  createdAt: string;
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

/** Uploads shown on the queue screen: unfinished ones, plus the last day's. */
export async function getQueueItems(prisma: PrismaClient, userId: string): Promise<QueueItem[]> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const uploads = await prisma.demoUpload.findMany({
    where: {
      userId,
      deletedAt: null,
      OR: [{ status: { not: "COMPLETED" } }, { updatedAt: { gte: since } }],
    },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true,
      fileName: true,
      source: true,
      status: true,
      progress: true,
      error: true,
      matchId: true,
      createdAt: true,
      match: { select: { map: true } },
      faceitMatch: { select: { id: true, map: true, date: true } },
      steamMatch: { select: { id: true, createdAt: true } },
    },
  });
  const active = uploads.some((u) => u.status === "QUEUED" || u.status === "PARSING");
  const forecast = active ? await currentForecast(prisma) : null;
  return uploads.map((u) => ({
    id: u.id,
    label: u.faceitMatch ? "FACEIT" : u.steamMatch ? "Premier" : u.fileName,
    matchDate: (u.faceitMatch?.date ?? u.steamMatch?.createdAt)?.toISOString() ?? null,
    uploadHref: `/upload?tab=file${u.faceitMatch ? `&faceit=${u.faceitMatch.id}` : u.steamMatch ? `&steam=${u.steamMatch.id}` : ""}`,
    map: u.match?.map ?? u.faceitMatch?.map ?? null,
    source: u.source,
    stage: queueStage(u.status),
    progress: u.progress,
    failure: u.status === "FAILED" ? failureReason(u.error) : null,
    needsNewFile: u.status === "FAILED" && needsNewFile(failureReason(u.error)),
    ahead: forecast?.get(u.id)?.ahead ?? null,
    readyInS: forecast?.get(u.id)?.readyInS ?? null,
    matchId: u.matchId,
    createdAt: u.createdAt.toISOString(),
  }));
}
