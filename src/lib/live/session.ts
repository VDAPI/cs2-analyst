/**
 * The live session in Redis: a hash per match and team that expires by itself,
 * the people in it, and the events every stream forwards (hub.ts). Nothing
 * touches the database.
 */
import { randomUUID } from "crypto";
import { withRedis } from "./redis";
import {
  MAX_STREAMS,
  PRESENCE_MS,
  SESSION_MAX_MS,
  liveKeys,
  mergeMembers,
  sessionTtl,
  teamLiveKey,
  trustedAt,
  type LiveKeys,
  type PresenceEntry,
} from "./rules";
import type { LiveCursor, LiveCursorPost, LiveMember, LiveSession, LiveState, LiveStatePost } from "@/lib/replay/live";

/** Between server processes. `sync` and `members`: read the session again. */
export type BusEvent =
  | { type: "sync" }
  | { type: "members" }
  | { type: "notes" }
  | { type: "end" }
  | { type: "state"; state: LiveState; at: number; seq: number; cursor?: LiveCursor }
  | { type: "cursor"; cursor: LiveCursor };

export interface LiveSnapshot {
  session: LiveSession | null;
  state: LiveState | null;
  at: number;
  seq: number;
  members: LiveMember[];
  leaderOnline: boolean;
}

export async function readSnapshot(keys: LiveKeys): Promise<LiveSnapshot> {
  return withRedis(async (r) => {
    const [hash, entries, alive] = await Promise.all([
      r.hgetall(keys.session),
      r.hgetall(keys.members),
      r.zrangebyscore(keys.seen, Date.now() - PRESENCE_MS, "+inf"),
    ]);
    if (!hash.info) return { session: null, state: null, at: 0, seq: 0, members: [], leaderOnline: false };
    const state = hash.state ? (JSON.parse(hash.state) as LiveState) : null;
    if (state) state.shapes = hash.shapes ? (JSON.parse(hash.shapes) as LiveState["shapes"]) : [];
    const session = JSON.parse(hash.info) as LiveSession;
    const people = alive.flatMap((id) => (entries[id] ? [JSON.parse(entries[id]) as PresenceEntry] : []));
    return {
      session,
      state,
      at: Number(hash.at ?? 0),
      seq: Number(hash.seq ?? 0),
      members: mergeMembers(people.filter((p) => p.userId !== session.leader.userId)),
      leaderOnline: alive.includes(hash.leadConn),
    };
  });
}

export const sessionExists = (keys: LiveKeys): Promise<boolean> =>
  withRedis(async (r) => (await r.exists(keys.session)) === 1);

/** Sessions of a team going on right now. */
export async function teamSessions(teamId: string): Promise<LiveSession[]> {
  return withRedis(async (r) => {
    const matchIds = await r.smembers(teamLiveKey(teamId));
    const infos = await Promise.all(matchIds.map((id) => r.hget(liveKeys(id, teamId).session, "info")));
    return infos.flatMap((raw) => (raw ? [JSON.parse(raw) as LiveSession] : []));
  });
}

const publish = (keys: LiveKeys, event: BusEvent) =>
  withRedis((r) => r.publish(keys.channel, JSON.stringify(event)));

/**
 * Same leader on another device: keep the state, change the key. Somebody else
 * (only when they ask to take over): the leader's name changes too, and the
 * session goes on with everybody in it.
 */
const START = `
local leader = redis.call('HGET', KEYS[1], 'leader')
local other = leader and leader ~= ARGV[1]
if other and ARGV[10] ~= '1' then return 0 end
if other then
  local info = cjson.decode(redis.call('HGET', KEYS[1], 'info'))
  info.leader = cjson.decode(ARGV[3]).leader
  redis.call('HSET', KEYS[1], 'info', cjson.encode(info))
end
if not leader then redis.call('DEL', KEYS[2], KEYS[3]) end
redis.call('HSET', KEYS[1], 'leader', ARGV[1], 'key', ARGV[2])
redis.call('HSETNX', KEYS[1], 'info', ARGV[3])
redis.call('HSETNX', KEYS[1], 'startedAt', ARGV[4])
redis.call('PEXPIRE', KEYS[1], ARGV[5])
redis.call('SADD', KEYS[4], ARGV[8])
redis.call('PEXPIRE', KEYS[4], ARGV[9])
redis.call('PUBLISH', ARGV[6], ARGV[7])
return 1`;

