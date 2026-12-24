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
import { CANVAS_COLORS, sideColor } from "./palette";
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

/** The widest view of a team play: two players at the far ends of the map don't get smaller than this. */
export const GROUP_ZOOM_MIN = 1.2;
/** Part of the free width and height (title and bottom line left out) the group may take; the rest is for their labels. */
const GROUP_FIT = 0.72;

/**
 * Team plays: keeps the living ones of `steamIds` on the picture, closer when
 * they are together. Position and zoom are averaged over the frames around, the
 * nearer the heavier, so somebody's death or a turn moves the camera smoothly.
 * When all are dead it stays over the last of them.
 */
export function groupCamera(scene: Pick<ClipScene, "data" | "worldToCanvas">, steamIds: readonly string[]): (at: number) => ClipCamera {
  const { top, bottom } = EXPORT_INSET;
  // Once per film: what it takes to show the group on every frame.
  const track: Array<ClipCamera & { tick: number }> = [];
  for (const f of scene.data.frames) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of f.players) {
      if (!p.isAlive || !steamIds.includes(p.steamId)) continue;
      const c = scene.worldToCanvas(p.x, p.y, p.z);
      x0 = Math.min(x0, c.x);
      x1 = Math.max(x1, c.x);
      y0 = Math.min(y0, c.y);
      y1 = Math.max(y1, c.y);
    }
    const prev = track[track.length - 1];
    if (x0 > x1) {
      if (prev) track.push({ ...prev, tick: f.tick });
      continue;
    }
    const room = STAGE_SIZE * GROUP_FIT;
    const fit = Math.min(room / Math.max(1, x1 - x0), (room * (1 - (top + bottom) / 360)) / Math.max(1, y1 - y0));
    const zoom = Math.min(FOLLOW_ZOOM, Math.max(GROUP_ZOOM_MIN, fit));
    track.push({
      tick: f.tick,
      cx: (x0 + x1) / 2,
      // The middle of what the title and the bottom line leave free.
      cy: (y0 + y1) / 2 - ((top - bottom) / 2 / 360) * (STAGE_SIZE / zoom),
      zoom,
    });
  }
  const span = FOLLOW_SMOOTH_S * TICK_RATE;
  return (at) => {
    if (track.length === 0) return { cx: STAGE_SIZE / 2, cy: STAGE_SIZE / 2, zoom: 1 };
    const t = Math.min(track[track.length - 1].tick, Math.max(track[0].tick, at));
    let cx = 0, cy = 0, zoom = 0, sum = 0;
    for (const f of track) {
      const w = span - Math.abs(f.tick - t);
      if (w <= 0) continue;
      cx += f.cx * w;
      cy += f.cy * w;
      zoom += f.zoom * w;
      sum += w;
    }
    return clampCamera(cx / sum, cy / sum, zoom / sum);
  };
}

/** From this width (CSS px) a clip has room for the full-size labels. */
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
  /** Drawings under the players, in stage units (`ui` = one CSS pixel). */
  under?: (ctx: CanvasRenderingContext2D, ui: number) => void;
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
    under: frame.under && ((on) => frame.under?.(on, ui)),
  });
  for (const n of notes ?? []) {
    const pos = worldToCanvas(n.x, n.y);
    drawNotePin(ctx, pos.x, pos.y, n.label, Math.abs(at - n.tick) <= 3 * TICK_RATE, ui);
  }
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
  /** A note's sentence, over the bottom line. */
  caption?: { text: string; alpha: number } | null;
  /** Bottom-right wordmark. */
  brand: string;
  displayFont: string;
  monoFont: string;
  /** Nicks in the kill feed (`displayFont` without it). */
  sansFont?: string;
  /** Short name of a kill's weapon; an arrow without it. */
  weapon?: (key: string) => string;
}

/** Headshot. */
function crosshair(ctx: CanvasRenderingContext2D, x: number, y: number, u: number) {
  ctx.strokeStyle = CANVAS_COLORS.accent2;
  ctx.lineWidth = 1.1 * u;
  ctx.beginPath();
  ctx.arc(x, y, 3.2 * u, 0, Math.PI * 2);
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    ctx.moveTo(x + dx * 1.8 * u, y + dy * 1.8 * u);
    ctx.lineTo(x + dx * 4.6 * u, y + dy * 4.6 * u);
  }
  ctx.stroke();
}

function fitText(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > max) s = s.slice(0, -1);
  return `${s}…`;
}

/** Most two texts side by side may take of `room`: all they need while both fit, else the longer one gives way first. */
export function shareWidth(a: number, b: number, room: number): [number, number] {
  if (a + b <= room) return [a, b];
  const half = room / 2;
  if (a <= half) return [a, room - a];
  if (b <= half) return [room - b, b];
  return [half, half];
}

