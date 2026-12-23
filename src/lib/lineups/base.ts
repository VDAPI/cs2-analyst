/**
 * The lineup base of a map, as one viewer may see it: lineups everybody may
 * know (`commonDemos`) and, on top, whatever repeats in the viewer's own and
 * their team's matches. Read by /lineups, the practice .cfg, the daily routine
 * and the lineup hints of findings. Reads only; groups are written in persist.ts.
 */
import type { PrismaClient } from "@prisma/client";
import { canTrain, LINEUP_MIN_MATCHES, LINEUP_MIN_SAMPLES, type Lineup } from "@/lib/analysis/lineups";
import type { Point3 } from "@/lib/analysis/utility";
import { rosterSteamIds, teamSideInMatch } from "@/lib/team/roster";
import { lineupOf } from "./persist";
import { commonDemos, partiesOf, throwingSide, wayOf, type PartyTeam } from "./shared";
import type { Way } from "./view";

/** One demo a group was thrown in, all its uploads together. */
interface DemoRow {
  id: string;
  pro: boolean;
  matchIds: string[];
  userIds: string[];
  /** The throwers. */
  steamIds: string[];
  samples: number;
  ct: boolean;
  t: boolean;
}

/** `ids`: only these groups, however few throws they have. Without it: the groups thrown often enough. */
async function loadDemos(prisma: PrismaClient, map: string, ids: string[] | null): Promise<Map<string, DemoRow[]>> {
  const rows = await prisma.$queryRaw<DemoRow[]>`
    WITH o AS (
      SELECT o."groupId", o."steamId", o."throwTick", o."side", m."id" AS "matchId", u."userId", u."pro",
             m."totalTicks" || ':' || m."scoreCT" || ':' || m."scoreT" AS demo
      FROM "LineupGroupThrow" o
      JOIN "Match" m ON m."id" = o."matchId"
      JOIN "DemoUpload" u ON u."matchId" = m."id" AND u."deletedAt" IS NULL AND u."status" = 'COMPLETED'
      WHERE m."map" = ${map} AND (${ids === null} OR o."groupId" = ANY(${ids ?? []}::text[]))
    ), often AS (
      SELECT "groupId" FROM o GROUP BY "groupId"
      HAVING ${ids !== null} OR (COUNT(DISTINCT ("steamId", "throwTick", demo)) >= ${LINEUP_MIN_SAMPLES} AND COUNT(DISTINCT demo) >= ${LINEUP_MIN_MATCHES})
    )
    SELECT o."groupId" AS id, bool_or(o."pro") AS pro,
           array_agg(DISTINCT o."matchId") AS "matchIds", array_agg(DISTINCT o."userId") AS "userIds", array_agg(DISTINCT o."steamId") AS "steamIds",
           COUNT(DISTINCT (o."steamId", o."throwTick"))::int AS samples,
           bool_or(o."side" = 'CT') AS ct, bool_or(o."side" = 'T') AS t
    FROM o JOIN often USING ("groupId")
    GROUP BY o."groupId", o.demo`;
  const out = new Map<string, DemoRow[]>();
  for (const r of rows) out.set(r.id, [...(out.get(r.id) ?? []), r]);
  return out;
}

