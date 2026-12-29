import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { TICK_RATE } from "@/lib/replay/types";
import { newNoteSchema } from "@/lib/replay/note-schema";
import { drawingAnchor } from "@/lib/replay/notes";
import { publicNotesAllowed } from "@/lib/replay/note-access";
import { loadAudience, loadNotes, loadPublicNotes, MAX_NOTES_PER_MATCH } from "@/lib/replay/notes-load";
import { announceNotes } from "@/lib/live/session";
import { getMatchAccess, roundAllowed } from "@/lib/sharing/access";
import { parseRoundParam } from "@/lib/sharing/share";
import { rateLimit } from "@/lib/security/rate-limit-http";

/** Playback may stand a little outside the stored round (warm-up samples, the end screen). */
const ROUND_SLACK = 10 * TICK_RATE;

interface Props {
  params: Promise<{ matchId: string }>;
}

/**
 * GET /api/matches/[matchId]/notes?round=N[&share=token]: the team's moments
 * plus the viewer's own old notes, for one round or the whole match. A moment
 * link sees its author's notes of the seconds it plays; see note-access.ts.
 */
export async function GET(req: Request, { params }: Props) {
  const { matchId } = await params;
  const access = await getMatchAccess(req, matchId);
  if (!access) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const raw = new URL(req.url).searchParams.get("round");
  const round = raw ? parseRoundParam(raw) : access.round;
  if (raw && round == null) return NextResponse.json({ error: "Invalid round" }, { status: 400 });
  if (round != null && !roundAllowed(access, round)) return NextResponse.json({ error: "Not found" }, { status: 404 });

  if (access.demo || access.shareId) {
    const share = access.shareId
      ? await prisma.share.findUnique({ where: { id: access.shareId }, select: { kind: true, roundNumber: true, tick: true } })
      : null;
    const allowed = publicNotesAllowed({ demo: access.demo === true, shareKind: share?.kind ?? null });
    const at = share?.roundNumber != null && share.tick != null ? { round: share.roundNumber, tick: share.tick } : null;
    const notes = allowed && at ? await loadPublicNotes(prisma, matchId, access.uploaderId, at) : [];
    return NextResponse.json({ notes });
  }

  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const audience = await loadAudience(prisma, session.user.id, matchId);
  return NextResponse.json({ notes: await loadNotes(prisma, matchId, audience, { round }) });
}

/** POST /api/matches/[matchId]/notes: a new moment, for the team when the match is the team's. */
export async function POST(req: Request, { params }: Props) {
  const { matchId } = await params;
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;
  const limited = await rateLimit("write", userId);
  if (limited) return limited;

  const audience = await loadAudience(prisma, userId, matchId);
  if (audience.kind === "none") return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = newNoteSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Invalid note" }, { status: 400 });
  const { round, tick, text, drawing } = body.data;

  // Never from the request: the team is the one this match belongs to.
  const teamId = audience.kind === "team" ? audience.teamId : null;
  const [roundRow, count] = await Promise.all([
    prisma.round.findUnique({ where: { matchId_number: { matchId, number: round } }, select: { startTick: true, endTick: true } }),
    prisma.mapNote.count({ where: { matchId, ...(teamId ? { teamId } : { userId }) } }),
  ]);
  if (!roundRow) return NextResponse.json({ error: "Round not found" }, { status: 400 });
  if (tick < roundRow.startTick - ROUND_SLACK || tick > roundRow.endTick + ROUND_SLACK) {
    return NextResponse.json({ error: "Moment outside round" }, { status: 400 });
  }
  if (count >= MAX_NOTES_PER_MATCH) return NextResponse.json({ error: "Too many notes" }, { status: 409 });

  const at = drawingAnchor(drawing.shapes) ?? { x: 0, y: 0 };
  const { id } = await prisma.mapNote.create({
    data: { userId, matchId, teamId, roundNumber: round, tick, x: at.x, y: at.y, text, drawing },
    select: { id: true },
  });
  const [note] = await loadNotes(prisma, matchId, audience, { id });
  if (teamId) await announceNotes(matchId, teamId);
  return NextResponse.json({ note });
}
