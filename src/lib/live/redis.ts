/**
 * Redis for live sessions: one connection for commands and one that listens,
 * per process. Fails fast: a dead Redis turns the live session off, never the
 * replay.
 */
import Redis from "ioredis";

const READY_TIMEOUT_MS = 2_000;

export class LiveUnavailableError extends Error {
  constructor() {
    super("live: Redis unavailable");
  }
}

const URL = () => process.env.REDIS_URL ?? "redis://localhost:6379";

export function createSubscriber(): Redis {
  const redis = new Redis(URL(), { maxRetriesPerRequest: null });
  redis.on("error", () => {});
  return redis;
}

// Kept on globalThis: the dev server reloads modules without closing sockets.
const store = globalThis as typeof globalThis & { __liveRedis?: Redis; __liveRedisDown?: boolean };

function client(): Redis {
  if (!store.__liveRedis) {
    store.__liveRedis = new Redis(URL(), { enableOfflineQueue: false, maxRetriesPerRequest: 1 });
    store.__liveRedis.on("error", () => {});
    store.__liveRedis.on("close", () => (store.__liveRedisDown = true));
    store.__liveRedis.on("ready", () => (store.__liveRedisDown = false));
  }
  return store.__liveRedis;
}

function whenReady(redis: Redis): Promise<void> {
  if (redis.status === "ready") return Promise.resolve();
  // Known to be down: pages and requests don't wait for it.
  if (store.__liveRedisDown) return Promise.reject(new LiveUnavailableError());
  return new Promise((resolve, reject) => {
    const done = (ok: boolean) => {
      clearTimeout(timer);
      redis.off("ready", onReady);
      if (ok) resolve();
      else reject(new LiveUnavailableError());
    };
    const onReady = () => done(true);
    const timer = setTimeout(() => done(false), READY_TIMEOUT_MS);
    redis.on("ready", onReady);
  });
}

/** Runs `fn` on the shared connection; any Redis failure is a LiveUnavailableError. */
export async function withRedis<T>(fn: (redis: Redis) => Promise<T>): Promise<T> {
  const redis = client();
  await whenReady(redis);
  try {
    return await fn(redis);
  } catch (err) {
    console.warn("[live] Redis:", err instanceof Error ? err.message : err);
    throw new LiveUnavailableError();
  }
}
