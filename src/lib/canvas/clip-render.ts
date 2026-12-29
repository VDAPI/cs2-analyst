/**
 * One frame of a 2D clip (S10 finding clips, S25 highlights and exports): the
 * replay scene under a camera, plus the title bar, kill feed and clock burned
 * into exported files. Shared by the on-page clip (FindingClip) and the
 * MP4/GIF exporter, so a downloaded clip looks exactly like the preview.
 * Browser-only (Canvas 2D), no React.
 */
import { CAMERA_SMOOTH_S } from "@/lib/clips/clip";
import { clockAt, plantAt } from "@/lib/replay/clock";
import { playersAt } from "@/lib/replay/frames";
import { TICK_RATE, type PlayerSnapshot, type RoundData } from "@/lib/replay/types";
import { CANVAS_COLORS, sideColor } from "./palette";
import { drawNotePin } from "./replay-draw";
import { STAGE_SIZE, type Scene } from "./scene";
import type { Circle, Point } from "./spread";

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
}

/** A numbered note on the map, world coordinates; the page lists its words under the same number. */
export interface ClipPin {
  x: number;
  y: number;
  tick: number;
  label: string;
}

/** A pin with the place found for it (`placePins`), CSS pixels from its spot. */
export interface PlacedPin extends ClipPin {
  dx: number;
  dy: number;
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

/** Closest look at a mistake in a film. */
const MISTAKE_ZOOM = 2.6;
/** Free space around the players a mistake is about: their labels, in 1/360 of the width. */
const MISTAKE_ROOM = 44;

/**
 * A shared mistake: holds still over everything it is about, between the title
 * and the bottom line: the player's way through the clip, the enemy at the
 * mistake and any shot between the two. Null when the player isn't there.
 */
export function mistakeCamera(scene: Pick<ClipScene, "data" | "worldToCanvas" | "steamId" | "targetSteamId" | "focus">): ClipCamera | null {
  const { data, focus, steamId, targetSteamId, worldToCanvas } = scene;
  const points: Array<{ x: number; y: number }> = [];
  for (const f of data.frames) {
    const me = f.players.find((p) => p.steamId === steamId);
    if (me?.isAlive) points.push(worldToCanvas(me.x, me.y, me.z));
  }
  if (points.length === 0) return null;
  const foe = playersAt(data.frames, focus).find((p) => p.steamId === targetSteamId);
  if (foe?.isAlive) points.push(worldToCanvas(foe.x, foe.y, foe.z));
  for (const k of data.kills) {
    if (![k.attackerSteamId, k.victimSteamId].every((id) => id === steamId || id === targetSteamId)) continue;
    points.push(worldToCanvas(k.attackerX, k.attackerY, k.attackerZ), worldToCanvas(k.victimX, k.victimY, k.victimZ));
  }
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const { top, bottom } = EXPORT_INSET;
  const fit = Math.min((360 - 2 * MISTAKE_ROOM) / Math.max(1, x1 - x0), (360 - top - bottom - 2 * MISTAKE_ROOM) / Math.max(1, y1 - y0));
  const zoom = Math.min(MISTAKE_ZOOM, Math.max(1, (fit * STAGE_SIZE) / 360));
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 - ((top - bottom) / 2 / 360) * (STAGE_SIZE / zoom), zoom };
}

/** Zoom of the following camera (highlights move across the map). */
export const FOLLOW_ZOOM = 2.1;

/**
 * Highlights: follows the player, smoothed over the frames around `at`.
 * After their death the camera stays where they fell.
 */
export function followCamera(scene: ClipScene, at: number): ClipCamera {
  const { data, steamId, worldToCanvas } = scene;
  const span = CAMERA_SMOOTH_S * TICK_RATE;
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
  const span = CAMERA_SMOOTH_S * TICK_RATE;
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
  /** Numbered notes on the map, under the players; nicks keep off them. */
  pins?: readonly PlacedPin[];
  /** Things drawn over the frame afterwards: labels keep off them. CSS pixels from the picture's corner. */
  covers?: Circle[];
}

