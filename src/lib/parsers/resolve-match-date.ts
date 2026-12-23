/** The match date of one upload, from the sources in match-date.ts. */
import type { PrismaClient } from "@prisma/client";
import { getMatchRoom } from "../faceit/api";
import { faceitIdFromFileName, pickMatchDate } from "./match-date";

/**
 * `online`: ask FACEIT about a demo whose file name holds a match id that
 * isn't in anyone's history yet (needs FACEIT_API_KEY; failures are ignored).
 */
export async function resolveMatchDate(
  prisma: PrismaClient,
  uploadId: string,
  { online = true }: { online?: boolean } = {}
): Promise<Date> {
  const upload = await prisma.demoUpload.findUniqueOrThrow({
    where: { id: uploadId },
    select: { fileName: true, faceitMatchId: true, playedAt: true, createdAt: true },
  });
  const faceitId = upload.faceitMatchId ?? faceitIdFromFileName(upload.fileName);
  return pickMatchDate({
    faceitDate: faceitId ? await faceitDate(prisma, faceitId, online) : null,
    fileName: upload.fileName,
    playedAt: upload.playedAt,
    uploadedAt: upload.createdAt,
  });
}

async function faceitDate(prisma: PrismaClient, faceitMatchId: string, online: boolean): Promise<Date | null> {
  const known = await prisma.faceitMatch.findFirst({ where: { faceitMatchId }, select: { date: true } });
  if (known) return known.date;
  if (!online || !process.env.FACEIT_API_KEY) return null;
  try {
    const room = await getMatchRoom(faceitMatchId);
    const s = room.finished_at ?? room.started_at;
    return s ? new Date(s * 1000) : null;
  } catch (err) {
    console.warn(`[match-date] FACEIT room ${faceitMatchId} unavailable:`, err instanceof Error ? err.message : err);
    return null;
  }
}
