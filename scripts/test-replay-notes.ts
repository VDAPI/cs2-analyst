/**
 * Replay notes ("momenty"): who may read, write and delete them, the note
 * schema and its limits, and the geometry of strokes. No database needed.
 * Run: npx tsx --tsconfig tsconfig.json scripts/test-replay-notes.ts
 */
import {
  canDeleteNote,
  canEditNote,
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
  MAX_NEW_TEXT,
  MAX_POINTS,
  noteShapes,
  textLimit,
  type NoteShape,
  type ReplayNote,
} from "@/lib/replay/notes";
import { newNoteSchema, noteSchema, parseDrawing } from "@/lib/replay/note-schema";
import { curveThrough, noteAlpha, type Pt } from "@/lib/replay/sketch";
import { finishArrow, finishShape, finishStroke, simplify } from "@/lib/replay/stroke";
import { bodyLimitFor } from "@/lib/security/body-limit";
import { shapeCovers } from "@/components/replay/notes/draw-shapes";
import { notesFocus, type FocusInput } from "@/components/replay/notes/focus";
import { boxCovers, calmCorner, quietSide, quietSpot } from "@/components/replay/notes/quiet-side";
import { createNotesStore, newSketches, unsaved } from "@/components/replay/notes/notes-store";
import { nextStep, orderNotes, withSketches } from "@/components/replay/notes/order";
import { readUnsaved, storeUnsaved } from "@/components/replay/notes/unsaved";
import type { ReplayViewer } from "@/lib/replay/types";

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

check("only the author changes the words, a coach doesn't", canEditNote(teamNote, player) && !canEditNote(teamNote, coach) && !canEditNote(teamNote, owner));
check("an old private note is changed by its author", canEditNote(oldNote, owner) && canEditNote(oldNote, alone));
check("an author outside the team, or of another team's note, can't", !canEditNote({ userId: "x", teamId: "T1" }, stranger) && !canEditNote({ userId: "ann", teamId: "T2" }, player));

check("only the author shares an old note", canShareNote(oldNote, owner) && !canShareNote(oldNote, coach));
check("nothing to share twice or without a team", !canShareNote({ userId: "pov", teamId: "T1" }, owner) && !canShareNote(oldNote, alone));
check("who hasn't watched: coach and owner only", seesUnseenBy(coach) && seesUnseenBy(owner) && !seesUnseenBy(player) && !seesUnseenBy(alone));

const link = { demo: false, shareKind: "moment" };
check("moment links show their author's notes", publicNotesAllowed(link));
check("clip links, report links and /demo show none", !publicNotesAllowed({ ...link, shareKind: "clip" }) && !publicNotesAllowed({ ...link, shareKind: "report" }) && !publicNotesAllowed({ ...link, demo: true }));

// ─── Schema ────────────────────────────────────────────────
const arrow: NoteShape = { type: "arrow", color: "ct", points: [[0, 0], [100, 50]] };
const pin: NoteShape = { type: "pin", color: "lime", at: [7, 8] };
const drawing = (shapes: NoteShape[]) => ({ v: 1 as const, shapes });
const note = (text: string, shapes: NoteShape[]) => newNoteSchema.safeParse({ round: 5, tick: 100, text, drawing: drawing(shapes) });

check("a sentence, a drawing or both", note("a", []).success && note("", [arrow]).success && note("a", [arrow]).success);
check("nothing at all is refused", !note("", []).success && !note("  \n ", []).success);
check("one line, no control characters", note(" a\u0000b\nc ", []).data?.text === "a b c");
check(`text up to ${MAX_NEW_TEXT}`, note("x".repeat(MAX_NEW_TEXT), []).success && !note("x".repeat(MAX_NEW_TEXT + 1), []).success);
{
  const old = "x".repeat(270);
  const edit = (text: string) => noteSchema(textLimit(old)).safeParse({ round: 5, tick: 100, text, drawing: drawing([]) });
  check("a longer sentence from before is corrected without losing a letter, but doesn't grow", edit(old).data?.text === old && !edit(`${old}x`).success && textLimit("short") === MAX_NEW_TEXT);
}
check("a team id in the request is dropped", !("teamId" in (newNoteSchema.parse({ round: 1, tick: 1, text: "a", drawing: drawing([]), teamId: "T9" }) as object)));
check("coordinates off the world are refused", !note("", [{ ...arrow, points: [[0, 0], [1e9, 0]] }]).success);
check("not a number is refused", !note("", [{ type: "pin", color: "lime", at: [Number.NaN, 0] }]).success);
check("unknown colour is refused", !newNoteSchema.safeParse({ round: 1, tick: 1, drawing: { v: 1, shapes: [{ ...arrow, color: "pink" }] } }).success);
const long = (n: number): NoteShape => ({ type: "pen", color: "t", points: Array.from({ length: n }, (_, i): Pt => [-12345 - i, -12345 + i]) });
check("a stroke over the point limit is refused", !note("", [long(MAX_POINTS + 1)]).success);
check("a drawing over the total is refused", !note("", Array.from({ length: 10 }, () => long(MAX_POINTS))).success);
const full = Array.from({ length: Math.floor(MAX_DRAWING_POINTS / 40) }, () => long(40));
const body = JSON.stringify({ round: 1, tick: 1, text: "ą".repeat(MAX_NEW_TEXT), drawing: drawing(full) });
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

