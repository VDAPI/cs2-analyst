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
import { randomUUID } from "node:crypto";
import { hostname } from "node:os";
import type { PrismaClient } from "@prisma/client";
import type { Job, Queue } from "bullmq";

/** Who is analysing what: one short-lived key per upload, changed only by its owner. */
export interface AliveStore {
  owner(uploadId: string): Promise<string | null>;
  /** Take the key if it is free, or still held by `dead`. */
  claim(uploadId: string, me: string, dead?: string): Promise<boolean>;
  /** Keep it alive, also when it got lost (Redis restarted, the machine slept). */
  refresh(uploadId: string, me: string): Promise<void>;
  release(uploadId: string, owner: string): Promise<void>;
}

/** Longer than any single blocking parser call. */
const ALIVE_S = 120;
const REFRESH_MS = 10_000;
/** A job this young may not have written its key yet. */
const START_GRACE_MS = 60_000;
/** Uploads are created a moment before their job is queued. */
const ORPHAN_AFTER_MS = 2 * 60_000;

const aliveKey = (uploadId: string) => `parse:alive:${uploadId}`;

const CLAIM = `local v = redis.call('get', KEYS[1])
if v and v ~= ARGV[1] and v ~= ARGV[2] then return 0 end
redis.call('set', KEYS[1], ARGV[1], 'EX', ARGV[3])
return 1`;
const RELEASE = `if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) end
return 0`;

/** The part of ioredis used here. */
export interface RedisCommands {
  get(key: string): Promise<string | null>;
  eval(script: string, keys: number, ...args: Array<string | number>): Promise<unknown>;
}

export function redisAliveStore(redis: RedisCommands): AliveStore {
  const claim = async (uploadId: string, me: string, dead = "") =>
    (await redis.eval(CLAIM, 1, aliveKey(uploadId), me, dead, ALIVE_S)) === 1;
  return {
    owner: (uploadId) => redis.get(aliveKey(uploadId)),
    claim,
    refresh: async (uploadId, me) => void (await claim(uploadId, me)),
    release: async (uploadId, owner) => void (await redis.eval(RELEASE, 1, aliveKey(uploadId), owner)),
  };
}

/** Claims this process holds. */
const held = new Set<string>();

/** The key's owner ran on this machine and its process no longer exists. */
function ownerIsDead(owner: string): boolean {
  const [host, pid] = owner.split(":");
  if (host !== hostname()) return false;
  // A restarted container gives its first process the old one's pid.
  if (Number(pid) === process.pid) return !held.has(owner);
  try {
    process.kill(Number(pid), 0);
    return false;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "ESRCH";
  }
}

/**
 * Claim an upload for this process while it is analysed (or its file is being
 * stored). Null when another process has it right now; otherwise call the
 * result when done.
 */
export async function claimAnalysis(store: AliveStore, uploadId: string): Promise<(() => Promise<void>) | null> {
  const me = `${hostname()}:${process.pid}:${randomUUID()}`;
  held.add(me);
  let mine = false;
  try {
    mine = await store.claim(uploadId, me);
    if (!mine) {
      const owner = await store.owner(uploadId);
      mine = (!owner || ownerIsDead(owner)) && (await store.claim(uploadId, me, owner ?? undefined));
    }
  } finally {
    if (!mine) held.delete(me);
  }
  if (!mine) return null;
  const timer = setInterval(() => void store.refresh(uploadId, me).catch(() => {}), REFRESH_MS);
  timer.unref();
  return async () => {
    clearInterval(timer);
    held.delete(me);
    await store.release(uploadId, me).catch(() => {});
  };
}

/**
 * Jobs marked active whose analysis is no longer running anywhere. A process
 * known to be gone counts at once; a missing key only when it was missing on
 * the previous look too (`suspects`), so that a process back from a pause has
 * the time to write it again.
 */
export async function deadJobs<J extends Pick<Job<{ uploadId: string }>, "data" | "processedOn">>(
  jobs: J[],
  store: AliveStore,
  suspects: Set<string>,
  now = Date.now()
): Promise<Array<{ job: J; owner: string | null }>> {
  const dead: Array<{ job: J; owner: string | null }> = [];
  for (const job of jobs) {
    const { uploadId } = job.data;
    const owner = await store.owner(uploadId);
    if (owner) {
      suspects.delete(uploadId);
      if (ownerIsDead(owner)) dead.push({ job, owner });
    } else if (now - (job.processedOn ?? now) >= START_GRACE_MS) {
      if (suspects.delete(uploadId)) dead.push({ job, owner });
      else suspects.add(uploadId);
    }
  }
  return dead;
}

type UploadQueue = Pick<Queue, "getJobs" | "getActive" | "toKey" | "client">;

export interface WatchDeps {
  prisma: PrismaClient;
  store: AliveStore;
  /** Queues whose workers claim the upload they work on. */
  claimingQueues: UploadQueue[];
  otherQueues: UploadQueue[];
  /** Kept between two looks: what seemed lost on the last one. */
  suspects: { jobs: Set<string>; uploads: Set<string> };
  queueParse(u: { uploadId: string; filePath: string; userId: string }): Promise<unknown>;
  queueFaceit(uploadId: string, faceitMatchId: string, userId: string): Promise<unknown>;
  queueSteam(uploadId: string, steamMatchId: string, userId: string): Promise<unknown>;
  log?(line: string): void;
}

const IN_FLIGHT = ["QUEUED", "DOWNLOADING", "PARSING"] as const;

export async function recoverAnalyses(deps: WatchDeps): Promise<{ released: number; requeued: number }> {
  const { prisma, store, claimingQueues, otherQueues, suspects, log = console.log } = deps;

  let released = 0;
  for (const queue of claimingQueues) {
    for (const { job, owner } of await deadJobs(await queue.getActive(), store, suspects.jobs)) {
      if (owner) await store.release(job.data.uploadId, owner);
      await (await queue.client).del(`${queue.toKey(job.id!)}:lock`);
      log(`released job=${job.id} uploadId=${job.data.uploadId}: its worker is gone`);
      released++;
    }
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
  const known = new Set<string>();
  for (const queue of [...claimingQueues, ...otherQueues]) {
    for (const job of await queue.getJobs(["waiting", "active", "delayed", "prioritized", "paused"])) {
      if (job) known.add((job.data as { uploadId: string }).uploadId);
    }
  }

  let requeued = 0;
  const lostBefore = new Set(suspects.uploads);
  suspects.uploads.clear();
  for (const u of uploads) {
    if (known.has(u.id) || (await store.owner(u.id))) continue;
    if (!lostBefore.has(u.id)) {
      suspects.uploads.add(u.id);
      continue;
    }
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
  return { released, requeued };
}
