import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { rateLimit } from "@/lib/security/rate-limit-http";
import { getTeamContext } from "@/lib/team/load";
import { BOARD_NAME_MAX, parseBoardData } from "@/lib/team/board";
import { canEditItem } from "@/lib/team/roster";

interface Props {
  params: Promise<{ teamId: string; boardId: string }>;
}

const schema = z.object({
  name: z.string().trim().min(1).max(BOARD_NAME_MAX).optional(),
  map: z.string().regex(/^[a-z0-9_]{2,32}$/).optional(),
  side: z.enum(["CT", "T"]).nullable().optional(),
  rivalId: z.string().min(1).nullable().optional(),
  data: z.unknown().optional(),
  /** updatedAt the editor loaded; a newer save by someone else is a conflict. */
  baseUpdatedAt: z.string().datetime().optional(),
});

async function load(teamId: string, boardId: string, userId: string) {
  const ctx = await getTeamContext(prisma, userId, teamId);
  if (!ctx) return null;
  const board = await prisma.tacticBoard.findFirst({ where: { id: boardId, teamId }, select: { id: true, map: true, createdById: true } });
  return board ? { ctx, board } : null;
}

/** PATCH /api/teams/[teamId]/boards/[boardId] — save a board (its author, owner or coach). */
export async function PATCH(req: Request, { params }: Props) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit("write", session.user.id);
  if (limited) return limited;
  const { teamId, boardId } = await params;
  const found = await load(teamId, boardId, session.user.id);
  if (!found) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!canEditItem(found.ctx.role, session.user.id, found.board.createdById)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = schema.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const { name, map, side, rivalId, baseUpdatedAt } = body.data;
  let data;
  if (body.data.data !== undefined) {
    data = parseBoardData(body.data.data, map ?? found.board.map);
    if (!data) return NextResponse.json({ error: "Invalid board" }, { status: 400 });
  }
  // The rival may have been removed while the board was open: that must not stop the save.
  const rival = rivalId ? await prisma.teamRival.findFirst({ where: { id: rivalId, teamId }, select: { id: true } }) : null;

  // One statement checks and writes: two saves at the same moment can't both pass the check.
  const base = baseUpdatedAt ? new Date(baseUpdatedAt) : null;
  const updatedAt = new Date(Math.max(Date.now(), (base?.getTime() ?? 0) + 1));
  const { count } = await prisma.tacticBoard.updateMany({
    where: { id: boardId, ...(base ? { updatedAt: { lte: base } } : {}) },
    data: {
      updatedAt,
      ...(name !== undefined ? { name } : {}),
      ...(map !== undefined ? { map } : {}),
      ...(side !== undefined ? { side } : {}),
      ...(rivalId !== undefined ? { rivalId: rival?.id ?? null } : {}),
      ...(data ? { data } : {}),
    },
  });
  if (count === 0) return conflict(boardId);
  return NextResponse.json({ updatedAt: updatedAt.toISOString() });
}

/** 409 with the newer version, so the editor can show it without a reload; 404 when the board is gone. */
async function conflict(boardId: string) {
  const now = await prisma.tacticBoard.findUnique({ where: { id: boardId }, select: { name: true, map: true, side: true, data: true, updatedAt: true } });
  if (!now) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(
    { error: "Conflict", updatedAt: now.updatedAt.toISOString(), board: { name: now.name, map: now.map, side: now.side, data: parseBoardData(now.data, now.map) } },
    { status: 409 }
  );
}

/** DELETE /api/teams/[teamId]/boards/[boardId] */
export async function DELETE(_req: Request, { params }: Props) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit("write", session.user.id);
  if (limited) return limited;
  const { teamId, boardId } = await params;
  const found = await load(teamId, boardId, session.user.id);
  if (!found) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!canEditItem(found.ctx.role, session.user.id, found.board.createdById)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  await prisma.tacticBoard.delete({ where: { id: boardId } });
  return NextResponse.json({ ok: true });
}
