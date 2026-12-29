/**
 * Tactic board drawing (S17). Items are in normalised radar coordinates
 * (src/lib/team/board.ts); this turns them into pixels of a canvas whose
 * origin is the radar's corner (the caller sets pan and zoom), and works out
 * what a step looks like while it is played. Colors mirror the Violet Lime
 * tokens via CANVAS_COLORS / GRENADE_STYLE.
 */
import { pageFont } from "./page-font";
import { endOf, wayOf, type BoardColor, type BoardItem, type BoardNade, type BoardPlayer, type BoardSide, type BoardStep, type XY } from "@/lib/team/board";
import { NADE_LIFE_S, flights, nadeLeft, playClock, stepMs, thrownIn } from "@/lib/team/board-time";
import { onWay, shareAt, type LaidWay } from "@/lib/team/board-ways";
import { CANVAS_COLORS, grenadeStyle } from "./palette";

export const BOARD_PLAYER_RADIUS = 11;

const COLOR: Record<BoardColor, string> = {
  ct: CANVAS_COLORS.ct,
  t: CANVAS_COLORS.t,
  accent: CANVAS_COLORS.accent,
  lime: CANVAS_COLORS.accent2,
  mistake: CANVAS_COLORS.mistake,
  white: CANVAS_COLORS.textPrimary,
};
export const boardColor = (c: BoardColor) => COLOR[c];

const sideColor = (side: BoardSide) => (side === "CT" ? CANVAS_COLORS.ct : CANVAS_COLORS.t);

/** Radius on the map of a smoke / molotov, in world units (CS2). */
const SMOKE_UNITS = 144;
const MOLOTOV_UNITS = 120;

// ─── What to draw ────────────────────────────────────────

/** Where a grenade is thrown from: its own spot, else its thrower. */
export function throwSpot(items: BoardItem[], nade: BoardNade): XY | null {
  if (nade.from) return nade.from;
  const by = nade.by && items.find((i): i is BoardPlayer => i.kind === "player" && i.id === nade.by);
  return by ? [by.x, by.y] : null;
}

/** Control point of a throw's arc: it bows to one side, away from the straight routes. */
const arcMid = ([x0, y0]: XY, [x1, y1]: XY): XY => [(x0 + x1) / 2 + (y1 - y0) * 0.12, (y0 + y1) / 2 - (x1 - x0) * 0.12];

function alongArc(a: XY, b: XY, t: number): XY {
  const c = arcMid(a, b);
  const at = (i: 0 | 1) => (1 - t) ** 2 * a[i] + 2 * (1 - t) * t * c[i] + t * t * b[i];
  return [at(0), at(1)];
}

/** Where a grenade is in its life while a step is played. */
export type NadeState = { phase: "wait" } | { phase: "fly"; k: number } | { phase: "live"; ms: number } | { phase: "over" };

export interface PlayFrame {
  items: BoardItem[];
  nades: Map<string, NadeState>;
  /** Share of his way each player has behind him. */
  walked: Map<string, number>;
}

/** Share of the playback at which a player turns to where the next step has him. */
const TO_NEXT = 0.88;
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const mix = (a: XY, b: XY, k: number): XY => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];

/**
 * One moment of a played step: everyone where he was on the clock (or evenly
 * along his arrow when it has none), this step's grenades leaving the hand,
 * flying and going off one after another. `ways` are the step's laid out ways.
 */
export function playFrame(steps: BoardStep[], at: number, t: number, ways: Map<string, LaidWay>): PlayFrame {
  const step = steps[at];
  const clock = playClock(steps, at, t);
  const ms = stepMs(steps, at);
  const air = flights(steps, at);
  const nades: PlayFrame["nades"] = new Map();
  const walked: PlayFrame["walked"] = new Map();
  const items = step.items.map((item) => {
    if (item.kind === "player") {
      const arrow = wayOf(step, item.id);
      const way = arrow && ways.get(item.id);
      const next = steps[at + 1] && playerOf(steps[at + 1].items, item.id);
      let spot: XY = [item.x, item.y];
      if (way) {
        const share = (clock == null ? null : shareAt(arrow, way, clock)) ?? ease(t);
        walked.set(item.id, share);
        spot = onWay(way, share);
        if (next) spot = mix(spot, [next.x, next.y], Math.max(0, (t - TO_NEXT) / (1 - TO_NEXT)));
      } else if (next) spot = mix(spot, [next.x, next.y], ease(t));
      return { ...item, x: spot[0], y: spot[1] };
    }
    if (item.kind !== "util") return item;
    const flight = air.get(item.id);
    if (!flight) {
      const left = nadeLeft(steps, at, item);
      const now = steps[at].clock;
      nades.set(item.id, left != null && clock != null && now != null && left - (now - clock) <= 0 ? { phase: "over" } : { phase: "live", ms: Infinity });
      return item;
    }
    if (t < flight.start) nades.set(item.id, { phase: "wait" });
    else if (t < flight.end) nades.set(item.id, { phase: "fly", k: (t - flight.start) / (flight.end - flight.start) });
    else {
      const life = NADE_LIFE_S[item.type];
      const landed = playClock(steps, at, flight.end);
      nades.set(item.id, life && clock != null && landed != null && landed - clock > life ? { phase: "over" } : { phase: "live", ms: (t - flight.end) * ms });
    }
    return item;
  });
  return { items, nades, walked };
}
const playerOf = (items: BoardItem[], id: string) => items.find((i): i is BoardPlayer => i.kind === "player" && i.id === id);

