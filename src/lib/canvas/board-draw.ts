/**
 * Tactic board drawing (S17). Items are in normalised radar coordinates
 * (src/lib/team/board.ts); this turns them into pixels of a canvas whose
 * origin is the radar's corner (the caller sets pan and zoom), and works out
 * what a step looks like while it is played. Colors mirror the Violet Lime
 * tokens via CANVAS_COLORS / GRENADE_STYLE.
 */
import { endOf, type BoardColor, type BoardItem, type BoardNade, type BoardPlayer, type BoardSide, type BoardStep, type XY } from "@/lib/team/board";
import { placeLabels, type LabelSide } from "@/lib/team/play-map";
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

/** Number inside a token: its own short label, or its place among its side's tokens when the label is a name. */
export function tokenNumbers(items: BoardItem[]): Map<string, string> {
  const count = { CT: 0, T: 0 };
  const out = new Map<string, string>();
  for (const i of items) if (i.kind === "player") out.set(i.id, i.label.length <= 2 ? i.label : String(++count[i.side]));
  return out;
}

// ─── Labels ──────────────────────────────────────────────

const nadeRadius = (type: BoardNade["type"], ui: number, unitPx: number) => Math.max(10 * ui, unitPx * (type === "SMOKE" ? SMOKE_UNITS : type === "MOLOTOV" ? MOLOTOV_UNITS : 0));

export interface BoardLabels {
  /** Side of the token a player's name goes to, and how far it moves to stay on the screen; no entry = no room for it. */
  names: Map<string, { side: LabelSide; dx: number }>;
  /** Grenades whose callout has room. */
  callouts: Set<string>;
}

/** Below this width of the visible map (in marker sizes) a name without room is left out: the number is on the token, the name in the list. */
const CROWDED_W = 560;

