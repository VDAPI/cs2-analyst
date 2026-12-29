/** Small shapes of the replay scene. Sizes are CSS pixels: the scene scales the canvas. */
import { CANVAS_COLORS, alpha } from "./palette";
import type { Point } from "./spread";

export const TAU = Math.PI * 2;

/** What every drawing function of the scene gets. */
export interface Paint {
  ctx: CanvasRenderingContext2D;
  tick: number;
  /** World → CSS pixels; `z` picks the level of a two-level map. */
  at: (x: number, y: number, z?: number) => Point;
  /** CSS pixels per world unit. */
  perUnit: number;
  /** Phones and small clips. */
  small: boolean;
  /** Moving accents (off for prefers-reduced-motion). */
  pulse: boolean;
  fonts: { sans: string; mono: string };
}

/** Points further apart than this on the two levels = different parts of the radar image. */
const LEVEL_JUMP_PX = 2;

/** True when two heights lie on different levels, so no line may join them. */
export function levelsDiffer(p: Paint, x: number, y: number, z1: number, z2: number): boolean {
  const a = p.at(x, y, z1);
  const b = p.at(x, y, z2);
  return Math.hypot(a.x - b.x, a.y - b.y) > LEVEL_JUMP_PX;
}

export function monoText(p: Paint, text: string, x: number, y: number, size: number, color: string, weight = 700) {
  p.ctx.font = `${weight} ${size}px ${p.fonts.mono}`;
  p.ctx.textAlign = "center";
  p.ctx.textBaseline = "middle";
  p.ctx.fillStyle = color;
  p.ctx.fillText(text, x, y);
}

export function pill(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string, r = 4) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = color;
  ctx.fill();
}

export function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
}

/** Clockwise arc from the top covering `share` of the circle. */
export function dial(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, share: number) {
  ctx.beginPath();
  ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + share * TAU);
}

/** Tip of a token, in radii from its centre. */
export const NOSE = 1.7;

/** Player token: a circle whose tip points where they look. */
export function dropPath(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, angle: number, nose = NOSE) {
  const b = Math.acos(1 / nose);
  ctx.beginPath();
  ctx.arc(x, y, r, angle + b, angle - b + TAU);
  ctx.lineTo(x + Math.cos(angle) * r * nose, y + Math.sin(angle) * r * nose);
  ctx.closePath();
}

export function c4Icon(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string) {
  pill(ctx, x - s, y - s * 0.72, s * 2, s * 1.44, color, s * 0.28);
  ctx.fillStyle = CANVAS_COLORS.canvas;
  ctx.fillRect(x - s * 0.62, y - s * 0.36, s * 0.72, s * 0.72);
  circle(ctx, x + s * 0.52, y, s * 0.2);
  ctx.fill();
}

/** Filled icon of a grenade type, `s` = half its height. */
export function grenadeIcon(ctx: CanvasRenderingContext2D, type: string, x: number, y: number, s: number, color: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.beginPath();
  if (type === "SMOKE") {
    ctx.arc(-s * 0.45, s * 0.15, s * 0.5, 0, TAU);
    ctx.arc(s * 0.45, s * 0.15, s * 0.5, 0, TAU);
    ctx.moveTo(s * 0.55, -s * 0.25);
    ctx.arc(0, -s * 0.25, s * 0.55, 0, TAU);
  } else if (type === "FLASH") {
    for (let i = 0; i < 16; i++) {
      const r = i % 2 ? s * 0.42 : s;
      ctx.lineTo(Math.cos((i / 16) * TAU) * r, Math.sin((i / 16) * TAU) * r);
    }
  } else if (type === "HE") {
    ctx.roundRect(-s * 0.6, -s * 0.45, s * 1.2, s * 1.35, s * 0.5);
    ctx.rect(-s * 0.22, -s * 0.95, s * 0.44, s * 0.4);
  } else {
    ctx.moveTo(0, -s);
    ctx.bezierCurveTo(s * 0.2, -s * 0.4, s * 0.85, -s * 0.1, s * 0.7, s * 0.5);
    ctx.bezierCurveTo(s * 0.5, s * 1.1, -s * 0.5, s * 1.1, -s * 0.7, s * 0.5);
    ctx.bezierCurveTo(-s * 0.8, 0, -s * 0.3, -s * 0.1, 0, -s);
  }
  ctx.fill();
  ctx.restore();
}

const SPRITE_PX = 256;
const sprites = new Map<string, HTMLCanvasElement>();

/** Soft blobs of `colors` in a circle: the body of a smoke or a fire. Painted once, then only copied. */
export function cloudSprite(key: string, base: string, colors: string[], blobs: number): HTMLCanvasElement {
  let canvas = sprites.get(key);
  if (canvas) return canvas;
  canvas = document.createElement("canvas");
  canvas.width = canvas.height = SPRITE_PX;
  sprites.set(key, canvas);
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  const c = SPRITE_PX / 2;
  circle(ctx, c, c, c);
  ctx.clip();
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, SPRITE_PX, SPRITE_PX);
  // A sunflower's spiral: even cover without a pattern, the same on every screen.
  for (let i = 1; i <= blobs; i++) {
    const d = Math.sqrt(i / blobs) * c * 0.92;
    const a = i * 2.4;
    const x = c + Math.cos(a) * d;
    const y = c + Math.sin(a) * d;
    const r = c * (0.34 + 0.16 * ((i * 7) % 5) / 4);
    const blob = ctx.createRadialGradient(x, y, 0, x, y, r);
    const color = colors[i % colors.length];
    blob.addColorStop(0, alpha(color, 0.5));
    blob.addColorStop(1, alpha(color, 0));
    ctx.fillStyle = blob;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  // Darker towards the rim, so it reads as a ball and not as a coin.
  const rim = ctx.createRadialGradient(c, c, c * 0.55, c, c, c);
  rim.addColorStop(0, alpha(CANVAS_COLORS.canvas, 0));
  rim.addColorStop(1, alpha(CANVAS_COLORS.canvas, 0.35));
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, SPRITE_PX, SPRITE_PX);
  return canvas;
}

/** A line on a dark casing, readable on any part of the map. */
export function casedLine(ctx: CanvasRenderingContext2D, a: Point, b: Point, width: number, color: string | CanvasGradient, casing: string) {
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.lineWidth = width + 3;
  ctx.strokeStyle = casing;
  ctx.stroke();
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.lineCap = "butt";
}
