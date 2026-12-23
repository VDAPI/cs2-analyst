/**
 * Friends (S25), database side: the friend list and requests, invite codes,
 * suggestions (FACEIT friends and players of the user's own matches who have
 * an account) and the ranking inputs. Pure ranking and challenges live in
 * ranking.ts / challenges.ts.
 */
import { randomBytes } from "node:crypto";
import { Prisma, type PrismaClient } from "@prisma/client";
import { getPlayer } from "@/lib/faceit/api";
import { CACHE_TTL, cached } from "@/lib/scouting/cache";
import { MAX_PROGRESS_MATCHES, loadProgress, toAimSummary, toMechanicsSummary, toTacticsSummary, toUtilitySummary } from "@/lib/progress/load";
import type { MatchInput } from "@/lib/progress/metrics";
import { MAX_FRIENDS } from "./ranking";

export type FriendSource = "invite" | "faceit" | "match";

export const isFriendCode = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{12}$/.test(v);

export function newFriendCode(): string {
  return randomBytes(9).toString("base64url");
}

export const friendPath = (code: string) => `/friends/add/${code}`;

/** Most open requests one player may have sent and not had answered. */
export const MAX_PENDING_SENT = 20;
/** Suggestions shown at once. */
const MAX_SUGGESTIONS = 10;
/** Matches whose players are offered as friends. */
const SUGGESTION_MATCHES = 30;

export interface FriendPerson {
  /** The Friendship row. */
  id: string;
  userId: string;
  /** Null when the account has neither a name nor a FACEIT nickname. */
  name: string | null;
  image: string | null;
  source: string;
  since: string;
}

export interface FriendLists {
  friends: FriendPerson[];
  incoming: FriendPerson[];
  outgoing: FriendPerson[];
}

const personSelect = { id: true, name: true, image: true, faceitNickname: true } as const;

function displayName(u: { name: string | null; faceitNickname: string | null }): string | null {
  return u.name?.trim() || u.faceitNickname || null;
}

export async function listFriends(prisma: PrismaClient, userId: string): Promise<FriendLists> {
  const rows = await prisma.friendship.findMany({
    where: { OR: [{ requesterId: userId }, { addresseeId: userId }] },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      status: true,
      source: true,
      createdAt: true,
      acceptedAt: true,
      requesterId: true,
      requester: { select: personSelect },
      addressee: { select: personSelect },
    },
  });
  const out: FriendLists = { friends: [], incoming: [], outgoing: [] };
  for (const r of rows) {
    const mine = r.requesterId === userId;
    const other = mine ? r.addressee : r.requester;
    const person: FriendPerson = {
      id: r.id,
      userId: other.id,
      name: displayName(other),
      image: other.image,
      source: r.source,
      since: (r.acceptedAt ?? r.createdAt).toISOString(),
    };
    if (r.status === "accepted") out.friends.push(person);
    else if (mine) out.outgoing.push(person);
    else out.incoming.push(person);
  }
  out.friends = out.friends.slice(0, MAX_FRIENDS);
  return out;
}

/** The pair's row, whichever of the two asked. */
export function findFriendship(prisma: PrismaClient, a: string, b: string) {
  return prisma.friendship.findFirst({
    where: {
      OR: [
        { requesterId: a, addresseeId: b },
        { requesterId: b, addresseeId: a },
      ],
    },
  });
}

export async function countFriends(prisma: PrismaClient, userId: string): Promise<number> {
  return prisma.friendship.count({
    where: { status: "accepted", OR: [{ requesterId: userId }, { addresseeId: userId }] },
  });
}

/** The player's invite code, created on first use. */
export async function ensureFriendCode(prisma: PrismaClient, userId: string): Promise<string> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { friendCode: true } });
  if (user?.friendCode) return user.friendCode;
  const code = newFriendCode();
  // Two tabs may get here at once: only the first code is kept, both show it.
  const { count } = await prisma.user.updateMany({ where: { id: userId, friendCode: null }, data: { friendCode: code } });
  if (count > 0) return code;
  const kept = await prisma.user.findUnique({ where: { id: userId }, select: { friendCode: true } });
  return kept?.friendCode ?? code;
}