/** The leader's key, or null when somebody else already leads and `take` is not set. */
export async function startSession(session: LiveSession, take = false): Promise<string | null> {
  const keys = liveKeys(session.matchId, session.teamId);
  const key = randomUUID();
  const ok = await withRedis((r) =>
    r.eval(
      START,
      4,
      keys.session,
      keys.members,
      keys.seen,
      teamLiveKey(session.teamId),
      session.leader.userId,
      key,
      JSON.stringify(session),
      session.startedAt,
      sessionTtl(session.startedAt, session.startedAt),
      keys.channel,
      JSON.stringify({ type: "sync" } satisfies BusEvent),
      session.matchId,
      SESSION_MAX_MS,
      take ? "1" : ""
    )
  );
  return ok === 1 ? key : null;
}

export async function endSession(keys: LiveKeys): Promise<void> {
  await withRedis((r) => r.del(keys.session, keys.members, keys.seen));
  await publish(keys, { type: "end" });
}

const STATE = `
local s = redis.call('HMGET', KEYS[1], 'leader', 'key', 'seq', 'startedAt')
if not s[1] then return 'ended' end
if s[1] ~= ARGV[1] then return 'handed' end
if s[2] ~= ARGV[2] then return 'taken' end
if tonumber(ARGV[3]) <= tonumber(s[3] or '0') then return 'old' end
local left = tonumber(s[4]) + tonumber(ARGV[8]) - tonumber(ARGV[7])
if left <= 0 then
  redis.call('DEL', KEYS[1], KEYS[2], KEYS[3])
  redis.call('PUBLISH', ARGV[10], '{"type":"end"}')
  return 'ended'
end
redis.call('HSET', KEYS[1], 'seq', ARGV[3], 'at', ARGV[4], 'state', ARGV[5])
if ARGV[6] ~= '' then redis.call('HSET', KEYS[1], 'shapes', ARGV[6]) end
redis.call('PEXPIRE', KEYS[1], math.min(left, tonumber(ARGV[9])))
redis.call('PUBLISH', ARGV[10], ARGV[11])
return 'ok'`;

/** `taken`: the leader leads from another device now. `handed`: somebody else leads. */
export type StateResult = "ok" | "old" | "taken" | "handed" | "ended";

/** Stores and sends the leader's state. */
export async function putState(keys: LiveKeys, userId: string, post: LiveStatePost): Promise<StateResult> {
  const now = Date.now();
  const at = trustedAt(post.at, now);
  const { shapes, ...state } = post.state;
  const event: BusEvent = { type: "state", state: post.state, at, seq: post.seq, cursor: post.cursor };
  return withRedis(
    async (r) =>
      (await r.eval(
        STATE,
        3,
        keys.session,
        keys.members,
        keys.seen,
        userId,
        post.key,
        post.seq,
        at,
        JSON.stringify(state),
        shapes ? JSON.stringify(shapes) : "",
        now,
        SESSION_MAX_MS,
        sessionTtl(now, now),
        keys.channel,
        JSON.stringify(event)
      )) as StateResult
  );
}

const CURSOR = `
local s = redis.call('HMGET', KEYS[1], 'leader', 'key')
if not s[1] then return 'ended' end
if s[1] ~= ARGV[1] then return 'handed' end
if s[2] ~= ARGV[2] then return 'taken' end
redis.call('PUBLISH', ARGV[3], ARGV[4])
return 'ok'`;

/** Sends the leader's pointer on; nothing is stored and the session's life doesn't change. */
export async function sendCursor(keys: LiveKeys, userId: string, post: LiveCursorPost): Promise<StateResult> {
  const event: BusEvent = { type: "cursor", cursor: post.cursor };
  return withRedis(
    async (r) => (await r.eval(CURSOR, 1, keys.session, userId, post.key, keys.channel, JSON.stringify(event))) as StateResult
  );
}

// ─── People ──────────────────────────────────────────────