{
  const flat = (x: number, y: number) => ({ x, y });
  const way: Pt[] = [[0, 0], [300, 0], [300, 300]];
  const covers = shapeCovers([{ type: "arrow", color: "ct", points: way }], flat, 1);
  const gap = Math.max(...covers.slice(1).map((c, i) => Math.hypot(c.x - covers[i].x, c.y - covers[i].y)));
  check("labels keep off the whole arrow, both ends included", covers[0].x === 0 && covers.at(-1)?.y === 300 && gap < 24);
  check("a scribble stays cheap", shapeCovers([{ type: "pen", color: "ct", points: packed ?? [] }], flat, 1).length < 140);
}

// ─── The sentence over the map ─────────────────────────────
{
  const map = { w: 800, h: 600 };
  const box = { w: 300, h: 30 };
  const side = (...xs: number[]) => quietSide(xs.map((x) => ({ x, y: 580 })), map, box);
  check("the sentence stays in the middle when nobody stands there", side() === "center" && side(60, 740) === "center");
  check("it steps aside from a player at the bottom", side(400) === "left" && side(400, 100) === "right");
  check("somebody everywhere below: the top, unless buttons are there", side(400, 100, 700) === "top" && quietSide([100, 400, 700].map((x) => ({ x, y: 580 })), map, box, []) === "center");
  check("no better place at the top either: the middle", quietSide([...[100, 400, 700].map((x) => ({ x, y: 580 })), { x: 400, y: 20 }], map, box) === "center");
  check("a corner at the top when its middle is taken", quietSide([...[100, 400, 700].map((x) => ({ x, y: 580 })), { x: 270, y: 10 }], map, box, ["top", "top-right"]) === "top-right");
  const row = boxCovers("left", map, box);
  check("labels keep off the whole sentence", row[0].x - row[0].r === 0 && Math.abs(row[row.length - 1].x + 15 - 300) < 1e-6 && row.every((c, i) => c.y === 585 && (!i || c.x - row[i - 1].x <= 2 * c.r)));
  const arrow = [{ x: 380, y: 560, r: 7 }, { x: 400, y: 590, r: 7 }];
  const beside = (...shapes: { x: number; y: number; r: number }[][]) => quietSpot([], map, [box], () => [], shapes).side;
  check("the sentence keeps off its own drawing too", beside(arrow) === "left" && beside([{ x: 400, y: 400, r: 7 }]) === "center");
  const corner = (...spots: { x: number; y: number }[]) => calmCorner(spots, map, { w: 80, h: 32 }, ["top-left", "left", "right"]);
  check("the leader's mark: the first corner nobody walks through, else the calmest", corner() === "top-left" && corner({ x: 40, y: 20 }) === "left" && corner({ x: 40, y: 20 }, { x: 40, y: 20 }, { x: 40, y: 590 }, { x: 40, y: 590 }, { x: 780, y: 590 }) === "right");
  check("players higher up don't count", quietSide([{ x: 400, y: 300 }], map, box) === "center");
}

