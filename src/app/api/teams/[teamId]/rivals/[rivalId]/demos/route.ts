import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { PLAN_LIMITS, allowedBatch, checkMonthlyDemoLimit } from "@/lib/limits";
import { rateLimit } from "@/lib/security/rate-limit-http";
import { getTeamContext } from "@/lib/team/load";
import { answerRival, linkOwnDemos, loadRivalDemos } from "@/lib/team/rival-demos";
import { canManageRivals } from "@/lib/team/roster";

interface Props {
  params: Promise<{ teamId: string; rivalId: string }>;
}

const schema = z.union([
  /** Files about to be uploaded: the ones the user already has are linked instead. */
  z.object({ files: z.array(z.object({ name: z.string().min(1).max(255), size: z.number().int().nonnegative() })).min(1).max(100) }),
  /** The answer to "who is the rival?": a side of one of its demos. */
  z.object({ matchId: z.string().min(1), side: z.enum(["CT", "T"]) }),
]);

/** The signed-in owner or coach of the rival's team, or the response that refuses. */
async function manager({ params }: Props) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return { denied: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const userId = session.user.id;
  const limited = await rateLimit("write", userId);
  if (limited) return { denied: limited };
  const { teamId, rivalId } = await params;
  const ctx = await getTeamContext(prisma, userId, teamId);
  const rival = ctx && (await prisma.teamRival.findFirst({ where: { id: rivalId, teamId }, select: { id: true } }));
  if (!rival) return { denied: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  if (!canManageRivals(ctx.role)) return { denied: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  return { ctx, userId, rivalId };
}

/** GET /api/teams/[teamId]/rivals/[rivalId]/demos — the rival's demo queue (polled while something is on its way). */
export async function GET(_req: Request, { params }: Props) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { teamId, rivalId } = await params;
  const ctx = await getTeamContext(prisma, session.user.id, teamId);
  const state = ctx && (await loadRivalDemos(prisma, ctx, rivalId, session.user.id));
  if (!state) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(state);
}

/**
 * POST — `{ files }` before an upload: `{ linked, room, left }` = indexes of
 * demos linked without uploading, how many more may be sent now, and what is
 * left this month (null = no limit). `{ matchId, side }` settles the lineup.
 */
export async function POST(req: Request, props: Props) {
  const m = await manager(props);
  if (m.denied) return m.denied;
  const body = schema.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  if ("files" in body.data) {
    const { files } = body.data;
    const linked = await linkOwnDemos(prisma, m.userId, m.rivalId, files);
    const limit = await checkMonthlyDemoLimit(m.userId);
    return NextResponse.json({
      linked,
      room: allowedBatch(files.length - linked.length, limit.remaining, PLAN_LIMITS[limit.plan].uploadFiles),
      left: Number.isFinite(limit.remaining) ? limit.remaining : null,
    });
  }
  const id = await answerRival(prisma, m.ctx, m.rivalId, body.data.matchId, body.data.side);
  if (!id) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ id });
}

/** DELETE ?upload=<id> — takes a demo off this rival; the demo itself stays. */
export async function DELETE(req: Request, props: Props) {
  const m = await manager(props);
  if (m.denied) return m.denied;
  const upload = new URL(req.url).searchParams.get("upload") ?? "";
  await prisma.demoUpload.updateMany({ where: { id: upload, rivalId: m.rivalId }, data: { rivalId: null } });
  return NextResponse.json({ ok: true });
}
