/**
 * What a clip looks like, frame by frame: camera, scene, drawings, title and
 * kills. The page, the replay's preview, public links and files all draw
 * through this. Browser-only, no React.
 */
import { pageFont } from "@/lib/canvas/page-font";
import {
  EXPORT_INSET,
  bareClockCovers,
  clipClock,
  drawBareClock,
  drawClipFrame,
  drawExportOverlay,
  feedCovers,
  followCamera,
  groupCamera,
  mistakeCamera,
  placePins,
  type ClipCamera,
  type PlacedPin,
  type ClipScene,
  type PinTraffic,
} from "@/lib/canvas/clip-render";
import { cloudTicks } from "@/lib/canvas/scene-round";
import { STAGE_SIZE, createScene, type Scene } from "@/lib/canvas/scene";
import { noteAlpha } from "@/lib/replay/sketch";
import { playersAt } from "@/lib/replay/frames";
import { TICK_RATE, type RoundData } from "@/lib/replay/types";
import { contentBounds, type Box } from "@/components/replay/stage/camera";
import { drawNoteShapes } from "@/components/replay/notes/draw-shapes";
import type { PlayableClip } from "./use-clip-scene";

export interface RenderOptions {
  /**
   * Leaves all words but the clock out, for a picture this many CSS px wide:
   * players and names keep their size on the screen. Without it the frame is
   * the file's, scaled.
   */
  bare?: number;
  /** With the clip's numbered notes; a file goes without them. */
  pins?: boolean;
  /** Off for prefers-reduced-motion. */
  pulse?: boolean;
}

/** Draws the frame at a game tick on a `size` × `size` canvas. */
export type RenderClip = (ctx: CanvasRenderingContext2D, size: number, tick: number, opts?: RenderOptions) => void;

export interface ClipFilm {
  /** One per canvas, because the scene remembers where its labels are; pass a `painter` to keep one over several films. */
  makeRender: (painter?: Scene) => RenderClip;
  camera: (tick: number) => ClipCamera;
}

/** The page and the file share one layout, so what plays is what gets sent. */
const LAYOUT = 360;
/** Free space at the sides of the whole map, layout px. */
const MAP_MARGIN = 10;
/** One line of a note's sentence, layout px. */
const CAPTION_ROOM = 28;

/** The words and fonts burned into a film. `weapon`: short name of a kill's weapon. */
export function filmOverlay(text: { title: string; subtitle: string }, weapon: (key: string) => string) {
  return {
    ...text,
    weapon,
    brand: "CS2 ANALYST",
    displayFont: pageFont("display"),
    sansFont: pageFont("sans"),
    monoFont: pageFont("mono"),
  };
}

const boxes = new WeakMap<HTMLImageElement, Box>();
function mapBox(radar: HTMLImageElement): Box {
  let box = boxes.get(radar);
  if (!box) boxes.set(radar, (box = contentBounds(radar)));
  return box;
}

/** The map without the radar's empty margins, between the title and the bottom line. */
function wholeMapCamera(radar: HTMLImageElement | null, { top, bottom }: typeof EXPORT_INSET): ClipCamera {
  if (!radar) return { cx: STAGE_SIZE / 2, cy: STAGE_SIZE / 2, zoom: 1 };
  const box = mapBox(radar);
  const perPx = Math.max(box.w / (LAYOUT - 2 * MAP_MARGIN), box.h / (LAYOUT - top - bottom));
  return { cx: box.x + box.w / 2, cy: box.y + box.h / 2 - ((top - bottom) / 2) * perPx, zoom: STAGE_SIZE / (perPx * LAYOUT) };
}

/** Near the edge of the map the camera stops, instead of filling half of the film with nothing. */
function onMap(camera: ClipCamera, radar: HTMLImageElement | null): ClipCamera {
  if (!radar) return camera;
  const box = mapBox(radar);
  const side = STAGE_SIZE / camera.zoom;
  const px = side / LAYOUT;
  const axis = (c: number, from: number, length: number, before: number, after: number) => {
    const lo = from - before * px + side / 2;
    const hi = from + length + after * px - side / 2;
    return lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, c));
  };
  return {
    cx: axis(camera.cx, box.x, box.w, MAP_MARGIN, MAP_MARGIN),
    cy: axis(camera.cy, box.y, box.h, EXPORT_INSET.top, EXPORT_INSET.bottom),
    zoom: camera.zoom,
  };
}

/** Seconds between the moments looked at, and how much more the one the link is about counts. */
const PIN_LOOK_S = 0.25;
const PIN_FOCUS = 4;
/** What a pin keeps off, layout px: a player (with their nose), the seconds on a smoke or a fire. */
const PIN_OFF = { player: 9, cloud: 12 };

