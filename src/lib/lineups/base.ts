/**
 * The lineup base of a map, as one viewer may see it: lineups everybody may
 * know (`isCommonLineup`) and, on top, whatever repeats in the viewer's own and
 * their team's matches. Read by /lineups, the practice .cfg, the daily routine
 * and the lineup hints of findings. Reads only; groups are written in persist.ts.
 */
import type { PrismaClient } from "@prisma/client";
import { canTrain, LINEUP_MIN_MATCHES, LINEUP_MIN_SAMPLES, type Lineup } from "@/lib/analysis/lineups";
import type { Point3 } from "@/lib/analysis/utility";
import { rosterSteamIds, teamSideInMatch } from "@/lib/team/roster";
import { lineupOf } from "./persist";
import { isCommonLineup, partiesOf, type PartyTeam } from "./shared";

/** One demo a group was thrown in, all its uploads together. */
interface DemoRow {
  id: string;
  pro: boolean;
  matchIds: string[];
  userIds: string[];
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

/** Which of the groups anybody may see. */
async function commonGroups(prisma: PrismaClient, demos: ReadonlyMap<string, DemoRow[]>): Promise<Set<string>> {
  const open = [...demos].filter(([, d]) => !d.some((x) => x.pro)).flatMap(([, d]) => d);
  const userIds = [...new Set(open.flatMap((d) => d.userIds))];
  const steamIds = [...new Set(open.flatMap((d) => d.steamIds))];
  const accounts = await prisma.user.findMany({ where: { OR: [{ id: { in: userIds } }, { steamId: { in: steamIds } }] }, select: { id: true, steamId: true } });
  const people = { userIds: [...new Set([...userIds, ...accounts.map((a) => a.id)])], steamIds: [...new Set([...steamIds, ...accounts.flatMap((a) => a.steamId ?? [])])] };
  const teams = await prisma.team.findMany({
    where: { OR: [{ members: { some: { OR: [{ userId: { in: people.userIds } }, { steamId: { in: people.steamIds } }] } } }, { extraSteamIds: { hasSome: people.steamIds } }] },
    select: { id: true, extraSteamIds: true, members: { select: { userId: true, steamId: true } } },
  });
  const partyTeams: PartyTeam[] = teams.map((t) => ({ id: t.id, userIds: t.members.map((m) => m.userId), steamIds: [...t.extraSteamIds, ...t.members.flatMap((m) => m.steamId ?? [])] }));
  return new Set([...demos].filter(([, d]) => isCommonLineup(d.map((x) => ({ pro: x.pro, parties: x.pro ? new Set<string>() : partiesOf(x, accounts, partyTeams) })))).map(([id]) => id));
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
  const common = await commonGroups(prisma, demos);
  const closed = [...demos].filter(([id]) => !common.has(id));
  const mine = viewerId ? await viewerMatches(prisma, viewerId, [...new Set(closed.flatMap(([, d]) => d.flatMap((x) => x.matchIds)))]) : new Set<string>();
  const shown = new Map<string, DemoRow[]>();
  for (const [id, d] of demos) {
    const list = common.has(id) ? d : d.filter((x) => x.matchIds.some((m) => mine.has(m)));
    if (isOften(list)) shown.set(id, list);
  }
  const groups = await prisma.lineupGroup.findMany({ where: { id: { in: [...shown.keys()] } } });
  return groups
    .map((g): Lineup => {
      const list = shown.get(g.id)!;
      const [ct, t] = [list.some((d) => d.ct), list.some((d) => d.t)];
      const sum = (rows: readonly DemoRow[]) => rows.reduce((s, d) => s + d.samples, 0);
      return {
        ...lineupOf(g, placeOf),
        side: ct && t ? "both" : ct ? "CT" : "T",
        samples: sum(list),
        matches: list.length,
        players: new Set(list.flatMap((d) => d.steamIds)).size,
        pros: sum(list.filter((d) => d.pro)),
        own: !common.has(g.id),
      };
    })
    .sort((a, b) => Number(canTrain(b)) - Number(canTrain(a)) || b.samples - a.samples || a.key.localeCompare(b.key));
}

/** Of the given lineups, the ones the viewer may see at all: common, thrown in a match they can open, or in their team's set. */
export async function readableLineups(prisma: PrismaClient, userId: string, map: string, ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const [demos, sets] = await Promise.all([
    loadDemos(prisma, map, ids),
    prisma.teamLineup.findMany({ where: { groupId: { in: ids }, team: { members: { some: { userId } } } }, select: { groupId: true } }),
  ]);
  const [common, mine] = await Promise.all([commonGroups(prisma, demos), viewerMatches(prisma, userId, [...new Set([...demos.values()].flatMap((d) => d.flatMap((x) => x.matchIds)))])]);
  const out = new Set(sets.map((s) => s.groupId));
  for (const [id, d] of demos) if (common.has(id) || d.some((x) => x.matchIds.some((m) => mine.has(m)))) out.add(id);
  return out;
}
