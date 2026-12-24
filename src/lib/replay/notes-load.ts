/** Notes of a match from the DB, shaped for one viewer. Server only. */
import type { MapNote, Prisma, PrismaClient } from "@prisma/client";
import { clockSeconds, freezeEndTick } from "./clock";
import { canDeleteNote, notesAudience, seesUnseenBy, type NotesAudience } from "./note-access";
import { parseDrawing } from "./note-schema";
import { noteShapes, type ReplayNote } from "./notes";
import { decodeRoundTicks, subsampleFrames } from "./round-ticks";
import { getReplayViewer } from "./viewer-context";
import { TICK_RATE, type ReplayBombEvent } from "./types";
import { MOMENT_CLIP } from "@/lib/sharing/share";

/** Per match and team (or author). */
export const MAX_NOTES_PER_MATCH = 200;
/** Same samples as the player reads, so both find the same end of freeze time. */
const PLAYER_INTERVAL = 8;

export async function loadAudience(prisma: PrismaClient, userId: string, matchId: string): Promise<NotesAudience> {
  return notesAudience(await getReplayViewer(prisma, userId, matchId));
}

/** `canSeeNote` as a query. */
export function visibleNotesWhere(a: Exclude<NotesAudience, { kind: "none" }>): Prisma.MapNoteWhereInput {
  return a.kind === "team"
    ? { OR: [{ teamId: a.teamId }, { teamId: null, userId: a.userId }] }
    : { userId: a.userId };
}

/** End of freeze time per round: found by decoding its frames, so it is kept (a round never changes). */
const freezeEnds = new Map<string, number>();
const FREEZE_CACHE = 2000;
/** Rounds decoded in one go; other requests get their turn in between. */
const DECODE_BATCH = 10;

/** End of freeze time of each round, by its id. */
export async function freezeEndsOf(prisma: PrismaClient, rounds: Array<{ id: string; startTick: number }>): Promise<Map<string, number>> {
  const missing = rounds.filter((r) => !freezeEnds.has(r.id));
  const out = new Map(rounds.flatMap((r) => (freezeEnds.has(r.id) ? [[r.id, freezeEnds.get(r.id)!] as const] : [])));
  for (let n = 0; n < missing.length; n += DECODE_BATCH) {
    const batch = missing.slice(n, n + DECODE_BATCH);
    const blobs = await prisma.roundTicks.findMany({ where: { roundId: { in: batch.map((r) => r.id) } } });
    const byRound = new Map(blobs.map((b) => [b.roundId, b]));
    for (const r of batch) {
      const blob = byRound.get(r.id);
      const frames = blob ? subsampleFrames(decodeRoundTicks(blob), Math.max(1, Math.round(PLAYER_INTERVAL / blob.interval))) : [];
      const end = freezeEndTick(frames, r.startTick);
      out.set(r.id, end);
      if (freezeEnds.size >= FREEZE_CACHE) freezeEnds.delete(freezeEnds.keys().next().value as string);
      freezeEnds.set(r.id, end);
    }
  }
  return out;
}

export async function clockByNote(
  prisma: PrismaClient,
  matchId: string,
  notes: Pick<MapNote, "id" | "roundNumber" | "tick">[]
): Promise<Map<string, number>> {
  const numbers = [...new Set(notes.map((n) => n.roundNumber))];
  if (numbers.length === 0) return new Map();
  const rounds = await prisma.round.findMany({
    where: { matchId, number: { in: numbers } },
    select: {
      id: true,
      number: true,
      startTick: true,
      bombs: { where: { type: "PLANTED" }, orderBy: { tick: "asc" }, take: 1, select: { tick: true, posX: true, posY: true, posZ: true } },
    },
  });
  const ends = await freezeEndsOf(prisma, rounds);
  const byNumber = new Map(
    rounds.map((r) => {
      const bombEvents: ReplayBombEvent[] = r.bombs.map((b) => ({ tick: b.tick, type: "PLANTED", x: b.posX, y: b.posY, z: b.posZ, site: null }));
      return [r.number, { bombEvents, freezeEnd: ends.get(r.id) ?? r.startTick }] as const;
    })
  );
  return new Map(
    notes.map((n) => {
      const round = byNumber.get(n.roundNumber);
      return [n.id, round ? clockSeconds(round, n.tick) : 0] as const;
    })
  );
}

