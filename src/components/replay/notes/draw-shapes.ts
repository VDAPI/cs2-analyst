/** Arrows, pen strokes and pins of a note on the map. Used by the player and live sessions alike. */
import { CANVAS_COLORS } from "@/lib/canvas/palette";
import type { NoteColor, NoteShape } from "@/lib/replay/notes";
import { curveThrough, type Pt } from "@/lib/replay/sketch";
import type { Project } from "../stage/stage-context";

export const NOTE_CANVAS_COLOR: Record<NoteColor, string> = {
  lime: CANVAS_COLORS.accent2,
  ct: CANVAS_COLORS.ct,
  t: CANVAS_COLORS.t,
  red: CANVAS_COLORS.mistake,
};

/** Sizes in CSS pixels. */
const LINE = 4;
const HALO = 3;
const HEAD = 17;
const PIN = 10;

function trace(ctx: CanvasRenderingContext2D, pts: Pt[]) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  if (pts.length === 2) ctx.lineTo(pts[1][0], pts[1][1]);
  else for (const s of curveThrough(pts)) ctx.bezierCurveTo(s.c1[0], s.c1[1], s.c2[0], s.c2[1], s.to[0], s.to[1]);
}

/** Cuts `len` off the end of a line, so the arrow head's tip is the end. */
function shorten(pts: Pt[], len: number): { line: Pt[]; angle: number } {
  const tip = pts[pts.length - 1];
  let i = pts.length - 2;
  while (i > 0 && Math.hypot(pts[i][0] - tip[0], pts[i][1] - tip[1]) < len) i--;
  const a = pts[i];
  const d = Math.hypot(tip[0] - a[0], tip[1] - a[1]) || 1;
  const k = Math.max(0, d - len * 0.8) / d;
  return {
    line: [...pts.slice(0, i + 1), [a[0] + (tip[0] - a[0]) * k, a[1] + (tip[1] - a[1]) * k]],
    angle: Math.atan2(tip[1] - a[1], tip[0] - a[0]),
  };
}

function strokeTwice(ctx: CanvasRenderingContext2D, color: string, ui: number) {
  ctx.strokeStyle = CANVAS_COLORS.canvas;
  ctx.lineWidth = (LINE + HALO) * ui;
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = LINE * ui;
  ctx.stroke();
}

function drawShape(ctx: CanvasRenderingContext2D, shape: NoteShape, project: Project, ui: number) {
  const at = ([x, y]: Pt): Pt => {
    const p = project(x, y, shape.z);
    return [p.x, p.y];
  };
  const color = NOTE_CANVAS_COLOR[shape.color];

  if (shape.type === "pin") {
    const [x, y] = at(shape.at);
    const r = PIN * ui;
    const cy = y - r * 1.75;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.bezierCurveTo(x - r * 0.35, y - r * 0.6, x - r, cy + r * 0.75, x - r, cy);
    ctx.arc(x, cy, r, Math.PI, 0);
    ctx.bezierCurveTo(x + r, cy + r * 0.75, x + r * 0.35, y - r * 0.6, x, y);
    ctx.closePath();
    ctx.strokeStyle = CANVAS_COLORS.canvas;
    ctx.lineWidth = HALO * ui;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, cy, r * 0.38, 0, Math.PI * 2);
    ctx.fillStyle = CANVAS_COLORS.canvas;
    ctx.fill();
    return;
  }

  const pts = shape.points.map(at);
  if (shape.type === "pen") {
    trace(ctx, pts);
    strokeTwice(ctx, color, ui);
    return;
  }

  const tip = pts[pts.length - 1];
  const reach = pts.reduce((m, p) => Math.max(m, Math.hypot(p[0] - tip[0], p[1] - tip[1])), 0);
  const head = Math.min(HEAD * ui, reach * 0.7);
  const { line, angle } = shorten(pts, head);
  trace(ctx, line);
  strokeTwice(ctx, color, ui);
  ctx.beginPath();
  ctx.moveTo(tip[0], tip[1]);
  ctx.lineTo(tip[0] - head * Math.cos(angle - 0.46), tip[1] - head * Math.sin(angle - 0.46));
  ctx.lineTo(tip[0] - head * Math.cos(angle + 0.46), tip[1] - head * Math.sin(angle + 0.46));
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

/** `project` and `ui` as the stage's layers get them; `alpha` 0–1 fades the whole drawing. */
export function drawNoteShapes(ctx: CanvasRenderingContext2D, shapes: readonly NoteShape[], project: Project, ui: number, alpha = 1) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  // Pins last: a line never crosses the place they mark.
  for (const s of shapes) if (s.type !== "pin") drawShape(ctx, s, project, ui);
  for (const s of shapes) if (s.type === "pin") drawShape(ctx, s, project, ui);
  ctx.restore();
}
