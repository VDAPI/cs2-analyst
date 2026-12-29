/**
 * Whose drawings a public clip may carry: only its author's. A teammate's
 * note never leaves the team (`note-access.ts`). Checked when a link is made
 * (which marks it `checked`) and again on every read. Server only;
 * `npm run test:social`.
 */
import { isDeepStrictEqual } from "node:util";
import type { MapNote, PrismaClient } from "@prisma/client";
import { parseDrawing } from "@/lib/replay/note-schema";
import { noteShapes } from "@/lib/replay/notes";
import type { ClipDrawing, ClipShare } from "./clip";

export type StoredNote = Pick<MapNote, "userId" | "tick" | "x" | "y" | "text" | "drawing">;

/**
 * What stays: a drawing that is one of the author's notes, and a sketch. The
 * sentence stays only while it is still the note's own: a link never shows
 * words written after it was made, nor words its author has changed since. A
 * sketch has no sentence, so words that aren't the author's note go away
 * together with their drawing. `sketches: false` when nobody checked them.
 */
export function ownDrawings(drawings: readonly ClipDrawing[], notes: readonly StoredNote[], authorId: string, { sketches = true } = {}): ClipDrawing[] {
  const stored = notes.map((n) => ({ own: n.userId === authorId, tick: n.tick, text: n.text, shapes: noteShapes({ x: n.x, y: n.y, drawing: parseDrawing(n.drawing) }) }));
  return drawings.flatMap(({ tick, shapes, text }) => {
    const same = stored.filter((n) => n.tick === tick && isDeepStrictEqual(n.shapes, shapes));
    const mine = same.filter((n) => n.own);
    if (mine.length) return [{ tick, shapes, ...(text && mine.some((n) => n.text === text) && { text }) }];
    return same.length || text || !sketches ? [] : [{ tick, shapes }];
  });
}

/**
 * The clip with its author's drawings only. Links made before 2026-12-24 took
 * the whole team's drawings and aren't `checked`: there a drawing that is no
 * longer anybody's note may be a teammate's deleted one, so it stays out.
 */
export async function withOwnDrawings(prisma: PrismaClient, clip: ClipShare, of: { matchId: string; round: number; authorId: string; making?: boolean }): Promise<ClipShare> {
  const { drawings, checked, ...rest } = clip;
  if (!drawings) return rest;
  const notes = await prisma.mapNote.findMany({
    where: { matchId: of.matchId, roundNumber: of.round },
    select: { userId: true, tick: true, x: true, y: true, text: true, drawing: true },
  });
  const own = ownDrawings(drawings, notes, of.authorId, { sketches: of.making || checked === true });
  return own.length ? { ...rest, drawings: own, checked: true } : rest;
}
