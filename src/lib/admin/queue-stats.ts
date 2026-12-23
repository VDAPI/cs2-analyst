/**
 * Live BullMQ queue lengths and worker heartbeats for the admin panel. Redis being down must not
 * take the panel with it, so every read has a short timeout.
 */
import type { Queue } from "bullmq";
import { demoParseQueue, faceitDemoDownloadQueue, steamDemoDownloadQueue } from "@/lib/queue";
import { heartbeatKey, workerState, type WorkerName, type WorkerState } from "@/lib/monitoring/heartbeat";

export interface QueueCounts {
  name: string;
  waiting: number;
  active: number;
  delayed: number;
  failed: number;
  completed: number;
}

const WORKERS: WorkerName[] = ["demo-parse", "faceit-demo-download"];

/** What a retried analysis would wait for: without it "Retry" hides the problem for half an hour. */
export type RetryBlock = "redis" | "worker" | null;
export const retryBlock = (queue: QueueStats): RetryBlock =>
  !queue.ok ? "redis" : queue.workers["demo-parse"] === "down" ? "worker" : null;

export type QueueStats = { workers: Record<WorkerName, WorkerState> } & (
  | { ok: true; queues: QueueCounts[] }
  | { ok: false; error: string }
);

const TIMEOUT_MS = 2_000;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("Redis nie odpowiada")), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      }
    );
  });
}

async function countsFor(queue: Pick<Queue, "name" | "getJobCounts">): Promise<QueueCounts> {
  const c = await queue.getJobCounts("waiting", "active", "delayed", "failed", "completed");
  return {
    name: queue.name,
    waiting: c.waiting ?? 0,
    active: c.active ?? 0,
    delayed: c.delayed ?? 0,
    failed: c.failed ?? 0,
    completed: c.completed ?? 0,
  };
}

/** undefined for every worker when Redis did not answer. */
function workerStates(beats?: (string | null)[]): Record<WorkerName, WorkerState> {
  return {
    "demo-parse": workerState(beats?.[0]),
    "faceit-demo-download": workerState(beats?.[1]),
  };
}

export async function getQueueStats(): Promise<QueueStats> {
  try {
    const [beats, ...queues] = await withTimeout(
      Promise.all([
        demoParseQueue.client.then((redis) => redis.mget(WORKERS.map(heartbeatKey))),
        countsFor(demoParseQueue),
        countsFor(faceitDemoDownloadQueue),
        countsFor(steamDemoDownloadQueue),
      ]),
      TIMEOUT_MS
    );
    return { ok: true, queues, workers: workerStates(beats) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err), workers: workerStates() };
  }
}
