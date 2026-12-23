/**
 * Drawing of /heatmaps on top of the radar: filled positions, their labels and
 * the shots into one position. The shapes are ready paths (one mask per map and
 * floor), so a filter only fills them again.
 */
import type { Side, ZoneBalance } from "@/lib/analysis/duel-zones";
import { MIN_DUELS, winShare } from "@/lib/analysis/duel-zones";
import { CANVAS_COLORS } from "./palette";
import { placeLabels, type Anchor, type LabelRequest, type PlacedLabel } from "./zone-regions";

/** A position as /callouts prepares it (`Scene.names`). */
export interface ZoneArea {
  key: string;
  path: Path2D;
  anchors: Anchor[];
}

export interface ZonePaint {
  colour: string;
  alpha: number;
}

export const SIDE_COLOUR: Record<Side, string> = { CT: CANVAS_COLORS.ct, T: CANVAS_COLORS.t };

/** Colour only for a sure verdict; otherwise a quiet fill, stronger where more duels happened. */
export function balancePaint(z: ZoneBalance, busiest: number): ZonePaint {
  if (z.verdict) return { colour: z.verdict === "good" ? CANVAS_COLORS.good : CANVAS_COLORS.mistake, alpha: 0.55 };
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

export interface ZoneLabel {
  key: string;
  /** Empty = the name alone. */
  value: string;
  /** Bigger text, and the name stays on a small map. */
  strong: boolean;
  quiet?: boolean;
}

/** Names on a map too small for all of them, busiest positions first. */
export const SMALL_MAP_NAMES = 5;

/**
 * Numbers first, then names while there is room: a name is added only when it
 * finds a free spot and pushes no other label off the map. `items` come
 * busiest first; `must` = always with its name.
 */
export function nameSome<T>(
  items: ReadonlyArray<{ item: T; must: boolean; may: boolean }>,
  request: (item: T, named: boolean) => LabelRequest<T>,
  width: number,
  height: number
): Array<PlacedLabel<T> & { named: boolean }> {
  const named = new Set(items.filter((i) => i.must).map((i) => i.item));
  const place = (names: ReadonlySet<T>) => placeLabels(items.map((i) => request(i.item, names.has(i.item))), width, height);
  let best = place(named);
  for (const { item, may } of items) {
    if (named.size >= SMALL_MAP_NAMES) break;
    if (!may || named.has(item)) continue;
    const next = place(new Set([...named, item]));
    const shown = new Set(next.map((l) => l.item));
    if (!shown.has(item) || best.some((l) => !shown.has(l.item))) continue;
    named.add(item);
    best = next;
  }
  return best.map((l) => ({ ...l, named: named.has(l.item) }));
}

/** Name over number, first label first; one that finds no free spot is left out (the list has it). */
export function drawZoneLabels(ctx: CanvasRenderingContext2D, areas: readonly ZoneArea[], labels: readonly ZoneLabel[], ui: number, families: { names: string; numbers: string }) {
  const { width, height } = ctx.canvas;
  // Under about 450 px all the names would cover the map: only the busiest get theirs, the list has the rest.
  const small = ui > 1.6;
  const byKey = new Map(areas.map((a) => [a.key, a]));
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  const style = (l: ZoneLabel) => {
    const px = l.strong ? 19 : 15;
    return { px, nameFont: `600 ${(l.strong ? 15 : 13) * ui}px ${families.names}`, valueFont: `700 ${px * ui}px ${families.numbers}` };
  };
  const request = (l: ZoneLabel, named: boolean): LabelRequest<ZoneLabel> => {
    const { px, nameFont, valueFont } = style(l);
    const spot = byKey.get(l.key)!.anchors[0];
    ctx.font = nameFont;
    const nameWidth = named ? ctx.measureText(l.key).width : 0;
    ctx.font = valueFont;
    return { item: l, x: spot.x, y: spot.y, w: Math.max(nameWidth, ctx.measureText(l.value).width) + 6 * ui, h: (named ? px + 17 : px + 3) * ui };
  };
  const drawn = labels.filter((l) => byKey.get(l.key)?.anchors[0]).map((l) => ({ item: l, must: !small || l.strong, may: !l.quiet }));
  const write = (text: string, x: number, y: number, font: string, fill: string) => {
    ctx.font = font;
    ctx.lineWidth = 4 * ui;
    ctx.strokeStyle = "rgba(8, 7, 13, 0.85)";
    ctx.strokeText(text, x, y);
    ctx.fillStyle = fill;
    ctx.fillText(text, x, y);
  };
  for (const { item, named, x, y } of nameSome(drawn, request, width, height)) {
    const { px, nameFont, valueFont } = style(item);
    const fill = item.quiet ? CANVAS_COLORS.textSecondary : CANVAS_COLORS.textPrimary;
    if (named) write(item.key, x, item.value ? y - px * 0.55 * ui : y, nameFont, fill);
    if (item.value) write(item.value, x, named ? y + 8 * ui : y, valueFont, fill);
  }
  ctx.restore();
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
