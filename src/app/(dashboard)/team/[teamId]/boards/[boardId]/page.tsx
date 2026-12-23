import { notFound, redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { getTeamContext } from "@/lib/team/load";
import { emptyBoard, parseBoardData } from "@/lib/team/board";
import { loadBoardPlaces } from "@/lib/team/board-places";
import { boardMaps } from "@/lib/team/maps";
import { canEditItem } from "@/lib/team/roster";
import { BoardEditor } from "@/components/team/tactics/board-editor";

interface Props {
  params: Promise<{ teamId: string; boardId: string }>;
}

/** /team/[teamId]/boards/[boardId] — one tactic on the board (read-only for members who can't edit it). */
export default async function BoardPage({ params }: Props) {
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
  const [places, rivals] = await Promise.all([
    loadBoardPlaces(prisma, board.map, teamId),
    prisma.teamRival.findMany({ where: { teamId }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);

  return (
    <BoardEditor
      key={board.id}
      teamId={teamId}
      boardId={board.id}
      initial={{
        name: board.name,
        map: board.map,
        side: board.side === "CT" || board.side === "T" ? board.side : null,
        rivalId: board.rivalId,
        data: parseBoardData(board.data, board.map) ?? emptyBoard("", { map: board.map }),
      }}
      updatedAt={board.updatedAt.toISOString()}
      author={board.createdBy?.name ?? null}
      canEdit={canEditItem(ctx.role, session.user.id, board.createdById)}
      radars={Object.fromEntries(boardMaps().map((m) => [m.name, m.radar]))}
      places={places}
      rivals={rivals}
    />
  );
}
