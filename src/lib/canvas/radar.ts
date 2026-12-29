import type { SiteCentres } from "@/lib/analysis/sites";
import { pageFont } from "./page-font";
import type { LowerFloor } from "@/types";
import { CANVAS_COLORS } from "./palette";

/** What a map canvas needs of a `MapConfig`; build it with `radarConfigFor(map)`. */
export interface RadarConfig {
  posX: number;
  posY: number;
  /** World units per pixel of the 1024 px picture, the same on both floors. */
  scale: number;
  width: number;
  height: number;
  radarImage: string;
  /** Box around the drawn map on the picture. */
  content?: { x: number; y: number; w: number; h: number };
  lower?: LowerFloor;
  /** Centres of the bombsites (world units) for their letters, on screens that load them. */
  sites?: SiteCentres;
}

/** Every tool canvas is drawn at this internal resolution and scaled by CSS. */
export const TOOL_CANVAS_SIZE = 1024;

export type Floor = "upper" | "lower";

/** The floor of a world height, "upper" when it is unknown or the map has one. */
export function floorOf(config: Pick<RadarConfig, "lower"> | null, z: number | null | undefined): Floor {
  return config?.lower && z != null && z < config.lower.below ? "lower" : "upper";
}

/** World position of the picture's top-left corner for a point at height `z`. */
export function floorOrigin(config: Pick<RadarConfig, "posX" | "posY" | "lower">, z?: number | null): { posX: number; posY: number } {
  const { lower } = config;
  if (lower?.posX != null && lower.posY != null && floorOf(config, z) === "lower") return { posX: lower.posX, posY: lower.posY };
  return config;
}

export type WorldToCanvas = (gameX: number, gameY: number, gameZ?: number | null) => { x: number; y: number };

/**
 * Game-world → canvas pixel transform. Pass the height wherever it is known:
 * on Nuke and Vertigo it decides on which of the two floors, drawn next to
 * each other, the point lands. Without a map config it falls back to Mirage's
 * numbers so unknown maps still render something.
 */
export function makeWorldToCanvas(config: RadarConfig | null, size = TOOL_CANVAS_SIZE): WorldToCanvas {
  if (!config) {
    return (gameX, gameY) => ({
      x: ((gameX + 3230) / 5120) * size,
      y: ((1713 - gameY) / 5120) * size,
    });
  }
  const kx = size / config.width / config.scale;
  const ky = size / config.height / config.scale;
  return (gameX, gameY, gameZ) => {
    const o = floorOrigin(config, gameZ);
    return { x: (gameX - o.posX) * kx, y: (o.posY - gameY) * ky };
  };
}

export type CanvasToWorld = (canvasX: number, canvasY: number) => { x: number; y: number; level: Floor };

/** Inverse of `makeWorldToCanvas`: a canvas pixel back to world units and the floor it is on (map notes, zones). */
export function makeCanvasToWorld(config: RadarConfig | null, size = TOOL_CANVAS_SIZE): CanvasToWorld {
  if (!config) {
    return (cx, cy) => ({ x: (cx / size) * 5120 - 3230, y: 1713 - (cy / size) * 5120, level: "upper" });
  }
  return (cx, cy) => {
    const px = cx / (size / config.width);
    const py = cy / (size / config.height);
    const { lower } = config;
    const b = lower?.box;
    const below = b && px >= b.x - 8 && px <= b.x + b.w + 8 && py >= b.y - 8 && py <= b.y + b.h + 8;
    const o = below && lower.posX != null && lower.posY != null ? { posX: lower.posX, posY: lower.posY } : config;
    return { x: px * config.scale + o.posX, y: o.posY - py * config.scale, level: below ? "lower" : "upper" };
  };
}

const scaledCache = new WeakMap<HTMLImageElement, HTMLCanvasElement>();

/** The 2048 px radar at the size of the canvas, scaled once: heatmaps and boards redraw on every drag. */
function scaledRadar(radar: HTMLImageElement, width: number, height: number): CanvasImageSource {
  const cached = scaledCache.get(radar);
  if (cached && cached.width === width && cached.height === height) return cached;
  if (typeof document === "undefined") return radar;
  const out = document.createElement("canvas");
  out.width = width;
  out.height = height;
  const g = out.getContext("2d");
  if (!g) return radar;
  g.imageSmoothingQuality = "high";
  g.drawImage(radar, 0, 0, width, height);
  scaledCache.set(radar, out);
  return out;
}

