/** Player tokens and their labels. */
import type { PlayerSnapshot } from "@/lib/replay/types";
import { CANVAS_COLORS as C, alpha, grenadeStyle, sideColor } from "./palette";
import { ellipsize, type Rect } from "./labels";
import { NOSE, c4Icon, circle, dial, dropPath, grenadeIcon, pill, type Paint } from "./scene-shapes";
import type { Point } from "./spread";

/** Token radius. */
export const tokenRadius = (small: boolean) => (small ? 7 : 9);

export interface Token extends Point {
  p: PlayerSnapshot;
  /** True position; the token may be pushed aside from it. */
  x0: number;
  y0: number;
  r: number;
}

export function drawToken(paint: Paint, t: Token, selected: boolean, blind: number) {
  const { ctx } = paint;
  const { x, y, r, p } = t;
  const color = sideColor(p.team);
  const angle = (-p.yaw * Math.PI) / 180; // y grows down
  if (Math.hypot(x - t.x0, y - t.y0) > 3) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(t.x0, t.y0);
    ctx.lineWidth = 2;
    ctx.strokeStyle = color;
    ctx.stroke();
    circle(ctx, t.x0, t.y0, 2.5);
    ctx.fillStyle = color;
    ctx.fill();
  }
  if (blind > 0) {
    // Runs down as sight comes back; under the token, so the tip stays visible.
    circle(ctx, x, y, r + 4);
    ctx.lineWidth = 5.5;
    ctx.strokeStyle = alpha(C.canvas, 0.75);
    ctx.stroke();
    dial(ctx, x, y, r + 4, blind);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = grenadeStyle("FLASH").line;
    ctx.stroke();
  }
  if (selected) {
    dropPath(ctx, x, y, r + 4.5, angle, NOSE * 0.92);
    ctx.fillStyle = C.accent;
    ctx.fill();
  }
  dropPath(ctx, x, y, r, angle);
  ctx.lineWidth = 3;
  ctx.lineJoin = "round";
  ctx.strokeStyle = C.canvas;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.fill();
  if (p.weapon === "C4 Explosive") c4Icon(ctx, x - Math.cos(angle) * r * 1.1, y - Math.sin(angle) * r * 1.1, 6, C.textPrimary);
  if (blind > 0) {
    circle(ctx, x, y, r * 0.78);
    ctx.fillStyle = C.textPrimary;
    ctx.fill();
    grenadeIcon(ctx, "FLASH", x, y, r * 0.66, C.canvas);
  }
}

export type LabelMode = "full" | "small" | "nick";

/** A label's text and size. */
export interface LabelText {
  mode: LabelMode;
  /** The player's number, and the room it takes. */
  slot: string;
  slotW: number;
  name: string;
  weapon: string;
  /** Empty when the number isn't shown. */
  hp: string;
  size: number;
  w: number;
  h: number;
}

const MAX_NICK_PX = { full: 104, small: 72, nick: 92 };

/** Measures label texts; widths are cached, because measuring is the slow part. */
export class LabelType {
  private widths = new Map<string, number>();
  private names = new Map<string, string>();

  constructor(private fonts: Paint["fonts"]) {}

  /** Call when a web font arrives. */
  clear() {
    this.widths.clear();
    this.names.clear();
  }

  private width(ctx: CanvasRenderingContext2D, font: string, text: string): number {
    const key = `${font}|${text}`;
    let w = this.widths.get(key);
    if (w === undefined) {
      ctx.font = font;
      w = ctx.measureText(text).width;
      this.widths.set(key, w);
    }
    return w;
  }

  nickFont = (size: number) => `600 ${size}px ${this.fonts.sans}`;
  hpFont = (size: number) => `700 ${size}px ${this.fonts.mono}`;
  weaponFont = (size: number) => `500 ${size}px ${this.fonts.mono}`;

