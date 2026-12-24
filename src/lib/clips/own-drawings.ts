/**
 * Whose drawings a public clip may carry: only its author's. A teammate's
 * note never leaves the team (`note-access.ts`). Checked when a link is made
 * and again on every read, because links made before 2026-12-24 took the
 * whole team's notes of the round. Server only; `npm run test:social`.
 */
import { isDeepStrictEqual } from "node:util";
import type { MapNote, PrismaClient } from "@prisma/client";
import { parseDrawing } from "@/lib/replay/note-schema";
import { noteShapes } from "@/lib/replay/notes";
import type { ClipDrawing, ClipShare } from "./clip";

export type StoredNote = Pick<MapNote, "userId" | "tick" | "x" | "y" | "text" | "drawing">;

/**
 * What stays: a drawing that is one of the author's notes (with the sentence
 * as it is stored), and a sketch. A sketch has no sentence, so words that
 * aren't the author's note go away together with their drawing.
 */
export function ownDrawings(drawings: readonly ClipDrawing[], notes: readonly StoredNote[], authorId: string): ClipDrawing[] {
  const stored = notes.map((n) => ({ own: n.userId === authorId, tick: n.tick, text: n.text, shapes: noteShapes({ x: n.x, y: n.y, drawing: parseDrawing(n.drawing) }) }));
  return drawings.flatMap(({ tick, shapes, text }) => {
    const same = stored.filter((n) => n.tick === tick && isDeepStrictEqual(n.shapes, shapes));
    const mine = same.find((n) => n.own && n.text === (text ?? "")) ?? same.find((n) => n.own);
    if (mine) return [{ tick, shapes, ...(mine.text && { text: mine.text }) }];
    return same.length || text ? [] : [{ tick, shapes }];
  });
}

/** The clip with its author's drawings only. */
export async function withOwnDrawings(prisma: PrismaClient, clip: ClipShare, of: { matchId: string; round: number; authorId: string }): Promise<ClipShare> {
  if (!clip.drawings) return clip;
  const { drawings, ...rest } = clip;
  const notes = await prisma.mapNote.findMany({
    where: { matchId: of.matchId, roundNumber: of.round },
    select: { userId: true, tick: true, x: true, y: true, text: true, drawing: true },
  });
  const own = ownDrawings(drawings, notes, of.authorId);
  return own.length ? { ...rest, drawings: own } : rest;
}
