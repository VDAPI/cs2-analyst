import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { canShareMatch } from "@/lib/sharing/access";
import { sharePath } from "@/lib/sharing/share";
import { newShareToken } from "@/lib/sharing/token";
import { rateLimit } from "@/lib/security/rate-limit-http";
import { sameClip } from "@/lib/clips/clip";
import { clipShareSchema, parseClipShare } from "@/lib/clips/clip-schema";
import { withOwnDrawings } from "@/lib/clips/own-drawings";
import { isFindingType } from "@/lib/findings/catalog";

const schema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("report"), matchId: z.string().min(1), steamId: z.string().min(1) }),
  z.object({
    kind: z.literal("moment"),
    matchId: z.string().min(1),
    steamId: z.string().min(1).nullable().optional(),
    round: z.number().int().min(1),
    tick: z.number().int().min(0),
  }),
  z.object({
    kind: z.literal("clip"),
    matchId: z.string().min(1),
    /** Null: a clip of the whole map, cut out of the replay. */
    steamId: z.string().min(1).nullable(),
    round: z.number().int().min(1),
    clip: clipShareSchema,
  }),
]);

/** A clip may start this long before its round and end this long after it. */
const CLIP_SLACK_TICKS = 5 * 64;

/**
 * POST /api/shares: a public link to one player's report of the user's match,
 * to one moment of its replay, or to a 2D clip (a highlight, a mistake or a
 * cut out of the replay, S25). Moments and clips of a team match can be shared by everyone in the
 * team (`canShareMatch`); the link belongs to whoever made it. Sharing the
 * same report or clip twice returns the live link instead of a new one.
 */
export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit("write", session.user.id);
  if (limited) return limited;
  const userId = session.user.id;

  const body = schema.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const data = body.data;

  const match = await prisma.match.findFirst({
    where: { id: data.matchId, upload: { deletedAt: null } },
    select: {
      id: true,
      players: { select: { steamId: true } },
      rounds: { select: { number: true, startTick: true, endTick: true } },
    },
  });
  if (!match || !(await canShareMatch(userId, match.id, data.kind))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const steamId = data.steamId ?? null;
  if (steamId && !match.players.some((p) => p.steamId === steamId)) {
    return NextResponse.json({ error: "Player not in match" }, { status: 400 });
  }

  if (data.kind === "report") {
    const live = await prisma.share.findFirst({
      where: { userId, matchId: match.id, kind: "report", steamId, revokedAt: null },
    });
    if (live) return NextResponse.json({ token: live.token, path: sharePath(live.token) });
    const share = await prisma.share.create({
      data: { token: newShareToken(), userId, matchId: match.id, kind: "report", steamId },
    });
    return NextResponse.json({ token: share.token, path: sharePath(share.token) });
  }

  const round = match.rounds.find((r) => r.number === data.round);
  if (!round) {
    return NextResponse.json({ error: "Round not found" }, { status: 400 });
  }

  if (data.kind === "clip") {
    // Whatever the browser sent, a teammate's note doesn't get out.
    const c = await withOwnDrawings(prisma, data.clip, { matchId: match.id, round: data.round, authorId: userId, making: true });
    if (c.from < round.startTick - CLIP_SLACK_TICKS || c.to > round.endTick + CLIP_SLACK_TICKS) {
      return NextResponse.json({ error: "Clip outside round" }, { status: 400 });
    }
    if (steamId == null && c.kind !== "replay") return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    if (c.kind === "finding" && (!c.findingType || !isFindingType(c.findingType))) {
      return NextResponse.json({ error: "Unknown finding type" }, { status: 400 });
    }
    if ([c.target, ...(c.players ?? [])].some((id) => id && !match.players.some((p) => p.steamId === id))) {
      return NextResponse.json({ error: "Player not in match" }, { status: 400 });
    }
    // The focus alone doesn't tell two cuts of the same moment apart.
    const made = await prisma.share.findMany({
      where: { userId, matchId: match.id, kind: "clip", steamId, roundNumber: data.round, tick: c.focus, revokedAt: null },
      select: { token: true, clip: true },
    });
    const live = made.find((s) => {
      const clip = parseClipShare(s.clip);
      return clip && clip.checked === c.checked && sameClip(clip, c);
    });
    if (live) return NextResponse.json({ token: live.token, path: sharePath(live.token) });
    const share = await prisma.share.create({
      data: {
        token: newShareToken(),
        userId,
        matchId: match.id,
        kind: "clip",
        steamId,
        roundNumber: data.round,
        tick: c.focus,
        clip: c,
      },
    });
    return NextResponse.json({ token: share.token, path: sharePath(share.token) });
  }

  const share = await prisma.share.create({
    data: {
      token: newShareToken(),
      userId,
      matchId: match.id,
      kind: "moment",
      steamId,
      roundNumber: data.round,
      tick: data.tick,
    },
  });
  return NextResponse.json({ token: share.token, path: sharePath(share.token) });
}