/** Where names and callouts go so they can be read. Worked out per step, so they don't jump while it is played. */
export function planLabels(items: BoardItem[], places: Map<string, string>, o: { size: number; ui: number; unitPx: number; visible: { x: number; y: number; w: number; h: number } }): BoardLabels {
  const { size, ui, unitPx, visible } = o;
  const r = (BOARD_PLAYER_RADIUS + 2) * ui;
  const px = (i: { x: number; y: number }): XY => [i.x * size, i.y * size];
  const players = items.filter((i) => i.kind === "player");
  const nades = items.filter((i) => i.kind === "util");
  const named = players.filter((p) => p.label.length > 2);
  const sides = placeLabels(
    named.map((p) => ({ at: px(p), w: p.label.length * 7.4 * ui, h: 15 * ui, r })),
    visible,
    [...players.filter((p) => p.label.length <= 2).map((p) => ({ at: px(p), r })), ...nades.map((n) => ({ at: px(n), r: 11 * ui }))]
  );

  type Box = { x: number; y: number; w: number; h: number };
  const taken: Box[] = [];
  const free = (b: Box) => taken.every((t) => b.x >= t.x + t.w || t.x >= b.x + b.w || b.y >= t.y + t.h || t.y >= b.y + b.h);
  const discs = players.map((p) => ({ id: p.id, at: px(p) }));
  const boxDist = (b: Box, [x, y]: XY) => Math.hypot(x - Math.min(b.x + b.w, Math.max(b.x, x)), y - Math.min(b.y + b.h, Math.max(b.y, y)));
  const offDiscs = (b: Box, id?: string) =>
    discs.every((d) => d.id === id || boxDist(b, d.at) >= r - 3 * ui);

  const names: BoardLabels["names"] = new Map();
  const crowded = visible.w < CROWDED_W * ui;
  named.forEach((p, i) => {
    const [x, y] = px(p);
    if (x < visible.x || y < visible.y || x > visible.x + visible.w || y > visible.y + visible.h) return;
    const [w, h, side] = [p.label.length * 7 * ui, 13 * ui, sides[i]];
    const dx = side === "top" || side === "bottom" ? Math.max(visible.x + 4 - (x - w / 2), 0) + Math.min(visible.x + visible.w - 4 - (x + w / 2), 0) : 0;
    const box = { x: side === "right" ? x + r : side === "left" ? x - r - w : x - w / 2 + dx, y: side === "top" ? y - r - h : side === "bottom" ? y + r : y - h / 2, w, h };
    if (crowded && !(free(box) && offDiscs(box, p.id))) return;
    names.set(p.id, { side, dx });
    taken.push(box);
  });
  // A callout never lies on a grenade or an arrow's tip, or a second time next to itself: three smokes on Stairs say it once.
  const callouts = new Set<string>();
  const said: Array<{ text: string; at: XY }> = [];
  const tips = items.flatMap((i): XY[] => { if (i.kind !== "arrow") return []; const [x, y] = i.points[i.points.length - 1]; return [px({ x, y })]; });
  const offNades = (b: Box, id: string) => nades.every((n) => n.id === id || boxDist(b, px(n)) >= 9 * ui) && tips.every((t) => boxDist(b, t) >= 6 * ui);
  for (const n of nades) {
    const [x, y] = px(n);
    const text = places.get(n.id) ?? "";
    if (said.some((s) => s.text === text && Math.hypot(s.at[0] - x, s.at[1] - y) < 90 * ui)) continue;
    const w = (text || "18 s").length * 6.6 * ui;
    const box = { x: x - w / 2, y: y + nadeRadius(n.type, ui, unitPx) + 2 * ui, w, h: 13 * ui };
    const inside = box.x >= visible.x && box.x + w <= visible.x + visible.w && box.y + box.h <= visible.y + visible.h;
    if (!inside || !free(box) || !offDiscs(box) || !offNades(box, n.id)) continue;
    callouts.add(n.id);
    if (text) said.push({ text, at: [x, y] });
    taken.push(box);
  }
  return { names, callouts };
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
  /** Who throws from where is drawn for these; the rest only stand there. */
  thrown?: Set<string>;
  flying?: Set<string>;
  /** Seconds left of older smokes and fires; 0 = gone, drawn as a trace. */
  left?: Map<string, number>;
  /** Callouts of the landing spots. */
  places?: Map<string, string>;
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

function outlinedText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, fill: string, px: number, align: CanvasTextAlign = "center") {
  ctx.font = `600 ${px}px ${pageFont("sans")}`;
  ctx.textAlign = align;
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
  outlinedText(ctx, item.type === "HE" ? "HE" : item.type[0], x, y, style.line, 12 * ui);
  const text = [o.places?.get(item.id), left ? `${left} s` : null].filter(Boolean).join(" ");
  if (text && left !== 0 && (selected || !o.labels || o.labels.callouts.has(item.id))) outlinedText(ctx, text, x, y + r + 9 * ui, CANVAS_COLORS.textSecondary, 12 * ui);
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
  if (item.label.length <= 2) return;
  const placed = o.labels?.names.get(item.id);
  if (o.labels && !placed && !selected) return;
  const { side, dx } = placed ?? { side: "bottom", dx: 0 };
  const gap = r + 6 * ui;
  const fill = rival ? color : CANVAS_COLORS.textPrimary;
  if (side === "right") outlinedText(ctx, item.label, x + gap, y, fill, 13 * ui, "left");
  else if (side === "left") outlinedText(ctx, item.label, x - gap, y, fill, 13 * ui, "right");
  else outlinedText(ctx, item.label, x + dx, side === "top" ? y - gap - 5 * ui : y + gap + 5 * ui, fill, 13 * ui);
}

/** Draw order: utility and drawings under the players, text on top. */
const LAYER: Record<BoardItem["kind"], number> = { util: 0, line: 1, arrow: 2, player: 3, text: 4 };

export function drawBoardItems(ctx: CanvasRenderingContext2D, items: BoardItem[], o: BoardDrawOpts) {
  const numbers = tokenNumbers(items);
  for (const item of [...items].sort((a, b) => LAYER[a.kind] - LAYER[b.kind])) {
    const selected = o.selectedId === item.id;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (item.kind === "line" || item.kind === "arrow") drawStroke(ctx, item, o, selected);
    else if (item.kind === "util") drawNade(ctx, item, items, o, selected);
    else if (item.kind === "player") drawPlayer(ctx, item, numbers.get(item.id) ?? "", o, selected);
    else {
      const [x, y] = [item.x * o.size, item.y * o.size];
      outlinedText(ctx, item.text, x, y, COLOR[item.color], 15 * o.ui);
      if (selected) {
        const w = ctx.measureText(item.text).width;
        ctx.strokeStyle = CANVAS_COLORS.textPrimary;
        ctx.lineWidth = 2 * o.ui;
        ctx.strokeRect(x - w / 2 - 6 * o.ui, y - 13 * o.ui, w + 12 * o.ui, 26 * o.ui);
      }
    }
    ctx.restore();
  }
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