/** The clip's notes on the map, each where the players of this film leave it in sight. `map`: the camera when it never moves. */
function placeNotes({ pins, clip }: PlayableClip, data: RoundData, worldToCanvas: ClipScene["worldToCanvas"], zoom: number, map: ClipCamera | null): PlacedPin[] {
  if (!pins?.length) return [];
  const k = (LAYOUT / STAGE_SIZE) * zoom;
  const at = (x: number, y: number, z?: number) => {
    const p = worldToCanvas(x, y, z);
    return { x: p.x * k, y: p.y * k };
  };
  const traffic: PinTraffic[] = [];
  for (const s of clip.segments) {
    for (let tick = s.from; tick <= s.to; tick += PIN_LOOK_S * TICK_RATE) {
      const weight = Math.abs(tick - clip.focus) <= TICK_RATE ? PIN_FOCUS : 1;
      for (const p of playersAt(data.frames, tick)) if (p.isAlive) traffic.push({ ...at(p.x, p.y, p.z), r: PIN_OFF.player, weight });
      for (const d of data.kills) if (d.tick <= tick) traffic.push({ ...at(d.victimX, d.victimY, d.victimZ), r: PIN_OFF.player, weight });
      for (const g of data.grenadeEvents) if (g.tick <= tick && tick < g.tick + cloudTicks(g)) traffic.push({ ...at(g.landX, g.landY, g.landZ), r: PIN_OFF.cloud, weight });
    }
  }
  const [left, top] = map ? [map.cx * k - LAYOUT / 2, map.cy * k - LAYOUT / 2] : [0, 0];
  const fits = (x: number, y: number) => !map || (x >= left && x <= left + LAYOUT && y >= top + EXPORT_INSET.top && y <= top + LAYOUT - EXPORT_INSET.bottom);
  const places = placePins(pins.map((p) => at(p.x, p.y)), traffic, fits);
  return pins.map((p, i) => ({ ...p, ...places[i] }));
}

export const clipPainter = (c: Pick<PlayableClip, "mapConfig" | "mapName">, radar: HTMLImageElement | null): Scene =>
  createScene({ map: c.mapConfig, radar, mapName: c.mapName });

export function createClipFilm(
  c: PlayableClip,
  data: RoundData,
  { radar, worldToCanvas, weapon }: { radar: HTMLImageElement | null; worldToCanvas: ClipScene["worldToCanvas"]; weapon: (key: string) => string }
): ClipFilm {
  const { clip } = c;
  const mistake = clip.kind === "finding";
  const scene: ClipScene = {
    data,
    worldToCanvas,
    steamId: c.steamId ?? "",
    targetSteamId: clip.target ?? null,
    severity: clip.severity ?? "low",
    marker: mistake,
    focus: clip.focus,
  };
  const heroes = clip.players?.length ? clip.players : c.steamId ? [c.steamId] : null;
  // Only what the film shows: the heroes' kills (everybody's on the whole map, a mistake's player's death too) from the played segments.
  const own: RoundData = {
    ...data,
    kills: data.kills.filter(
      (k) => (!heroes || heroes.includes(k.attackerSteamId) || (mistake && heroes.includes(k.victimSteamId))) && clip.segments.some((s) => k.tick >= s.from && k.tick <= s.to)
    ),
  };
  const overlay = filmOverlay({ title: c.title, subtitle: c.subtitle }, weapon);
  // Notes speak in the film: the map stays above their sentence.
  const said = clip.drawings?.some((d) => d.text);
  const inset = said ? { ...EXPORT_INSET, bottom: EXPORT_INSET.bottom + CAPTION_ROOM } : EXPORT_INSET;
  const map = heroes ? null : wholeMapCamera(radar, inset);
  const still = mistake ? mistakeCamera(scene) : null;
  // A team play keeps everyone in it who is alive on the picture.
  const follow = still ? () => still : heroes && (heroes.length > 1 ? groupCamera(scene, heroes) : (tick: number) => followCamera({ ...scene, steamId: heroes[0] }, tick));
  const camera = (tick: number): ClipCamera => map ?? (follow ? onMap(follow(tick), radar) : wholeMapCamera(radar, inset));
  const placed = placeNotes(c, data, worldToCanvas, camera(clip.focus).zoom, map);
  return {
    camera,
    makeRender: (painter = clipPainter(c, radar)) =>
      (ctx, size, tick, { bare, pulse, pins } = {}) => {
        const px = size / Math.min(LAYOUT, bare ?? LAYOUT);
        const clock = clipClock(data, tick, clip.focus);
        drawClipFrame(ctx, size, painter, scene, {
          at: tick,
          camera: camera(tick),
          px,
          pulse,
          pins: pins ? placed : undefined,
          covers: bare == null ? feedCovers(ctx, size, overlay, own, tick) : bareClockCovers(size / px),
          inset: bare == null ? inset : undefined,
          under: (on, ui) => {
            for (const d of clip.drawings ?? []) drawNoteShapes(on, d.shapes, worldToCanvas, ui, noteAlpha(d.tick, tick));
          },
        });
        if (bare != null) return drawBareClock(ctx, size, px, clock, overlay.monoFont);
        // Two notes close together: the nearer one speaks.
        const said = (clip.drawings ?? []).filter((d) => d.text).sort((a, b) => Math.abs(a.tick - tick) - Math.abs(b.tick - tick))[0];
        const caption = said?.text ? { text: said.text, alpha: noteAlpha(said.tick, tick) } : null;
        drawExportOverlay(ctx, size, { ...overlay, clock, caption }, own, tick);
      },
  };
}
