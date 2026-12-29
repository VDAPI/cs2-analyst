import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { loadTeamAccess } from "@/lib/billing/team-access";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";
import { rateLimit } from "@/lib/security/rate-limit-http";
import { getTeamContext, withTeamLock } from "@/lib/team/load";
import { getMatchTeamReport, getRivalMapReport } from "@/lib/team/map-report";
import { BOARD_NAME_MAX, boardFromTokens, emptyBoard, parseBoardData, type BoardData, type BoardSide } from "@/lib/team/board";
import { boardFromPlay } from "@/lib/team/board-play";
import { findBoardMatch, findRivalMatch, lineupNames } from "@/lib/team/board-sources";
import { loadPlayedRound } from "@/lib/team/board-tracks";
import { namesFromReport, reportLanes } from "@/lib/team/breakdown-text";
import { roundName } from "@/lib/team/match-view";
import { playName, playOf } from "@/lib/team/plays";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { getMapConfig } from "@/lib/utils/maps";

interface Props {
  params: Promise<{ teamId: string }>;
}

const schema = z.object({
  /** Left out: the map and side, or what the round was ("Split A"). */
  name: z.string().trim().min(1).max(BOARD_NAME_MAX).optional(),
  /** Needed unless the board comes from a copy or a round, which know theirs. */
  map: z.string().regex(/^[a-z0-9_]{2,32}$/).optional(),
  side: z.enum(["CT", "T"]).nullable().optional(),
  data: z.unknown().optional(),
  /** Who the tactic is against. */
  rivalId: z.string().min(1).nullable().optional(),
  /** Start from a rival's typical positions on this map (`side` = the rival's side). */
  fromRival: z.object({ rivalId: z.string().min(1), side: z.enum(["CT", "T"]) }).optional(),
  /** Start from a round the team played, or one a rival did: the routes and grenades, step by step. */
  fromRound: z.object({ matchId: z.string().min(1), round: z.number().int().min(1).max(200), rivalId: z.string().min(1).optional() }).optional(),
  /** Copy of another board of the team. */
  copyOf: z.string().min(1).optional(),
});

interface Draft {
  data: BoardData;
  map: string;
  side: BoardSide | null;
  rivalId: string | null;
  name: string;
}

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/** POST /api/teams/[teamId]/boards — a new tactic: empty, given, a copy, or from a rival's setup or a played round. */
export async function POST(req: Request, { params }: Props) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return fail("Unauthorized", 401);
  const userId = session.user.id;
  const limited = await rateLimit("write", userId);
  if (limited) return limited;
  const { teamId } = await params;
  const ctx = await getTeamContext(prisma, userId, teamId);
  if (!ctx) return fail("Not found", 404);

  const body = schema.safeParse(await req.json().catch(() => null));
  if (!body.success) return fail("Invalid request", 400);
  const { map = "", fromRival, fromRound, copyOf } = body.data;
  if (!map && !fromRound && !copyOf) return fail("Invalid request", 400);
  // Checked again under the team lock below; this one spares the work before it.
  const { limits, paid } = await loadTeamAccess(prisma, teamId);
  const limitReached = () => NextResponse.json({ error: "Board limit", max: limits.boards, upgrade: !paid }, { status: 409 });
  if ((await prisma.tacticBoard.count({ where: { teamId } })) >= limits.boards) return limitReached();

  const { t } = await getT();
  const side = body.data.side ?? null;
  const rivalId = fromRival?.rivalId ?? fromRound?.rivalId ?? body.data.rivalId ?? null;
  const rival = rivalId ? await prisma.teamRival.findFirst({ where: { id: rivalId, teamId }, select: { id: true, name: true, steamIds: true } }) : null;
  if ((fromRival || fromRound?.rivalId) && !rival) return fail("Rival not found", 404);
  const draft: Draft = { data: emptyBoard(), map, side, rivalId: rival?.id ?? null, name: [mapDisplayName(map), side].filter(Boolean).join(" ") };

  if (copyOf) {
    const source = await prisma.tacticBoard.findFirst({ where: { id: copyOf, teamId } });
    const data = source && parseBoardData(source.data, source.map);
    if (!source || !data) return fail("Not found", 404);
    Object.assign(draft, { data, map: source.map, side: source.side, rivalId: source.rivalId, name: `${source.name.slice(0, BOARD_NAME_MAX - 4)} (2)` });
  } else if (body.data.data !== undefined) {
    const parsed = parseBoardData(body.data.data, map);
    if (!parsed) return fail("Invalid board", 400);
    draft.data = parsed;
  } else if (fromRival && rival) {
    const { report } = await getRivalMapReport(prisma, ctx, rival, map);
    const mapReport = report?.maps.find((m) => m.map === map);
    const tokens = mapReport ? (fromRival.side === "CT" ? mapReport.ct.board : mapReport.t.board) : [];
    if (tokens.length === 0) return fail("No positions", 422);
    draft.data = boardFromTokens(getMapConfig(map) ?? null, fromRival.side, tokens, await lineupNames(prisma, ctx));
    // The board is our plan against them: we play the other side.
    draft.side = fromRival.side === "CT" ? "T" : "CT";
    draft.name = `${mapDisplayName(map)} ${draft.side}`;
  } else if (fromRound) {
    // Theirs: the five of the rival; ours: the team's own match.
    const theirs = fromRound.rivalId && rival ? await findRivalMatch(prisma, ctx, rival, fromRound.matchId) : null;
    const own = fromRound.rivalId ? null : await findBoardMatch(prisma, ctx, fromRound.matchId);
    const match = theirs ?? own;
    const finished = theirs?.rivalSide ?? own?.teamSide;
    if (!match || !finished) return fail("Not found", 404);
    const report = await getMatchTeamReport(prisma, match.id, finished, teamId);
    const played = report?.rounds.find((r) => r.round === fromRound.round);
    if (!report || !played) return fail("No positions", 422);
    const five = match.players.filter((p) => p.team === finished).map((p) => p.steamId);
    const detail = await loadPlayedRound(prisma, match.id, match.map, played.round, five);
    const data = boardFromPlay(getMapConfig(match.map) ?? null, played, detail, namesFromReport(report), {
      start: t("teamTactics.stepStart"),
      setup: t("teamTactics.stepSetup"),
      default: t("teamTactics.stepDefault"),
      hit: t("teamTactics.stepHit"),
      site: t("teamTactics.stepSite"),
      plant: t("teamTactics.stepPlant"),
    });
    if (!data) return fail("No positions", 422);
    // The steps say what came before the hit; whose round it was, and which, is written next to the name.
    const lanes = reportLanes(report);
    const name = (played.side === "T" && played.site ? playName(t, { ...playOf(lanes, played), late: false }) : roundName(t, lanes, played)) || mapDisplayName(match.map);
    Object.assign(draft, { data: { ...data, theirs: !!theirs }, map: match.map, side: played.side, rivalId: rival?.id ?? own?.rival?.id ?? null, name: name.slice(0, BOARD_NAME_MAX) });
  } else {
    draft.data = emptyBoard("", { map, side, names: side ? await lineupNames(prisma, ctx) : [] });
  }

  // Re-count under the team lock: parallel creates could all pass the early check.
  const board = await withTeamLock(prisma, teamId, async (tx) => {
    if ((await tx.tacticBoard.count({ where: { teamId } })) >= limits.boards) return null;
    return tx.tacticBoard.create({
      data: { ...draft, name: body.data.name ?? draft.name, teamId, createdById: userId },
      select: { id: true },
    });
  });
  if (!board) return limitReached();
  return NextResponse.json({ id: board.id });
}