/** Does the last step have anything to play? */
export const hasAction = (steps: BoardStep[], at: number) =>
  steps[at].items.some((i) => (i.kind === "arrow" && i.by) || (i.kind === "util" && thrownIn(steps, at, i.id) && throwSpot(steps[at].items, i)));

/**
 * Number inside a token: its own short label, or its place among its side's
 * players when the label is a name. Counted over the whole tactic, so "4"
 * stays the same player after somebody dies.
 */
export function tokenNumbers(steps: Array<Pick<BoardStep, "items">>): Map<string, string> {
  const count = { CT: 0, T: 0 };
  const out = new Map<string, string>();
  for (const { items } of steps) for (const i of items) if (i.kind === "player" && !out.has(i.id)) out.set(i.id, i.label.length <= 2 ? i.label : String(++count[i.side]));
  return out;
}

// ─── Labels ──────────────────────────────────────────────

const nadeRadius = (type: BoardNade["type"], ui: number, unitPx: number) => Math.max(10 * ui, unitPx * (type === "SMOKE" ? SMOKE_UNITS : type === "MOLOTOV" ? MOLOTOV_UNITS : 0));

export interface BoardLabels {
  /** Where a player's name goes: its middle, in pixels from the token; no entry = no room for it. */
  names: Map<string, XY>;
  /** Where a grenade's callout goes: its middle, in pixels from the grenade; no entry = no room for it. */
  callouts: Map<string, XY>;
  /** Grenades on top of each other share one mark ("F+HE") at this point; the others of the pile have an empty one. */
  marks: Map<string, { text: string; at: XY; /** Set when the pile is all of one kind. */ type?: BoardNade["type"] }>;
  /** The bomb's mark, moved off the players standing on it: from its spot, in pixels. */
  bomb: Map<string, XY>;
}

/** The bomb on a board is the text a played round puts at its plant. */
export const isBomb = (i: BoardItem) => i.kind === "text" && i.text === "C4";
const BOMB = { w: 24, h: 16 };

/** Below this width of the visible map (in marker sizes) a name without room is left out: the number is on the token, the name in the list. */
const CROWDED_W = 560;
/** A grenade landing this close to where somebody's way ends (share of the radar) is one for the hit. */
const NEAR_HIT = 0.09;
/** Letters of grenades closer than this can't be told apart. */
const PILE_PX = 20;
/** Room one token takes, edge included. */
const TOKEN_PX = 2 * BOARD_PLAYER_RADIUS + 4;

/**
 * Tokens standing on each other, moved apart just enough to read every number;
 * the start of a player's arrow goes with him. Only for the picture and for
 * picking: the board keeps the real spots. `gap` = one token, in board units.
 */
export function spreadTokens(items: BoardItem[], gap: number): BoardItem[] {
  const spots = items.flatMap((i, n) => (i.kind === "player" ? [{ id: i.id, x: i.x, y: i.y, turn: n * 2.4 }] : []));
  let moved = false;
  for (let round = 0; round < 24; round++) {
    let busy = false;
    spots.forEach((a, i) =>
      spots.slice(i + 1).forEach((b) => {
        const d = Math.hypot(b.x - a.x, b.y - a.y);
        if (d >= gap * 0.98) return;
        // Exactly on one spot there is no direction: every token has its own.
        const [ux, uy] = d > gap * 0.01 ? [(b.x - a.x) / d, (b.y - a.y) / d] : [Math.cos(b.turn), Math.sin(b.turn)];
        const push = (gap - d) / 2;
        a.x -= ux * push;
        a.y -= uy * push;
        b.x += ux * push;
        b.y += uy * push;
        busy = moved = true;
      })
    );
    if (!busy) break;
  }
  if (!moved) return items;
  const at = new Map(spots.map((p) => [p.id, p]));
  return items.map((i) => {
    const p = i.kind === "player" ? at.get(i.id) : i.kind === "arrow" && i.by ? at.get(i.by) : undefined;
    if (!p) return i;
    return "points" in i ? { ...i, points: [[p.x, p.y], ...i.points.slice(1)] } : { ...i, x: p.x, y: p.y };
  });
}
/** The gap for `spreadTokens` on a radar drawn `size` pixels wide. */
export const tokenGap = (size: number, ui = 1) => (TOKEN_PX * ui) / size;

type Box = { x: number; y: number; w: number; h: number };
const boxDist = (b: Box, [x, y]: XY) => Math.hypot(x - Math.min(b.x + b.w, Math.max(b.x, x)), y - Math.min(b.y + b.h, Math.max(b.y, y)));
const overlapOf = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/** Pixels of the line from p to q that run through the box. */
function lengthIn(b: Box, p: XY, q: XY): number {
  const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
  let [from, to] = [0, 1];
  for (const [d, near, far] of [[dx, b.x - p[0], b.x + b.w - p[0]], [dy, b.y - p[1], b.y + b.h - p[1]]]) {
    if (d === 0) {
      if (near > 0 || far < 0) return 0;
      continue;
    }
    from = Math.max(from, Math.min(near / d, far / d));
    to = Math.min(to, Math.max(near / d, far / d));
  }
  return to > from ? (to - from) * Math.hypot(dx, dy) : 0;
}

/** Width of a label in marker pixels, from the kind of its letters: the plan is made without a canvas. */
const textWidth = (text: string, font: number) => [...text].reduce((w, c) => w + (/[MW@]/.test(c) ? 0.92 : /[mw]/.test(c) ? 0.86 : /[A-Z0-9_]/.test(c) ? 0.68 : /[ilIjtfr.,\- ]/.test(c) ? 0.38 : 0.6), 0) * font;