/** Whole words on at most `max` lines; the last one is cut when there is more. */
function wrapText(ctx: CanvasRenderingContext2D, text: string, width: number, max: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (line && lines.length < max - 1 && ctx.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  return [...lines, line].map((l) => fitText(ctx, l, width));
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
  const plate = (x: number, y: number, w: number, h: number, r: number) => {
    ctx.globalAlpha = 0.94;
    ctx.fillStyle = CANVAS_COLORS.surface1;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();
    ctx.globalAlpha = 1;
  };
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.textBaseline = "middle";

  // Title: a plate from the very corner, so nothing of the map shows around it.
  const titleFont = `600 ${15 * u}px ${overlay.displayFont}`;
  const subtitleFont = `${10.5 * u}px ${overlay.monoFont}`;
  ctx.font = titleFont;
  const title = fitText(ctx, overlay.title, size * 0.55);
  let titleW = ctx.measureText(title).width;
  ctx.font = subtitleFont;
  const subtitle = fitText(ctx, overlay.subtitle, size * 0.55);
  titleW = Math.max(titleW, ctx.measureText(subtitle).width) + 22 * u;
  const titleH = 44 * u;
  ctx.globalAlpha = 0.94;
  ctx.fillStyle = CANVAS_COLORS.surface1;
  ctx.beginPath();
  ctx.roundRect(0, 0, titleW, titleH, [0, 0, 7 * u, 0]);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = CANVAS_COLORS.accent2;
  ctx.fillRect(0, 0, 3 * u, titleH);
  ctx.font = titleFont;
  ctx.fillStyle = CANVAS_COLORS.textPrimary;
  ctx.fillText(title, 12 * u, 15 * u);
  ctx.font = subtitleFont;
  ctx.fillStyle = CANVAS_COLORS.textSecondary;
  ctx.fillText(subtitle, 12 * u, 32 * u);

  // Kill feed: kills of the last 4 s, newest at the bottom, under the title when they would meet.
  const feed = data.kills.filter((k) => k.tick <= at && at - k.tick <= 4 * TICK_RATE).slice(-4);
  const sides = new Map(data.frames[0]?.players.map((p) => [p.steamId, p.team]));
  const nameFont = `600 ${10.5 * u}px ${overlay.sansFont ?? overlay.displayFont}`;
  const gunFont = `${9.5 * u}px ${overlay.monoFont}`;
  const rowH = 18 * u;
  const gap = 5 * u;
  let y = titleH + 6 * u;
  for (const k of feed) {
    ctx.font = gunFont;
    const gun = overlay.weapon?.(k.weapon) || "›";
    const wGun = ctx.measureText(gun).width;
    const wHead = k.headshot ? 9 * u + gap : 0;
    const rest = 12 * u + gap + wGun + gap + wHead;
    ctx.font = nameFont;
    const [maxKiller, maxVictim] = shareWidth(ctx.measureText(k.attackerName).width, ctx.measureText(k.victimName).width, size - 2 * pad - rest);
    const killer = fitText(ctx, k.attackerName, maxKiller);
    const victim = fitText(ctx, k.victimName, maxVictim);
    const wKiller = ctx.measureText(killer).width;
    const wVictim = ctx.measureText(victim).width;
    const w = rest + wKiller + wVictim;
    let x = size - pad - w;
    plate(x, y, w, rowH, 4 * u);
    x += 6 * u;
    const mid = y + rowH / 2;
    ctx.font = nameFont;
    ctx.fillStyle = sideColor(sides.get(k.attackerSteamId));
    ctx.fillText(killer, x, mid);
    x += wKiller + gap;
    ctx.font = gunFont;
    ctx.fillStyle = CANVAS_COLORS.textSecondary;
    ctx.fillText(gun, x, mid);
    x += wGun + gap;
    if (k.headshot) {
      crosshair(ctx, x + 4.5 * u, mid, u);
      x += wHead;
    }
    ctx.font = nameFont;
    ctx.fillStyle = sideColor(sides.get(k.victimSteamId));
    ctx.fillText(victim, x, mid);
    y += rowH + 3 * u;
  }

  if (overlay.caption && overlay.caption.alpha > 0) {
    ctx.save();
    ctx.globalAlpha = overlay.caption.alpha;
    ctx.font = `600 ${13 * u}px ${overlay.sansFont ?? overlay.displayFont}`;
    ctx.textAlign = "center";
    const lines = wrapText(ctx, overlay.caption.text, size - 2 * pad - 20 * u, 3);
    const lineH = 17 * u;
    const w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 20 * u;
    const h = lines.length * lineH + 9 * u;
    const top = size - pad - 24 * u - h;
    ctx.fillStyle = CANVAS_COLORS.surface1;
    ctx.beginPath();
    ctx.roundRect((size - w) / 2, top, w, h, 6 * u);
    ctx.fill();
    ctx.fillStyle = CANVAS_COLORS.textPrimary;
    lines.forEach((l, i) => ctx.fillText(l, size / 2, top + 4.5 * u + (i + 0.5) * lineH));
    ctx.restore();
  }

  // Timer (bottom-left) and wordmark (bottom-right).
  ctx.font = `${11 * u}px ${overlay.monoFont}`;
  const tw = ctx.measureText(overlay.clock).width + 12 * u;
  plate(pad, size - pad - 18 * u, tw, 18 * u, 4 * u);
  ctx.fillStyle = CANVAS_COLORS.textPrimary;
  ctx.fillText(overlay.clock, pad + 6 * u, size - pad - 9 * u);

  ctx.font = `700 ${11 * u}px ${overlay.displayFont}`;
  ctx.textAlign = "right";
  const bw = ctx.measureText(overlay.brand).width + 12 * u;
  plate(size - pad - bw, size - pad - 18 * u, bw, 18 * u, 4 * u);
  ctx.fillStyle = CANVAS_COLORS.accent;
  ctx.fillText(overlay.brand, size - pad - 6 * u, size - pad - 9 * u);
  ctx.restore();
}
