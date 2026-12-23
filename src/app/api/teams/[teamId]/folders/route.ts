import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { rateLimit } from "@/lib/security/rate-limit-http";
import { getTeamContext, withTeamLock } from "@/lib/team/load";
import { MAX_RIVALS, TEAM_NAME_MAX, canManageRivals } from "@/lib/team/roster";

interface Props {
  params: Promise<{ teamId: string }>;
}

const createSchema = z.object({
  name: z.string().trim().min(1).max(TEAM_NAME_MAX),
  /** Rival to file in the new group right away. */
  rivalId: z.string().min(1).optional(),
});
const moveSchema = z.object({ rivalId: z.string().min(1), folderId: z.string().min(1).nullable() });

async function editor(teamId: string) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return { denied: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const limited = await rateLimit("write", session.user.id);
  if (limited) return { denied: limited };
  const ctx = await getTeamContext(prisma, session.user.id, teamId);
  if (!ctx) return { denied: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  if (!canManageRivals(ctx.role)) return { denied: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  return { userId: session.user.id };
}

/** POST /api/teams/[teamId]/folders — a group of rivals (league, tournament), seen by the whole team. */
export async function POST(req: Request, { params }: Props) {
  const { teamId } = await params;
  const e = await editor(teamId);
  if (e.denied) return e.denied;
  const body = createSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const { name, rivalId } = body.data;
  const id = await withTeamLock(prisma, teamId, async (tx) => {
    // More groups than rivals makes no sense.
    if ((await tx.teamFolder.count({ where: { teamId } })) >= MAX_RIVALS) return null;
    const folder = await tx.teamFolder.create({ data: { teamId, userId: e.userId, name }, select: { id: true } });
    if (rivalId) await tx.teamRival.updateMany({ where: { id: rivalId, teamId }, data: { folderId: folder.id } });
    return folder.id;
  });
  if (!id) return NextResponse.json({ error: "Group limit" }, { status: 409 });
  return NextResponse.json({ id });
}

/** PATCH — moves a rival to a group, or out of one (`folderId: null`). */
export async function PATCH(req: Request, { params }: Props) {
  const { teamId } = await params;
  const e = await editor(teamId);
  if (e.denied) return e.denied;
  const body = moveSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const { rivalId, folderId } = body.data;
  if (folderId && !(await prisma.teamFolder.findFirst({ where: { id: folderId, teamId }, select: { id: true } }))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const moved = await prisma.teamRival.updateMany({ where: { id: rivalId, teamId }, data: { folderId } });
  if (moved.count === 0) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
