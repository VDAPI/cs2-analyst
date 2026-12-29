import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { announceNotes } from "@/lib/live/session";
import { canDeleteNote, canEditNote, canShareNote } from "@/lib/replay/note-access";
import { noteSchema, parseDrawing } from "@/lib/replay/note-schema";
import { drawingAnchor, textLimit } from "@/lib/replay/notes";
import { loadAudience, loadNotes, MAX_NOTES_PER_MATCH } from "@/lib/replay/notes-load";
import { rateLimit } from "@/lib/security/rate-limit-http";

interface Props {
  params: Promise<{ matchId: string; noteId: string }>;
}

const notFound = () => NextResponse.json({ error: "Not found" }, { status: 404 });

/** DELETE /api/matches/[matchId]/notes/[noteId]: the author, or the coach / owner of its team. */
export async function DELETE(_req: Request, { params }: Props) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;
  const limited = await rateLimit("write", userId);
  if (limited) return limited;

  const { matchId, noteId } = await params;
  const note = await prisma.mapNote.findFirst({ where: { id: noteId, matchId }, select: { userId: true, teamId: true } });
  if (!note) return notFound();
  const member = note.teamId
    ? await prisma.teamMember.findFirst({ where: { teamId: note.teamId, userId }, select: { role: true } })
    : null;
  if (!canDeleteNote(note, userId, member?.role ?? null)) return notFound();
  await prisma.mapNote.deleteMany({ where: { id: noteId, matchId } });
  if (note.teamId) await announceNotes(matchId, note.teamId);
  return NextResponse.json({ ok: true });
}

/**
 * PATCH /api/matches/[matchId]/notes/[noteId], only the author. With a body
 * (the same as for a new note): new words and drawing, unseen again; the moment stays.
 * Without one: shares an old private note with the team.
 */
export async function PATCH(req: Request, { params }: Props) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;
  const limited = await rateLimit("write", userId);
  if (limited) return limited;

  const { matchId, noteId } = await params;
  const [note, audience, raw] = await Promise.all([
    prisma.mapNote.findFirst({ where: { id: noteId, matchId }, select: { userId: true, teamId: true, text: true, drawing: true } }),
    loadAudience(prisma, userId, matchId),
    req.text(),
  ]);
  if (!note) return notFound();

  if (raw) {
    if (!canEditNote(note, audience)) return notFound();
    const body = noteSchema(textLimit(note.text)).safeParse(parseJson(raw));
    if (!body.success) return NextResponse.json({ error: "Invalid note" }, { status: 400 });
    const { text, drawing } = body.data;
    const at = drawingAnchor(drawing.shapes) ?? { x: 0, y: 0 };
    const changed = text !== note.text || JSON.stringify(drawing) !== JSON.stringify(parseDrawing(note.drawing));
    // New content is new to the team: who watched the old one hasn't seen this.
    await prisma.mapNote.update({ where: { id: noteId }, data: { text, drawing, x: at.x, y: at.y, ...(changed && { views: { deleteMany: {} } }) } });
    if (note.teamId) await announceNotes(matchId, note.teamId);
  } else {
    if (audience.kind !== "team" || !canShareNote(note, audience)) return notFound();
    const count = await prisma.mapNote.count({ where: { matchId, teamId: audience.teamId } });
    if (count >= MAX_NOTES_PER_MATCH) return NextResponse.json({ error: "Too many notes" }, { status: 409 });
    await prisma.mapNote.update({ where: { id: noteId }, data: { teamId: audience.teamId } });
    await announceNotes(matchId, audience.teamId);
  }
  const [saved] = await loadNotes(prisma, matchId, audience, { id: noteId });
  return NextResponse.json({ note: saved });
}

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
