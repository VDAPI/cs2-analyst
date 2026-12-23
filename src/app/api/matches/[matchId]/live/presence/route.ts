import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { sessionUserId } from "@/lib/auth-request";
import { rateLimit } from "@/lib/security/rate-limit-http";
import { cachedLiveAccess } from "@/lib/live/access";
import { liveAnswer, liveNotFound } from "@/lib/live/http";
import { liveKeys } from "@/lib/live/rules";
import { joinSession, leaveSession } from "@/lib/live/session";
import type { LiveTiming } from "@/lib/replay/live";
import { livePresencePostSchema } from "@/lib/replay/live-schema";

interface Props {
  params: Promise<{ matchId: string }>;
}

/**
 * POST /api/matches/[matchId]/live/presence: lead, join, watch alone, leave. The
 * answer carries the server's clock; without `mode` that is all it does.
 */
export async function POST(req: NextRequest, { params }: Props) {
  const received = Date.now();
  const { matchId } = await params;
  const userId = await sessionUserId(req);
  const access = userId ? await cachedLiveAccess(prisma, userId, matchId) : null;
  if (!access) return liveNotFound();
  const limited = await rateLimit("replayLive", access.userId);
  if (limited) return limited;
  const body = livePresencePostSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Invalid presence" }, { status: 400 });
  const { conn, mode } = body.data;
  return liveAnswer(async () => {
    const keys = liveKeys(matchId, access.team.id);
    if (conn && mode === "leave") await leaveSession(keys, access.userId, conn);
    else if (conn && mode) {
      const entry = { userId: access.userId, name: access.name, following: mode !== "solo" };
      const joined = await joinSession(keys, conn, entry, mode === "lead");
      if (!joined) return NextResponse.json({ error: "ended" }, { status: 409 });
    }
    return NextResponse.json({ received, sent: Date.now() } satisfies LiveTiming);
  });
}