/** Same letters of a pile counted: "F+HE", "S×3". */
function pileText(types: BoardNade["type"][]): string {
  const count = new Map<string, number>();
  for (const type of types) count.set(nadeLetter(type), (count.get(nadeLetter(type)) ?? 0) + 1);
  return [...count].map(([letter, n]) => (n > 1 ? `${letter}×${n}` : letter)).join("+");
}
const nadeLetter = (type: BoardNade["type"]) => (type === "HE" ? "HE" : type[0]);

/** What is written under each grenade: its callout and the seconds left; nothing under one that is gone. */
export const nadeCallouts = (nades: BoardNade[], places: Map<string, string>, left: Map<string, number>) =>
  new Map(
    nades.flatMap((n) => {
      const s = left.get(n.id);
      const text = s === 0 ? "" : [places.get(n.id), s && `${s} s`].filter(Boolean).join(" ");
      return text ? [[n.id, text] as const] : [];
    })
  );

/** Where callouts and names go so they can be read: off other tokens, off each other and off the arrows. Places come first, a name only takes what is left. Worked out per step, so they don't jump while it is played. */
export function planLabels(items: BoardItem[], texts: Map<string, string>, o: { size: number; ui: number; unitPx: number; visible: Box; /** False when a list next to the map has the names: tokens only carry numbers. */ names?: boolean; ways?: Map<string, LaidWay>; /** Thrown in this step; without it every grenade is. */ thrown?: Set<string> }): BoardLabels {
  const { size, ui, unitPx, visible } = o;
  const r = (BOARD_PLAYER_RADIUS + 2) * ui;
  const px = ([x, y]: XY): XY => [x * size, y * size];
  const of = (i: { x: number; y: number }) => px([i.x, i.y]);
  const players = items.filter((i) => i.kind === "player");
  const nades = items.filter((i) => i.kind === "util");

  const marks: BoardLabels["marks"] = new Map();
  const piles: BoardNade[][] = [];
  // What is left of an older smoke is not one more to throw: it gives way instead of being counted.
  const old = (n: BoardNade) => o.thrown != null && !o.thrown.has(n.id);
  for (const n of [...nades].sort((a, b) => Number(old(a)) - Number(old(b)))) {
    const [x, y] = of(n);
    const pile = piles.find((p) => p.some((m) => Math.hypot(of(m)[0] - x, of(m)[1] - y) < PILE_PX * ui));
    if (!pile) piles.push([n]);
    else if (old(n) && !old(pile[0])) marks.set(n.id, { text: "", at: [x, y] });
    else pile.push(n);
  }
  for (const pile of piles) {
    if (pile.length < 2) continue;
    const mean = (k: 0 | 1) => pile.reduce((sum, n) => sum + of(n)[k], 0) / pile.length;
    pile.forEach((n, i) => marks.set(n.id, { text: i === 0 ? pileText(pile.map((m) => m.type)) : "", at: [mean(0), mean(1)], ...(pile.every((m) => m.type === n.type) ? { type: n.type } : {}) }));
  }

  // Everything a label should not cover: arrows by their length, thrown arcs hardly.
  const lines: Array<{ a: XY; b: XY; weight: number }> = [];
  for (const i of items) {
    const way = i.kind === "arrow" && i.by ? o.ways?.get(i.by) : undefined;
    if (way) way.points.slice(1).forEach((p, k) => way.cuts.has(k + 1) || lines.push({ a: px(way.points[k]), b: px(p), weight: 9 * ui }));
    else if ("points" in i) i.points.slice(1).forEach((p, k) => lines.push({ a: px(i.points[k]), b: px(p), weight: 9 * ui }));
    else if (i.kind === "util") {
      const spot = throwSpot(items, i);
      const at = (k: number) => px(alongArc(spot!, [i.x, i.y], k / 8));
      if (spot) for (let k = 0; k < 8; k++) lines.push({ a: at(k), b: at(k + 1), weight: 2 * ui });
    }
  }
  const letters = nades.map((n) => ({ id: n.id, at: marks.get(n.id)?.at ?? of(n) }));
  const tips = [...(o.ways ?? [])].flatMap(([, w]) => (w.far ? [{ id: "", at: px(w.points[w.points.length - 1]) }] : []));
  const discs = [...players.map((p) => ({ id: p.id, at: of(p) })), ...tips];
  const onLines = (b: Box) => lines.reduce((sum, l) => sum + lengthIn(b, l.a, l.b) * l.weight, 0);
  const onDiscs = (b: Box, id?: string) => discs.some((d) => d.id !== id && boxDist(b, d.at) < r - 3 * ui);

  const names: BoardLabels["names"] = new Map();
  const bomb: BoardLabels["bomb"] = new Map();
  const taken = new Map<string, Box>();
  for (const i of items) {
    if (i.kind !== "text") continue;
    if (isBomb(i)) {
      const [x, y] = of(i);
      const [w, h] = [BOMB.w * ui, BOMB.h * ui];
      const box = ([dx, dy]: XY): Box => ({ x: x + dx - w / 2, y: y + dy - h / 2, w, h });
      const [side, over] = [r + w / 2, r + h / 2];
      const around: XY[] = [[0, 0], [side, 0], [-side, 0], [0, over], [0, -over], [side, over], [-side, over], [side, -over], [-side, -over], [side * 1.7, 0], [-side * 1.7, 0], [0, over * 2], [0, -over * 2]];
      const at = around.find((d) => !onDiscs(box(d))) ?? around[0];
      bomb.set(i.id, at);
      taken.set(i.id, box(at));
      continue;
    }
    const w = textWidth(i.text, 15 * ui);
    taken.set(i.id, { x: of(i)[0] - w / 2, y: of(i)[1] - 9 * ui, w, h: 18 * ui });
  }
  // A callout never lies on a grenade, a token or an arrow, or a second time next to itself: three smokes on Stairs say it once.
  // This step's own come first, the ones for where everybody is going before the rest, and what stays on the map before a flash.
  const ends = items.flatMap((i): XY[] => ("points" in i && i.kind === "arrow" ? [px(i.points[i.points.length - 1])] : []));
  const toEnd = (n: BoardNade) => Math.min(...ends.map(([x, y]) => Math.hypot(of(n)[0] - x, of(n)[1] - y)), size);
  const rank = (n: BoardNade) => (old(n) ? 4 : 0) + (toEnd(n) < size * NEAR_HIT ? 0 : 2) + (NADE_LIFE_S[n.type] ? 0 : 1);
  const callouts: BoardLabels["callouts"] = new Map();
  const said: Array<{ text: string; at: XY }> = [];
  for (const n of [...nades].sort((a, b) => rank(a) - rank(b))) {
    const [x, y] = of(n);
    const text = texts.get(n.id);
    if (!text) continue;
    if (said.some((s) => s.text === text && Math.hypot(s.at[0] - x, s.at[1] - y) < 90 * ui)) continue;
    const [w, h] = [textWidth(text, 12 * ui), 13 * ui];
    const over = nadeRadius(n.type, ui, unitPx) + 2 * ui + h / 2;
    const side = nadeRadius(n.type, ui, unitPx) + 4 * ui + w / 2;
    const around: XY[] = [[0, over], [0, -over], [side, 0], [-side, 0], [w * 0.4, over], [-w * 0.4, over], [w * 0.4, -over], [-w * 0.4, -over]];
    const spots = around
      .map(([dx, dy]) => ({ at: [dx, dy] as XY, box: { x: x + dx - w / 2, y: y + dy - h / 2, w, h } }))
      .filter(({ box }) => overlapOf(box, visible) >= w * h - 1 && [...taken.values()].every((t) => overlapOf(box, t) === 0) && !onDiscs(box) && letters.every((l) => l.id === n.id || boxDist(box, l.at) >= 9 * ui))
      .map((s) => ({ ...s, crossed: lines.reduce((sum, l) => sum + (l.weight < 9 * ui ? 0 : lengthIn(s.box, l.a, l.b)), 0) }));
    // A smoke or fire of this step has to say where it goes: the corner of its name may touch an arrow.
    const spot = spots.find((s) => s.crossed < 6 * ui) ?? (NADE_LIFE_S[n.type] && !old(n) ? spots.filter((s) => s.crossed < 22 * ui).sort((a, b) => a.crossed - b.crossed)[0] : undefined);
    if (!spot) continue;
    callouts.set(n.id, spot.at);
    said.push({ text, at: [x, y] });
    taken.set(n.id, spot.box);
  }
  const crowded = visible.w < CROWDED_W * ui;
  const seen = o.names === false ? [] : players.filter((p) => p.label.length > 2 && boxDist(visible, of(p)) === 0);
  // Twice: the first one placed did not know about the rest yet.
  for (const last of [false, true]) {
    for (const p of seen) {
      const [x, y] = of(p);
      const [w, h] = [textWidth(p.label, 13 * ui), 15 * ui];
      const [side, over] = [r + 4 * ui + w / 2, r + h / 2];
      const inside = (dx: number) => Math.min(visible.x + visible.w - 4 - x - w / 2, Math.max(visible.x + 4 - x + w / 2, dx));
      const options: XY[] = [
        [side, 0], [-side, 0], [inside(0), over], [inside(0), -over],
        [side - 5 * ui, h * 0.8], [side - 5 * ui, -h * 0.8], [-side + 5 * ui, h * 0.8], [-side + 5 * ui, -h * 0.8],
        [inside(w * 0.4), over], [inside(w * 0.4), -over], [inside(-w * 0.4), over], [inside(-w * 0.4), -over],
      ];
      let best: { at: XY; box: Box; cost: number; blocked: boolean } | null = null;
      options.forEach((at, i) => {
        const box = { x: x + at[0] - w / 2, y: y + at[1] - h / 2, w, h };
        const others = [...taken].reduce((sum, [id, t]) => sum + (id === p.id ? 0 : overlapOf(box, t)), 0);
        const hit = onDiscs(box, p.id);
        const outside = w * h - overlapOf(box, visible);
        const cost = i + others * 6 + outside * 20 + (hit ? 4000 : 0) + letters.filter((n) => boxDist(box, n.at) < 7 * ui).length * 400 + onLines(box);
        if (!best || cost < best.cost) best = { at, box, cost, blocked: hit || others > 0 || outside > 1 };
      });
      const { at, box, blocked } = best!;
      if (last && crowded && blocked) {
        names.delete(p.id);
        taken.delete(p.id);
        continue;
      }
      names.set(p.id, at);
      taken.set(p.id, box);
    }
  }

  return { names, callouts, marks, bomb };
}

