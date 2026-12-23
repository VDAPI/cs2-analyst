/**
 * Tactic board drawing (S17). Items are in normalised radar coordinates
 * (src/lib/team/board.ts); this turns them into pixels of a canvas whose
 * origin is the radar's corner (the caller sets pan and zoom), and works out
 * what a step looks like while it is played. Colors mirror the Violet Lime
 * tokens via CANVAS_COLORS / GRENADE_STYLE.
 */
import { endOf, type BoardColor, type BoardItem, type BoardNade, type BoardPlayer, type BoardSide, type BoardStep, type XY } from "@/lib/team/board";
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

const fonts = new Map<string, string>();
/** A next/font family: its real name is only known through the CSS variable ("Geist" itself is not a font of the page). */
export function pageFont(name: "sans" | "mono" | "display"): string {
  let family = fonts.get(name);
  if (!family) {
    const loaded = getComputedStyle(document.documentElement).getPropertyValue({ sans: "--font-geist-sans", mono: "--font-geist-mono", display: "--font-chakra-petch" }[name]).trim();
    family = [loaded, name === "mono" ? "monospace" : "sans-serif"].filter(Boolean).join(", ");
    if (loaded) fonts.set(name, family);
  }
  return family;
}
const sideColor = (side: BoardSide) => (side === "CT" ? CANVAS_COLORS.ct : CANVAS_COLORS.t);

/** Radius on the map of a smoke / molotov, in world units (CS2). */
const SMOKE_UNITS = 144;
const MOLOTOV_UNITS = 120;
/** How long they last, seconds; the others are over at once. */
const NADE_LIFE_S: Partial<Record<BoardNade["type"], number>> = { SMOKE: 18, MOLOTOV: 7 };

// ─── What to draw ────────────────────────────────────────

/** A grenade is thrown in the step that has it first; later steps only show what is left of it. */
export const thrownIn = (steps: BoardStep[], at: number, id: string) => !steps[at - 1]?.items.some((i) => i.kind === "util" && i.id === id);

/** Seconds a smoke or fire has left in this step, from the steps' clocks; null when it was just thrown or a clock is missing. */
export function nadeLeft(steps: BoardStep[], at: number, nade: BoardNade): number | null {
  const life = NADE_LIFE_S[nade.type];
  let born = at;
  while (born > 0 && !thrownIn(steps, born, nade.id)) born--;
  const [from, now] = [steps[born].clock, steps[at].clock];
  if (!life || born === at || from == null || now == null) return null;
  return Math.max(0, life - (from - now));
}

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

/** Point at share `t` of a polyline's length. */
function alongPath(points: XY[], t: number): XY {
  const parts = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]));
  let left = parts.reduce((a, b) => a + b, 0) * t;
  for (let i = 0; i < parts.length; i++) {
    if (left <= parts[i] && parts[i] > 0) {
      const k = left / parts[i];
      return [points[i][0] + (points[i + 1][0] - points[i][0]) * k, points[i][1] + (points[i + 1][1] - points[i][1]) * k];
    }
    left -= parts[i];
  }
  return points[points.length - 1];
}

/**
 * A step part-way to the next: players follow their arrow and then go to where
 * the next step has them; somebody the next step doesn't have stays until it.
 */
export function interpolateItems(from: BoardItem[], to: BoardItem[] | null, t: number): BoardItem[] {
  const k = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2; // ease in-out
  return from.map((item) => {
    if (item.kind !== "player") return item;
    const way = from.find((i) => i.kind === "arrow" && i.by === item.id);
    const next = to?.find((i): i is BoardPlayer => i.kind === "player" && i.id === item.id);
    const path: XY[] = [...(way && "points" in way ? way.points : [[item.x, item.y] as XY]), ...(next ? [[next.x, next.y] as XY] : [])];
    const [x, y] = path.length > 1 ? alongPath(path, k) : path[0];
    return { ...item, x, y };
  });
}

/** Share of a step's playback a grenade is in the air. */
const FLIGHT = 0.35;

export interface PlayFrame {
  items: BoardItem[];
  /** Grenades in the air. */
  flying: Set<string>;
}

