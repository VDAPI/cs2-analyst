/**
 * Replay notes ("momenty"): who may read, write and delete them, the note
 * schema and its limits, and the geometry of strokes. No database needed.
 * Run: npx tsx --tsconfig tsconfig.json scripts/test-replay-notes.ts
 */
import {
  canDeleteNote,
  canSeeNote,
  canShareNote,
  canWriteNotes,
  notesAudience,
  publicNotesAllowed,
  seesUnseenBy,
} from "@/lib/replay/note-access";
import {
  countPoints,
  drawingAnchor,
  MAX_DRAWING_POINTS,
  MAX_NOTE_TEXT,
  MAX_POINTS,
  newNoteSchema,
  noteShapes,
  parseDrawing,
  type NoteShape,
} from "@/lib/replay/notes";
import { curveThrough, finishArrow, finishShape, finishStroke, noteAlpha, simplify, type Pt } from "@/lib/replay/sketch";
import { bodyLimitFor } from "@/lib/security/body-limit";
import { nextStep, orderNotes } from "@/components/replay/notes/order";

const checks: [string, boolean][] = [];
const check = (label: string, ok: boolean) => checks.push([label, ok]);

// ─── Access ────────────────────────────────────────────────
const team = (userId: string, role: "OWNER" | "COACH" | "PLAYER", isUploader = false) =>
  notesAudience({ userId, isUploader, team: { id: "T1", name: "Team", role } });
const player = team("ann", "PLAYER");
const coach = team("kuba", "COACH");
const owner = team("pov", "OWNER", true);
const alone = notesAudience({ userId: "pov", isUploader: true, team: null });
const stranger = notesAudience({ userId: "x", isUploader: false, team: null });

const teamNote = { userId: "ann", teamId: "T1" };
const oldNote = { userId: "pov", teamId: null };

check("every member writes in a team match", [player, coach, owner].every(canWriteNotes));
check("the uploader writes without a team", alone.kind === "own" && canWriteNotes(alone));
check("a rival's match, a pro demo or a stranger's: no writing", !canWriteNotes(stranger) && !canWriteNotes(notesAudience(null)));
check("every member sees a team note", [player, coach, owner].every((a) => canSeeNote(teamNote, a)));
check("another team's note stays in that team", !canSeeNote({ userId: "zed", teamId: "T2" }, owner));
check("an old note is its author's only, also in the team", canSeeNote(oldNote, owner) && !canSeeNote(oldNote, coach) && !canSeeNote(oldNote, player));
check("an uploader outside the team sees only their own notes", canSeeNote({ userId: "pov", teamId: "T1" }, alone) && !canSeeNote(teamNote, alone));
check("nobody else sees anything", !canSeeNote(teamNote, stranger) && !canSeeNote(oldNote, stranger));

check("the author deletes", canDeleteNote(teamNote, "ann", "PLAYER"));
check("the coach and the owner delete", canDeleteNote(teamNote, "kuba", "COACH") && canDeleteNote(teamNote, "pov", "OWNER"));
check("another player does not", !canDeleteNote(teamNote, "bob", "PLAYER"));
check("someone outside the team does not", !canDeleteNote(teamNote, "x", null));
check("a coach never deletes a private note", !canDeleteNote(oldNote, "kuba", "COACH") && !canDeleteNote(oldNote, "kuba", null));

check("only the author shares an old note", canShareNote(oldNote, owner) && !canShareNote(oldNote, coach));
check("nothing to share twice or without a team", !canShareNote({ userId: "pov", teamId: "T1" }, owner) && !canShareNote(oldNote, alone));
check("who hasn't watched: coach and owner only", seesUnseenBy(coach) && seesUnseenBy(owner) && !seesUnseenBy(player) && !seesUnseenBy(alone));

