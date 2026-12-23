/** Data of the "Add matches" screen: the player's FACEIT and Premier matches with their analysis state. */
import { cache } from "react";
import { prisma } from "@/lib/db/prisma";
import { faceitOwnScore, ownScore } from "@/lib/match-score";
import { rivalSideInMatch, rosterSteamIds, teamSideInMatch } from "@/lib/team/roster";
import { importState, isOpen, lineupCount, type ImportState, type TeammateAnalysis } from "./status";

/** Newest matches listed. */
const LIST_LIMIT = 100;

export interface FaceitImportRow {
  id: string;
  map: string;
  /** Own rounds first. */
  score: string;
  date: string;
  result: "WIN" | "LOSS" | null;
  url: string;
  lineup: number | null;
  state: ImportState;
}

export interface PremierImportRow {
  id: string;
  shareCode: string;
  hasReplayUrl: boolean;
  addedAt: string;
  state: ImportState;
  /** Known once the match is analysed. */
  match: { map: string; score: string; won: boolean | null; date: string; lineup: number | null } | null;
}

type Teams = Array<{ roster: string[]; mates: string[]; rivals: string[][] }>;

/** Once per request: both lists need it. */
const userTeams = cache(async (userId: string): Promise<Teams> => {
  const teams = await prisma.team.findMany({
    where: { members: { some: { userId } } },
    select: {
      extraSteamIds: true,
      members: { select: { userId: true, steamId: true, user: { select: { steamId: true } } } },
      rivals: { select: { steamIds: true } },
    },
  });
  return teams.map((t) => ({
    roster: rosterSteamIds(t.members.map((m) => ({ steamId: m.steamId, accountSteamId: m.user.steamId })), t.extraSteamIds),
    mates: t.members.map((m) => m.userId).filter((id) => id !== userId),
    rivals: t.rivals.map((r) => r.steamIds),
  }));
});

/**
 * Teammates' finished analyses of these FACEIT matches that the player may
 * open: the rule of `teamCanSeeMatch`, for the whole list in one query.
 */
async function teammateAnalyses(teams: Teams, faceitMatchIds: string[]) {
  const mates = [...new Set(teams.flatMap((t) => t.mates))];
  const found = new Map<string, TeammateAnalysis>();
  if (mates.length === 0 || faceitMatchIds.length === 0) return found;
  const uploads = await prisma.demoUpload.findMany({
    where: {
      userId: { in: mates },
      faceitMatchId: { in: faceitMatchIds },
      status: "COMPLETED",
      deletedAt: null,
      pro: false,
      matchId: { not: null },
    },
    select: {
      userId: true,
      faceitMatchId: true,
      user: { select: { name: true, faceitNickname: true } },
      match: { select: { id: true, players: { select: { steamId: true, team: true } } } },
    },
  });
  for (const { userId, faceitMatchId, user, match } of uploads) {
    if (!faceitMatchId || !match) continue;
    const visible = teams.some(
      (t) =>
        t.mates.includes(userId) &&
        (teamSideInMatch(match.players, t.roster) != null ||
          t.rivals.some((ids) => rivalSideInMatch(match.players, ids) != null))
    );
    if (visible) found.set(faceitMatchId, { matchId: match.id, by: user.faceitNickname ?? user.name ?? "" });
  }
  return found;
}

const UPLOAD = { select: { status: true, deletedAt: true, matchId: true, error: true } } as const;

export async function loadFaceitRows(userId: string, selected?: string): Promise<FaceitImportRow[]> {
  const [newest, teams] = await Promise.all([
    prisma.faceitMatch.findMany({
      where: { userId },
      orderBy: { date: "desc" },
      take: LIST_LIMIT,
      include: { upload: UPLOAD },
    }),
    userTeams(userId),
  ]);
  // A match opened from FACEIT can be older than the list.
  const older =
    selected && !newest.some((m) => m.id === selected)
      ? await prisma.faceitMatch.findFirst({ where: { id: selected, userId }, include: { upload: UPLOAD } })
      : null;
  const matches = older ? [...newest, older] : newest;
  const rosters = teams.map((t) => t.roster);
  const shared = await teammateAnalyses(
    teams,
    matches.filter((m) => isOpen(importState(m.upload))).map((m) => m.faceitMatchId)
  );
  return matches.map((m) => ({
    id: m.id,
    map: m.map,
    score: faceitOwnScore(m.score, m.result).replace("-", ":"),
    date: m.date.toISOString(),
    result: m.result === "WIN" || m.result === "LOSS" ? m.result : null,
    url: m.faceitUrl,
    lineup: lineupCount(m.teamSteamIds, rosters),
    state: importState(m.upload, shared.get(m.faceitMatchId)),
  }));
}

export async function loadPremierRows(userId: string, steamId: string | null): Promise<PremierImportRow[]> {
  const [matches, teams] = await Promise.all([
    prisma.steamMatch.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: LIST_LIMIT,
      include: {
        upload: {
          select: {
            ...UPLOAD.select,
            match: {
              select: {
                map: true,
                date: true,
                scoreCT: true,
                scoreT: true,
                players: { select: { steamId: true, team: true } },
              },
            },
          },
        },
      },
    }),
    userTeams(userId),
  ]);
  const rosters = teams.map((t) => t.roster);
  return matches.map((sm) => {
    const state = importState(sm.upload);
    const m = state.kind === "done" ? sm.upload?.match : null;
    const me = m?.players.find((p) => p.steamId === steamId);
    const [own, enemy] = m ? ownScore(me?.team ?? "CT", m.scoreCT, m.scoreT) : [0, 0];
    return {
      id: sm.id,
      shareCode: sm.shareCode,
      hasReplayUrl: Boolean(sm.demoUrl),
      addedAt: sm.createdAt.toISOString(),
      state,
      match: m
        ? {
            map: m.map,
            score: `${own}:${enemy}`,
            won: me && own !== enemy ? own > enemy : null,
            date: m.date.toISOString(),
            lineup: me
              ? lineupCount(m.players.filter((p) => p.team === me.team).map((p) => p.steamId), rosters)
              : null,
          }
        : null,
    };
  });
}