/** One moment of a played step: everyone on the way, this step's grenades flying and then landing. */
export function playFrame(steps: BoardStep[], at: number, t: number): PlayFrame {
  const step = steps[at];
  const flying = new Set<string>();
  const items = interpolateItems(step.items, steps[at + 1]?.items ?? null, t).map((item) => {
    if (item.kind !== "util" || t >= FLIGHT || !thrownIn(steps, at, item.id)) return item;
    const spot = throwSpot(step.items, item);
    if (!spot) return item;
    flying.add(item.id);
    const [x, y] = alongArc(spot, [item.x, item.y], t / FLIGHT);
    return { ...item, x, y };
  });
  return { items, flying };
}

/** Does the last step have anything to play? */
export const hasAction = (steps: BoardStep[], at: number) =>
  steps[at].items.some((i) => (i.kind === "arrow" && i.by) || (i.kind === "util" && thrownIn(steps, at, i.id) && throwSpot(steps[at].items, i)));

/** Playback time of a step: shorter gaps on the round clock play faster, 5 s ≈ 1.2 s, 40 s ≈ 3.2 s. */
export function stepMs(steps: BoardStep[], at: number): number {
  const [a, b] = [steps[at]?.clock, steps[at + 1]?.clock];
  if (a == null || b == null || a <= b) return 1700;
  return Math.round(Math.min(3600, Math.max(1100, 900 + (a - b) * 57)));
}

/** The round clock while a step is played, when both of its ends have one. */
export function playClock(steps: BoardStep[], at: number, t: number): number | null {
  const [a, b] = [steps[at]?.clock, steps[at + 1]?.clock];
  if (a == null) return null;
  return b == null || a <= b ? a : Math.round(a + (b - a) * t);
}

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
  /** Grenades whose callout has room. */
  callouts: Set<string>;
  /** Grenades on top of each other share one mark ("F+HE") at this point; the others of the pile have an empty one. */
  marks: Map<string, { text: string; at: XY }>;
}

/** Below this width of the visible map (in marker sizes) a name without room is left out: the number is on the token, the name in the list. */
const CROWDED_W = 560;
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