// ─── Which note stands out ─────────────────────────────────
{
  const at = (id: string, tick: number, author = "kuba") => ({ id, roundNumber: 3, tick, author: { id: author } });
  const notes = [at("a", 1000), at("b", 1000), at("c", 1100, "ann")];
  const own: FocusInput = { notes, activeId: null, sketch: null, drawing: false, leader: null };
  const now = { round: 3, tick: 1000, playing: false };
  const id = (s: Partial<FocusInput>, m: Partial<typeof now> & { onlyBy?: string } = {}) => notesFocus({ ...own, ...s }, { ...now, ...m }).noteId;
  check("one note stands out: the opened one, else the closest, none far away", id({ activeId: "b" }) === "b" && id({}) === "a" && id({}, { tick: 1080 }) === "c" && id({}, { tick: 5000 }) === null && id({}, { round: 4 }) === null);
  check("cutting a clip only one's own notes count", id({}, { tick: 1100, onlyBy: "kuba" }) === "a");
  const sketch = { noteId: null, round: 3, tick: 1010, shapes: [pin] };
  const waits = notesFocus({ ...own, sketch }, now);
  check("a drawing put away has the map while paused, not while playing or behind an opened note", waits.sketching && waits.noteId === null && id({ sketch }, { playing: true }) === "a" && id({ sketch, activeId: "b" }) === "b");
  const fix = notesFocus({ ...own, sketch: { ...sketch, noteId: "a" } }, now);
  check("a changed note put away leaves its saved version on the map", fix.noteId === "a" && !fix.sketching);
  const leader = { round: 3, note: "b" as string | null | undefined, drawing: false, shapes: [] };
  check("a viewer sees the leader's sentence, not their own nor the closest", id({ leader, activeId: "a" }) === "b");
  check("a note only the leader has, or none: no other sentence in its place", id({ leader: { ...leader, note: "x" } }) === null && id({ leader: { ...leader, note: null } }) === null);
  check("an older page of the leader says nothing: the closest one", id({ leader: { ...leader, note: undefined } }) === "a");
  const fixing = notesFocus({ ...own, leader: { ...leader, drawing: true } }, now);
  check("while the leader corrects a note its saved version is off the map", fixing.sketching && fixing.hidden === "b" && fixing.noteId === null);
}

// ─── Changing a saved note: nothing is lost on the way ─────
{
  const player = { userId: "kuba", isUploader: true, team: null } as unknown as ReplayViewer;
  const note = { id: "n1", roundNumber: 3, tick: 1000, clock: 75, text: "Idź schodami", drawing: { v: 1, shapes: [pin] }, shared: false, seen: true, createdAt: "1", author: { id: "kuba", name: "kuba" }, canDelete: true } as unknown as ReplayNote;
  const start = () => {
    const store = createNotesStore("m", player);
    store.setState({ notes: [note], status: "ready" });
    // The sketch only: this test has no playback.
    store.setState({ drawing: true, sketch: { id: "n1", noteId: "n1", round: 3, tick: 1000, clock: "1:15", shapes: [pin], text: note.text, maxText: 140, past: [] } });
    return store;
  };
  const same = start();
  same.getState().stopDrawing();
  check("a note opened and not changed leaves nothing behind", same.getState().sketch === null);
  const asIs = start();
  void asIs.getState().save();
  check("saving a note as it was only closes the tools, nothing is sent", !asIs.getState().saving && !asIs.getState().drawing && asIs.getState().sketch === null);
  const words = start();
  words.getState().setText("Idź schodami, nie sam");
  words.getState().stopDrawing();
  check("changed words survive leaving the tools (play, a jump, another round)", words.getState().sketch?.text === "Idź schodami, nie sam" && !words.getState().drawing);
  const shape = start();
  shape.getState().addShape(pin);
  shape.getState().stopDrawing();
  check("so does a changed drawing", shape.getState().sketch?.shapes.length === 2);
  shape.getState().undo();
  shape.getState().stopDrawing();
  check("taken back it is no change", shape.getState().sketch === null);
  const wordless = start();
  wordless.setState({ sketch: { ...wordless.getState().sketch!, id: "s1", noteId: null, text: "" } });
  check("a new drawing without words waits too, an empty sketch doesn't", unsaved(wordless.getState()).length === 1 && unsaved({ ...wordless.getState(), sketch: { ...wordless.getState().sketch!, shapes: [] } }).length === 0);
  const box = new Map<string, string>();
  Object.assign(globalThis, { localStorage: { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => box.set(k, v), removeItem: (k: string) => box.delete(k) } });
  const edited = start();
  edited.getState().addShape(pin);
  storeUnsaved("m", "kuba", unsaved(edited.getState()));
  const [back] = readUnsaved("m", "kuba");
  check("what nobody saved comes back after a reload, for this account and match only", back?.noteId === "n1" && back.shapes.length === 2 && readUnsaved("m", "ann").length === 0 && readUnsaved("x", "kuba").length === 0);
  const again = start();
  again.setState({ sketch: back });
  again.getState().addShape(pin);
  again.getState().undo();
  check("a drawing changed before the reload is still a change after an undo", unsaved(again.getState()).length === 1);
  storeUnsaved("m", "kuba", []);
  check("nothing waits: nothing kept", box.size === 0);
  box.set("cs2a:replay-unsaved:m:kuba", '{"v":1,"sketches":[{"id":1},null]}');
  check("broken data is ignored", readUnsaved("m", "kuba").length === 0);
  const film = start();
  film.setState({ drafts: [{ ...film.getState().sketch!, id: "s2", noteId: null }] });
  check("the map and the film have waiting drawings, never a change of a saved note", newSketches(film.getState()).map((s) => s.id).join() === "s2");
  const busy = start();
  busy.setState({ saving: true });
  busy.getState().setText("za późno");
  busy.getState().addShape(pin);
  check("nothing is added while it is being saved", busy.getState().sketch?.text === note.text && busy.getState().sketch?.shapes.length === 1);
}

