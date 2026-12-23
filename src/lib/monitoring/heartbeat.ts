/**
 * Sign of life of the BullMQ worker processes, for the admin panel. Each
 * worker process refreshes one Redis key with a short TTL; when every process
 * of that worker is gone, the key expires on its own.
 *
 * The beat runs in its own thread: demoparser2 blocks the main thread for a
 * whole native parse (minutes on a big demo), so a plain timer would let the
 * key expire and a busy worker would look dead. An analysis that hangs is
 * caught by the panel's "stuck" rule instead.
 */
import { Worker as Thread } from "node:worker_threads";

export type WorkerName = "demo-parse" | "faceit-demo-download";
/** unknown = Redis did not answer, so nothing can be said about the worker. */
export type WorkerState = "up" | "down" | "unknown";

export const HEARTBEAT_EVERY_MS = 15_000;
export const HEARTBEAT_TTL_S = 60;

export function heartbeatKey(name: WorkerName): string {
  return `cs2a:heartbeat:${name}`;
}

/** `beat` is the key's value: null when it is missing or expired, undefined when Redis did not answer. */
export function workerState(beat: string | null | undefined): WorkerState {
  if (beat === undefined) return "unknown";
  return beat === null ? "down" : "up";
}

const BEAT_THREAD = `
const { workerData: d } = require("node:worker_threads");
const Redis = require("ioredis");
const redis = new Redis(d.url, { enableOfflineQueue: false });
const beat = () => redis.set(d.key, String(Date.now()), "EX", d.ttl).catch(() => {});
redis.on("error", () => {});
redis.on("ready", beat);
setInterval(beat, d.every);
`;

/** Starts the beat; returns the function that stops it. Never keeps the process alive. */
export function startHeartbeat(name: WorkerName): () => void {
  const thread = new Thread(BEAT_THREAD, {
    eval: true,
    execArgv: [], // plain JS, no need to load tsx again
    workerData: {
      url: process.env.REDIS_URL ?? "redis://localhost:6379",
      key: heartbeatKey(name),
      ttl: HEARTBEAT_TTL_S,
      every: HEARTBEAT_EVERY_MS,
    },
  });
  thread.on("error", (err) => console.error(`[heartbeat] ${name} stopped:`, err));
  thread.unref();
  return () => void thread.terminate();
}