  layout(ctx: CanvasRenderingContext2D, player: { slot: string; name: string; health: number; weapon: string }, mode: LabelMode, small: boolean): LabelText {
    const { slot, name, health, weapon } = player;
    const size = 12;
    const nick = this.nickFont(size);
    const key = `${mode}|${small}|${name}`;
    let cut = this.names.get(key);
    if (cut === undefined) {
      cut = ellipsize(name, small ? MAX_NICK_PX.small : MAX_NICK_PX[mode], (s) => this.width(ctx, nick, s));
      this.names.set(key, cut);
    }
    const slotW = slot ? this.width(ctx, this.hpFont(size), slot) + 5 : 0;
    const nameW = slotW + this.width(ctx, nick, cut);
    const base = { mode, slot, slotW, name: cut, size };
    if (mode === "nick") return { ...base, weapon: "", hp: "", w: nameW + 10, h: size + 8 };
    const hpW = this.width(ctx, this.hpFont(size), "100");
    if (mode === "full") {
      const w = Math.max(nameW + 8 + hpW, this.width(ctx, this.weaponFont(size), weapon)) + 10;
      return { ...base, weapon, hp: String(health), w, h: weapon ? size * 2 + 11 : size + 8 };
    }
    // Small: the bar is enough until the player is hurt badly.
    const hp = health <= 50 ? String(health) : "";
    return { ...base, weapon: "", hp, w: nameW + 10 + (hp ? this.width(ctx, this.hpFont(size), hp) + 5 : 0), h: size + 8 };
  }
}

export interface LabelLook {
  color: string;
  /** Token (or body) the label belongs to. */
  anchor: Point & { r: number };
  health: number;
  selected: boolean;
}

export function drawLabel(paint: Paint, type: LabelType, text: LabelText, box: Rect, look: LabelLook) {
  const { ctx } = paint;
  const { x, y, w, h } = box;
  const { selected, color, anchor, health } = look;
  const px = Math.max(x, Math.min(anchor.x, x + w));
  const py = Math.max(y, Math.min(anchor.y, y + h));
  const far = Math.hypot(px - anchor.x, py - anchor.y);
  if (far > anchor.r + 8) {
    ctx.beginPath();
    ctx.moveTo(anchor.x + ((px - anchor.x) / far) * anchor.r, anchor.y + ((py - anchor.y) / far) * anchor.r);
    ctx.lineTo(px, py);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = alpha(color, 0.8);
    ctx.stroke();
  }
  pill(ctx, x, y, w, h, selected ? C.accent : alpha(C.canvas, 0.84));
  const { size, mode } = text;
  const ink = selected ? C.canvas : C.textPrimary;
  const line1 = mode === "nick" ? y + h / 2 : y + 3 + size / 2;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  if (text.slot) {
    ctx.font = type.hpFont(size);
    ctx.fillStyle = selected ? C.canvas : color;
    ctx.fillText(text.slot, x + 5, line1 + 0.5);
  }
  ctx.font = type.nickFont(size);
  ctx.fillStyle = mode === "nick" && !selected ? C.textSecondary : ink;
  ctx.fillText(text.name, x + 5 + text.slotW, line1 + 0.5);
  if (mode === "nick") return;

  if (text.weapon) {
    ctx.font = type.weaponFont(size);
    ctx.fillStyle = selected ? C.canvas : C.textTertiary;
    ctx.fillText(text.weapon, x + 5, line1 + size * 1.08 + 0.5);
  }
  if (text.hp) {
    ctx.font = type.hpFont(size);
    ctx.textAlign = "right";
    if (selected && health <= 50) {
      const hw = ctx.measureText(text.hp).width;
      pill(ctx, x + w - 7 - hw, line1 - size * 0.62, hw + 4, size * 1.2, C.canvas, 3);
    }
    // Only the number warns; the bar keeps the side's color.
    ctx.fillStyle = health <= 25 ? C.mistake : health <= 50 ? C.warning : ink;
    ctx.fillText(text.hp, x + w - 5, line1 + 0.5);
  }
  const bar = y + h - 3;
  ctx.fillStyle = alpha(selected ? C.canvas : color, 0.3);
  ctx.fillRect(x + 4, bar, w - 8, 2);
  ctx.fillStyle = selected ? C.canvas : color;
  ctx.fillRect(x + 4, bar, Math.max(2, ((w - 8) * Math.min(100, health)) / 100), 2);
}
