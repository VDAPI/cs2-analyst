/**
 * One frame of a 2D clip (S10 finding clips, S25 highlights and exports): the
 * replay scene under a camera, plus the title bar, kill feed and clock burned
 * into exported files. Shared by the on-page clip (FindingClip) and the
 * MP4/GIF exporter, so a downloaded clip looks exactly like the preview.
 * Browser-only (Canvas 2D), no React.
 */
import { clockAt, plantAt } from "@/lib/replay/clock";
import { playersAt } from "@/lib/replay/frames";
import { TICK_RATE, type PlayerSnapshot, type RoundData } from "@/lib/replay/types";
import { CANVAS_COLORS } from "./palette";
import { drawNotePin } from "./replay-draw";
import { STAGE_SIZE, type Scene } from "./scene";

type WorldToCanvas = (x: number, y: number, z?: number) => { x: number; y: number };

export interface ClipScene {
  data: RoundData;
  worldToCanvas: WorldToCanvas;
  steamId: string;
  targetSteamId: string | null;
  severity: "high" | "medium" | "low";
  /** Draw the finding marker at `focus`. */
  marker: boolean;
  focus: number;
  notes?: Array<{ x: number; y: number; tick: number; label: string }>;
}

export interface ClipCamera {
  cx: number;
  cy: number;
  zoom: number;
}

function clampCamera(cx: number, cy: number, zoom: number): ClipCamera {
  const half = STAGE_SIZE / zoom / 2;
  return {
    cx: Math.min(STAGE_SIZE - half, Math.max(half, cx)),
    cy: Math.min(STAGE_SIZE - half, Math.max(half, cy)),
    zoom,
  };
}

/** Finding clips: centred on the player at the mistake (and the enemy, if close enough to fit). */
export function fixedCamera(scene: ClipScene): ClipCamera {
  const { data, focus, steamId, targetSteamId, worldToCanvas } = scene;
  const at = playersAt(data.frames, focus);
  const me = at.find((p) => p.steamId === steamId);
  const foe = targetSteamId ? at.find((p) => p.steamId === targetSteamId) : undefined;
  if (!me) return { cx: STAGE_SIZE / 2, cy: STAGE_SIZE / 2, zoom: 1 };
  const a = worldToCanvas(me.x, me.y, me.z);
  let cx = a.x;
  let cy = a.y;
  let zoom = 2.6;
  if (foe) {
    const b = worldToCanvas(foe.x, foe.y, foe.z);
    const span = Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
    const fit = (STAGE_SIZE * 0.72) / Math.max(1, span);
    if (fit >= 1.2) {
      cx = (a.x + b.x) / 2;
      cy = (a.y + b.y) / 2;
      zoom = Math.min(zoom, fit);
    }
  }
  return clampCamera(cx, cy, zoom);
}

/** Zoom of the following camera (highlights move across the map). */
export const FOLLOW_ZOOM = 2.1;
/** Seconds of movement averaged on each side, so the camera glides instead of shaking. */
const FOLLOW_SMOOTH_S = 1.2;

/**
 * Highlights: follows the player, smoothed over the frames around `at`.
 * After their death the camera stays where they fell.
 */
export function followCamera(scene: ClipScene, at: number): ClipCamera {
  const { data, steamId, worldToCanvas } = scene;
  const span = FOLLOW_SMOOTH_S * TICK_RATE;
  let sx = 0;
  let sy = 0;
  let n = 0;
  let lastAlive: PlayerSnapshot | null = null;
  for (const f of data.frames) {
    const p = f.players.find((q) => q.steamId === steamId);
    if (!p) continue;
    if (p.isAlive && f.tick <= at) lastAlive = p;
    if (!p.isAlive || f.tick < at - span || f.tick > at + span) continue;
    const c = worldToCanvas(p.x, p.y, p.z);
    sx += c.x;
    sy += c.y;
    n++;
  }
  if (n === 0) {
    const p = lastAlive ?? playersAt(data.frames, at).find((q) => q.steamId === steamId);
    if (!p) return { cx: STAGE_SIZE / 2, cy: STAGE_SIZE / 2, zoom: 1 };
    const c = worldToCanvas(p.x, p.y, p.z);
    return clampCamera(c.x, c.y, FOLLOW_ZOOM);
  }
  return clampCamera(sx / n, sy / n, FOLLOW_ZOOM);
}

/** From this width (CSS px) a clip has room for the weapon and HP of everybody. */
const FULL_LABELS_PX = 460;

export interface ClipFrame {
  /** Game tick. */
  at: number;
  camera: ClipCamera;
  /** Canvas pixels per CSS pixel, so text stays readable at any output size. */
  px: number;
  /** Off for prefers-reduced-motion. */
  pulse?: boolean;
  /** CSS pixels at the top and bottom that labels leave to the overlay. */
  inset?: { top: number; bottom: number };
  /** Draws over the scene, in stage units (`ui` = one CSS pixel). */
  over?: (ctx: CanvasRenderingContext2D, ui: number) => void;
}