// ─── Drawing ─────────────────────────────────────────────

export interface BoardDrawOpts {
  /** Radar side in pixels (square). */
  size: number;
  /** Marker size factor: 1 = CSS pixels of a normal screen. */
  ui: number;
  /** World units → pixels (radar scale), for utility radii. */
  unitPx: number;
  /** Our side: the other one is drawn as rings. Null = both filled. */
  ours?: BoardSide | null;
  selectedId?: string | null;
  /** From `tokenNumbers` over every step. */
  numbers: Map<string, string>;
  /** Who throws from where is drawn for these; the rest only stand there. */
  thrown?: Set<string>;
  /** The step is being played: grenades as they are at this moment, arrows step back behind their players. */
  frame?: Pick<PlayFrame, "nades" | "walked"> | null;
  /** The ways as laid out next to each other. */
  ways?: Map<string, LaidWay>;
  /** Share of a way that was walked long before the step ends: drawn faint, so a long default reads as where they get to. */
  early?: Map<string, number>;
  /** This player's way and grenades stay, everything else steps back. */
  focus?: string | null;
  /** Seconds left of older smokes and fires; 0 = gone, drawn as a trace. */
  left?: Map<string, number>;
  /** What is written under the grenades, from `nadeCallouts`. */
  callouts?: Map<string, string>;
  labels?: BoardLabels;
}

