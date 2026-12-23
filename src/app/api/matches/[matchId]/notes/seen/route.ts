import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { seenNotesSchema } from "@/lib/replay/note-schema";
import { loadAudience } from "@/lib/replay/notes-load";
import { rateLimit } from "@/lib/security/rate-limit-http";

/** POST /api/matches/[matchId]/notes/seen { ids }: the viewer watched these team moments. */
export async function POST(req: Request, { params }: { params: Promise<{ matchId: string }> }) {
  const { matchId } = await params;
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;
  const limited = await rateLimit("write", userId);
  if (limited) return limited;
  const body = seenNotesSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  const audience = await loadAudience(prisma, userId, matchId);
  if (audience.kind !== "team") return NextResponse.json({ error: "Not found" }, { status: 404 });
  const notes = await prisma.mapNote.findMany({
    where: { id: { in: body.data.ids }, matchId, teamId: audience.teamId, userId: { not: userId } },
    select: { id: true },
  });
  await prisma.mapNoteView.createMany({ data: notes.map((n) => ({ noteId: n.id, userId })), skipDuplicates: true });
  return NextResponse.json({ ok: true });
}
