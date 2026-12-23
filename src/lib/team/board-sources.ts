/**
 * What a new tactic can start from: a rival's setup on a map, or a round the
 * team played. The dialog only gets numbers to pick from; the board itself is
 * built on the server when it is created.
 */
import type { PrismaClient } from "@prisma/client";
import { createSideResolver } from "@/lib/utils/sideSplit";
import type { BoardSide } from "./board";
import { findTeamMatches, type MatchHead, type TeamContext } from "./load";
import { loadRivalList } from "./rival-list";
import { rivalSideInMatch } from "./roster";

export interface BoardSources {
  rivals: Array<{ id: string; name: string; maps: Array<{ map: string; demos: number }> }>;
  matches: Array<{ id: string; map: string; date: string; rival: string | null; score: [number, number]; rounds: Array<{ n: number; side: BoardSide; won: boolean }> }>;
}

const MATCHES = 8;

const opponent = (m: Pick<MatchHead, "players">, rivals: Array<{ id: string; name: string; steamIds: string[] }>, ours: BoardSide) =>
  rivals.find((r) => {
    const side = rivalSideInMatch(m.players, r.steamIds);
    return side != null && side !== ours;
  }) ?? null;

export async function loadBoardSources(prisma: PrismaClient, ctx: TeamContext): Promise<BoardSources> {
  const [list, heads, rivals] = await Promise.all([
    loadRivalList(prisma, ctx),
    findTeamMatches(prisma, ctx, MATCHES),
    prisma.teamRival.findMany({ where: { teamId: ctx.team.id }, select: { id: true, name: true, steamIds: true } }),
  ]);
  const rounds = await prisma.round.findMany({
    where: { matchId: { in: heads.map((m) => m.id) } },
    orderBy: { number: "asc" },
    select: { matchId: true, number: true, winner: true, ctScore: true, tScore: true },
  });
  return {
    rivals: list.rows.filter((r) => r.maps.length > 0).map(({ id, name, maps }) => ({ id, name, maps })),
    matches: heads.map((m) => {
      const own = rounds.filter((r) => r.matchId === m.id);
      const sideIn = createSideResolver(own);
      return {
        id: m.id,
        map: m.map,
        date: m.date.toISOString(),
        rival: opponent(m, rivals, m.teamSide)?.name ?? null,
        score: m.teamSide === "CT" ? [m.scoreCT, m.scoreT] : [m.scoreT, m.scoreCT],
        rounds: own.map((r) => {
          const side = sideIn(m.teamSide, r.number);
          return { n: r.number, side, won: r.winner === side };
        }),
      };
    }),
  };
}

/** The team's match a tactic is made from and the rival they played there; null when it is not theirs. */
export async function findBoardMatch(prisma: PrismaClient, ctx: TeamContext, matchId: string) {
  const match = (await findTeamMatches(prisma, ctx)).find((m) => m.id === matchId);
  if (!match) return null;
  const rivals = await prisma.teamRival.findMany({ where: { teamId: ctx.team.id }, select: { id: true, name: true, steamIds: true } });
  return { ...match, rival: opponent(match, rivals, match.teamSide) };
}

/** Nicks of the five who played the team's newest match, for the tokens of a new board. */
export async function lineupNames(prisma: PrismaClient, ctx: TeamContext): Promise<string[]> {
  const [last] = await findTeamMatches(prisma, ctx, 1);
  if (!last) return [];
  const players = await prisma.matchPlayer.findMany({ where: { matchId: last.id, team: last.teamSide }, select: { name: true }, orderBy: { name: "asc" }, take: 5 });
  return players.map((p) => p.name);
}
