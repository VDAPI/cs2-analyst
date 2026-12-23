/**
 * Drawing of /heatmaps on top of the radar: filled positions, their labels and
 * the shots into one position. The shapes are ready paths (one mask per map and
 * floor), so a filter only fills them again.
 */
import type { Region, Side, ZoneBalance, ZoneVerdict } from "@/lib/analysis/duel-zones";
import { MIN_DUELS, winShare } from "@/lib/analysis/duel-zones";
import { CANVAS_COLORS } from "./palette";
import { overlaps, placeLabels, type Anchor, type Box, type LabelRequest } from "./zone-regions";

/** A position as /callouts prepares it (`Scene.names`). */
export interface ZoneArea {
  key: string;
  path: Path2D;
  anchors: Anchor[];
}

/** A part of the map: the outline around its positions. */
export interface RegionArea {
  region: Region;
  path: Path2D;
  /** Top, bottom, left and right end of the outline. */
  ends: ReadonlyArray<{ x: number; y: number }>;
}

type Point = { x: number; y: number };

export interface ZonePaint {
  colour: string;
  alpha: number;
}

export const SIDE_COLOUR: Record<Side, string> = { CT: CANVAS_COLORS.ct, T: CANVAS_COLORS.t };

const VERDICT_COLOUR: Record<NonNullable<ZoneVerdict>, string> = { good: CANVAS_COLORS.good, bad: CANVAS_COLORS.mistake };

/** Colour only for a sure verdict; otherwise a quiet fill, stronger where more duels happened. */
export function balancePaint(z: ZoneBalance, busiest: number): ZonePaint {
  if (z.verdict) return { colour: VERDICT_COLOUR[z.verdict], alpha: 0.55 };
  return { colour: CANVAS_COLORS.textSecondary, alpha: 0.1 + (0.4 * (z.wins + z.losses)) / Math.max(1, busiest) };
}

/** "41%" from MIN_DUELS duels, "3–1" below: a share of four duels means nothing. */
export const balanceText = (wins: number, losses: number) =>
  wins + losses >= MIN_DUELS ? `${Math.round(winShare(wins, losses) * 100)}%` : `${wins}–${losses}`;

export function drawZones(ctx: CanvasRenderingContext2D, areas: readonly ZoneArea[], paintOf: (key: string) => ZonePaint | null, ui: number) {
  ctx.save();
  ctx.lineJoin = "round";
  for (const a of areas) {
    const paint = paintOf(a.key);
    if (!paint) continue;
    ctx.globalAlpha = paint.alpha;
    ctx.fillStyle = paint.colour;
    ctx.fill(a.path, "evenodd");
    // A dark seam keeps neighbours apart without a second colour.
    ctx.globalAlpha = 0.7;
    ctx.strokeStyle = CANVAS_COLORS.canvas;
    ctx.lineWidth = 1.5 * ui;
    ctx.stroke(a.path);
  }
  ctx.restore();
}

export function outlineZone(ctx: CanvasRenderingContext2D, area: ZoneArea, strong: boolean, ui: number) {
  ctx.save();
  ctx.lineJoin = "round";
  ctx.strokeStyle = CANVAS_COLORS.textPrimary;
  ctx.globalAlpha = strong ? 1 : 0.7;
  ctx.lineWidth = (strong ? 3 : 2) * ui;
  ctx.stroke(area.path);
  ctx.restore();
}

/** Reach of a ring, canvas units. */
export const RING = 26;

/** Where a position with no area of its own lies (Hut under its roof). */
export function ringZone(ctx: CanvasRenderingContext2D, at: Point, strong: boolean, ui: number) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(at.x, at.y, RING, 0, Math.PI * 2);
  for (const [colour, width] of [[CANVAS_COLORS.canvas, 5.5], [CANVAS_COLORS.textPrimary, strong ? 3 : 2]] as const) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = width * ui;
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Where a region's tag goes: at the end of its outline that hides the fewest
 * numbers, on the outer side of it, inside the picture.
 */
export function tagBox(ends: RegionArea["ends"], w: number, h: number, size: number, taken: readonly Box[], spots: readonly Point[]): Box {
  const gap = h * 0.7;
  const shift = [[0, -gap], [0, gap], [-(w / 2 + h * 0.2), 0], [w / 2 + h * 0.2, 0]];
  const inside = (v: number, half: number) => Math.min(size - half - 2, Math.max(half + 2, v));
  const boxes = ends.map(({ x, y }, i): Box => {
    const [cx, cy] = [inside(x + shift[i][0], w / 2), inside(y + shift[i][1], h / 2)];
    return [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2];
  });
  const cost = (b: Box) =>
    10 * taken.filter((t) => overlaps(b, t)).length + spots.filter((p) => overlaps(b, [p.x - h, p.y - h * 0.8, p.x + h, p.y + h * 0.8])).length;
  return boxes.reduce((best, b) => (cost(b) < cost(best) ? b : best));
}