function polyline(ctx: CanvasRenderingContext2D, pts: XY[], size: number) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x * size, y * size) : ctx.lineTo(x * size, y * size)));
}

function arrowHead(ctx: CanvasRenderingContext2D, pts: XY[], size: number, len: number) {
  const [x2, y2] = pts[pts.length - 1];
  // Direction from a point a little back along the path (freehand ends wobble).
  let i = pts.length - 2;
  while (i > 0 && Math.hypot((pts[i][0] - x2) * size, (pts[i][1] - y2) * size) < len) i--;
  const [x1, y1] = pts[Math.max(0, i)];
  const a = Math.atan2((y2 - y1) * size, (x2 - x1) * size);
  const tx = x2 * size;
  const ty = y2 * size;
  ctx.beginPath();
  ctx.moveTo(tx, ty);
  ctx.lineTo(tx - len * Math.cos(a - 0.45), ty - len * Math.sin(a - 0.45));
  ctx.lineTo(tx - len * Math.cos(a + 0.45), ty - len * Math.sin(a + 0.45));
  ctx.closePath();
  ctx.fill();
}

function outlinedText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, fill: string, px: number) {
  ctx.font = `600 ${px}px ${pageFont("sans")}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = Math.max(3, px / 3.2);
  ctx.strokeStyle = CANVAS_COLORS.canvas;
  ctx.lineJoin = "round";
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

function strokeLine(ctx: CanvasRenderingContext2D, item: Extract<BoardItem, { points: XY[] }>, o: BoardDrawOpts, selected: boolean) {
  const { size, ui } = o;
  const color = COLOR[item.color];
  if (selected) {
    ctx.save();
    ctx.strokeStyle = CANVAS_COLORS.textPrimary;
    ctx.globalAlpha *= 0.35;
    ctx.lineWidth = 11 * ui;
    polyline(ctx, item.points, size);
    ctx.stroke();
    ctx.restore();
  }
  // Dark edge first: a gold line stays readable on a gold floor.
  ctx.strokeStyle = CANVAS_COLORS.canvas;
  ctx.lineWidth = 5.5 * ui;
  polyline(ctx, item.points, size);
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2.75 * ui;
  if (item.kind === "arrow" && item.dashed) ctx.setLineDash([8 * ui, 7 * ui]);
  polyline(ctx, item.points, size);
  ctx.stroke();
  ctx.setLineDash([]);
  if (item.kind === "arrow") arrowHead(ctx, item.points, size, 12 * ui);
}

const TIP_R = 7.5;

/** A stretch of a laid way, the pen lifted where it changes floors. */
function wayPath(ctx: CanvasRenderingContext2D, way: LaidWay, size: number, from: number, to: number) {
  const last = way.points.length - 1;
  const [a, b] = [from * last, to * last];
  const [x, y] = onWay(way, from);
  ctx.beginPath();
  ctx.moveTo(x * size, y * size);
  for (let i = Math.floor(a) + 1; i <= b; i++) {
    const [px, py] = way.points[i];
    if (way.cuts.has(i)) ctx.moveTo(px * size, py * size);
    else ctx.lineTo(px * size, py * size);
  }
  const [ex, ey] = onWay(way, to);
  ctx.lineTo(ex * size, ey * size);
}

/** A player's way: its line, and at the tip a small ring with his number, so five ways into one corridor stay five. */
function drawWay(ctx: CanvasRenderingContext2D, item: Extract<BoardItem, { kind: "arrow" }>, way: LaidWay, o: BoardDrawOpts, selected: boolean) {
  const { size, ui } = o;
  const color = COLOR[item.color];
  const walked = o.frame ? (o.frame.walked.get(item.by!) ?? 0) : 0;
  const line = (from: number, to: number, alpha: number) => {
    if (to <= from) return;
    ctx.save();
    ctx.globalAlpha *= alpha;
    wayPath(ctx, way, size, from, to);
    if (selected) {
      ctx.strokeStyle = CANVAS_COLORS.textPrimary;
      ctx.lineWidth = 7 * ui;
    } else {
      ctx.strokeStyle = CANVAS_COLORS.canvas;
      ctx.lineWidth = 5 * ui;
    }
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5 * ui;
    if (item.dashed) ctx.setLineDash([8 * ui, 7 * ui]);
    ctx.stroke();
    ctx.restore();
  };
  const early = o.frame || selected || o.focus === item.by ? 0 : (o.early?.get(item.by!) ?? 0);
  line(0, walked, 0.3);
  line(0, early, 0.32);
  line(Math.max(walked, early), 1, 1);
}

/** Its head and the player's number: after every line, or another way would cross the number out. */
function drawTip(ctx: CanvasRenderingContext2D, item: Extract<BoardItem, { kind: "arrow" }>, way: LaidWay, o: BoardDrawOpts, selected: boolean) {
  if ((o.frame?.walked.get(item.by!) ?? 0) > 0.97) return;
  const { size, ui } = o;
  const color = COLOR[item.color];
  const pts = way.points;
  if (!way.far) {
    ctx.fillStyle = color;
    arrowHead(ctx, pts, size, 11 * ui);
    return;
  }
  // The head comes to rest at the ring.
  const tip = pts[pts.length - 1];
  const back = Math.max(1, pts.length - 1 - Math.ceil(TIP_R / 6));
  ctx.fillStyle = color;
  arrowHead(ctx, pts.slice(0, back + 1), size, 11 * ui);
  const [x, y] = [tip[0] * size, tip[1] * size];
  ctx.beginPath();
  ctx.arc(x, y, TIP_R * ui, 0, Math.PI * 2);
  ctx.fillStyle = CANVAS_COLORS.canvas;
  ctx.fill();
  ctx.strokeStyle = selected ? CANVAS_COLORS.textPrimary : color;
  ctx.lineWidth = 1.5 * ui;
  ctx.stroke();
  ctx.font = `700 ${11 * ui}px ${pageFont("mono")}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = color;
  ctx.fillText(o.numbers.get(item.by!) ?? "", x, y + 0.5 * ui);
}

