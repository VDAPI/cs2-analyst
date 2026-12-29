import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { rateLimit } from "@/lib/security/rate-limit-http";
import { getTeamContext, withTeamLock } from "@/lib/team/load";
import { applyPlanOp, parsePlan, planOpSchema } from "@/lib/team/plan";
import { MAX_RIVAL_PLAYERS, TEAM_NAME_MAX, canEditItem, canManageRivals, isSteamId64 } from "@/lib/team/roster";

interface Props {
  params: Promise<{ teamId: string; rivalId: string }>;
}

const schema = z.object({
  name: z.string().trim().min(1).max(TEAM_NAME_MAX).optional(),
  steamIds: z.array(z.string().trim().refine(isSteamId64)).min(1).max(MAX_RIVAL_PLAYERS).optional(),
  notes: z.string().max(4000).optional(),
  /** One change to one line of the match plan, never the whole plan. */
  plan: planOpSchema.optional(),
  /** Whether this is the rival to get ready for; a team has one at most. */
  prepare: z.boolean().optional(),
});

async function load(teamId: string, rivalId: string, userId: string) {
  const ctx = await getTeamContext(prisma, userId, teamId);
  if (!ctx) return null;
  const rival = await prisma.teamRival.findFirst({ where: { id: rivalId, teamId }, select: { id: true, createdById: true } });
  return rival ? { ctx, rival } : null;
}

/**
 * PATCH /api/teams/[teamId]/rivals/[rivalId] — notes and the match plan
 * belong to the whole team (any member); name: its author, owner or coach;
 * players and who to get ready for: owner or coach. Answers with the plan as it is now when it changed it.
 */
export async function PATCH(req: Request, { params }: Props) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit("write", session.user.id);
  if (limited) return limited;
  const { teamId, rivalId } = await params;
  const found = await load(teamId, rivalId, session.user.id);
  if (!found) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = schema.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const { name, steamIds, notes, plan, prepare } = body.data;
  if (
    (name !== undefined && !canEditItem(found.ctx.role, session.user.id, found.rival.createdById)) ||
    (steamIds !== undefined && !canManageRivals(found.ctx.role)) ||
    (prepare !== undefined && !canManageRivals(found.ctx.role))
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const data = {
    ...(name !== undefined ? { name } : {}),
    ...(steamIds !== undefined ? { steamIds: [...new Set(steamIds)], reportKey: null } : {}),
    ...(notes !== undefined ? { notes } : {}),
    ...(prepare !== undefined ? { pinnedAt: prepare ? new Date() : null } : {}),
  };
  const unpinOthers = (tx: Prisma.TransactionClient) => tx.teamRival.updateMany({ where: { teamId, pinnedAt: { not: null } }, data: { pinnedAt: null } });
  if (!plan) {
    await withTeamLock(prisma, teamId, async (tx) => {
      if (prepare) await unpinOthers(tx);
      await tx.teamRival.update({ where: { id: rivalId }, data });
    });
    return NextResponse.json({ ok: true });
  }

  // Read and write under the lock: two members adding a line at once both keep theirs.
  const result = await withTeamLock(prisma, teamId, async (tx) => {
    const row = await tx.teamRival.findUnique({ where: { id: rivalId }, select: { plan: true } });
    const current = parsePlan(row?.plan);
    const next = applyPlanOp(current, plan, randomUUID());
    if (!next.ok) return { ...next, lines: current };
    if (prepare) await unpinOthers(tx);
    await tx.teamRival.update({ where: { id: rivalId }, data: { ...data, plan: { lines: next.lines } } });
    return next;
  });
  if (!result.ok) return NextResponse.json({ error: result.error, plan: result.lines }, { status: 409 });
  return NextResponse.json({ ok: true, plan: result.lines });
}

/** DELETE /api/teams/[teamId]/rivals/[rivalId] — its boards stay, unlinked. */
export async function DELETE(_req: Request, { params }: Props) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit("write", session.user.id);
  if (limited) return limited;
  const { teamId, rivalId } = await params;
  const found = await load(teamId, rivalId, session.user.id);
  if (!found) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!canEditItem(found.ctx.role, session.user.id, found.rival.createdById)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  await prisma.teamRival.delete({ where: { id: rivalId } });
  return NextResponse.json({ ok: true });
}