const ORDER = [{ roundNumber: "asc" }, { tick: "asc" }, { createdAt: "asc" }] satisfies Prisma.MapNoteOrderByWithRelationInput[];

/** The viewer's notes: the team's moments and their own old ones. */
export async function loadNotes(
  prisma: PrismaClient,
  matchId: string,
  a: NotesAudience,
  filter: { round?: number | null; id?: string } = {}
): Promise<ReplayNote[]> {
  if (a.kind === "none") return [];
  const [rows, members, players] = await Promise.all([
    prisma.mapNote.findMany({
      where: {
        matchId,
        ...(filter.round != null ? { roundNumber: filter.round } : {}),
        ...(filter.id ? { id: filter.id } : {}),
        ...visibleNotesWhere(a),
      },
      orderBy: ORDER,
      include: { user: { select: { name: true } }, views: { select: { userId: true } } },
    }),
    a.kind === "team"
      ? prisma.teamMember.findMany({
          where: { teamId: a.teamId },
          orderBy: { joinedAt: "asc" },
          select: { userId: true, steamId: true, user: { select: { name: true, steamId: true } } },
        })
      : [],
    a.kind === "team" ? prisma.matchPlayer.findMany({ where: { matchId }, select: { steamId: true, name: true } }) : [],
  ]);

  // People are called what the map calls them; the coach by the account's name.
  const nick = new Map(players.map((p) => [p.steamId, p.name]));
  const names = new Map(
    members.map((m) => [m.userId, nick.get(m.steamId ?? "") ?? nick.get(m.user.steamId ?? "") ?? m.user.name ?? ""])
  );
  const clocks = await clockByNote(prisma, matchId, rows);
  const role = a.kind === "team" ? a.role : null;

  return rows.map((n) => {
    const shared = a.kind === "team" && n.teamId === a.teamId;
    const seenBy = new Set(n.views.map((v) => v.userId));
    return {
      id: n.id,
      roundNumber: n.roundNumber,
      tick: n.tick,
      x: n.x,
      y: n.y,
      text: n.text,
      drawing: parseDrawing(n.drawing),
      clock: clocks.get(n.id) ?? 0,
      shared,
      author: { id: n.userId, name: names.get(n.userId) || n.user.name || "" },
      createdAt: n.createdAt.toISOString(),
      canDelete: canDeleteNote(n, a.userId, shared ? role : null),
      seen: !shared || n.userId === a.userId || seenBy.has(a.userId),
      ...(shared && seesUnseenBy(a)
        ? {
            unseenBy: members
              .filter((m) => m.userId !== n.userId && m.userId !== a.userId && !seenBy.has(m.userId))
              .map((m) => names.get(m.userId) ?? ""),
          }
        : {}),
    };
  });
}

/** One line of a moment link's list, and its pin on the map when something was drawn: nothing the page doesn't show. */
export interface PublicNote {
  id: string;
  tick: number;
  clock: number;
  text: string;
  pin: { x: number; y: number } | null;
}

/**
 * Notes a moment link shows: its author's own, inside the seconds the link
 * plays, so a note made elsewhere in the round never gets out with it.
 * A drawing without a sentence has nothing to say there.
 */
export async function loadPublicNotes(prisma: PrismaClient, matchId: string, authorId: string, at: { round: number; tick: number }): Promise<PublicNote[]> {
  const rows = await prisma.mapNote.findMany({
    where: {
      matchId,
      userId: authorId,
      roundNumber: at.round,
      text: { not: "" },
      tick: { gte: Math.floor(at.tick - MOMENT_CLIP.before * TICK_RATE), lte: Math.ceil(at.tick + MOMENT_CLIP.after * TICK_RATE) },
    },
    orderBy: ORDER,
  });
  const clocks = await clockByNote(prisma, matchId, rows);
  return rows.map((n) => ({
    id: n.id,
    tick: n.tick,
    clock: clocks.get(n.id) ?? 0,
    text: n.text,
    pin: noteShapes({ x: n.x, y: n.y, drawing: parseDrawing(n.drawing) }).length ? { x: n.x, y: n.y } : null,
  }));
}
