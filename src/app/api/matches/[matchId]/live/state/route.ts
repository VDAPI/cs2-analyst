import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { sessionUserId } from "@/lib/auth-request";
import { rateLimit } from "@/lib/security/rate-limit-http";
import { cachedLiveAccess } from "@/lib/live/access";
import { liveAnswer, liveNotFound } from "@/lib/live/http";
import { canLead, liveKeys } from "@/lib/live/rules";
import { putState, sendCursor } from "@/lib/live/session";
import type { LiveTiming } from "@/lib/replay/live";
import { liveStatePostSchema } from "@/lib/replay/live-schema";

interface Props {
  params: Promise<{ matchId: string }>;
}

/** POST /api/matches/[matchId]/live/state: where the leader stands and points (up to ten times a second). */
export async function POST(req: NextRequest, { params }: Props) {
  const received = Date.now();
  const { matchId } = await params;
  const userId = await sessionUserId(req);
  const access = userId ? await cachedLiveAccess(prisma, userId, matchId) : null;
  if (!access || !canLead(access.team.role)) return liveNotFound();
  const limited = await rateLimit("replayLive", access.userId);
  if (limited) return limited;
  const body = liveStatePostSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Invalid state" }, { status: 400 });
  return liveAnswer(async () => {
    const keys = liveKeys(matchId, access.team.id);
    const post = body.data;
    const result = "state" in post ? await putState(keys, access.userId, post) : await sendCursor(keys, access.userId, post);
    if (result !== "ok" && result !== "old") return NextResponse.json({ error: result }, { status: 409 });
    return NextResponse.json({ received, sent: Date.now() } satisfies LiveTiming);
  });
}