/** The matches that make a group common knowledge, per group; private groups are absent. */
async function commonMatches(prisma: PrismaClient, demos: ReadonlyMap<string, DemoRow[]>): Promise<Map<string, string[]>> {
  const open = [...demos.values()].filter((d) => !d.some((x) => x.pro)).flat();
  const userIds = [...new Set(open.flatMap((d) => d.userIds))];
  const players = new Map<string, Array<{ steamId: string; team: string }>>();
  for (const p of await prisma.matchPlayer.findMany({ where: { matchId: { in: [...new Set(open.flatMap((d) => d.matchIds))] } }, select: { matchId: true, steamId: true, team: true } }))
    players.set(p.matchId, [...(players.get(p.matchId) ?? []), p]);
  const sideOf = new Map(open.map((d) => [d, throwingSide(d.steamIds, d.matchIds.flatMap((m) => players.get(m) ?? []))]));
  const steamIds = [...new Set([...sideOf.values()].flat())];
  const accounts = await prisma.user.findMany({ where: { OR: [{ id: { in: userIds } }, { steamId: { in: steamIds } }] }, select: { id: true, steamId: true } });
  const people = { userIds: [...new Set([...userIds, ...accounts.map((a) => a.id)])], steamIds: [...new Set([...steamIds, ...accounts.flatMap((a) => a.steamId ?? [])])] };
  const teams = await prisma.team.findMany({
    where: { OR: [{ members: { some: { OR: [{ userId: { in: people.userIds } }, { steamId: { in: people.steamIds } }] } } }, { extraSteamIds: { hasSome: people.steamIds } }] },
    select: { id: true, extraSteamIds: true, members: { select: { userId: true, steamId: true } } },
  });
  const partyTeams: PartyTeam[] = teams.map((t) => ({ id: t.id, userIds: t.members.map((m) => m.userId), steamIds: [...t.extraSteamIds, ...t.members.flatMap((m) => m.steamId ?? [])] }));
  const out = new Map<string, string[]>();
  for (const [id, d] of demos) {
    const common = commonDemos(d.map((x) => ({ pro: x.pro, matchIds: x.matchIds, parties: partiesOf({ userIds: x.userIds, steamIds: sideOf.get(x) ?? [] }, accounts, partyTeams) })));
    if (common.length > 0) out.set(id, common.flatMap((x) => x.matchIds));
  }
  return out;
}

/** Of the matches, the ones the viewer uploaded or their team played. */
async function viewerMatches(prisma: PrismaClient, userId: string, matchIds: string[]): Promise<Set<string>> {
  if (matchIds.length === 0) return new Set();
  const teams = await prisma.team.findMany({
    where: { members: { some: { userId } } },
    select: { extraSteamIds: true, members: { select: { userId: true, steamId: true, user: { select: { steamId: true } } } } },
  });
  const rows = await prisma.match.findMany({
    where: { id: { in: matchIds }, upload: { userId: { in: [userId, ...teams.flatMap((t) => t.members.map((m) => m.userId))] }, pro: false, deletedAt: null } },
    select: { id: true, upload: { select: { userId: true } }, players: { select: { steamId: true, team: true } } },
  });
  const seen = rows.filter((m) => {
    const by = m.upload!.userId;
    return by === userId || teams.some((t) => t.members.some((x) => x.userId === by) && teamSideInMatch(m.players, rosterSteamIds(t.members.map((x) => ({ steamId: x.steamId, accountSteamId: x.user.steamId })), t.extraSteamIds)) !== null);
  });
  return new Set(seen.map((m) => m.id));
}

/** Each group from its own list of matches: where to stand and look comes from their throws and no others. */
async function waysIn(prisma: PrismaClient, matchesOf: ReadonlyMap<string, readonly string[]>, placeOf: (p: Point3) => string | null): Promise<Map<string, Way>> {
  if (matchesOf.size === 0) return new Map();
  const groups = await prisma.lineupGroup.findMany({
    where: { id: { in: [...matchesOf.keys()] } },
    select: {
      id: true,
      type: true,
      technique: true,
      throws: {
        where: { matchId: { in: [...new Set([...matchesOf.values()].flat())] } },
        orderBy: [{ matchId: "asc" }, { throwTick: "asc" }],
        select: { matchId: true, x: true, y: true, z: true, pitch: true, yaw: true, speed: true, landX: true, landY: true, landZ: true },
      },
    },
  });
  return new Map(
    groups.flatMap((g) => {
      const from = new Set(matchesOf.get(g.id));
      const throws = g.throws.filter((t) => from.has(t.matchId)).map((t) => ({ ...t, land: { x: t.landX, y: t.landY, z: t.landZ } }));
      return throws.length > 0 ? [[g.id, wayOf(g, throws, placeOf)] as const] : [];
    })
  );
}

const isOften = (demos: readonly DemoRow[]) => demos.length >= LINEUP_MIN_MATCHES && demos.reduce((s, d) => s + d.samples, 0) >= LINEUP_MIN_SAMPLES;

