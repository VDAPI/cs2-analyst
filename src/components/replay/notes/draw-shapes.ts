/** Arrows, pen strokes and pins of a note on the map. Used by the player and live sessions alike. */
import { CANVAS_COLORS } from "@/lib/canvas/palette";
import type { Circle } from "@/lib/canvas/spread";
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

function trace(pts: Pt[]): Path2D {
  const path = new Path2D();
  path.moveTo(pts[0][0], pts[0][1]);
  if (pts.length === 2) path.lineTo(pts[1][0], pts[1][1]);
  else for (const s of curveThrough(pts)) path.bezierCurveTo(s.c1[0], s.c1[1], s.c2[0], s.c2[1], s.to[0], s.to[1]);
  return path;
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

/** The line and an arrow's head on one dark edge: every edge first, then the colour, so nothing cuts across the shape. */
function paint(ctx: CanvasRenderingContext2D, color: string, ui: number, line: Path2D, head?: Path2D) {
  ctx.strokeStyle = CANVAS_COLORS.canvas;
  ctx.lineWidth = (LINE + HALO) * ui;
  ctx.stroke(line);
  ctx.lineWidth = HALO * ui;
  if (head) ctx.stroke(head);
  ctx.strokeStyle = ctx.fillStyle = color;
  ctx.lineWidth = LINE * ui;
  ctx.stroke(line);
  if (head) ctx.fill(head);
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
    paint(ctx, color, ui, trace(pts));
    return;
  }

  const tip = pts[pts.length - 1];
  const reach = pts.reduce((m, p) => Math.max(m, Math.hypot(p[0] - tip[0], p[1] - tip[1])), 0);
  const head = Math.min(HEAD * ui, reach * 0.7);
  const { line, angle } = shorten(pts, head);
  const tri = new Path2D();
  tri.moveTo(tip[0], tip[1]);
  tri.lineTo(tip[0] - head * Math.cos(angle - 0.46), tip[1] - head * Math.sin(angle - 0.46));
  tri.lineTo(tip[0] - head * Math.cos(angle + 0.46), tip[1] - head * Math.sin(angle + 0.46));
  tri.closePath();
  paint(ctx, color, ui, trace(line), tri);
}

/** Room a line takes, and how far apart the circles along it stand (CSS pixels). */
const COVER_R = 7;
const COVER_STEP = 14;
/** Circles of one shape: a long scribble gets them farther apart. */
const MAX_COVERS = 60;

/** The last answer per drawing: it changes with the zoom, not with the frame. */
const known = new WeakMap<readonly NoteShape[], { project: Project; ui: number; covers: Circle[] }>();

/** Where the shapes lie, in stage units: player labels keep off these spots. */
export function shapeCovers(shapes: readonly NoteShape[], project: Project, ui: number): Circle[] {
  const last = known.get(shapes);
  if (last && last.ui === ui && last.project === project) return last.covers;
  const covers = findCovers(shapes, project, ui);
  known.set(shapes, { project, ui, covers });
  return covers;
}

function findCovers(shapes: readonly NoteShape[], project: Project, ui: number): Circle[] {
  const out: Circle[] = [];
  const r = COVER_R * ui;
  for (const shape of shapes) {
    if (shape.type === "pin") {
      const p = project(shape.at[0], shape.at[1], shape.z);
      out.push({ x: p.x, y: p.y - PIN * 1.4 * ui, r: PIN * 1.6 * ui });
      continue;
    }
    const pts = shape.points.map(([x, y]): Pt => {
      const p = project(x, y, shape.z);
      return [p.x, p.y];
    });
    const length = pts.reduce((sum, p, i) => (i ? sum + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);
    const step = Math.max(COVER_STEP * ui, length / MAX_COVERS);
    out.push({ x: pts[0][0], y: pts[0][1], r });
    let from = pts[0];
    let left = step;
    for (const { c1, c2, to } of curveThrough(pts)) {
      const n = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / (step / 2)));
      let last = from;
      for (let i = 1; i <= n; i++) {
        const t = i / n;
        const u = 1 - t;
        const at = (k: 0 | 1) => u * u * u * from[k] + 3 * u * u * t * c1[k] + 3 * u * t * t * c2[k] + t * t * t * to[k];
        const p: Pt = [at(0), at(1)];
        left -= Math.hypot(p[0] - last[0], p[1] - last[1]);
        last = p;
        if (left > 0) continue;
        out.push({ x: p[0], y: p[1], r });
        left = step;
      }
      from = to;
    }
    if (shape.type === "arrow") out.push({ x: from[0], y: from[1], r: (HEAD / 2) * ui });
  }
  return out;
}