/**
 * Clears to `--canvas` and draws the radar, or a grid + map name when it's
 * missing. The pictures already have the app's quiet style and contrast
 * (scripts/build-radars.py): never filter or fade them.
 */
export function drawRadarBackground(ctx: CanvasRenderingContext2D, radar: HTMLImageElement | null, mapName: string) {
  const { width, height } = ctx.canvas;
  ctx.save();
  ctx.fillStyle = CANVAS_COLORS.canvas;
  ctx.fillRect(0, 0, width, height);

  if (radar) {
    ctx.drawImage(scaledRadar(radar, width, height), 0, 0, width, height);
  } else {
    ctx.strokeStyle = CANVAS_COLORS.grid;
    ctx.lineWidth = 1;
    const step = width / 16;
    for (let i = 1; i < 16; i++) {
      ctx.beginPath();
      ctx.moveTo(i * step, 0);
      ctx.lineTo(i * step, height);
      ctx.moveTo(0, i * step);
      ctx.lineTo(width, i * step);
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(190, 160, 255, 0.08)";
    ctx.font = `bold ${width * 0.06}px ${pageFont("display")}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(mapName.toUpperCase(), width / 2, height / 2);
  }
  ctx.restore();
}

/** Smallest text on the screen, in CSS pixels. */
const MIN_TEXT_PX = 12;

/** CSS pixels per unit the context draws in; 0 while the canvas isn't on the page. */
function cssPerUnit(ctx: CanvasRenderingContext2D): number {
  const { canvas } = ctx;
  if (typeof canvas.getBoundingClientRect !== "function") return 0;
  return (canvas.getBoundingClientRect().width / canvas.width) * ctx.getTransform().a;
}

/**
 * Where the lower floor's name starts: its bottom-left corner, in pixels of the
 * 1024 px picture. Above the floor, or in the empty corner beside a tall one
 * (Nuke), where the T spawn is right above. `test:callouts` checks the spot is empty.
 */
export function floorLabelAt(config: Pick<RadarConfig, "lower"> | null): { x: number; y: number } | null {
  const box = config?.lower?.box;
  if (!box) return null;
  return { x: box.x + box.w * 0.75, y: box.h > box.w * 1.5 ? box.y + 41 : box.y - 4 };
}

/**
 * Names the lower floor where it is drawn next to the upper one; nothing on
 * other maps. `text` comes from the caller's dictionary (`calloutMap.lower`).
 * Never smaller than 12 px on the screen. A caller with its own units gives
 * them in `units`: `k` per radar pixel, `px` = 12 CSS pixels. Returns the
 * label's box, so that other labels can keep off it.
 */
export function drawFloorLabel(
  ctx: CanvasRenderingContext2D,
  config: RadarConfig | null,
  text: string,
  ui = 1,
  units?: { k: number; px: number }
): { x: number; y: number; w: number; h: number } | null {
  const start = floorLabelAt(config);
  if (!config || !start) return null;
  const k = units?.k ?? ctx.canvas.width / config.width;
  const css = units ? 0 : cssPerUnit(ctx);
  const size = units?.px ?? Math.max(14 * k * ui, css > 0 ? MIN_TEXT_PX / css : 0);
  const label = `▼ ${text}`;
  const x = start.x * k;
  const y = start.y * k - size;
  ctx.save();
  ctx.fillStyle = CANVAS_COLORS.textSecondary;
  ctx.font = `600 ${size}px ${pageFont("display")}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText(label, x, y);
  const w = ctx.measureText(label).width;
  ctx.restore();
  return { x, y, w, h: size };
}

/** Centered hint text for an empty canvas. */
export function drawEmptyHint(ctx: CanvasRenderingContext2D, text: string) {
  const { width, height } = ctx.canvas;
  ctx.save();
  ctx.fillStyle = "rgba(243, 240, 255, 0.35)";
  ctx.font = `28px ${pageFont("sans")}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, width / 2, height / 2);
  ctx.restore();
}
