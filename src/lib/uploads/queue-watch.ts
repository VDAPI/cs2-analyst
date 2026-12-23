/**
 * Keeps analyses moving when a worker or Redis dies.
 *
 * A demo's native parse blocks the worker for seconds, so BullMQ's job lock is
 * long (10 minutes) and a crashed worker would hold its demo that long. Every
 * running analysis therefore also refreshes a short-lived key in Redis. Every
 * half minute the parse worker looks for jobs whose key is gone and gives up their
 * lock (BullMQ then runs them again, or fails them after a second crash), and
 * for uploads that no queue knows about, which it queues again.
 */
import { hostname } from "node:os";
import type { PrismaClient } from "@prisma/client";
import type { Job, Queue } from "bullmq";

/** The part of ioredis used here. */
export interface AliveStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ex: "EX", seconds: number, nx: "NX"): Promise<string | null>;
  expire(key: string, seconds: number): Promise<number>;
  del(...keys: string[]): Promise<number>;
}

const aliveKey = (uploadId: string) => `parse:alive:${uploadId}`;
/** Longer than any single blocking parser call. */
const ALIVE_S = 120;
const REFRESH_MS = 10_000;
/** A job this young may not have written its key yet. */
const START_GRACE_MS = 60_000;
/** Uploads are created a moment before their job is queued. */
const ORPHAN_AFTER_MS = 2 * 60_000;

const self = () => `${hostname()}:${process.pid}`;

/** The key's owner ran on this machine and its process no longer exists. */
function ownerIsDead(owner: string): boolean {
  const cut = owner.lastIndexOf(":");
  if (owner.slice(0, cut) !== hostname()) return false;
  try {
    process.kill(Number(owner.slice(cut + 1)), 0);
    return false;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "ESRCH";
  }
}

/**
 * Claim an upload for this process while it is analysed. Null when another
 * process is analysing it right now; otherwise call the result when done.
 */
export async function claimAnalysis(store: AliveStore, uploadId: string): Promise<(() => Promise<void>) | null> {
  const key = aliveKey(uploadId);
  const claim = () => store.set(key, self(), "EX", ALIVE_S, "NX");
  if (!(await claim())) {
    const owner = await store.get(key);
    if (owner && !ownerIsDead(owner)) return null;
    await store.del(key);
    if (!(await claim())) return null;
  }
  const timer = setInterval(() => void store.expire(key, ALIVE_S).catch(() => {}), REFRESH_MS);
  timer.unref();
  return async () => {
    clearInterval(timer);
    await store.del(key).catch(() => {});
  };
}

/** Jobs marked active whose analysis is no longer running anywhere. */
export async function deadJobs(
  jobs: Array<Pick<Job<{ uploadId: string }>, "id" | "data" | "processedOn">>,
  store: AliveStore,
  now = Date.now()
): Promise<typeof jobs> {
  const dead: typeof jobs = [];
  for (const job of jobs) {
    const owner = await store.get(aliveKey(job.data.uploadId));
    const young = now - (job.processedOn ?? now) < START_GRACE_MS;
    if (owner ? ownerIsDead(owner) : !young) dead.push(job);
  }
  return dead;
}

type UploadQueue = Pick<Queue, "getJobs" | "getActive" | "toKey">;

export interface WatchDeps {
  prisma: PrismaClient;
  store: AliveStore;
  parseQueue: UploadQueue;
  downloadQueues: UploadQueue[];
  queueParse(u: { uploadId: string; filePath: string; userId: string }): Promise<unknown>;
  queueFaceit(uploadId: string, faceitMatchId: string, userId: string): Promise<unknown>;
  queueSteam(uploadId: string, steamMatchId: string, userId: string): Promise<unknown>;
  log?(line: string): void;
}

const IN_FLIGHT = ["QUEUED", "DOWNLOADING", "PARSING"] as const;

export async function recoverAnalyses(deps: WatchDeps): Promise<{ released: number; requeued: number }> {
  const { prisma, store, parseQueue, downloadQueues, log = console.log } = deps;

  const dead = await deadJobs(await parseQueue.getActive(), store);
  for (const job of dead) {
    await store.del(`${parseQueue.toKey(job.id!)}:lock`, aliveKey(job.data.uploadId));
    log(`released job=${job.id} uploadId=${job.data.uploadId}: its worker is gone`);
  }

  // Read the uploads first: a job queued in between is then seen below.
  const uploads = await prisma.demoUpload.findMany({
    where: {
      deletedAt: null,
      status: { in: [...IN_FLIGHT] },
      updatedAt: { lt: new Date(Date.now() - ORPHAN_AFTER_MS) },
    },
    select: { id: true, userId: true, fileUrl: true, faceitMatchId: true, demoDeletedAt: true, steamMatch: { select: { id: true } } },
  });
  if (uploads.length === 0) return { released: dead.length, requeued: 0 };
  const known = new Set<string>();
  for (const queue of [parseQueue, ...downloadQueues]) {
    for (const job of await queue.getJobs(["waiting", "active", "delayed", "prioritized", "paused"])) {
      if (job) known.add((job.data as { uploadId: string }).uploadId);
    }
  }

  let requeued = 0;
  for (const u of uploads) {
    if (known.has(u.id) || (await store.get(aliveKey(u.id)))) continue;
    const hasFile = u.fileUrl !== "" && !u.demoDeletedAt;
    const canRun = hasFile || u.faceitMatchId || u.steamMatch;
    // Only if nothing touched it meanwhile.
    const { count } = await prisma.demoUpload.updateMany({
      where: { id: u.id, deletedAt: null, status: { in: [...IN_FLIGHT] }, updatedAt: { lt: new Date(Date.now() - ORPHAN_AFTER_MS) } },
      data: canRun ? { status: "QUEUED", progress: 0, error: null } : { status: "FAILED", error: "Demo file is missing" },
    });
    if (count === 0) continue;
    if (hasFile) await deps.queueParse({ uploadId: u.id, filePath: u.fileUrl, userId: u.userId });
    else if (u.faceitMatchId) await deps.queueFaceit(u.id, u.faceitMatchId, u.userId);
    else if (u.steamMatch) await deps.queueSteam(u.id, u.steamMatch.id, u.userId);
    requeued++;
    log(`${canRun ? "queued again" : "failed"} uploadId=${u.id}: no job for it`);
  }
  return { released: dead.length, requeued };
}