export interface RegionTag {
  area: RegionArea;
  verdict: NonNullable<ZoneVerdict>;
  text: string;
}

/** Regions with a sure verdict: an outline in its colour. */
export function outlineRegions(ctx: CanvasRenderingContext2D, tags: readonly RegionTag[], ui: number) {
  ctx.save();
  ctx.lineJoin = "round";
  for (const { area, verdict } of tags) {
    for (const [colour, width] of [[CANVAS_COLORS.canvas, 5.5], [VERDICT_COLOUR[verdict], 3]] as const) {
      ctx.strokeStyle = colour;
      ctx.lineWidth = width * ui;
      ctx.stroke(area.path);
    }
  }
  ctx.restore();
}

/** Their tags "Rejon A 48%", `px` = one CSS pixel. Returns the tags' boxes. */
export function drawRegionTags(ctx: CanvasRenderingContext2D, tags: readonly RegionTag[], spots: readonly Point[], covered: readonly Box[], px: number, family: string): Box[] {
  ctx.save();
  ctx.font = `700 ${MIN_TEXT * px}px ${family}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const boxes: Box[] = [];
  for (const { area, verdict, text } of tags) {
    const box = tagBox(area.ends, ctx.measureText(text).width + 12 * px, 20 * px, ctx.canvas.width, [...covered, ...boxes], spots);
    boxes.push(box);
    ctx.beginPath();
    ctx.roundRect(box[0], box[1], box[2] - box[0], box[3] - box[1], 4 * px);
    ctx.fillStyle = VERDICT_COLOUR[verdict];
    ctx.fill();
    ctx.fillStyle = CANVAS_COLORS.canvas;
    ctx.fillText(text, (box[0] + box[2]) / 2, (box[1] + box[3]) / 2 + px);
  }
  ctx.restore();
  return boxes;
}

/** Smallest text on the screen, CSS pixels. */
export const MIN_TEXT = 12;

/**
 * What a label gets when the map is full. "must": always with its name.
 * "may": its number, and the name while there is room. "last": after all the
 * others, whole or not at all (the list has it).
 */
export type LabelRank = "must" | "may" | "last";

/** By the number of duels: a position the list judges always has its name. */
export const labelRank = (duels: number): LabelRank => (duels >= MIN_DUELS ? "must" : duels >= 4 ? "may" : "last");

export interface ZoneLabel {
  key: string;
  /** Empty = the name alone. */
  value: string;
  /** Bigger text. */
  strong: boolean;
  rank: LabelRank;
  /** Colours the number of a position with no area to fill. */
  verdict?: ZoneVerdict;
}

/** Room a name with its number takes next to another number on a phone, canvas units. */
const LABEL_ROOM = { x: 120, y: 80 };
const SPOT_STEP = 8;
const SPOT_REACH = 288;

/**
 * Label spots that leave room for the neighbours' numbers: a big position
 * (Nuke's Outside) moves its label inside its own area to where it covers the
 * fewest duels of others; a small one has nowhere to go and stays. `duels`:
 * what is labelled now.
 */
export function clearSpots(
  areas: readonly ZoneArea[],
  spots: ReadonlyMap<string, Point>,
  duels: ReadonlyMap<string, number>,
  placeAt: (x: number, y: number) => string | null
): Map<string, Point> {
  const out = new Map([...spots].filter(([key]) => duels.has(key)));
  for (const { key, anchors } of [...areas].sort((a, b) => (b.anchors[0]?.area ?? 0) - (a.anchors[0]?.area ?? 0))) {
    const at = out.get(key);
    if (!at || !anchors[0]) continue;
    const others = [...out].filter(([k]) => k !== key);
    const covered = (p: Point) =>
      others.reduce((n, [k, o]) => (Math.abs(o.x - p.x) < LABEL_ROOM.x && Math.abs(o.y - p.y) < LABEL_ROOM.y ? n + (duels.get(k) ?? 0) : n), 0);
    const inside = (p: Point) => [-1, 0, 1].every((i) => [-1, 0, 1].every((j) => placeAt(p.x + i * 30, p.y + j * 25) === key));
    let best = at;
    let least = covered(at);
    let far = 0;
    for (let dy = -SPOT_REACH; dy <= SPOT_REACH && least > 0; dy += SPOT_STEP)
      for (let dx = -SPOT_REACH; dx <= SPOT_REACH; dx += SPOT_STEP) {
        const p = { x: at.x + dx, y: at.y + dy };
        const n = covered(p);
        const d = Math.hypot(dx, dy);
        if ((n < least || (n === least && d < far)) && inside(p)) [best, least, far] = [p, n, d];
      }
    out.set(key, best);
  }
  return out;
}

/**
 * Places the labels, first item first: every "must" with its name, every
 * "may" at least as a number, then names of the "may" ones that push nothing
 * off the map, then the "last" ones where there is still room. `request`:
 * places a label may take with or without its name, the best first.
 */
export function layLabels<T>(
  items: ReadonlyArray<{ item: T; rank: LabelRank }>,
  request: (item: T, named: boolean) => Array<Omit<LabelRequest<T>, "item" | "once">>,
  size: { width: number; height: number },
  { blocked = [], covered = [] }: { blocked?: Box[]; covered?: Box[] } = {}
): Array<{ item: T; named: boolean; x: number; y: number; box: Box }> {
  type Version = { item: T; named: boolean };
  const versions = (item: T, i: string, named: boolean): LabelRequest<Version>[] => request(item, named).map((r) => ({ ...r, item: { item, named }, once: i }));
  const main = items.filter((i) => i.rank !== "last");
  const place = (names: ReadonlySet<T>) =>
    placeLabels(main.flatMap(({ item }, i) => [...(names.has(item) ? versions(item, `${i}`, true) : []), ...versions(item, `${i}`, false)]), size.width, size.height, blocked, covered);
  const names = new Set(items.filter((i) => i.rank === "must").map((i) => i.item));
  let best = place(names);
  for (const { item, rank } of main) {
    if (rank !== "may") continue;
    const next = place(new Set([...names, item]));
    const named = new Map(next.map((l) => [l.item.item, l.item.named]));
    if (!named.get(item) || best.some((l) => (l.item.named ? !named.get(l.item.item) : !named.has(l.item.item)))) continue;
    names.add(item);
    best = next;
  }
  const last = placeLabels(
    items.flatMap(({ item, rank }, i) => (rank === "last" ? versions(item, `${i}`, true) : [])),
    size.width,
    size.height,
    blocked,
    [...covered, ...best.map((l) => l.box)]
  );
  return [...best, ...last].map(({ item, x, y, box }) => ({ ...item, x, y, box }));
}

/**
 * Name over number; `px` = one CSS pixel, so no text is under 12 px on any
 * screen. Returns what is drawn, for taps: a position under another one has
 * only its label.
 */
export function drawZoneLabels(
  ctx: CanvasRenderingContext2D,
  spots: ReadonlyMap<string, Point>,
  labels: readonly ZoneLabel[],
  px: number,
  families: { names: string; numbers: string },
  /** Name of the area under a point; a label stays on its own. */
  areaAt: (x: number, y: number) => string | null,
  /** How many times closer the map is. */
  reach: number,
  room: { blocked?: Box[]; covered?: Box[] } = {}
): Array<{ key: string; box: Box }> {
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  const style = (l: ZoneLabel) => {
    const [name, value] = l.strong ? [13, 15] : [MIN_TEXT, 13];
    return { name: name * px, value: l.value ? value * px : 0, nameFont: `600 ${name * px}px ${families.names}`, valueFont: `700 ${value * px}px ${families.numbers}` };
  };
  const request = (l: ZoneLabel, named: boolean) => {
    const { name, value, nameFont, valueFont } = style(l);
    if (!named && !l.value) return [];
    const { x, y } = spots.get(l.key)!;
    ctx.font = nameFont;
    const nameWidth = named ? ctx.measureText(l.key).width : 0;
    ctx.font = valueFont;
    const size = { x, y, w: Math.max(nameWidth, ctx.measureText(l.value).width) + 5 * px, h: (named ? name : 0) + value + 2 * px };
    // Off its own place a label would read as the neighbour's: better none, the list has it.
    const own = areaAt(x, y) === l.key;
    const home = (hx: number, hy: number) => (own ? areaAt(hx, hy) === l.key : Math.hypot(hx - x, hy - y) <= RING * reach);
    return [...(own ? [{ ...size, home }] : []), { ...size, home, share: 0 }, ...(l.rank === "must" ? [size] : [])];
  };
  const write = (text: string, x: number, y: number, font: string, fill: string) => {
    ctx.font = font;
    ctx.lineWidth = 3 * px;
    ctx.strokeStyle = "rgba(8, 7, 13, 0.85)";
    ctx.strokeText(text, x, y);
    ctx.fillStyle = fill;
    ctx.fillText(text, x, y);
  };
  const placed = layLabels(labels.filter((l) => spots.has(l.key)).map((item) => ({ item, rank: item.rank })), request, ctx.canvas, room);
  for (const { item, named, x, box } of placed) {
    const { name, value, nameFont, valueFont } = style(item);
    const fill = item.rank === "last" && !item.strong ? CANVAS_COLORS.textSecondary : CANVAS_COLORS.textPrimary;
    if (named) write(item.key, x, box[1] + px + name / 2, nameFont, fill);
    if (item.value) write(item.value, x, box[3] - px - value / 2, valueFont, item.verdict ? VERDICT_COLOUR[item.verdict] : fill);
  }
  ctx.restore();
  return placed.map(({ item, box }) => ({ key: item.key, box }));
}

/** Part of the map on the canvas: `k` times bigger, (x, y) in its top left corner. */
export interface Camera {
  k: number;
  x: number;
  y: number;
}

export const WHOLE_MAP: Camera = { k: 1, x: 0, y: 0 };
const CLOSEST = 2.2;
/** Room around what the camera shows, canvas units. */
const CAMERA_PAD = 60;

/** The closest look (at most `CLOSEST`) with all the points in it, never past the edge of the map. */
export function cameraOn(points: readonly Point[], size: number): Camera {
  if (points.length === 0) return WHOLE_MAP;
  const span = (of: number[]) => ({ mid: (Math.min(...of) + Math.max(...of)) / 2, length: Math.max(...of) - Math.min(...of) + 2 * CAMERA_PAD });
  const [h, v] = [span(points.map((p) => p.x)), span(points.map((p) => p.y))];
  const k = Math.min(CLOSEST, Math.max(1, size / Math.max(h.length, v.length)));
  const start = (mid: number) => Math.min(size - size / k, Math.max(0, mid - size / k / 2));
  return { k, x: start(h.mid), y: start(v.mid) };
}

export interface Shot {
  from: { x: number; y: number };
  to: { x: number; y: number };
  /** Side of the shooter; the victim is on the other one. */
  side: Side;
}

/** Shooter (dot) → victim (cross). With `active` set, the other shots keep only faint ends. */
export function drawShots(ctx: CanvasRenderingContext2D, shots: readonly Shot[], active: number | null, ui: number) {
  ctx.save();
  ctx.lineCap = "round";
  const order = shots.map((_, i) => i).sort((a, b) => Number(a === active) - Number(b === active));
  // Many deaths on one screen: thinner lines, so the zones under them stay readable.
  const crowd = shots.length > 24 ? 0.55 : 1;
  for (const i of order) {
    const { from, to, side } = shots[i];
    const on = active === i;
    const alpha = active === null ? (crowd < 1 ? 0.6 : 0.9) : on ? 1 : 0.18;
    const colour = SIDE_COLOUR[side];
    const width = (on ? 3 : 2 * crowd) * ui;
    const angle = Math.atan2(to.y - from.y, to.x - from.x);
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    const cross = 5 * ui;
    ctx.globalAlpha = alpha;
    if (length > cross * 2 && (on || active === null)) {
      const tip = { x: to.x - Math.cos(angle) * cross * 1.6, y: to.y - Math.sin(angle) * cross * 1.6 };
      const line = (style: string, extra: number) => {
        ctx.strokeStyle = style;
        ctx.lineWidth = width + extra;
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(tip.x, tip.y);
        ctx.stroke();
      };
      line(CANVAS_COLORS.canvas, 2 * ui);
      line(colour, 0);
      const head = (on ? 9 : 7) * ui;
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.moveTo(tip.x, tip.y);
      ctx.lineTo(tip.x - Math.cos(angle - 0.45) * head, tip.y - Math.sin(angle - 0.45) * head);
      ctx.lineTo(tip.x - Math.cos(angle + 0.45) * head, tip.y - Math.sin(angle + 0.45) * head);
      ctx.closePath();
      ctx.fill();
    }
    dot(ctx, from.x, from.y, (on ? 6 : 4.5) * ui, colour, ui);
    mark(ctx, to.x, to.y, cross, SIDE_COLOUR[side === "CT" ? "T" : "CT"], ui);
  }
  ctx.restore();
}

/** Somebody who shot. */
export function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, colour: string, ui: number) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = colour;
  ctx.fill();
  ctx.lineWidth = 1.5 * ui;
  ctx.strokeStyle = CANVAS_COLORS.canvas;
  ctx.stroke();
}

/** Somebody who died. */
export function mark(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, colour: string, ui: number) {
  for (const [style, width] of [[CANVAS_COLORS.canvas, 5], [colour, 2.5]] as const) {
    ctx.strokeStyle = style;
    ctx.lineWidth = width * ui;
    ctx.beginPath();
    ctx.moveTo(x - r, y - r);
    ctx.lineTo(x + r, y + r);
    ctx.moveTo(x + r, y - r);
    ctx.lineTo(x - r, y + r);
    ctx.stroke();
  }
}