/**
 * Groups thrown at least LINEUP_MIN_SAMPLES times in LINEUP_MIN_MATCHES
 * matches: over every account when the lineup is common knowledge, else over
 * the viewer's own and team matches (`own`). Without a viewer only the common
 * ones: right wherever the result is read by others (findings on a shared
 * report). Never a name or a match.
 */
export async function loadLineupBase(prisma: PrismaClient, map: string, placeOf: (p: Point3) => string | null, viewerId?: string): Promise<Lineup[]> {
  const demos = await loadDemos(prisma, map, null);
  const common = await commonMatches(prisma, demos);
  const closed = [...demos].filter(([id]) => !common.has(id));
  const mine = viewerId ? await viewerMatches(prisma, viewerId, [...new Set(closed.flatMap(([, d]) => d.flatMap((x) => x.matchIds)))]) : new Set<string>();
  const shown = new Map<string, DemoRow[]>();
  const from = new Map<string, string[]>();
  for (const [id, d] of demos) {
    const list = common.has(id) ? d : d.filter((x) => x.matchIds.some((m) => mine.has(m)));
    if (!isOften(list)) continue;
    shown.set(id, list);
    from.set(id, common.get(id) ?? list.flatMap((x) => x.matchIds.filter((m) => mine.has(m))));
  }
  return [...(await waysIn(prisma, from, placeOf)).values()]
    .map((way): Lineup => {
      const list = shown.get(way.key)!;
      const [ct, t] = [list.some((d) => d.ct), list.some((d) => d.t)];
      const sum = (rows: readonly DemoRow[]) => rows.reduce((s, d) => s + d.samples, 0);
      return {
        ...way,
        side: ct && t ? "both" : ct ? "CT" : "T",
        samples: sum(list),
        matches: list.length,
        players: new Set(list.flatMap((d) => d.steamIds)).size,
        pros: sum(list.filter((d) => d.pro)),
        own: !common.has(way.key),
      };
    })
    .sort((a, b) => Number(canTrain(b)) - Number(canTrain(a)) || b.samples - a.samples || a.key.localeCompare(b.key));
}

/**
 * The given lineups as the viewer may see them; the rest are absent. One rule
 * for every screen and file, so a lineup has one setpos: a common one from the
 * demos that make it common, a private one from the matches the viewer can
 * open. A lineup of their team's set nobody of them threw comes from the
 * matches of the team's members: one of them put it there.
 */
export async function loadWays(prisma: PrismaClient, userId: string, map: string, ids: string[], placeOf: (p: Point3) => string | null): Promise<Map<string, Way>> {
  if (ids.length === 0) return new Map();
  const [demos, sets] = await Promise.all([
    loadDemos(prisma, map, ids),
    prisma.teamLineup.findMany({
      where: { groupId: { in: ids }, group: { map }, team: { members: { some: { userId } } } },
      select: { group: { include: { _count: { select: { throws: true } } } }, team: { select: { members: { select: { userId: true } } } } },
    }),
  ]);
  const from = await commonMatches(prisma, demos);
  const add = (id: string, open: ReadonlySet<string>) => {
    const list = from.has(id) ? [] : (demos.get(id) ?? []).flatMap((d) => d.matchIds.filter((m) => open.has(m)));
    if (list.length > 0) from.set(id, list);
  };
  const mine = await viewerMatches(prisma, userId, [...new Set([...demos.values()].flat().flatMap((d) => d.matchIds))]);
  for (const id of demos.keys()) add(id, mine);
  const kept = sets.filter((s) => !from.has(s.group.id));
  for (const s of kept) {
    const matchIds = (demos.get(s.group.id) ?? []).flatMap((d) => d.matchIds);
    const members = await prisma.match.findMany({ where: { id: { in: matchIds }, upload: { userId: { in: s.team.members.map((m) => m.userId) } } }, select: { id: true } });
    add(s.group.id, new Set(members.map((m) => m.id)));
  }
  const ways = await waysIn(prisma, from, placeOf);
  // The team's match was deleted and nobody else threw it: the set keeps the spot as it was.
  for (const s of kept) if (s.group._count.throws === 0) ways.set(s.group.id, lineupOf(s.group, placeOf));
  return ways;
}