const link = { demo: false, shareKind: "moment", sharedBy: "pov", uploaderId: "pov" };
check("moment and clip links show the uploader's notes", publicNotesAllowed(link) && publicNotesAllowed({ ...link, shareKind: "clip" }));
check("a teammate's link doesn't open the uploader's notes", !publicNotesAllowed({ ...link, sharedBy: "ann" }));
check("report links and /demo show none", !publicNotesAllowed({ ...link, shareKind: "report" }) && !publicNotesAllowed({ ...link, demo: true }));

// ─── Schema ────────────────────────────────────────────────
const arrow: NoteShape = { type: "arrow", color: "ct", points: [[0, 0], [100, 50]] };
const pin: NoteShape = { type: "pin", color: "lime", at: [7, 8] };
const drawing = (shapes: NoteShape[]) => ({ v: 1 as const, shapes });
const note = (text: string, shapes: NoteShape[]) => newNoteSchema.safeParse({ round: 5, tick: 100, text, drawing: drawing(shapes) });

check("a sentence, a drawing or both", note("a", []).success && note("", [arrow]).success && note("a", [arrow]).success);
check("nothing at all is refused", !note("", []).success && !note("  \n ", []).success);
check("one line, no control characters", note(" a\u0000b\nc ", []).data?.text === "a b c");
check(`text up to ${MAX_NOTE_TEXT}`, note("x".repeat(MAX_NOTE_TEXT), []).success && !note("x".repeat(MAX_NOTE_TEXT + 1), []).success);
check("a team id in the request is dropped", !("teamId" in (newNoteSchema.parse({ round: 1, tick: 1, text: "a", drawing: drawing([]), teamId: "T9" }) as object)));
check("coordinates off the world are refused", !note("", [{ ...arrow, points: [[0, 0], [1e9, 0]] }]).success);
check("not a number is refused", !note("", [{ type: "pin", color: "lime", at: [Number.NaN, 0] }]).success);
check("unknown colour is refused", !newNoteSchema.safeParse({ round: 1, tick: 1, drawing: { v: 1, shapes: [{ ...arrow, color: "pink" }] } }).success);
const long = (n: number): NoteShape => ({ type: "pen", color: "t", points: Array.from({ length: n }, (_, i): Pt => [-12345 - i, -12345 + i]) });
check("a stroke over the point limit is refused", !note("", [long(MAX_POINTS + 1)]).success);
check("a drawing over the total is refused", !note("", Array.from({ length: 10 }, () => long(MAX_POINTS))).success);
const full = Array.from({ length: Math.floor(MAX_DRAWING_POINTS / 40) }, () => long(40));
const body = JSON.stringify({ round: 1, tick: 1, text: "ą".repeat(MAX_NOTE_TEXT), drawing: drawing(full) });
check("the fullest drawing fits the request limit", note("", full).success && Buffer.byteLength(body) < (bodyLimitFor("/api/matches/x/notes") ?? Infinity) / 2);

check("anchor: pin, arrow tip, middle of a stroke, none", [
  drawingAnchor([arrow, pin])?.x === 7,
  drawingAnchor([long(3), arrow])?.x === 100,
  drawingAnchor([long(3)])?.x === -12346,
  drawingAnchor([]) === null,
].every(Boolean));
check("old pins keep their place", noteShapes({ x: 3, y: 4, drawing: null })[0].type === "pin" && noteShapes({ x: 0, y: 0, drawing: drawing([]) }).length === 0);
check("unreadable stored drawing is no crash", parseDrawing({ v: 9 }) === null && parseDrawing(null) === null);

// ─── Geometry ──────────────────────────────────────────────
const UNIT = 5; // world units per CSS pixel, Mirage on a laptop
const shaky = (n: number, f: (t: number) => Pt): Pt[] =>
  Array.from({ length: n }, (_, i) => {
    const [x, y] = f(i / (n - 1));
    return [x + Math.sin(i * 2.1) * UNIT, y + Math.cos(i * 1.7) * UNIT];
  });