const disc = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number) => {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
};

/** A grenade in the air: the arc it has flown and its letter at the front. */
function drawFlight(ctx: CanvasRenderingContext2D, item: BoardNade, spot: XY | null, k: number, o: BoardDrawOpts) {
  const { size, ui } = o;
  const style = grenadeStyle(item.type);
  const to: XY = [item.x, item.y];
  const [x, y] = spot ? alongArc(spot, to, k) : to;
  if (spot) {
    ctx.beginPath();
    for (let i = 0; i <= 16; i++) {
      const [px, py] = alongArc(spot, to, (k * i) / 16);
      if (i === 0) ctx.moveTo(px * size, py * size);
      else ctx.lineTo(px * size, py * size);
    }
    ctx.strokeStyle = style.line;
    ctx.lineWidth = 2.5 * ui;
    ctx.stroke();
  }
  disc(ctx, x * size, y * size, 9 * ui);
  ctx.fillStyle = CANVAS_COLORS.canvas;
  ctx.fill();
  ctx.strokeStyle = style.line;
  ctx.lineWidth = 2 * ui;
  ctx.stroke();
  outlinedText(ctx, nadeLetter(item.type), x * size, y * size + 0.5 * ui, style.line, 11 * ui);
}

/** How much of a grenade is drawn: one thrown before this step is a trace of it, one that is over hardly that. */
const AGE_ALPHA = { old: 0.45, over: 0.25 };
function ageAlpha(item: BoardNade, o: BoardDrawOpts): number {
  const state = o.frame?.nades.get(item.id);
  if (state?.phase === "over" || (!state && o.left?.get(item.id) === 0)) return AGE_ALPHA.over;
  return o.thrown && !o.thrown.has(item.id) ? AGE_ALPHA.old : 1;
}

/** How long a smoke or fire takes to spread, and a flash or HE to go off, ms of the playback. */
const SPREAD_MS = 260;
const BURST_MS = 650;

function drawNade(ctx: CanvasRenderingContext2D, item: BoardNade, items: BoardItem[], o: BoardDrawOpts, selected: boolean) {
  const { size, ui } = o;
  const x = item.x * size;
  const y = item.y * size;
  const style = grenadeStyle(item.type);
  const spot = o.thrown?.has(item.id) ? throwSpot(items, item) : null;
  const state = o.frame?.nades.get(item.id);
  const full = nadeRadius(item.type, ui, o.unitPx);
  if (state?.phase === "wait" || state?.phase === "fly") {
    // Where it will land, before it does.
    ctx.save();
    ctx.globalAlpha *= state.phase === "fly" ? 0.7 : 0.3;
    disc(ctx, x, y, full);
    ctx.strokeStyle = style.line;
    ctx.lineWidth = 1.5 * ui;
    ctx.setLineDash([3 * ui, 4 * ui]);
    ctx.stroke();
    ctx.restore();
    return;
  }
  if (spot && !o.frame) {
    const [cx, cy] = arcMid(spot, [item.x, item.y]);
    ctx.save();
    // The ways lead; the arcs of one chosen player come forward.
    if (!o.focus && !selected) ctx.globalAlpha *= 0.55;
    ctx.beginPath();
    ctx.moveTo(spot[0] * size, spot[1] * size);
    ctx.quadraticCurveTo(cx * size, cy * size, x, y);
    ctx.strokeStyle = style.line;
    ctx.lineWidth = 1.5 * ui;
    ctx.setLineDash([4 * ui, 5 * ui]);
    ctx.stroke();
    ctx.setLineDash([]);
    if (item.from) {
      disc(ctx, spot[0] * size, spot[1] * size, 2.5 * ui);
      ctx.fillStyle = style.line;
      ctx.fill();
    }
    ctx.restore();
  }
  const quick = !NADE_LIFE_S[item.type];
  let r = full;
  if (state?.phase === "live") {
    if (quick && state.ms < BURST_MS) {
      const k = state.ms / BURST_MS;
      ctx.save();
      ctx.globalAlpha *= 1 - k;
      disc(ctx, x, y, full + 26 * ui * k);
      ctx.fillStyle = style.line;
      ctx.fill();
      ctx.restore();
    } else if (quick) ctx.globalAlpha *= 0.4;
    else r = full * (0.35 + 0.65 * Math.min(1, state.ms / SPREAD_MS));
  }
  ctx.globalAlpha *= ageAlpha(item, o);
  ctx.save();
  ctx.globalAlpha *= 0.4;
  disc(ctx, x, y, r);
  ctx.fillStyle = CANVAS_COLORS.canvas;
  ctx.fill();
  ctx.restore();
  disc(ctx, x, y, r);
  ctx.fillStyle = style.fill;
  ctx.fill();
  ctx.strokeStyle = style.line;
  ctx.lineWidth = 1.75 * ui;
  ctx.stroke();
  if (selected) {
    disc(ctx, x, y, r + 4 * ui);
    ctx.strokeStyle = CANVAS_COLORS.textPrimary;
    ctx.lineWidth = 2 * ui;
    ctx.stroke();
  }
}