export interface FriendSuggestion {
  userId: string;
  name: string | null;
  image: string | null;
  source: Exclude<FriendSource, "invite">;
}

/** FACEIT friend ids of a linked player; empty without the API key or on any API error. */
async function faceitFriendIds(prisma: PrismaClient, faceitId: string): Promise<string[]> {
  if (!process.env.FACEIT_API_KEY) return [];
  try {
    const player = await cached(prisma, `player:${faceitId}`, CACHE_TTL.player, () => getPlayer(faceitId));
    return Array.isArray(player?.friends_ids) ? player.friends_ids.filter((x): x is string => typeof x === "string").slice(0, 500) : [];
  } catch {
    return [];
  }
}

/**
 * People the player may know who have an account here: their FACEIT friends
 * (linked FACEIT on both sides) and players of their own analysed matches
 * (linked Steam). Never anyone they are already connected with.
 */
export async function friendSuggestions(prisma: PrismaClient, userId: string): Promise<FriendSuggestion[]> {
  const me = await prisma.user.findUnique({ where: { id: userId }, select: { faceitId: true, steamId: true } });
  if (!me) return [];
  const connected = await prisma.friendship.findMany({
    where: { OR: [{ requesterId: userId }, { addresseeId: userId }] },
    select: { requesterId: true, addresseeId: true },
  });
  const skip = new Set<string>([userId, ...connected.flatMap((c) => [c.requesterId, c.addresseeId])]);
  const out: FriendSuggestion[] = [];

  const faceitIds = me.faceitId ? await faceitFriendIds(prisma, me.faceitId) : [];
  if (faceitIds.length > 0) {
    const users = await prisma.user.findMany({
      where: { faceitId: { in: faceitIds }, id: { notIn: [...skip] } },
      select: personSelect,
      take: MAX_SUGGESTIONS,
    });
    for (const u of users) {
      skip.add(u.id);
      out.push({ userId: u.id, name: displayName(u), image: u.image, source: "faceit" });
    }
  }

  if (out.length < MAX_SUGGESTIONS) {
    const matches = await prisma.match.findMany({
      where: { upload: { kind: "PLAYER", userId, deletedAt: null, pro: false } },
      orderBy: { date: "desc" },
      take: SUGGESTION_MATCHES,
      select: { players: { select: { steamId: true } } },
    });
    const steamIds = [...new Set(matches.flatMap((m) => m.players.map((p) => p.steamId)))].filter((s) => s !== me.steamId);
    if (steamIds.length > 0) {
      const users = await prisma.user.findMany({
        where: { steamId: { in: steamIds }, id: { notIn: [...skip] } },
        select: personSelect,
        take: MAX_SUGGESTIONS - out.length,
      });
      for (const u of users) out.push({ userId: u.id, name: displayName(u), image: u.image, source: "match" });
    }
  }
  return out;
}

/** May `userId` send a request to `targetId`? Only to someone the suggestions offer. */
export async function suggestionSource(prisma: PrismaClient, userId: string, targetId: string): Promise<FriendSuggestion["source"] | null> {
  const list = await friendSuggestions(prisma, userId);
  return list.find((s) => s.userId === targetId)?.source ?? null;
}

export interface RankingInput {
  userId: string;
  name: string;
  isMe: boolean;
  /** Steam or FACEIT is linked: without it nobody else sees this player's numbers. */
  linked: boolean;
  matches: MatchInput[];
}

