import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { announceNotes } from "@/lib/live/session";
import { canDeleteNote, canShareNote } from "@/lib/replay/note-access";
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

/** PATCH /api/matches/[matchId]/notes/[noteId]: the author shares an old private note with the team. */
export async function PATCH(_req: Request, { params }: Props) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;
  const limited = await rateLimit("write", userId);
  if (limited) return limited;

  const { matchId, noteId } = await params;
  const [note, audience] = await Promise.all([
    prisma.mapNote.findFirst({ where: { id: noteId, matchId }, select: { userId: true, teamId: true } }),
    loadAudience(prisma, userId, matchId),
  ]);
  if (!note || audience.kind !== "team" || !canShareNote(note, audience)) return notFound();
  const count = await prisma.mapNote.count({ where: { matchId, teamId: audience.teamId } });
  if (count >= MAX_NOTES_PER_MATCH) return NextResponse.json({ error: "Too many notes" }, { status: 409 });
  await prisma.mapNote.update({ where: { id: noteId }, data: { teamId: audience.teamId } });
  await announceNotes(matchId, audience.teamId);
  const [saved] = await loadNotes(prisma, matchId, audience, { id: noteId });
  return NextResponse.json({ note: saved });
}