function nadeMark(ctx: CanvasRenderingContext2D, item: BoardNade, items: BoardItem[], o: BoardDrawOpts) {
  const state = o.frame?.nades.get(item.id);
  if (state?.phase === "fly") return drawFlight(ctx, item, throwSpot(items, item), state.k, o);
  if (state?.phase === "wait") ctx.globalAlpha *= 0.4;
  // A pile is one mark; while it goes off one by one every grenade has its own.
  const mark = o.frame ? undefined : o.labels?.marks.get(item.id);
  ctx.globalAlpha *= ageAlpha(item, o);
  if (!mark) outlinedText(ctx, nadeLetter(item.type), item.x * o.size, item.y * o.size, grenadeStyle(item.type).line, 12 * o.ui);
  else if (mark.text) outlinedText(ctx, mark.text, ...mark.at, mark.type ? grenadeStyle(mark.type).line : CANVAS_COLORS.textPrimary, 12 * o.ui);
}

function nadeCallout(ctx: CanvasRenderingContext2D, item: BoardNade, o: BoardDrawOpts) {
  const text = o.callouts?.get(item.id);
  if (!text || (o.frame && o.frame.nades.get(item.id)?.phase !== "live")) return;
  const at = o.labels ? o.labels.callouts.get(item.id) : ([0, nadeRadius(item.type, o.ui, o.unitPx) + 9 * o.ui] satisfies XY);
  if (!at) return;
  outlinedText(ctx, text, item.x * o.size + at[0], item.y * o.size + at[1], CANVAS_COLORS.textSecondary, 12 * o.ui);
}

function drawPlayer(ctx: CanvasRenderingContext2D, item: BoardPlayer, number: string, o: BoardDrawOpts, selected: boolean) {
  const { size, ui } = o;
  const x = item.x * size;
  const y = item.y * size;
  const r = BOARD_PLAYER_RADIUS * ui;
  const color = sideColor(item.side);
  const rival = !!o.ours && item.side !== o.ours;
  if (selected || o.focus === item.id) {
    disc(ctx, x, y, r + 5 * ui);
    ctx.strokeStyle = CANVAS_COLORS.textPrimary;
    ctx.lineWidth = 2.5 * ui;
    ctx.stroke();
  }
  disc(ctx, x, y, r + 2 * ui);
  ctx.fillStyle = CANVAS_COLORS.canvas;
  ctx.fill();
  disc(ctx, x, y, rival ? r - ui : r);
  if (rival) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5 * ui;
    ctx.stroke();
  } else {
    ctx.fillStyle = color;
    ctx.fill();
  }
  ctx.font = `700 ${12 * ui}px ${pageFont("mono")}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = rival ? color : CANVAS_COLORS.canvas;
  ctx.fillText(number, x, y + 0.5 * ui);
}

function playerName(ctx: CanvasRenderingContext2D, item: BoardPlayer, o: BoardDrawOpts, selected: boolean) {
  if (item.label.length <= 2) return;
  const placed = o.labels?.names.get(item.id);
  if (o.labels && !placed && !selected) return;
  const [dx, dy] = placed ?? [0, (BOARD_PLAYER_RADIUS + 11) * o.ui];
  const rival = !!o.ours && item.side !== o.ours;
  outlinedText(ctx, item.label, item.x * o.size + dx, item.y * o.size + dy, rival ? sideColor(item.side) : CANVAS_COLORS.textPrimary, 13 * o.ui);
}

/** The bomb the way the match screens mark it; off its spot it hangs on a line. */
function drawBomb(ctx: CanvasRenderingContext2D, x: number, y: number, [dx, dy]: XY, ui: number) {
  const [w, h] = [BOMB.w * ui, BOMB.h * ui];
  if (dx || dy) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + dx, y + dy);
    ctx.strokeStyle = CANVAS_COLORS.t;
    ctx.lineWidth = 1.5 * ui;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.roundRect(x + dx - w / 2, y + dy - h / 2, w, h, 2.5 * ui);
  ctx.fillStyle = CANVAS_COLORS.t;
  ctx.strokeStyle = CANVAS_COLORS.canvas;
  ctx.lineWidth = 4 * ui;
  ctx.stroke();
  ctx.fill();
  ctx.font = `700 ${12 * ui}px ${pageFont("mono")}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = CANVAS_COLORS.canvas;
  ctx.fillText("C4", x + dx, y + dy + 0.5 * ui);
}