// The columns the summaries read: the rows also hold big JSON lists. The types fail when a summary needs another one.
type Columns<F extends (row: never) => unknown> = Record<keyof Parameters<F>[0], true>;
const MECHANICS: Columns<typeof toMechanicsSummary> = {
  firstShots: true, firstShotsMoving: true, firstShotHits: true, hits: true, headHits: true, counterStrafes: true,
  counterStrafeAvgMs: true,
};
const AIM: Columns<typeof toAimSummary> = {
  duels: true, duelsUnseen: true, crosshairSamples: true, crosshairAvgDeg: true, crosshairMedianDeg: true,
  crosshairBad: true, reactionSamples: true, reactionMedianMs: true, ttdSamples: true, ttdMedianMs: true,
  sprays: true, sprayBullets: true, sprayHits: true, flicks: true, trackings: true, preaims: true, overflicks: true,
  peeks: true, peeksWon: true, dryPeeks: true, dryPeeksLost: true, noiseEpisodes: true, noiseCostly: true,
  jumps: true, jumpsNearEnemy: true, airShots: true, reloads: true, badReloads: true, reloadData: true,
};
const TACTICS: Columns<typeof toTacticsSummary> = {
  rounds: true, deaths: true, tradedDeaths: true, isolatedDeaths: true, tradeChances: true, tradesMade: true,
  openingDuels: true, openingWins: true, anchorRounds: true, sameSpotRounds: true, forceRounds: true, badForces: true,
};
const UTILITY: Columns<typeof toUtilitySummary> = {
  smokes: true, smokesVoid: true, smokesEarly: true, flashes: true, flashesBlinding: true, flashesFollowed: true,
  flashEnemySec: true, flashTeamSec: true, teamFlashes: true, hes: true, heDamage: true, molotovs: true,
  molotovDamage: true, nadeTeamDamage: true, nadesNoEffect: true, deaths: true, deathsWithUtility: true,
  unusedUtilityValue: true, inventoryData: true,
};

/** Which matches of each player are read: the latest `latest`, and every one since `since`. */
export interface MatchRange {
  latest: number;
  since: Date;
}

/**
 * Matches of many players with a linked Steam account at once: the same
 * numbers `loadProgress` reads, in one set of queries however many players.
 */
async function loadLinkedMatches(prisma: PrismaClient, players: Array<{ userId: string; steamId: string }>, { latest: limit, since }: MatchRange): Promise<Map<string, MatchInput[]>> {
  const out = new Map<string, MatchInput[]>(players.map((p) => [p.userId, []]));
  if (players.length === 0) return out;
  const latest = await prisma.$queryRaw<Array<{ matchId: string; userId: string; steamId: string }>>`
    SELECT "matchId", "userId", "steamId" FROM (
      SELECT m."id" AS "matchId", m."date", d."userId", p."steamId", row_number() OVER (PARTITION BY d."userId" ORDER BY m."date" DESC) AS n
      FROM "DemoUpload" d
      JOIN "User" u ON u."id" = d."userId"
      JOIN "Match" m ON m."id" = d."matchId"
      JOIN "MatchPlayer" p ON p."matchId" = m."id" AND p."steamId" = u."steamId"
      WHERE d."userId" IN (${Prisma.join(players.map((p) => p.userId))}) AND d."kind" = 'PLAYER' AND d."deletedAt" IS NULL
    ) x WHERE n <= ${limit} OR ("date" >= ${since.toISOString()}::timestamp AND n <= ${MAX_PROGRESS_MATCHES})`;
  if (latest.length === 0) return out;
  const ids = latest.map((l) => l.matchId);
  const steamId = { in: players.map((p) => p.steamId) };
  const where = { matchId: { in: ids }, steamId };
  const [matches, rounds, rows, mechanics, aim, tactics, utility, findings] = await Promise.all([
    prisma.match.findMany({ where: { id: { in: ids } }, select: { id: true, date: true, map: true, scoreCT: true, scoreT: true, findingsVersion: true } }),
    prisma.round.groupBy({ by: ["matchId"], where: { matchId: { in: ids } }, _count: { _all: true } }),
    prisma.matchPlayer.findMany({
      where,
      select: { matchId: true, steamId: true, name: true, team: true, kills: true, deaths: true, adr: true, hltvRating: true, hsPercent: true, firstKills: true, clutchWins: true },
    }),
    prisma.mechanicsStats.findMany({ where, select: { matchId: true, steamId: true, ...MECHANICS } }),
    prisma.aimStats.findMany({ where, select: { matchId: true, steamId: true, ...AIM } }),
    prisma.tacticsStats.findMany({ where, select: { matchId: true, steamId: true, ...TACTICS } }),
    prisma.utilityStats.findMany({ where, select: { matchId: true, steamId: true, ...UTILITY } }),
    prisma.finding.groupBy({ by: ["matchId", "steamId", "severity"], where, _count: { _all: true } }),
  ]);
  // One match may hold several friends: rows are found by match and player.
  const key = (r: { matchId: string; steamId: string }) => `${r.matchId}/${r.steamId}`;
  const index = <T extends { matchId: string; steamId: string }>(list: T[]) => new Map(list.map((r) => [key(r), r]));
  const matchOf = new Map(matches.map((m) => [m.id, m]));
  const roundsOf = new Map(rounds.map((r) => [r.matchId, r._count._all]));
  const [playerOf, mechOf, aimOf, tacticsOf, utilityOf] = [index(rows), index(mechanics), index(aim), index(tactics), index(utility)];
  const found = new Map(findings.map((f) => [`${key(f)}/${f.severity}`, f._count._all]));
  for (const l of latest) {
    const k = key(l);
    const m = matchOf.get(l.matchId);
    const player = playerOf.get(k);
    if (!m || !player) continue;
    const [mech, a, tac, util] = [mechOf.get(k), aimOf.get(k), tacticsOf.get(k), utilityOf.get(k)];
    const of = (severity: string) => found.get(`${k}/${severity}`) ?? 0;
    out.get(l.userId)?.push({
      matchId: m.id,
      date: m.date.toISOString(),
      map: m.map,
      scoreCT: m.scoreCT,
      scoreT: m.scoreT,
      rounds: roundsOf.get(m.id) ?? 0,
      player: {
        name: player.name,
        team: player.team === "T" ? "T" : "CT",
        kills: player.kills,
        deaths: player.deaths,
        adr: player.adr,
        hltvRating: player.hltvRating,
        hsPercent: player.hsPercent,
        firstKills: player.firstKills,
        clutchWins: player.clutchWins,
      },
      mech: mech ? toMechanicsSummary(mech) : null,
      aim: a ? toAimSummary(a) : null,
      tactics: tac ? toTacticsSummary(tac) : null,
      utility: util ? toUtilitySummary(util) : null,
      findings: m.findingsVersion ? { high: of("high"), medium: of("medium"), low: of("low") } : null,
    });
  }
  for (const list of out.values()) list.sort((x, y) => x.date.localeCompare(y.date));
  return out;
}

