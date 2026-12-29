/**
 * The line to the nearest teammate on a clip whose player died alone; mostly
 * the teammate is off the frame, so it is an arrow at its edge. Without it the
 * picture doesn't show what the mistake was. Geometry is pure (`npm run test:findings`), drawing is
 * Canvas 2D in CSS pixels.
 */
import { CANVAS_COLORS, alpha, sideColor } from "@/lib/canvas/palette";
import { pageFont } from "@/lib/canvas/page-font";
import { playersAt } from "@/lib/replay/frames";
import type { Side, TickFrame } from "@/lib/replay/types";

type Point = { x: number; y: number };

/** The living teammate closest to the player at `tick`; null for the last one alive. */
export function nearestMate(frames: TickFrame[], tick: number, steamId: string): string | null {
  const all = playersAt(frames, tick);
  const me = all.find((p) => p.steamId === steamId);
  if (!me) return null;
  const away = (p: (typeof all)[number]) => Math.hypot(p.x - me.x, p.y - me.y, p.z - me.z);
  return all.filter((p) => p.steamId !== steamId && p.team === me.team && p.isAlive).sort((a, b) => away(a) - away(b))[0]?.steamId ?? null;
}

/**
 * Where the way from `from` to `to` leaves the frame, `inset` pixels inside
 * it, and the direction (radians); null when `to` is in the frame.
 */
export function leavesFrame(from: Point, to: Point, frame: { w: number; h: number }, inset: { x: number; y: number }): (Point & { angle: number }) | null {
  if (to.x >= 0 && to.x <= frame.w && to.y >= 0 && to.y <= frame.h) return null;
  const clamp = (v: number, size: number, by: number) => Math.min(size - by, Math.max(by, v));
  const start = { x: clamp(from.x, frame.w, inset.x), y: clamp(from.y, frame.h, inset.y) };
  const [dx, dy] = [to.x - start.x, to.y - start.y];
  const room = (d: number, at: number, size: number, by: number) => (d > 0 ? (size - by - at) / d : d < 0 ? (by - at) / d : Infinity);
  const t = Math.min(room(dx, start.x, frame.w, inset.x), room(dy, start.y, frame.h, inset.y));
  return { x: start.x + dx * t, y: start.y + dy * t, angle: Math.atan2(dy, dx) };
}

const PILL_H = 26;
const TIP = 9;
const TIP_GAP = 7;
const EDGE_GAP = 4;
/** The play button in the top right corner. */
const BUTTON = 60;
/** The dashed line starts beside the player and stops before the teammate's name, which stands under the marker: half its width sideways, its height up or down. */
const FROM_GAP = 16;
const NAME = { x: 84, y: 50 };
/** Line left on both sides of the pill; with less the two stand side by side and need no line. */
const LINE_ROOM = 14;

/** How far the nearest teammate is: a dashed line to one in the frame, an arrow at its edge to one outside. `away` = "10,3 s", `label` = "kolega 10,3 s". */
export function drawMateAway(
  ctx: CanvasRenderingContext2D,
  { from, to, side, away, label, frame }: { from: Point; to: Point; side: Side; away: string; label: string; frame: { w: number; h: number } }
) {
  ctx.save();
  ctx.font = `600 13px ${pageFont("mono")}`;
  const widthOf = (text: string) => ctx.measureText(text).width + 18;
  const w = widthOf(label);
  const color = sideColor(side);
  const reach = TIP_GAP + TIP + EDGE_GAP;
  const spot = leavesFrame(from, to, frame, { x: w / 2 + reach, y: PILL_H / 2 + reach });
  if (spot) {
    const x = spot.y < BUTTON + PILL_H / 2 ? Math.min(spot.x, frame.w - BUTTON - w / 2) : spot.x;
    drawTip(ctx, { x, y: spot.y, angle: spot.angle }, w, color);
    drawPill(ctx, { x, y: spot.y }, w, label, color);
  } else {
    const w = widthOf(away);
    const way = Math.hypot(to.x - from.x, to.y - from.y);
    // Where the line meets the box around the marker and its name.
    const [ux, uy] = [Math.abs(to.x - from.x) / way, Math.abs(to.y - from.y) / way];
    const toGap = way > 0 ? Math.min(ux > 0 ? NAME.x / ux : Infinity, uy > 0 ? NAME.y / uy : Infinity) : 0;
    if (way > FROM_GAP + toGap + w + 2 * LINE_ROOM) {
      const at = (d: number) => ({ x: from.x + ((to.x - from.x) * d) / way, y: from.y + ((to.y - from.y) * d) / way });
      const [start, end] = [at(FROM_GAP), at(way - toGap)];
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(start.x, start.y);
      ctx.lineTo(end.x, end.y);
      ctx.stroke();
      ctx.setLineDash([]);
      drawPill(ctx, { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 }, w, away, color);
    }
  }
  ctx.restore();
}

/** The arrow tip just off the pill's border, where the way out crosses it. */
function drawTip(ctx: CanvasRenderingContext2D, { x, y, angle }: Point & { angle: number }, w: number, color: string) {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const toBorder = Math.min(Math.abs(cos) > 1e-6 ? w / 2 / Math.abs(cos) : Infinity, Math.abs(sin) > 1e-6 ? PILL_H / 2 / Math.abs(sin) : Infinity);
  ctx.save();
  ctx.translate(x + cos * (toBorder + TIP_GAP), y + sin * (toBorder + TIP_GAP));
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(TIP, 0);
  ctx.lineTo(-3, -TIP);
  ctx.lineTo(-3, TIP);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function drawPill(ctx: CanvasRenderingContext2D, { x, y }: Point, w: number, text: string, color: string) {
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - PILL_H / 2, w, PILL_H, 6);
  ctx.fillStyle = alpha(CANVAS_COLORS.surface1, 1);
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y + 0.5);
}