/** Draw order: utility and drawings under the players; names and callouts on top of all of them. */
const LAYER: Record<BoardItem["kind"], number> = { util: 0, line: 1, arrow: 2, player: 3, text: 4 };

/** What a chosen player has to do with an item: his own stays, what is left on the map half, the others' work steps back. */
function focusAlpha(item: BoardItem, o: BoardDrawOpts): number {
  if (!o.focus) return 1;
  if (item.kind === "player") return item.id === o.focus ? 1 : 0.35;
  if (item.kind === "arrow" && item.by) return item.by === o.focus ? 1 : 0.18;
  if (item.kind === "util") return item.by === o.focus ? 1 : o.thrown?.has(item.id) ? 0.2 : 0.4;
  return 0.5;
}

export function drawBoardItems(ctx: CanvasRenderingContext2D, items: BoardItem[], o: BoardDrawOpts) {
  const { numbers } = o;
  const sorted = [...items].sort((a, b) => LAYER[a.kind] - LAYER[b.kind]);
  const each = (draw: (item: BoardItem, selected: boolean) => void) => {
    for (const item of sorted) {
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.globalAlpha = focusAlpha(item, o);
      draw(item, o.selectedId === item.id);
      ctx.restore();
    }
  };
  const wayOfItem = (item: BoardItem) => (item.kind === "arrow" && item.by ? o.ways?.get(item.by) : undefined);
  each((item, selected) => {
    const way = wayOfItem(item);
    if (way && item.kind === "arrow") drawWay(ctx, item, way, o, selected);
    else if (item.kind === "line" || item.kind === "arrow") strokeLine(ctx, item, o, selected);
    else if (item.kind === "util") drawNade(ctx, item, items, o, selected);
  });
  each((item, selected) => {
    const way = wayOfItem(item);
    if (way && item.kind === "arrow") drawTip(ctx, item, way, o, selected);
  });
  each((item, selected) => {
    if (item.kind === "util") nadeMark(ctx, item, items, o);
    else if (item.kind === "player") drawPlayer(ctx, item, numbers.get(item.id) ?? "", o, selected);
  });
  each((item, selected) => {
    if (item.kind === "util") nadeCallout(ctx, item, o);
    else if (item.kind === "player") playerName(ctx, item, o, selected);
    else if (item.kind === "text") {
      const [x, y] = [item.x * o.size, item.y * o.size];
      if (isBomb(item)) drawBomb(ctx, x, y, o.labels?.bomb.get(item.id) ?? [0, 0], o.ui);
      else outlinedText(ctx, item.text, x, y, COLOR[item.color], 15 * o.ui);
      if (selected) {
        const w = ctx.measureText(item.text).width;
        ctx.strokeStyle = CANVAS_COLORS.textPrimary;
        ctx.lineWidth = 2 * o.ui;
        ctx.strokeRect(x - w / 2 - 6 * o.ui, y - 13 * o.ui, w + 12 * o.ui, 26 * o.ui);
      }
    }
  });
}

// ─── Picking and moving ──────────────────────────────────

/** Distance from p to segment ab (all normalised). */
function segDist(p: XY, a: XY, b: XY): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/**
 * Topmost item under a normalised point, or null; the nearest one within a
 * layer, so a crowd of tokens stays tappable. `tol` is the hit radius in
 * normalised units (tap slop grows on small screens).
 */
export function hitBoardItem(items: BoardItem[], x: number, y: number, tol: number, unitNorm: number): BoardItem | null {
  let best: { item: BoardItem; layer: number; d: number } | null = null;
  for (const item of items) {
    let d = Infinity;
    let reach = tol;
    if ("points" in item) {
      reach = tol * 0.7;
      for (let i = 1; i < item.points.length; i++) d = Math.min(d, segDist([x, y], item.points[i - 1], item.points[i]));
    } else {
      d = Math.hypot(item.x - x, item.y - y);
      if (item.kind === "text") reach = tol * 1.6;
      else if (item.kind === "player") reach = tol * 1.2;
      else reach = Math.max(tol, nadeRadius(item.type, 0, unitNorm));
    }
    if (d > reach) continue;
    const layer = LAYER[item.kind];
    if (!best || layer > best.layer || (layer === best.layer && d < best.d)) best = { item, layer, d };
  }
  return best?.item ?? null;
}

/** Item moved by (dx, dy), clamped to the map. */
export function moveBoardItem(item: BoardItem, dx: number, dy: number): BoardItem {
  const c = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 10_000) / 10_000;
  if (item.kind === "line" || item.kind === "arrow") {
    return { ...item, points: item.points.map(([x, y]) => [c(x + dx), c(y + dy)] as XY) };
  }
  return { ...item, x: c(item.x + dx), y: c(item.y + dy) };
}

/** Marks worth a close-up: what the step does, else everyone on it. */
export function actionPoints(steps: BoardStep[], at: number): XY[] {
  const step = steps[at];
  const points = step.items.flatMap((i): XY[] => {
    if (i.kind === "player") return step.items.some((a) => (a.kind === "arrow" || a.kind === "util") && a.by === i.id) ? [[i.x, i.y], endOf(step, i.id)!] : [];
    if (i.kind === "util" && !thrownIn(steps, at, i.id)) return [];
    return "points" in i ? i.points : [[i.x, i.y]];
  });
  return points.length > 0 ? points : step.items.flatMap((i): XY[] => (i.kind === "player" ? [[i.x, i.y]] : []));
}
