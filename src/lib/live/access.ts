/**
 * Who may open a match's live session: members of the team the match belongs
 * to, nobody else (no share links, no example analysis).
 */
import type { PrismaClient } from "@prisma/client";
import { getReplayViewer } from "@/lib/replay/viewer-context";
import type { ReplayViewer } from "@/lib/replay/types";

export interface LiveAccess {
  userId: string;
  name: string;
  team: NonNullable<ReplayViewer["team"]>;
}

export async function getLiveAccess(prisma: PrismaClient, userId: string, matchId: string): Promise<LiveAccess | null> {
  const viewer = await getReplayViewer(prisma, userId, matchId);
  if (!viewer?.team) return null;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
  if (!user) return null;
  return { userId, name: await displayName(prisma, matchId, user.name, viewer.steamId), team: viewer.team };
}

/** What the map and the notes call them; somebody who didn't play goes by the account's name. */
async function displayName(prisma: PrismaClient, matchId: string, name: string | null, steamId: string | null) {
  const row = steamId ? await prisma.matchPlayer.findFirst({ where: { matchId, steamId }, select: { name: true } }) : null;
  return row?.name ?? name ?? "?";
}

/** Accounts in the team, to show who is missing from the session. */
export async function teamAccounts(prisma: PrismaClient, teamId: string, matchId: string): Promise<{ userId: string; name: string }[]> {
  const [rows, players] = await Promise.all([
    prisma.teamMember.findMany({
      where: { teamId },
      orderBy: { joinedAt: "asc" },
      select: { userId: true, steamId: true, user: { select: { name: true, steamId: true } } },
    }),
    prisma.matchPlayer.findMany({ where: { matchId }, select: { steamId: true, name: true } }),
  ]);
  const nick = new Map(players.map((p) => [p.steamId, p.name]));
  return rows.map((r) => ({ userId: r.userId, name: nick.get(r.steamId ?? "") ?? nick.get(r.user.steamId ?? "") ?? r.user.name ?? "?" }));
}

const ACCESS_TTL_MS = 10_000;
const cache = new Map<string, { until: number; access: Promise<LiveAccess | null> }>();

/**
 * For the leader's ten messages a second: the database is asked once every
 * ten seconds, so somebody removed from the team stops leading within that.
 */
export function cachedLiveAccess(prisma: PrismaClient, userId: string, matchId: string): Promise<LiveAccess | null> {
  const key = `${userId}:${matchId}`;
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && hit.until > now) return hit.access;
  if (cache.size > 500) for (const [k, v] of cache) if (v.until <= now) cache.delete(k);
  const access = getLiveAccess(prisma, userId, matchId);
  cache.set(key, { until: now + ACCESS_TTL_MS, access });
  access.catch(() => cache.delete(key));
  return access;
}
