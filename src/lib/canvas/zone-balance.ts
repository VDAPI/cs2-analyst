/**
 * Drawing of /heatmaps on top of the radar: filled positions, their labels and
 * the shots into one position. The shapes are ready paths (one mask per map and
 * floor), so a filter only fills them again.
 */
import type { Region, Side, ZoneBalance, ZoneVerdict } from "@/lib/analysis/duel-zones";
import { MIN_DUELS, winShare } from "@/lib/analysis/duel-zones";
import { CANVAS_COLORS } from "./palette";
import { overlaps, placeLabels, type Anchor, type Box, type LabelRequest, type PlacedLabel } from "./zone-regions";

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
 * numbers, on the outer side of it, inside the picture, and not on a position
 * of another region (`foreign`): "Rejon A" over Market reads as Market's.
 */
export function tagBox(
  ends: RegionArea["ends"],
  w: number,
  h: number,
  size: number,
  taken: readonly Box[],
  spots: readonly Point[],
  foreign: (x: number, y: number) => boolean = () => false
): Box {
  const gap = h * 0.7;
  const shift = [[0, -gap], [0, gap], [-(w / 2 + h * 0.2), 0], [w / 2 + h * 0.2, 0]];
  const inside = (v: number, half: number) => Math.min(size - half - 2, Math.max(half + 2, v));
  const boxes = ends.map(({ x, y }, i): Box => {
    const [cx, cy] = [inside(x + shift[i][0], w / 2), inside(y + shift[i][1], h / 2)];
    return [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2];
  });
  const cost = (b: Box) => {
    let off = 0;
    for (let i = 0; i <= 8; i++) for (const k of [0, 0.5, 1]) if (foreign(b[0] + (i / 8) * w, b[1] + k * h)) off++;
    return (
      10 * taken.filter((t) => overlaps(b, t)).length +
      spots.filter((p) => overlaps(b, [p.x - h, p.y - h * 0.8, p.x + h, p.y + h * 0.8])).length +
      (6 * off) / 27
    );
  };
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

/** Text sizes and fonts: `px` = one CSS pixel, so no text is under 12 px on any screen. */
export interface TextStyle {
  px: number;
  names: string;
  numbers: string;
  /** Width of a text in a font, canvas units. */
  measure: (text: string, font: string) => number;
}

const tagFont = ({ px, names }: TextStyle) => `700 ${MIN_TEXT * px}px ${names}`;

/** Boxes of the tags "Rejon A 48%". */
export function layTags(
  tags: readonly RegionTag[],
  spots: readonly Point[],
  covered: readonly Box[],
  size: number,
  text: TextStyle,
  /** The region a point lies in, null = none. */
  regionAt: (x: number, y: number) => Region | null
): Box[] {
  const boxes: Box[] = [];
  for (const { area, text: label } of tags) {
    const foreign = (x: number, y: number) => ![null, area.region].includes(regionAt(x, y));
    boxes.push(tagBox(area.ends, text.measure(label, tagFont(text)) + 12 * text.px, 20 * text.px, size, [...covered, ...boxes], spots, foreign));
  }
  return boxes;
}

export function drawRegionTags(ctx: CanvasRenderingContext2D, tags: readonly RegionTag[], boxes: readonly Box[], text: TextStyle) {
  const { px } = text;
  ctx.save();
  ctx.font = tagFont(text);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  tags.forEach(({ verdict, text: label }, i) => {
    const box = boxes[i];
    ctx.beginPath();
    ctx.roundRect(box[0], box[1], box[2] - box[0], box[3] - box[1], 4 * px);
    ctx.fillStyle = VERDICT_COLOUR[verdict];
    ctx.fill();
    ctx.fillStyle = CANVAS_COLORS.canvas;
    ctx.fillText(label, (box[0] + box[2]) / 2, (box[1] + box[3]) / 2 + px);
  });
  ctx.restore();
}

/** Smallest text on the screen, CSS pixels. */
export const MIN_TEXT = 12;

/**
 * Whose label comes first when the map is full. "must": placed also next to
 * its position. "may": only on it. "last": after all the others. Always the
 * name with its number, or nothing (the list has it): "4–1" alone over A says
 * nobody knows what.
 */
export type LabelRank = "must" | "may" | "last";

/** By the number of duels: a position the list judges comes first. */
export const labelRank = (duels: number): LabelRank => (duels >= MIN_DUELS ? "must" : duels >= 4 ? "may" : "last");

export interface ZoneLabel {
  key: string;
  /** Empty = the name alone. */
  value: string;
  /** Bigger text. */
  strong: boolean;
  rank: LabelRank;
  /** Never left out: over the shots when there is no other room. */
  sure?: boolean;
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

const RANKS: readonly LabelRank[] = ["must", "may", "last"];

/** Places the labels by rank, and inside one the first item first. `request`: places a label may take, the best first. */
export function layLabels<T extends { rank: LabelRank }>(
  items: readonly T[],
  request: (item: T) => Array<Omit<LabelRequest<T>, "item" | "once">>,
  size: { width: number; height: number },
  { blocked = [], covered = [] }: { blocked?: Box[]; covered?: Box[] } = {}
): Array<PlacedLabel<T>> {
  const order = RANKS.flatMap((rank) => items.filter((i) => i.rank === rank));
  return placeLabels(order.flatMap((item, i) => request(item).map((r) => ({ ...r, item, once: `${i}` }))), size.width, size.height, blocked, covered);
}

function labelStyle(l: ZoneLabel, { px, names, numbers }: TextStyle) {
  const [name, value] = l.strong ? [13, 15] : [MIN_TEXT, 13];
  return { name: name * px, value: l.value ? value * px : 0, nameFont: `600 ${name * px}px ${names}`, valueFont: `700 ${value * px}px ${numbers}` };
}

/** How much of a label lies on its own area: as much as there is room for, a spot further off before a neighbour's colour. */
const OWN_SHARES = [0.8, 0.65, 0.5, 0];

export type LaidLabel = PlacedLabel<ZoneLabel>;

/** Name over number: where each goes. Taps read the boxes too: a position under another one has only its label. */
export function layZoneLabels(
  spots: ReadonlyMap<string, Point>,
  labels: readonly ZoneLabel[],
  size: number,
  text: TextStyle,
  /** Name of the area under a point; a label stays on its own. */
  areaAt: (x: number, y: number) => string | null,
  /** How many times closer the map is. */
  reach: number,
  /** `coloured`: areas with a verdict; a label that strays onto one would read as its number. */
  { coloured, ...room }: { blocked?: Box[]; covered?: Box[]; coloured?: (key: string) => boolean } = {}
): LaidLabel[] {
  const request = (l: ZoneLabel) => {
    const { name, value, nameFont, valueFont } = labelStyle(l, text);
    const { x, y } = spots.get(l.key)!;
    const box = { x, y, w: Math.max(text.measure(l.key, nameFont), text.measure(l.value, valueFont)) + 5 * text.px, h: name + value + 2 * text.px };
    // Off its own place a label would read as the neighbour's: better none, the list has it.
    const own = areaAt(x, y) === l.key;
    const home = (hx: number, hy: number) => (own ? areaAt(hx, hy) === l.key : Math.hypot(hx - x, hy - y) <= RING * reach);
    return [...(own ? OWN_SHARES : [0]).map((share) => ({ ...box, home, share })), ...(l.rank === "must" ? [{ ...box, must: l.sure }] : [])];
  };
  const lay = (some: readonly ZoneLabel[]) => layLabels(some, request, { width: size, height: size }, room);
  const known = labels.filter((l) => spots.has(l.key));
  const laid = lay(known);
  const lost = new Set(coloured && laid.filter((l) => strays(l, spots.get(l.item.key)!, areaAt, coloured)).map((l) => l.item));
  return lost.size > 0 ? lay(known.filter((l) => !lost.has(l))) : laid;
}

/** More than half of the label off its own area, and a good part on another one's colour. One with no area of its own (Hut under its roof) belongs there. */
function strays({ item, box }: LaidLabel, spot: Point, areaAt: (x: number, y: number) => string | null, coloured: (key: string) => boolean): boolean {
  if (areaAt(spot.x, spot.y) !== item.key) return false;
  const [w, h] = [box[2] - box[0], box[3] - box[1]];
  const under = Array.from({ length: 45 }, (_, i) => areaAt(box[0] + (((i % 9) + 0.5) / 9) * w, box[1] + ((Math.floor(i / 9) + 0.5) / 5) * h));
  const share = (of: (key: string) => boolean) => under.filter((key) => key !== null && of(key)).length / under.length;
  return share((key) => key === item.key) < 0.5 && share((key) => key !== item.key && coloured(key)) > 0.25;
}

/** `at`: where a point of the laid out canvas is now, while the camera still moves. `plate`: on a dark plate, over other labels. */
export function drawZoneLabels(ctx: CanvasRenderingContext2D, labels: readonly LaidLabel[], text: TextStyle, { at, plate }: { at?: (p: Point) => Point; plate?: boolean } = {}) {
  const { px } = text;
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  const write = (line: string, x: number, y: number, font: string, fill: string) => {
    ctx.font = font;
    ctx.lineWidth = 3 * px;
    ctx.strokeStyle = "rgba(8, 7, 13, 0.85)";
    ctx.strokeText(line, x, y);
    ctx.fillStyle = fill;
    ctx.fillText(line, x, y);
  };
  for (const { item, box, ...middle } of labels) {
    const { x, y } = at ? at(middle) : middle;
    const { name, value, nameFont, valueFont } = labelStyle(item, text);
    const half = (box[3] - box[1]) / 2;
    const fill = item.rank === "last" && !item.strong ? CANVAS_COLORS.textSecondary : CANVAS_COLORS.textPrimary;
    if (plate) {
      const w = box[2] - box[0] + 8 * px;
      ctx.fillStyle = CANVAS_COLORS.surface2;
      ctx.beginPath();
      ctx.roundRect(x - w / 2, y - half - 3 * px, w, 2 * half + 6 * px, 4 * px);
      ctx.fill();
    }
    write(item.key, x, y - half + px + name / 2, nameFont, fill);
    if (item.value) write(item.value, x, y + half - px - value / 2, valueFont, item.verdict ? VERDICT_COLOUR[item.verdict] : fill);
  }
  ctx.restore();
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
