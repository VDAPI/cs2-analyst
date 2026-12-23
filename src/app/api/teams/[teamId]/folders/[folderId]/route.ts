import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { rateLimit } from "@/lib/security/rate-limit-http";
import { getTeamContext } from "@/lib/team/load";
import { TEAM_NAME_MAX, canManageRivals } from "@/lib/team/roster";

interface Props {
  params: Promise<{ teamId: string; folderId: string }>;
}

const schema = z.object({ name: z.string().trim().min(1).max(TEAM_NAME_MAX) });

async function editor(teamId: string) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit("write", session.user.id);
  if (limited) return limited;
  const ctx = await getTeamContext(prisma, session.user.id, teamId);
  if (!ctx) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!canManageRivals(ctx.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return null;
}

/** PATCH /api/teams/[teamId]/folders/[folderId] — renames a group of rivals. */
export async function PATCH(req: Request, { params }: Props) {
  const { teamId, folderId } = await params;
  const denied = await editor(teamId);
  if (denied) return denied;
  const body = schema.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const done = await prisma.teamFolder.updateMany({ where: { id: folderId, teamId }, data: { name: body.data.name } });
  if (done.count === 0) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}

/** DELETE — removes the group; its rivals stay, without one. */
export async function DELETE(_req: Request, { params }: Props) {
  const { teamId, folderId } = await params;
  const denied = await editor(teamId);
  if (denied) return denied;
  await prisma.teamFolder.deleteMany({ where: { id: folderId, teamId } });
  return NextResponse.json({ ok: true });
}