/**
 * Ranking and challenge inputs: each player's latest matches and all of this
 * week's, read the way the progress page reads them. Players with a linked Steam account come from one
 * set of queries; only a FACEIT nickname (or the viewer's own unlinked demos)
 * needs `loadProgress` to work out who the player is.
 */
export async function loadRankingInputs(
  prisma: PrismaClient,
  me: { id: string; name: string },
  friends: Array<{ userId: string; name: string }>,
  range: MatchRange
): Promise<RankingInput[]> {
  const people = [{ userId: me.id, name: me.name, isMe: true }, ...friends.map((f) => ({ userId: f.userId, name: f.name, isMe: false }))];
  const users = await prisma.user.findMany({
    where: { id: { in: people.map((p) => p.userId) } },
    select: { id: true, steamId: true, faceitNickname: true },
  });
  const byId = new Map(users.map((u) => [u.id, u]));
  const matches = await loadLinkedMatches(prisma, users.flatMap((u) => (u.steamId ? [{ userId: u.id, steamId: u.steamId }] : [])), range);
  const open = people.filter((p) => {
    const u = byId.get(p.userId);
    return p.isMe ? !matches.get(p.userId)?.length : !u?.steamId && !!u?.faceitNickname;
  });
  // A few at a time: each one is a handful of queries.
  for (let i = 0; i < open.length; i += 5) {
    await Promise.all(
      open.slice(i, i + 5).map(async (p) => {
        const u = byId.get(p.userId);
        const read = (limit: number) =>
          loadProgress(prisma, {
            userId: p.userId,
            sessionSteamId: u?.steamId ?? null,
            faceitNickname: u?.faceitNickname ?? null,
            confirmedOnly: !p.isMe,
            limit,
          });
        let data = await read(range.latest);
        // Oldest first: when even the oldest one is from this week, there may be more of them.
        const oldest = data.matches[0];
        if (oldest && data.matches.length === range.latest && oldest.date >= range.since.toISOString()) data = await read(MAX_PROGRESS_MATCHES);
        matches.set(p.userId, data.matches);
      })
    );
  }
  return people.map((p) => {
    const u = byId.get(p.userId);
    return { ...p, linked: !!(u?.steamId || u?.faceitNickname), matches: matches.get(p.userId) ?? [] };
  });
}
