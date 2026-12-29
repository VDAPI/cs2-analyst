import { notFound, redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { getTeamContext } from "@/lib/team/load";
import { emptyBoard, parseBoardData, tellingStep } from "@/lib/team/board";
import { loadBoardPlaces } from "@/lib/team/board-places";
import { loadCast, rivalNicks } from "@/lib/team/board-cast-load";
import { loadRoundStart } from "@/lib/team/board-tracks";
import { boardMaps } from "@/lib/team/maps";
import { canEditItem } from "@/lib/team/roster";
import { BoardEditor } from "@/components/team/tactics/board-editor";

interface Props {
  params: Promise<{ teamId: string; boardId: string }>;
  searchParams: Promise<{ present?: string }>;
}

/** /team/[teamId]/boards/[boardId] — one tactic on the board (read-only for members who can't edit it); `?present=1` opens the show. */
export default async function BoardPage({ params, searchParams }: Props) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");
  const { teamId, boardId } = await params;
  const ctx = await getTeamContext(prisma, session.user.id, teamId);
  if (!ctx) notFound();
  const board = await prisma.tacticBoard.findFirst({
    where: { id: boardId, teamId },
    select: { id: true, name: true, map: true, side: true, data: true, updatedAt: true, rivalId: true, createdById: true, createdBy: { select: { name: true } } },
  });
  if (!board) notFound();
  const data = parseBoardData(board.data, board.map) ?? emptyBoard("", { map: board.map });
  const { source } = data;
  const side = board.side === "CT" || board.side === "T" ? board.side : null;
  const [places, rivals, { steamIds, ...cast }, roundStart, { present }] = await Promise.all([
    loadBoardPlaces(prisma, board.map, teamId),
    prisma.teamRival.findMany({ where: { teamId }, orderBy: { name: "asc" }, select: { id: true, name: true, steamIds: true } }),
    loadCast(prisma, ctx, side, source),
    source ? loadRoundStart(prisma, source.matchId, source.round) : null,
    searchParams,
  ]);
  const nicks = await rivalNicks(prisma, rivals);
  const member = ctx.members.find((m) => m.id === ctx.memberId);
  const mine = member?.steamId ?? member?.user.steamId;

  return (
    <BoardEditor
      key={board.id}
      teamId={teamId}
      boardId={board.id}
      initial={{
        name: board.name,
        map: board.map,
        side,
        rivalId: board.rivalId,
        data,
      }}
      updatedAt={board.updatedAt.toISOString()}
      author={board.createdBy?.name ?? null}
      canEdit={canEditItem(ctx.role, session.user.id, board.createdById)}
      radars={Object.fromEntries(boardMaps().map((m) => [m.name, m.radar]))}
      places={places}
      rivals={rivals.map(({ id, name }) => ({ id, name, nicks: nicks.get(id) ?? [] }))}
      cast={cast}
      me={(mine && steamIds[mine]) || null}
      opensAt={source ? tellingStep(data.steps, side) : 0}
      roundStart={roundStart}
      presenting={present === "1"}
    />
  );
}