const straight = shaky(80, (t) => [t * 1000, t * 400]);
const bend = shaky(120, (t) => [Math.sin(t * Math.PI) * 600, t * 1200]);

check("a nearly straight drag is a straight arrow", finishArrow(straight, UNIT)?.length === 2);
const curved = finishArrow(bend, UNIT);
check("a bent drag keeps its way", !!curved && curved.length > 2 && curved.length < 40);
check("the ends stay where the hand was", !!curved && Math.hypot(curved[0][0] - bend[0][0], curved[0][1] - bend[0][1]) < 1);
check("a tap is not a line", finishArrow([[0, 0], [3, 3]], UNIT) === null && finishStroke([[0, 0], [3, 3]], UNIT) === null && finishArrow([[0, 0]], UNIT) === null);
const circle = shaky(200, (t) => [Math.cos(t * 6.28) * 300, Math.sin(t * 6.28) * 300]);
const ring = finishStroke(circle, UNIT);
check("a pen circle stays round with few points", !!ring && ring.length < 60 && ring.every((p) => Math.abs(Math.hypot(p[0], p[1]) - 300) < 6 * UNIT));
const scribble = Array.from({ length: 5000 }, (_, i): Pt => [Math.sin(i * 0.9) * 4000, Math.cos(i * 0.37) * 4000]);
const packed = finishStroke(scribble, UNIT);
check(`a long scribble fits ${MAX_POINTS} points`, !!packed && packed.length <= MAX_POINTS && packed.length > 1);
check("simplify never drops the ends", simplify([[0, 0], [1, 0], [2, 0]], 1).length === 2);

let shapes: NoteShape[] = [];
for (let i = 0; i < 60; i++) {
  const s = finishShape("pen", "red", scribble, UNIT, shapes);
  if (s) shapes = [...shapes, s];
}
check("a full sketch still saves", countPoints(shapes) <= MAX_DRAWING_POINTS && note("", shapes).success);
check("a pin lands where the finger lifts", JSON.stringify(finishShape("pin", "t", [[0, 0], [10.4, 20.6]], UNIT, [])) === '{"type":"pin","color":"t","at":[10,21]}');

const curve = curveThrough([[0, 0], [10, 0], [10, 0], [10, 10]]);
check("curve with a doubled point is finite", curve.length === 3 && curve.every((s) => [...s.c1, ...s.c2, ...s.to].every(Number.isFinite)));

check("on the map for 3 s either side", noteAlpha(1000, 1000) === 1 && noteAlpha(1000, 1000 + 150) === 1 && noteAlpha(1000, 1000 + 192) === 0 && noteAlpha(1000, 700) === 0);
check("fades at the ends", noteAlpha(1000, 1000 + 185) > 0 && noteAlpha(1000, 1000 + 185) < 1);

// ─── Order: one after another ──────────────────────────────
const n = (id: string, roundNumber: number, tick: number, seen = true) => ({ id, roundNumber, tick, seen, createdAt: id });
const list = orderNotes([n("c", 3, 900), n("a", 2, 100), n("b", 3, 800, false)]);
check("by round, then moment", list.map((x) => x.id).join("") === "abc");
check("starts at the first unseen", nextStep(list, null, 1)?.id === "b");
check("starts at the first when all are seen", nextStep([n("a", 1, 1), n("b", 1, 2)], null, 1)?.id === "a");
check("goes on and back", nextStep(list, "b", 1)?.id === "c" && nextStep(list, "b", -1)?.id === "a");
check("stops at the ends", nextStep(list, "c", 1) === null && nextStep(list, "a", -1) === null && nextStep([], null, 1) === null);

let failed = 0;
for (const [label, ok] of checks) {
  if (!ok) failed++;
  console.log(`${ok ? "✓" : "✗"} ${label}`);
}
console.log(`\n${checks.length - failed}/${checks.length} checks passed`);
if (failed) process.exit(1);
