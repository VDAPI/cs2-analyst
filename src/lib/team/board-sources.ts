/**
 * What a new tactic can start from: a rival's setup on a map, or a round the
 * team or a rival played. The dialog only gets numbers to pick from; the board itself is
 * built on the server when it is created.
 */
import type { PrismaClient } from "@prisma/client";
import { createSideResolver } from "@/lib/utils/sideSplit";
import type { BoardSide } from "./board";
import { findRivalMatches, findTeamMatches, type MatchHead, type TeamContext } from "./load";
import { loadRivalList } from "./rival-list";
import { rivalSideInMatch } from "./roster";

export interface SourceMatch {
  id: string;
  map: string;
  date: string;
  /** Who they played, when we know them. */
  rival: string | null;
  score: [number, number];
  rounds: Array<{ n: number; side: BoardSide; won: boolean; /** Where the bomb went down. */ site: string | null }>;
}

export interface BoardSources {
  rivals: Array<{ id: string; name: string; maps: Array<{ map: string; demos: number }> }>;
  /** The team's own matches. */
  matches: SourceMatch[];
}

const MATCHES = 8;

const opponent = (m: Pick<MatchHead, "players">, rivals: Array<{ id: string; name: string; steamIds: string[] }>, ours: BoardSide) =>
  rivals.find((r) => {
    const side = rivalSideInMatch(m.players, r.steamIds);
    return side != null && side !== ours;
  }) ?? null;

/** Matches to pick a round from; `side` = where the five whose rounds these are finished. */
async function withRounds(prisma: PrismaClient, heads: Array<{ head: MatchHead; side: BoardSide; rival: string | null }>): Promise<SourceMatch[]> {
  const rounds = await prisma.round.findMany({
    where: { matchId: { in: heads.map((m) => m.head.id) } },
    orderBy: { number: "asc" },
    select: { matchId: true, number: true, winner: true, ctScore: true, tScore: true, bombs: { where: { type: "PLANTED" }, select: { site: true }, take: 1 } },
  });
  return heads.map(({ head: m, side: finished, rival }) => {
    const own = rounds.filter((r) => r.matchId === m.id);
    const sideIn = createSideResolver(own);
    return {
      id: m.id,
      map: m.map,
      date: m.date.toISOString(),
      rival,
      score: finished === "CT" ? [m.scoreCT, m.scoreT] : [m.scoreT, m.scoreCT],
      rounds: own.map((r) => {
        const side = sideIn(finished, r.number);
        return { n: r.number, side, won: r.winner === side, site: r.bombs[0]?.site ?? null };
      }),
    };
  });
}

export async function loadBoardSources(prisma: PrismaClient, ctx: TeamContext): Promise<BoardSources> {
  const [list, heads, rivals] = await Promise.all([
    loadRivalList(prisma, ctx),
    findTeamMatches(prisma, ctx, MATCHES),
    prisma.teamRival.findMany({ where: { teamId: ctx.team.id }, select: { id: true, name: true, steamIds: true } }),
  ]);
  return {
    rivals: list.rows.filter((r) => r.maps.length > 0).map(({ id, name, maps }) => ({ id, name, maps })),
    matches: await withRounds(prisma, heads.map((m) => ({ head: m, side: m.teamSide, rival: opponent(m, rivals, m.teamSide)?.name ?? null }))),
  };
}

/** A rival's demos, to take one of their rounds; null when it is not a rival of this team. */
export async function loadRivalSources(prisma: PrismaClient, ctx: TeamContext, rivalId: string): Promise<SourceMatch[] | null> {
  const rival = await prisma.teamRival.findFirst({ where: { id: rivalId, teamId: ctx.team.id }, select: { steamIds: true } });
  if (!rival) return null;
  const heads = await findRivalMatches(prisma, ctx.memberUserIds, rival.steamIds, MATCHES);
  return withRounds(prisma, heads.map((m) => ({ head: m, side: m.rivalSide, rival: null })));
}

/** A match of a rival's five, from any member's library; null when they did not play in it. */
export async function findRivalMatch(prisma: PrismaClient, ctx: TeamContext, rival: { steamIds: string[] }, matchId: string) {
  return (await findRivalMatches(prisma, ctx.memberUserIds, rival.steamIds)).find((m) => m.id === matchId) ?? null;
}

/** The team's match a tactic is made from and the rival they played there; null when it is not theirs. */
export async function findBoardMatch(prisma: PrismaClient, ctx: TeamContext, matchId: string) {
  const match = (await findTeamMatches(prisma, ctx)).find((m) => m.id === matchId);
  if (!match) return null;
  const rivals = await prisma.teamRival.findMany({ where: { teamId: ctx.team.id }, select: { id: true, name: true, steamIds: true } });
  return { ...match, rival: opponent(match, rivals, match.teamSide) };
}

/** The five who played the team's newest match, by nick. */
export async function lineup(prisma: PrismaClient, ctx: TeamContext): Promise<Array<{ steamId: string; name: string }>> {
  const [last] = await findTeamMatches(prisma, ctx, 1);
  if (!last) return [];
  return prisma.matchPlayer.findMany({ where: { matchId: last.id, team: last.teamSide }, select: { steamId: true, name: true }, orderBy: { name: "asc" }, take: 5 });
}

/** Their nicks, for the tokens of a new board. */
export const lineupNames = async (prisma: PrismaClient, ctx: TeamContext): Promise<string[]> => (await lineup(prisma, ctx)).map((p) => p.name);