/** Draws the clip on a `size`×`size` canvas. `scene` must be this canvas's own (it remembers label spots). */
export function drawClipFrame(ctx: CanvasRenderingContext2D, size: number, scene: Scene, clip: ClipScene, frame: ClipFrame) {
  const { data, worldToCanvas, steamId, targetSteamId, severity, marker, focus, notes } = clip;
  const { at, camera, px, inset } = frame;
  const k = (size / STAGE_SIZE) * camera.zoom;
  const ui = px / k;
  const side = size / k;
  const top = (inset?.top ?? 0) * ui;
  ctx.setTransform(k, 0, 0, k, size / 2 - camera.cx * k, size / 2 - camera.cy * k);
  scene.draw(ctx, {
    data,
    tick: at,
    ui,
    view: { x: camera.cx - side / 2, y: camera.cy - side / 2 + top, w: side, h: side - top - (inset?.bottom ?? 0) * ui },
    labels: size / px >= FULL_LABELS_PX ? "full" : "small",
    selectedInFull: true,
    layers: { grenades: true, sight: true },
    selected: steamId,
    mistake: marker ? { steamId, targetSteamId, severity, tick: focus } : null,
    pulse: frame.pulse,
  });
  for (const n of notes ?? []) {
    const pos = worldToCanvas(n.x, n.y);
    drawNotePin(ctx, pos.x, pos.y, n.label, Math.abs(at - n.tick) <= 3 * TICK_RATE, ui);
  }
  frame.over?.(ctx, ui);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

/** The game clock at `tick`; seconds from the clip's moment when the round's start is unknown (old answers). */
export function clipClock(data: RoundData, tick: number, focus: number): string {
  if (data.freezeEnd != null || plantAt(data.bombEvents, tick)) {
    return clockAt({ bombEvents: data.bombEvents, freezeEnd: data.freezeEnd ?? 0 }, tick);
  }
  const rel = (tick - focus) / TICK_RATE;
  return `${rel >= 0 ? "+" : "−"}${Math.abs(rel).toFixed(1)} s`;
}

/** Height of the title bar and the bottom line of an export, in 1/360 of its width. */
export const EXPORT_INSET = { top: 46, bottom: 34 };

export interface ClipOverlay {
  title: string;
  subtitle: string;
  /** From `clipClock`. */
  clock: string;
  /** Bottom-right wordmark. */
  brand: string;
  displayFont: string;
  monoFont: string;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fitText(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > max) s = s.slice(0, -1);
  return `${s}…`;
}

/**
 * Title bar, kill feed and timer burned into an exported clip, so it reads on
 * its own in a chat or a story. Drawn in canvas pixels on top of the frame.
 */
export function drawExportOverlay(
  ctx: CanvasRenderingContext2D,
  size: number,
  overlay: ClipOverlay,
  data: RoundData,
  at: number
) {
  const u = size / 360; // 1 unit = 1 px at 360 px
  const pad = 10 * u;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.textBaseline = "middle";

  // Title bar.
  const barH = 44 * u;
  const grad = ctx.createLinearGradient(0, 0, 0, barH * 1.6);
  grad.addColorStop(0, "rgba(8,7,13,0.92)");
  grad.addColorStop(1, "rgba(8,7,13,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, barH * 1.6);
  ctx.fillStyle = CANVAS_COLORS.accent2;
  ctx.fillRect(pad, pad, 3 * u, barH - 2 * pad + 8 * u);
  ctx.font = `600 ${15 * u}px ${overlay.displayFont}`;
  ctx.fillStyle = CANVAS_COLORS.textPrimary;
  ctx.fillText(fitText(ctx, overlay.title, size - 3 * pad), pad + 9 * u, pad + 7 * u);
  ctx.font = `${10.5 * u}px ${overlay.monoFont}`;
  ctx.fillStyle = CANVAS_COLORS.textTertiary;
  ctx.fillText(fitText(ctx, overlay.subtitle, size - 3 * pad), pad + 9 * u, pad + 22 * u);

  // Kill feed: kills of the last 4 s, newest at the bottom.
  const feed = data.kills.filter((k) => k.tick <= at && at - k.tick <= 4 * TICK_RATE).slice(-4);
  ctx.font = `${10 * u}px ${overlay.monoFont}`;
  let y = barH + 6 * u;
  for (const k of feed) {
    const text = `${k.attackerName} › ${k.victimName}${k.headshot ? " ◎" : ""}`;
    const line = fitText(ctx, text, size * 0.6);
    const w = ctx.measureText(line).width + 12 * u;
    ctx.fillStyle = "rgba(16,14,25,0.82)";
    roundRect(ctx, size - pad - w, y, w, 17 * u, 4 * u);
    ctx.fill();
    ctx.fillStyle = CANVAS_COLORS.textPrimary;
    ctx.fillText(line, size - pad - w + 6 * u, y + 8.5 * u);
    y += 20 * u;
  }

  // Timer (bottom-left) and wordmark (bottom-right).
  ctx.font = `${11 * u}px ${overlay.monoFont}`;
  const tw = ctx.measureText(overlay.clock).width + 12 * u;
  ctx.fillStyle = "rgba(16,14,25,0.82)";
  roundRect(ctx, pad, size - pad - 18 * u, tw, 18 * u, 4 * u);
  ctx.fill();
  ctx.fillStyle = CANVAS_COLORS.textPrimary;
  ctx.fillText(overlay.clock, pad + 6 * u, size - pad - 9 * u);

  ctx.font = `700 ${11 * u}px ${overlay.displayFont}`;
  ctx.textAlign = "right";
  const bw = ctx.measureText(overlay.brand).width + 12 * u;
  ctx.fillStyle = "rgba(16,14,25,0.82)";
  roundRect(ctx, size - pad - bw, size - pad - 18 * u, bw, 18 * u, 4 * u);
  ctx.fill();
  ctx.fillStyle = CANVAS_COLORS.accent;
  ctx.fillText(overlay.brand, size - pad - 6 * u, size - pad - 9 * u);
  ctx.restore();
}
