/** A played round as a new tactic, for the dialog's preview and for the board that is made from it; and how often that play won. */
import type { PrismaClient } from "@prisma/client";
import { getMapPlaces } from "@/lib/analysis/persist-utility";
import type { TFunction } from "@/lib/i18n/translate";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { getMapConfig } from "@/lib/utils/maps";
import type { AntiStratReport, RoundBreakdown } from "./antistrat";
import { BOARD_NAME_MAX, type BoardData, type BoardSide, type XY } from "./board";
import { boardFromPlay } from "./board-play";
import { findBoardMatch, findRivalMatch } from "./board-sources";
import { loadPlayedRound } from "./board-tracks";
import { namesFromReport, reportLanes } from "./breakdown-text";
import type { TeamContext } from "./load";
import { getMatchTeamReport } from "./map-report";
import { roundName } from "./match-view";
import { radarPoint, siteCallouts } from "./play-map";
import { playName, playOf } from "./plays";

export interface RoundBoard {
  data: BoardData;
  map: string;
  side: BoardSide;
  rivalId: string | null;
  name: string;
}

type Rival = { id: string; steamIds: string[] };

/** What a board from this round is called. The steps say what came before the hit; whose round it was, and which, is written next to the name. */
const boardName = (t: TFunction, lanes: string, r: RoundBreakdown) =>
  (r.side === "T" && r.site ? playName(t, { ...playOf(lanes, r), late: false }) : roundName(t, lanes, r)) || mapDisplayName(lanes);

/** The match a round is taken from: a rival's five, or the team's own; null when it is neither. */
async function matchOf(prisma: PrismaClient, ctx: TeamContext, matchId: string, rival: Rival | null) {
  if (rival) {
    const m = await findRivalMatch(prisma, ctx, rival, matchId);
    return m && { ...m, finished: m.rivalSide, rivalId: rival.id };
  }
  const m = await findBoardMatch(prisma, ctx, matchId);
  return m && { ...m, finished: m.teamSide, rivalId: m.rival?.id ?? null };
}

/** `rival` = whose round it is, null = ours. "missing": not their match; "empty": the round has no positions. */
export async function roundBoard(prisma: PrismaClient, t: TFunction, ctx: TeamContext, { matchId, round, rival }: { matchId: string; round: number; rival: Rival | null }): Promise<RoundBoard | "missing" | "empty"> {
  const match = await matchOf(prisma, ctx, matchId, rival);
  if (!match) return "missing";
  const report = await getMatchTeamReport(prisma, match.id, match.finished, ctx.team.id);
  const played = report?.rounds.find((r) => r.round === round);
  if (!report || !played) return "empty";
  const five = match.players.filter((p) => p.team === match.finished).map((p) => p.steamId);
  const detail = await loadPlayedRound(prisma, match.id, match.map, played.round, five);
  const data = boardFromPlay(getMapConfig(match.map) ?? null, played, detail, namesFromReport(report), {
    start: t("teamTactics.stepStart"),
    setup: t("teamTactics.stepSetup"),
    default: t("teamTactics.stepDefault"),
    fake: t("teamTactics.stepFake"),
    hit: t("teamTactics.stepHit"),
    site: t("teamTactics.stepSite"),
    plant: t("teamTactics.stepPlant"),
  });
  if (!data) return "empty";
  return { data: { ...data, theirs: !!rival }, map: match.map, side: played.side, rivalId: match.rivalId, name: boardName(t, reportLanes(report), played).slice(0, BOARD_NAME_MAX) };
}

/** "A" and "B" of a map in radar pixels, for the small maps. */
export async function siteLetters(prisma: PrismaClient, map: string): Promise<Array<{ text: string; at: XY }>> {
  const px = radarPoint(map);
  return siteCallouts(map, (await getMapPlaces(prisma, map)).sites).map(({ text, x, y }) => ({ text, at: px(x, y) }));
}

export interface PlayRecord {
  /** What the play is called. */
  name: string;
  won: number;
  n: number;
}

/** Rounds of the same match that would make a board of the same name; null when it was played once. */
export function playRecord(t: TFunction, report: AntiStratReport, round: number): PlayRecord | null {
  const lanes = reportLanes(report);
  const own = report.rounds.find((r) => r.round === round);
  if (!own) return null;
  const name = boardName(t, lanes, own);
  const same = report.rounds.filter((r) => r.side === own.side && boardName(t, lanes, r) === name);
  return same.length > 1 ? { name, won: same.filter((r) => r.won).length, n: same.length } : null;
}

/** `playRecord` of every tactic that comes from a round, by the tactic's id. Reports are read from the cache. */
export async function loadPlayRecords(prisma: PrismaClient, t: TFunction, ctx: TeamContext, boards: Array<{ id: string; matchId: string; round: number; rival: Rival | null }>): Promise<Map<string, PlayRecord>> {
  const matches = new Map(boards.map((b) => [`${b.matchId}|${b.rival?.id ?? ""}`, b]));
  const reports = new Map(
    await Promise.all(
      [...matches].map(async ([key, b]) => {
        const match = await matchOf(prisma, ctx, b.matchId, b.rival);
        return [key, match && (await getMatchTeamReport(prisma, match.id, match.finished, ctx.team.id))] as const;
      })
    )
  );
  return new Map(
    boards.flatMap((b) => {
      const report = reports.get(`${b.matchId}|${b.rival?.id ?? ""}`);
      const record = report && playRecord(t, report, b.round);
      return record ? [[b.id, record] as const] : [];
    })
  );
}