/** Where names and callouts go so they can be read: off other tokens, off each other and off the arrows. Worked out per step, so they don't jump while it is played. */
export function planLabels(items: BoardItem[], texts: Map<string, string>, o: { size: number; ui: number; unitPx: number; visible: Box }): BoardLabels {
  const { size, ui, unitPx, visible } = o;
  const r = (BOARD_PLAYER_RADIUS + 2) * ui;
  const px = ([x, y]: XY): XY => [x * size, y * size];
  const of = (i: { x: number; y: number }) => px([i.x, i.y]);
  const players = items.filter((i) => i.kind === "player");
  const nades = items.filter((i) => i.kind === "util");

  const marks: BoardLabels["marks"] = new Map();
  const piles: BoardNade[][] = [];
  for (const n of nades) {
    const [x, y] = of(n);
    const pile = piles.find((p) => p.some((m) => Math.hypot(of(m)[0] - x, of(m)[1] - y) < PILE_PX * ui));
    if (pile) pile.push(n);
    else piles.push([n]);
  }
  for (const pile of piles) {
    if (pile.length < 2) continue;
    const mean = (k: 0 | 1) => pile.reduce((sum, n) => sum + of(n)[k], 0) / pile.length;
    pile.forEach((n, i) => marks.set(n.id, { text: i === 0 ? pileText(pile.map((m) => m.type)) : "", at: [mean(0), mean(1)] }));
  }

  // Everything a label should not cover: arrows by their length, thrown arcs hardly.
  const lines: Array<{ a: XY; b: XY; weight: number }> = [];
  for (const i of items) {
    if ("points" in i) i.points.slice(1).forEach((p, k) => lines.push({ a: px(i.points[k]), b: px(p), weight: 9 * ui }));
    else if (i.kind === "util") {
      const spot = throwSpot(items, i);
      const at = (k: number) => px(alongArc(spot!, [i.x, i.y], k / 8));
      if (spot) for (let k = 0; k < 8; k++) lines.push({ a: at(k), b: at(k + 1), weight: 2 * ui });
    }
  }
  const letters = nades.map((n) => ({ id: n.id, at: marks.get(n.id)?.at ?? of(n) }));
  const discs = players.map((p) => ({ id: p.id, at: of(p) }));
  const onLines = (b: Box) => lines.reduce((sum, l) => sum + lengthIn(b, l.a, l.b) * l.weight, 0);
  const onDiscs = (b: Box, id?: string) => discs.some((d) => d.id !== id && boxDist(b, d.at) < r - 3 * ui);

  const names: BoardLabels["names"] = new Map();
  const taken = new Map<string, Box>();
  for (const i of items) {
    if (i.kind !== "text") continue;
    const w = textWidth(i.text, 15 * ui);
    taken.set(i.id, { x: of(i)[0] - w / 2, y: of(i)[1] - 9 * ui, w, h: 18 * ui });
  }
  const crowded = visible.w < CROWDED_W * ui;
  const seen = players.filter((p) => p.label.length > 2 && boxDist(visible, of(p)) === 0);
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

  // A callout never lies on a grenade, a token or an arrow, or a second time next to itself: three smokes on Stairs say it once.
  const callouts = new Set<string>();
  const said: Array<{ text: string; at: XY }> = [];
  for (const n of nades) {
    const [x, y] = of(n);
    const text = texts.get(n.id);
    if (!text) continue;
    if (said.some((s) => s.text === text && Math.hypot(s.at[0] - x, s.at[1] - y) < 90 * ui)) continue;
    const w = textWidth(text, 12 * ui);
    const box = { x: x - w / 2, y: y + nadeRadius(n.type, ui, unitPx) + 2 * ui, w, h: 13 * ui };
    const free =
      overlapOf(box, visible) >= w * box.h - 1 &&
      [...taken.values()].every((t) => overlapOf(box, t) === 0) &&
      !onDiscs(box) &&
      letters.every((l) => l.id === n.id || boxDist(box, l.at) >= 9 * ui) &&
      lines.every((l) => l.weight < 9 * ui || lengthIn(box, l.a, l.b) < 6 * ui);
    if (!free) continue;
    callouts.add(n.id);
    said.push({ text, at: [x, y] });
    taken.set(n.id, box);
  }
  return { names, callouts, marks };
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
  flying?: Set<string>;
  /** Seconds left of older smokes and fires; 0 = gone, drawn as a trace. */
  left?: Map<string, number>;
  /** What is written under the grenades, from `nadeCallouts`. */
  callouts?: Map<string, string>;
  labels?: BoardLabels;
  /** Arrows step back while the players walk them. */
  playing?: boolean;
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

function drawStroke(ctx: CanvasRenderingContext2D, item: Extract<BoardItem, { points: XY[] }>, o: BoardDrawOpts, selected: boolean) {
  const { size, ui } = o;
  const color = COLOR[item.color];
  const way = item.kind === "arrow" && !!item.by;
  if (way && o.playing) ctx.globalAlpha = 0.35;
  if (selected) {
    ctx.save();
    ctx.strokeStyle = CANVAS_COLORS.textPrimary;
    ctx.globalAlpha = 0.35;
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

function drawNade(ctx: CanvasRenderingContext2D, item: BoardNade, items: BoardItem[], o: BoardDrawOpts, selected: boolean) {
  const { size, ui } = o;
  const x = item.x * size;
  const y = item.y * size;
  const style = grenadeStyle(item.type);
  if (o.flying?.has(item.id)) {
    ctx.beginPath();
    ctx.arc(x, y, 5 * ui, 0, Math.PI * 2);
    ctx.fillStyle = style.line;
    ctx.fill();
    ctx.strokeStyle = CANVAS_COLORS.canvas;
    ctx.lineWidth = 2 * ui;
    ctx.stroke();
    return;
  }
  const spot = o.thrown?.has(item.id) && !o.playing ? throwSpot(items, item) : null;
  if (spot) {
    const [cx, cy] = arcMid(spot, [item.x, item.y]);
    ctx.beginPath();
    ctx.moveTo(spot[0] * size, spot[1] * size);
    ctx.quadraticCurveTo(cx * size, cy * size, x, y);
    ctx.strokeStyle = style.line;
    ctx.lineWidth = 1.75 * ui;
    ctx.setLineDash([5 * ui, 5 * ui]);
    ctx.stroke();
    ctx.setLineDash([]);
    if (item.from) {
      ctx.beginPath();
      ctx.arc(spot[0] * size, spot[1] * size, 3 * ui, 0, Math.PI * 2);
      ctx.fillStyle = style.line;
      ctx.fill();
    }
  }
  const left = o.left?.get(item.id);
  if (left === 0) ctx.globalAlpha = 0.25;
  const r = nadeRadius(item.type, ui, o.unitPx);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = CANVAS_COLORS.canvas;
  ctx.globalAlpha *= 0.4;
  ctx.fill();
  ctx.globalAlpha /= 0.4;
  ctx.fillStyle = style.fill;
  ctx.fill();
  ctx.strokeStyle = style.line;
  ctx.lineWidth = 1.75 * ui;
  ctx.stroke();
  if (selected) {
    ctx.beginPath();
    ctx.arc(x, y, r + 4 * ui, 0, Math.PI * 2);
    ctx.strokeStyle = CANVAS_COLORS.textPrimary;
    ctx.lineWidth = 2 * ui;
    ctx.stroke();
  }
}

function nadeMark(ctx: CanvasRenderingContext2D, item: BoardNade, o: BoardDrawOpts) {
  // In the air it is a dot, and a pile is one only when all of it has landed.
  if (o.flying?.has(item.id)) return;
  const mark = o.flying?.size ? undefined : o.labels?.marks.get(item.id);
  if (o.left?.get(item.id) === 0) ctx.globalAlpha = 0.25;
  if (!mark) outlinedText(ctx, nadeLetter(item.type), item.x * o.size, item.y * o.size, grenadeStyle(item.type).line, 12 * o.ui);
  else if (mark.text) outlinedText(ctx, mark.text, ...mark.at, CANVAS_COLORS.textPrimary, 12 * o.ui);
}

function nadeCallout(ctx: CanvasRenderingContext2D, item: BoardNade, o: BoardDrawOpts) {
  const text = o.callouts?.get(item.id);
  if (!text || o.flying?.has(item.id) || (o.labels && !o.labels.callouts.has(item.id))) return;
  outlinedText(ctx, text, item.x * o.size, item.y * o.size + nadeRadius(item.type, o.ui, o.unitPx) + 9 * o.ui, CANVAS_COLORS.textSecondary, 12 * o.ui);
}

function drawPlayer(ctx: CanvasRenderingContext2D, item: BoardPlayer, number: string, o: BoardDrawOpts, selected: boolean) {
  const { size, ui } = o;
  const x = item.x * size;
  const y = item.y * size;
  const r = BOARD_PLAYER_RADIUS * ui;
  const color = sideColor(item.side);
  const rival = !!o.ours && item.side !== o.ours;
  if (selected) {
    ctx.beginPath();
    ctx.arc(x, y, r + 5 * ui, 0, Math.PI * 2);
    ctx.strokeStyle = CANVAS_COLORS.textPrimary;
    ctx.lineWidth = 2.5 * ui;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(x, y, r + 2 * ui, 0, Math.PI * 2);
  ctx.fillStyle = CANVAS_COLORS.canvas;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x, y, rival ? r - ui : r, 0, Math.PI * 2);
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

/** Draw order: utility and drawings under the players; names and callouts on top of all of them. */
const LAYER: Record<BoardItem["kind"], number> = { util: 0, line: 1, arrow: 2, player: 3, text: 4 };

export function drawBoardItems(ctx: CanvasRenderingContext2D, items: BoardItem[], o: BoardDrawOpts) {
  const { numbers } = o;
  const sorted = [...items].sort((a, b) => LAYER[a.kind] - LAYER[b.kind]);
  const each = (draw: (item: BoardItem, selected: boolean) => void) => {
    for (const item of sorted) {
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      draw(item, o.selectedId === item.id);
      ctx.restore();
    }
  };
  each((item, selected) => {
    if (item.kind === "line" || item.kind === "arrow") drawStroke(ctx, item, o, selected);
    else if (item.kind === "util") drawNade(ctx, item, items, o, selected);
  });
  each((item, selected) => {
    if (item.kind === "util") nadeMark(ctx, item, o);
    else if (item.kind === "player") drawPlayer(ctx, item, numbers.get(item.id) ?? "", o, selected);
  });
  each((item, selected) => {
    if (item.kind === "util") nadeCallout(ctx, item, o);
    else if (item.kind === "player") playerName(ctx, item, o, selected);
    else if (item.kind === "text") {
      const [x, y] = [item.x * o.size, item.y * o.size];
      outlinedText(ctx, item.text, x, y, COLOR[item.color], 15 * o.ui);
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
export function actionPoints(step: BoardStep): XY[] {
  const points = step.items.flatMap((i): XY[] => {
    if (i.kind === "player") return step.items.some((a) => (a.kind === "arrow" || a.kind === "util") && a.by === i.id) ? [[i.x, i.y], endOf(step, i.id)!] : [];
    return "points" in i ? i.points : [[i.x, i.y]];
  });
  return points.length > 0 ? points : step.items.flatMap((i): XY[] => (i.kind === "player" ? [[i.x, i.y]] : []));
}
