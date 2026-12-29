/**
 * Live session rules: who may lead, how long a session lives, which state
 * wins. Pure, covered by scripts/test-replay-live.ts.
 */
import { canManageContent, type TeamRoleName } from "@/lib/team/roster";
import type { LiveMember } from "@/lib/replay/live";

/** A session never outlives this. */
export const SESSION_MAX_MS = 6 * 60 * 60_000;
/**
 * The leader disappeared: long enough for a reload, a restart of the browser
 * or a background tab the browser wakes only once a minute.
 */
export const LEADER_GONE_MS = 120_000;
/** Said "offline" only after this: a session that just started, a new leader or a reload is without its leader for a moment. */
export const LEADER_AWAY_MS = 3_000;
/** Every open stream checks itself this often: access, the session, presence. */
export const STREAM_TICK_MS = 10_000;
/** `: ping` keeps proxies from closing a silent stream. */
export const PING_MS = 20_000;
/** Presence of a server process that died without saying goodbye. */
export const PRESENCE_MS = 35_000;
/** Open streams per person (tabs and devices). */
export const MAX_STREAMS = 8;
/** A state can't claim to be older than this. */
const MAX_LAG_MS = 5_000;

/** The team owner and the coach lead. */
export const canLead = (role: TeamRoleName | undefined): boolean => role != null && canManageContent(role);

export type LiveTrouble = "reconnecting" | "down" | "away";

/** What is wrong with the session, the nearest cause first: every part of the screen says the same. */
export function liveTrouble(v: { link: string; down: boolean; leading: boolean; leaderOnline: boolean }): LiveTrouble | null {
  if (v.link === "lost") return "reconnecting";
  if (v.down) return "down";
  return !v.leading && !v.leaderOnline ? "away" : null;
}

export const liveKeys = (matchId: string, teamId: string) => {
  const base = `live:${matchId}:${teamId}`;
  return { session: base, members: `${base}:members`, seen: `${base}:seen`, channel: `${base}:events` };
};
/** Matches of a team that had a session lately; each one is checked before it is shown. */
export const teamLiveKey = (teamId: string) => `live:team:${teamId}`;
export type LiveKeys = ReturnType<typeof liveKeys>;

/** How long to keep the session after hearing from the leader. 0 = over. */
export function sessionTtl(startedAt: number, now: number): number {
  return Math.max(0, Math.min(LEADER_GONE_MS, startedAt + SESSION_MAX_MS - now));
}

/** The leader says when the state was true; a wrong clock can't move it far. */
export function trustedAt(at: number, now: number): number {
  return Math.min(now, Math.max(now - MAX_LAG_MS, at));
}

export interface PresenceEntry {
  userId: string;
  name: string;
  following: boolean;
}

/** One row per person: two tabs count once, watching along wins. */
export function mergeMembers(entries: PresenceEntry[]): LiveMember[] {
  const byUser = new Map<string, LiveMember>();
  for (const e of entries) {
    const seen = byUser.get(e.userId);
    if (!seen) byUser.set(e.userId, { userId: e.userId, name: e.name, following: e.following });
    else seen.following ||= e.following;
  }
  return [...byUser.values()].sort((a, b) => a.name.localeCompare(b.name, "pl"));
}