// ─── Saving before the list came ───────────────────────────
async function early() {
  const saved = { id: "n1", roundNumber: 3, tick: 1000, clock: 75, text: "Stara", drawing: { v: 1, shapes: [pin] }, seen: true, createdAt: "1", author: { id: "kuba", name: "kuba" } } as unknown as ReplayNote;
  const calls: string[] = [];
  let online = true;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    calls.push(`${method} ${url.replace("/api/matches/m/notes", "")}`);
    if (!online) return new Response("{}", { status: 500 });
    return Response.json(method === "GET" ? { notes: [saved, { ...saved, id: "n2", createdAt: "2" }] } : { note: { ...saved, text: "Nowa" } });
  }) as typeof fetch;
  const open = () => {
    const store = createNotesStore("m", { userId: "kuba", isUploader: true, team: null } as unknown as ReplayViewer);
    store.setState({ drawing: true, sketch: { id: "n1", noteId: "n1", round: 3, tick: 1000, clock: "1:15", shapes: [pin], text: "Nowa", maxText: 140, past: [] } });
    return store;
  };
  const store = open();
  const ok = await store.getState().save();
  check("a changed note saved before the list came changes that note, and the list is whole", ok && calls.join() === "GET ,PATCH /n1" && store.getState().notes.length === 2 && store.getState().notes[0].text === "Nowa");
  online = false;
  const off = open();
  check("no list, no save: the sketch stays", !(await off.getState().save()) && off.getState().sketch?.text === "Nowa" && !off.getState().saving);
}

// ─── Order: one after another ──────────────────────────────
const n = (id: string, roundNumber: number, tick: number, seen = true) => ({ id, roundNumber, tick, seen, createdAt: id });
const list = orderNotes([n("c", 3, 900), n("a", 2, 100), n("b", 3, 800, false)]);
check("by round, then moment", list.map((x) => x.id).join("") === "abc");
check("starts at the first unseen", nextStep(list, null, 1)?.id === "b");
check("starts at the first when all are seen", nextStep([n("a", 1, 1), n("b", 1, 2)], null, 1)?.id === "a");
check("goes on and back", nextStep(list, "b", 1)?.id === "c" && nextStep(list, "b", -1)?.id === "a");
check("stops at the ends", nextStep(list, "c", 1) === null && nextStep(list, "a", -1) === null && nextStep([], null, 1) === null);

const rowIds = withSketches(list, [{ round: 9, tick: 1, id: "z" }, { round: 3, tick: 850, id: "y" }, { round: 1, tick: 5, id: "x" }]).map((r) => r.note?.id ?? r.sketch?.id);
check("unsaved sketches stand at their moments", rowIds.join("") === "xabycz");

async function main() {
await early();
let failed = 0;
for (const [label, ok] of checks) {
  if (!ok) failed++;
  console.log(`${ok ? "✓" : "✗"} ${label}`);
}
console.log(`\n${checks.length - failed}/${checks.length} checks passed`);
if (failed) process.exit(1);
}
void main();