/** Radius of a pin's head, `drawNotePin`. */
const PIN_PX = 11;

/** Middle of a pin's head over its tip. */
const PIN_UP = PIN_PX * 1.9;
/** How far a pin may stand from its spot, and the steps it tries. */
const PIN_REACH = 64;
const PIN_STEP = 8;
/** What a pin standing on everybody all the time would cost, in the same pixels as its distance. */
const PIN_TRAFFIC = 900;

/** Something a pin would hide: a player or a smoke's seconds at one moment. `weight`: how much that matters. */
export interface PinTraffic extends Circle {
  weight: number;
}

/**
 * Where the pins stand for the whole film, as steps from their spots in CSS
 * pixels: near, never on each other, and where the fewest players pass. One
 * place for good, because a pin that dodged everybody would never stand still.
 * `fits`: is this point on the picture.
 */
export function placePins(spots: readonly Point[], traffic: readonly PinTraffic[], fits: (x: number, y: number) => boolean = () => true): Array<{ dx: number; dy: number }> {
  const total = traffic.reduce((n, t) => n + t.weight, 0) || 1;
  const heads: Point[] = [];
  const n = Math.floor(PIN_REACH / PIN_STEP);
  return spots.map((spot) => {
    const near = traffic.filter((t) => Math.hypot(t.x - spot.x, t.y - spot.y) < PIN_REACH + PIN_UP + PIN_PX + t.r);
    let best = { dx: 0, dy: 0, cost: Infinity };
    for (let i = -n; i <= n; i++) {
      for (let j = -n; j <= n; j++) {
        const [dx, dy] = [i * PIN_STEP, j * PIN_STEP];
        const far = Math.hypot(dx, dy);
        const [x, y] = [spot.x + dx, spot.y + dy];
        const head = { x, y: y - PIN_UP };
        if (far > PIN_REACH || !fits(x - PIN_PX - 2, head.y - PIN_PX - 2) || !fits(x + PIN_PX + 2, y)) continue;
        if (heads.some((h) => Math.hypot(h.x - head.x, h.y - head.y) < 2 * PIN_PX + 4)) continue;
        // A pin that stays put is worth a little, a player under it all the time a lot.
        let cost = far > 0 ? 6 + far * 0.5 : 0;
        for (const t of near) if (Math.hypot(t.x - x, t.y - head.y) < t.r + PIN_PX + 2 || Math.hypot(t.x - x, t.y - y + 3) < t.r + 3) cost += (PIN_TRAFFIC * t.weight) / total;
        if (cost < best.cost) best = { dx, dy, cost };
      }
    }
    heads.push({ x: spot.x + best.dx, y: spot.y + best.dy - PIN_UP });
    return { dx: best.dx, dy: best.dy };
  });
}

