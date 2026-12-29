/**
 * What a new tactic can start from: a rival's setup on a map, or a round the
 * team or a rival played. The dialog only gets numbers to pick from; the board itself is
 * built on the server when it is created.
 */
import type { PrismaClient } from "@prisma/client";
import type { TFunction } from "@/lib/i18n/translate";
import type { BuyType } from "@/lib/studio/rounds";
import type { RoundBreakdown } from "./antistrat";
import type { BoardSide, BoardStep, XY } from "./board";
import { reportLanes } from "./breakdown-text";
import { findRivalMatches, findTeamMatches, type MatchHead, type TeamContext } from "./load";
import { getMatchTeamReport } from "./map-report";
import { BUY_LETTER, roundName } from "./match-view";
import { loadRivalList } from "./rival-list";
import { rivalSideInMatch } from "./roster";

export interface SourceMatch {
  id: string;
  map: string;
  date: string;
  /** Who they played, when we know them. */
  rival: string | null;
  score: [number, number];
}

/** Rounds of one match that were the same play, or the same setup on CT. */
export interface PlayGroup {
  key: string;
  side: BoardSide;
  name: string;
  rounds: Array<{ n: number; won: boolean; buy: BuyType }>;
}

/** A round as the tactic it would make, for the small map next to the list. */
export interface RoundLook {
  name: string;
  map: string;
  side: BoardSide;
  steps: BoardStep[];
  /** "A" and "B" in radar pixels. */
  sites: Array<{ text: string; at: XY }>;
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

/** `side` = where the five whose rounds these are finished. */
const sourceMatch = (m: MatchHead, side: BoardSide, rival: string | null): SourceMatch => ({
  id: m.id,
  map: m.map,
  date: m.date.toISOString(),
  rival,
  score: side === "CT" ? [m.scoreCT, m.scoreT] : [m.scoreT, m.scoreCT],
});

export async function loadBoardSources(prisma: PrismaClient, ctx: TeamContext): Promise<BoardSources> {
  const [list, heads, rivals] = await Promise.all([
    loadRivalList(prisma, ctx),
    findTeamMatches(prisma, ctx, MATCHES),
    prisma.teamRival.findMany({ where: { teamId: ctx.team.id }, select: { id: true, name: true, steamIds: true } }),
  ]);
  return {
    rivals: list.rows.filter((r) => r.maps.length > 0).map(({ id, name, maps }) => ({ id, name, maps })),
    matches: heads.map((m) => sourceMatch(m, m.teamSide, opponent(m, rivals, m.teamSide)?.name ?? null)),
  };
}

/** A rival's demos, to take one of their rounds; null when it is not a rival of this team. */
export async function loadRivalSources(prisma: PrismaClient, ctx: TeamContext, rivalId: string): Promise<SourceMatch[] | null> {
  const rival = await prisma.teamRival.findFirst({ where: { id: rivalId, teamId: ctx.team.id }, select: { steamIds: true } });
  if (!rival) return null;
  const heads = await findRivalMatches(prisma, ctx.memberUserIds, rival.steamIds, MATCHES);
  return heads.map((m) => sourceMatch(m, m.rivalSide, null));
}

/** The rounds of one of those matches by what was played, most played first; null when the match is not theirs. */
export async function loadRoundPlays(prisma: PrismaClient, t: TFunction, ctx: TeamContext, matchId: string, rivalId: string | null): Promise<PlayGroup[] | null> {
  const rival = rivalId ? await prisma.teamRival.findFirst({ where: { id: rivalId, teamId: ctx.team.id }, select: { steamIds: true } }) : null;
  if (rivalId && !rival) return null;
  const finished = rival ? (await findRivalMatch(prisma, ctx, rival, matchId))?.rivalSide : (await findTeamMatches(prisma, ctx)).find((m) => m.id === matchId)?.teamSide;
  if (!finished) return null;
  const report = await getMatchTeamReport(prisma, matchId, finished, ctx.team.id);
  return report ? playGroups(t, reportLanes(report), report.rounds) : [];
}

export function playGroups(t: TFunction, map: string, rounds: RoundBreakdown[]): PlayGroup[] {
  const groups = new Map<string, { side: BoardSide; name: string; rounds: RoundBreakdown[] }>();
  for (const r of rounds) {
    // By the name the list shows, so one play never makes two rows that read the same.
    const name = roundName(t, map, r);
    const key = `${r.side}|${name}`;
    const group = groups.get(key) ?? { side: r.side, name, rounds: [] };
    group.rounds.push(r);
    groups.set(key, group);
  }
  // Rounds that never got to a bombsite are the last thing to make a tactic of; what won comes before what did not.
  const rank = (g: { side: BoardSide; rounds: RoundBreakdown[] }) => (g.side === "T" && g.rounds.every((r) => !r.site) ? 2 : 0) + (g.rounds.some((r) => r.won) ? 0 : 1);
  return [...groups]
    .sort(([, a], [, b]) => rank(a) - rank(b) || b.rounds.length - a.rounds.length || a.rounds[0].round - b.rounds[0].round)
    .map(([key, g]) => ({ key, side: g.side, name: g.name, rounds: g.rounds.map((r) => ({ n: r.round, won: r.won, buy: BUY_LETTER[r.buy] })) }));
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

/** The five of ours in a match, by nick. */
export const fiveOf = (prisma: PrismaClient, match: Pick<MatchHead, "id"> & { teamSide: BoardSide }): Promise<Array<{ steamId: string; name: string }>> =>
  prisma.matchPlayer.findMany({ where: { matchId: match.id, team: match.teamSide }, select: { steamId: true, name: true }, orderBy: { name: "asc" }, take: 5 });

/** Nicks of the five who played the team's newest match, for the tokens of a new board. */
export async function lineupNames(prisma: PrismaClient, ctx: TeamContext): Promise<string[]> {
  const [last] = await findTeamMatches(prisma, ctx, 1);
  return last ? (await fiveOf(prisma, last)).map((p) => p.name) : [];
}