const field = (userId: string, conn: string) => `${userId}:${conn}`;

const JOIN = `
if redis.call('EXISTS', KEYS[1]) == 0 then return 0 end
if ARGV[6] ~= '' and redis.call('HGET', KEYS[1], 'leader') == ARGV[6] then redis.call('HSET', KEYS[1], 'leadConn', ARGV[1]) end
redis.call('HSET', KEYS[2], ARGV[1], ARGV[2])
redis.call('ZADD', KEYS[3], ARGV[3], ARGV[1])
redis.call('PEXPIRE', KEYS[2], ARGV[4])
redis.call('PEXPIRE', KEYS[3], ARGV[4])
redis.call('PUBLISH', ARGV[5], '{"type":"members"}')
return 1`;

/** `leads`: this is the leader's own stream. False when the session is over. */
export async function joinSession(keys: LiveKeys, conn: string, entry: PresenceEntry, leads = false): Promise<boolean> {
  const res = await withRedis((r) =>
    r.eval(
      JOIN,
      3,
      keys.session,
      keys.members,
      keys.seen,
      field(entry.userId, conn),
      JSON.stringify(entry),
      Date.now(),
      SESSION_MAX_MS,
      keys.channel,
      leads ? entry.userId : ""
    )
  );
  return res === 1;
}

export async function leaveSession(keys: LiveKeys, userId: string, conn: string): Promise<void> {
  const id = field(userId, conn);
  const removed = await withRedis(async (r) => {
    await r.zrem(keys.seen, id);
    return r.hdel(keys.members, id);
  });
  if (removed) await publish(keys, { type: "members" });
}

/**
 * The stream is still open. While it is the leader's own, the session stays
 * alive even if the browser slowed the tab down.
 */
const KEEP = `
local joined = redis.call('ZSCORE', KEYS[2], ARGV[1])
if not joined then return 0 end
redis.call('ZADD', KEYS[2], ARGV[2], ARGV[1])
local s = redis.call('HMGET', KEYS[1], 'leadConn', 'startedAt')
if s[1] == ARGV[1] then
  local left = tonumber(s[2]) + tonumber(ARGV[3]) - tonumber(ARGV[2])
  if left > 0 then redis.call('PEXPIRE', KEYS[1], math.min(left, tonumber(ARGV[4]))) end
end
return 1`;

export async function keepAlive(keys: LiveKeys, userId: string, conn: string): Promise<void> {
  const now = Date.now();
  await withRedis((r) =>
    r.eval(KEEP, 2, keys.session, keys.seen, field(userId, conn), now, SESSION_MAX_MS, sessionTtl(now, now))
  );
}

// ─── Notes ───────────────────────────────────────────────

/**
 * Tells everybody on this match to reload the notes. Called by the notes
 * routes after a write; never fails them.
 */
export async function announceNotes(matchId: string, teamId: string): Promise<void> {
  await publish(liveKeys(matchId, teamId), { type: "notes" }).catch(() => {});
}

// ─── Streams per person ──────────────────────────────────

const streamsKey = (userId: string) => `live:streams:${userId}`;

/** Takes one of the person's MAX_STREAMS places; false when all are taken. */
export async function claimStream(userId: string, conn: string): Promise<boolean> {
  const now = Date.now();
  const key = streamsKey(userId);
  return withRedis(async (r) => {
    const res = await r
      .multi()
      .zremrangebyscore(key, "-inf", now)
      .zadd(key, now + PRESENCE_MS, conn)
      .pexpire(key, PRESENCE_MS)
      .zcard(key)
      .exec();
    if (Number(res?.[3]?.[1] ?? 0) <= MAX_STREAMS) return true;
    await r.zrem(key, conn);
    return false;
  });
}

export async function renewStream(userId: string, conn: string): Promise<void> {
  const key = streamsKey(userId);
  await withRedis((r) => r.multi().zadd(key, Date.now() + PRESENCE_MS, conn).pexpire(key, PRESENCE_MS).exec());
}

export async function releaseStream(userId: string, conn: string): Promise<void> {
  await withRedis((r) => r.zrem(streamsKey(userId), conn));
}