/** Joins a pin to its spot when it had to stand aside. */
function drawPinSpot(ctx: CanvasRenderingContext2D, from: Point, to: Point, ui: number) {
  if (Math.hypot(from.x - to.x, from.y - to.y) < 4 * ui) return;
  ctx.save();
  ctx.lineCap = "round";
  for (const [color, wider] of [[CANVAS_COLORS.canvas, 2.5], [CANVAS_COLORS.accent2, 0]] as const) {
    ctx.strokeStyle = ctx.fillStyle = color;
    ctx.lineWidth = (2 + wider) * ui;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(from.x, from.y, (3 + wider / 2) * ui, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Draws the clip on a `size`×`size` canvas. `scene` must be this canvas's own (it remembers label spots). */
export function drawClipFrame(ctx: CanvasRenderingContext2D, size: number, scene: Scene, clip: ClipScene, frame: ClipFrame) {
  const { data, worldToCanvas, steamId, targetSteamId, severity, marker, focus } = clip;
  const { at, camera, px, inset } = frame;
  const k = (size / STAGE_SIZE) * camera.zoom;
  const ui = px / k;
  const side = size / k;
  const top = (inset?.top ?? 0) * ui;
  // The picture's corner, stage units.
  const [left, up] = [camera.cx - side / 2, camera.cy - side / 2];
  const pins = (frame.pins ?? []).map((n) => {
    const spot = worldToCanvas(n.x, n.y);
    return { spot, x: (spot.x - left) / ui + n.dx, y: (spot.y - up) / ui + n.dy, label: n.label, on: Math.abs(at - n.tick) <= 3 * TICK_RATE };
  });
  const covers = [
    ...(frame.covers ?? []),
    ...pins.flatMap(({ x, y }) => [{ x, y: y - PIN_UP, r: PIN_PX + 2 }, { x, y: y - 4, r: 5 }]),
  ].map((c) => ({ ...c, y: c.y - (inset?.top ?? 0) }));
  ctx.setTransform(k, 0, 0, k, size / 2 - camera.cx * k, size / 2 - camera.cy * k);
  scene.draw(ctx, {
    data,
    tick: at,
    ui,
    view: { x: left, y: up + top, w: side, h: side - top - (inset?.bottom ?? 0) * ui },
    labels: size / px >= FULL_LABELS_PX ? "full" : "small",
    selectedInFull: true,
    layers: { grenades: true, sight: true },
    selected: steamId,
    mistake: marker ? { steamId, targetSteamId, severity, tick: focus } : null,
    pulse: frame.pulse,
    covers,
    under:
      frame.under || pins.length
        ? (on) => {
            frame.under?.(on, ui);
            const placed = pins.map((p) => ({ ...p, x: left + p.x * ui, y: up + p.y * ui }));
            for (const p of placed) drawPinSpot(on, p.spot, p, ui);
            for (const p of placed) drawNotePin(on, p.x, p.y, p.label, p.on, ui);
          }
        : undefined,
  });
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
const TITLE_H = 44;

/** Text of `drawBareClock`, CSS px. */
const BARE_CLOCK = { font: 12, h: 20, pad: 6, edge: 6 };
/** Room it takes on a picture this many CSS px wide (it is square), for `ClipFrame.covers`. */
export const bareClockCovers = (width: number): Circle[] =>
  [0, 1, 2].map((i) => ({ x: BARE_CLOCK.edge + 9 + i * 13, y: width - BARE_CLOCK.edge - BARE_CLOCK.h / 2, r: BARE_CLOCK.h / 2 + 2 }));

/** The clock alone, where the film has it, on a picture too small for the rest. `px`: canvas pixels per CSS pixel. */
export function drawBareClock(ctx: CanvasRenderingContext2D, size: number, px: number, clock: string, monoFont: string) {
  const { font, h, pad, edge } = BARE_CLOCK;
  ctx.save();
  ctx.setTransform(px, 0, 0, px, 0, 0);
  ctx.font = `${font}px ${monoFont}`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  const y = size / px - edge - h;
  ctx.globalAlpha = 0.94;
  ctx.fillStyle = CANVAS_COLORS.surface1;
  ctx.beginPath();
  ctx.roundRect(edge, y, ctx.measureText(clock).width + 2 * pad, h, 4);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = CANVAS_COLORS.textPrimary;
  ctx.fillText(clock, edge + pad, y + h / 2 + 0.5);
  ctx.restore();
}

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

/** Kill feed, 1/360 of the width: the first row under the title, right-aligned. */
const FEED = { top: TITLE_H + 6, row: 18, gap: 3, seconds: 4 };

type FeedOverlay = Pick<ClipOverlay, "displayFont" | "monoFont" | "sansFont" | "weapon">;

interface FeedRow {
  x: number;
  y: number;
  w: number;
  /** Left to right, each after its gap. No text: the headshot sign. */
  parts: Array<{ text: string | null; font: string; color: string; gap: number; w: number }>;
}

/** The rows on the picture at `at`, canvas px: kills of the last 4 s, newest at the bottom. */
function feedRows(ctx: CanvasRenderingContext2D, size: number, overlay: FeedOverlay, data: RoundData, at: number): FeedRow[] {
  const feed = data.kills.filter((k) => k.tick <= at && at - k.tick <= FEED.seconds * TICK_RATE).slice(-4);
  if (feed.length === 0) return [];
  const u = size / 360;
  const sides = new Map(data.frames[0]?.players.map((p) => [p.steamId, p.team]));
  const nameFont = `600 ${10.5 * u}px ${overlay.sansFont ?? overlay.displayFont}`;
  const gunFont = `${9.5 * u}px ${overlay.monoFont}`;
  const gap = 5 * u;
  const edge = 10 * u;
  const pad = 6 * u;
  ctx.save();
  const rows = feed.map((k, i): FeedRow => {
    ctx.font = gunFont;
    const gun = overlay.weapon?.(k.weapon) || "›";
    const wGun = ctx.measureText(gun).width;
    const wHead = 9 * u;
    const rest = 2 * pad + gap + wGun + gap + (k.headshot ? wHead + gap : 0);
    ctx.font = nameFont;
    const [maxKiller, maxVictim] = shareWidth(ctx.measureText(k.attackerName).width, ctx.measureText(k.victimName).width, size - 2 * edge - rest);
    const killer = fitText(ctx, k.attackerName, maxKiller);
    const victim = fitText(ctx, k.victimName, maxVictim);
    const wKiller = ctx.measureText(killer).width;
    const wVictim = ctx.measureText(victim).width;
    const w = rest + wKiller + wVictim;
    return {
      x: size - edge - w,
      y: (FEED.top + i * (FEED.row + FEED.gap)) * u,
      w,
      parts: [
        { text: killer, font: nameFont, color: sideColor(sides.get(k.attackerSteamId)), gap: pad, w: wKiller },
        { text: gun, font: gunFont, color: CANVAS_COLORS.textSecondary, gap, w: wGun },
        ...(k.headshot ? [{ text: null, font: gunFont, color: "", gap, w: wHead }] : []),
        { text: victim, font: nameFont, color: sideColor(sides.get(k.victimSteamId)), gap, w: wVictim },
      ],
    };
  });
  ctx.restore();
  return rows;
}

/** Nicks leave this much before a row shows, so it never lands on one still moving away. */
const FEED_AHEAD = TICK_RATE / 4;

/** Room the kill feed takes, for `ClipFrame.covers` of a frame that gets `drawExportOverlay`. */
export function feedCovers(ctx: CanvasRenderingContext2D, size: number, overlay: FeedOverlay, data: RoundData, at: number): Circle[] {
  const u = size / 360;
  const r = FEED.row / 2;
  return [...feedRows(ctx, size, overlay, data, at), ...feedRows(ctx, size, overlay, data, at + FEED_AHEAD)].flatMap((row) => {
    const [from, to, y] = [row.x / u + r, (row.x + row.w) / u - r, row.y / u + r];
    // A block is a square: side by side they make the row.
    return Array.from({ length: Math.ceil((to - from) / (2 * r)) + 1 }, (_, i) => ({ x: Math.min(to, from + i * 2 * r), y, r }));
  });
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
  const titleH = TITLE_H * u;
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

  // Kill feed, under the title when they would meet.
  for (const row of feedRows(ctx, size, overlay, data, at)) {
    let { x } = row;
    plate(x, row.y, row.w, FEED.row * u, 4 * u);
    const mid = row.y + (FEED.row * u) / 2;
    for (const part of row.parts) {
      x += part.gap;
      if (part.text == null) crosshair(ctx, x + 4.5 * u, mid, u);
      else {
        ctx.font = part.font;
        ctx.fillStyle = part.color;
        ctx.fillText(part.text, x, mid);
      }
      x += part.w;
    }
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
