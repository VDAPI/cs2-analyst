import { randomUUID } from "crypto";
import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { sessionUserId } from "@/lib/auth-request";
import { rateLimit } from "@/lib/security/rate-limit-http";
import { getLiveAccess } from "@/lib/live/access";
import { liveAnswer, liveNotFound } from "@/lib/live/http";
import { canLead, liveKeys } from "@/lib/live/rules";
import { claimStream, endSession, startSession } from "@/lib/live/session";
import { liveStartSchema } from "@/lib/replay/live-schema";
import { SSE_HEADERS, liveStream } from "@/lib/live/stream";

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ matchId: string }>;
}

/** GET /api/matches/[matchId]/live: the team's live session as server-sent events (LiveEvent). */
export async function GET(req: NextRequest, { params }: Props) {
  const { matchId } = await params;
  const userId = await sessionUserId(req);
  const access = userId ? await getLiveAccess(prisma, userId, matchId) : null;
  if (!access) return liveNotFound();
  const conn = randomUUID();
  // Redis down: the stream still opens and says so, then recovers by itself.
  const free = await claimStream(access.userId, conn).catch(() => true);
  if (!free) return NextResponse.json({ error: "Too many open streams" }, { status: 429 });
  return new Response(liveStream({ prisma, matchId, access, conn, signal: req.signal }), { headers: SSE_HEADERS });
}

/**
 * POST { take? }: start leading (owner, coach), or go on from another device.
 * 409 when somebody else leads, unless `take`: then the session goes on under
 * the new leader and nobody has to join again.
 */
export async function POST(req: NextRequest, { params }: Props) {
  const { matchId } = await params;
  const userId = await sessionUserId(req);
  const access = userId ? await getLiveAccess(prisma, userId, matchId) : null;
  if (!access) return liveNotFound();
  if (!canLead(access.team.role)) return NextResponse.json({ error: "Only the owner and the coach lead" }, { status: 403 });
  const limited = await rateLimit("write", access.userId);
  if (limited) return limited;
  const body = liveStartSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  return liveAnswer(async () => {
    const session = {
      matchId,
      teamId: access.team.id,
      leader: { userId: access.userId, name: access.name },
      startedAt: Date.now(),
    };
    const key = await startSession(session, body.data.take);
    return key ? NextResponse.json({ key }) : NextResponse.json({ error: "taken" }, { status: 409 });
  });
}

/** DELETE: end the session for everybody (owner, coach). */
export async function DELETE(req: NextRequest, { params }: Props) {
  const { matchId } = await params;
  const userId = await sessionUserId(req);
  const access = userId ? await getLiveAccess(prisma, userId, matchId) : null;
  if (!access) return liveNotFound();
  if (!canLead(access.team.role)) return NextResponse.json({ error: "Only the owner and the coach lead" }, { status: 403 });
  const limited = await rateLimit("write", access.userId);
  if (limited) return limited;
  return liveAnswer(async () => {
    await endSession(liveKeys(matchId, access.team.id));
    return NextResponse.json({ ok: true });
  });
}