/** Where a faded drawing is put together. One for the page, only ever made bigger. */
let sheet: CanvasRenderingContext2D | null = null;

function sheetFor({ width, height }: { width: number; height: number }): CanvasRenderingContext2D | null {
  sheet ??= document.createElement("canvas").getContext("2d");
  if (sheet && (sheet.canvas.width < width || sheet.canvas.height < height)) {
    sheet.canvas.width = Math.max(sheet.canvas.width, width);
    sheet.canvas.height = Math.max(sheet.canvas.height, height);
  }
  return sheet;
}

function drawAll(ctx: CanvasRenderingContext2D, shapes: readonly NoteShape[], project: Project, ui: number) {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  // Pins last: a line never crosses the place they mark.
  for (const s of shapes) if (s.type !== "pin") drawShape(ctx, s, project, ui);
  for (const s of shapes) if (s.type === "pin") drawShape(ctx, s, project, ui);
}

/** The part of the canvas the shapes may touch, in its own pixels; null when they are off it. */
function pixelsOf(shapes: readonly NoteShape[], project: Project, ui: number, m: DOMMatrix, canvas: { width: number; height: number }) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const s of shapes) {
    for (const [wx, wy] of s.type === "pin" ? [s.at] : s.points) {
      const p = project(wx, wy, s.z);
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x);
      y1 = Math.max(y1, p.y);
    }
  }
  // A curve swings out past its points by less than a third of its size; the rest is the line, a head or a pin.
  const pad = Math.max(x1 - x0, y1 - y0) / 3 + 2 * HEAD * ui;
  const left = Math.max(0, Math.floor(m.a * (x0 - pad) + m.e));
  const top = Math.max(0, Math.floor(m.d * (y0 - pad) + m.f));
  const w = Math.min(canvas.width, Math.ceil(m.a * (x1 + pad) + m.e)) - left;
  const h = Math.min(canvas.height, Math.ceil(m.d * (y1 + pad) + m.f)) - top;
  return w > 0 && h > 0 ? { left, top, w, h } : null;
}

/**
 * `project` and `ui` as the stage's layers get them; `alpha` 0–1 fades the
 * whole drawing as one picture: a line never shows through its arrow's head.
 */
export function drawNoteShapes(ctx: CanvasRenderingContext2D, shapes: readonly NoteShape[], project: Project, ui: number, alpha = 1) {
  if (alpha <= 0 || shapes.length === 0) return;
  ctx.save();
  const on = alpha < 1 ? sheetFor(ctx.canvas) : null;
  if (!on) {
    ctx.globalAlpha *= alpha;
    drawAll(ctx, shapes, project, ui);
  } else {
    const m = ctx.getTransform();
    const box = pixelsOf(shapes, project, ui, m, ctx.canvas);
    if (box) {
      const { left, top, w, h } = box;
      on.setTransform(1, 0, 0, 1, 0, 0);
      on.clearRect(left, top, w, h);
      on.setTransform(m);
      drawAll(on, shapes, project, ui);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha *= alpha;
      ctx.drawImage(on.canvas, left, top, w, h, left, top, w, h);
    }
  }
  ctx.restore();
}
