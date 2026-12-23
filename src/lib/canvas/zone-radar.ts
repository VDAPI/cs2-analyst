/**
 * The radar as /callouts needs it, in one place. The radar module is moving to
 * one picture per map with both floors side by side (`radarConfigFor`,
 * `makeWorldToCanvas(config)(x, y, z)`, `makeCanvasToWorld(config)(cx, cy).level`,
 * `drawRadarBackground(ctx, radar, map)`); these wrappers work with the module
 * before and after that change, and the floor layout is read from what the
 * transform does with a height, not from a flag. Once it has landed they can
 * be replaced by direct calls.
 */
import * as radarModule from "./radar";
import type { RadarConfig } from "./radar";
import * as mapsModule from "@/lib/utils/maps";
import type { Pt } from "./zone-mask";

/**
 * How a map's floors are drawn: one floor, both side by side on one picture,
 * or one at a time with a switch (they overlap on the radar).
 */
export type FloorMode = "one" | "side" | "switch";

interface NextApi {
  radarConfigFor?: (map: string) => RadarConfig | null | undefined;
}
const maps: typeof mapsModule & NextApi = mapsModule;

type ToCanvas = (x: number, y: number, z?: number) => { x: number; y: number };
type ToWorld = (cx: number, cy: number) => { x: number; y: number; level?: string };

export const drawZoneRadar = radarModule.drawRadarBackground as unknown as (ctx: CanvasRenderingContext2D, radar: HTMLImageElement, map: string) => void;
export const worldToZoneCanvas = (config: RadarConfig): ToCanvas => radarModule.makeWorldToCanvas(config);
export const zoneCanvasToWorld = (config: RadarConfig): ToWorld => radarModule.makeCanvasToWorld(config);

/** A height on the given floor; undefined on a map with one. */
export const floorHeight = (level: string, lowerBelow: number | undefined) =>
  lowerBelow == null ? undefined : level === "lower" ? lowerBelow - 1 : lowerBelow + 1;

export function floorModeOf(to: ToCanvas, lowerBelow: number | undefined): FloorMode {
  if (lowerBelow == null) return "one";
  const [up, down] = ["upper", "lower"].map((l) => to(0, 0, floorHeight(l, lowerBelow)));
  return Math.hypot(up.x - down.x, up.y - down.y) > 1 ? "side" : "switch";
}

/** Radar config and floor layout of a map; `level` = the floor asked for on a map with a switch. */
export function zoneRadar(map: string, level: string): { config: RadarConfig; mode: FloorMode; lowerBelow: number | undefined } {
  const base = maps.MAP_CONFIGS[map];
  const lowerBelow = base.lower?.below;
  const config = { ...(maps.radarConfigFor?.(map) ?? base) };
  const mode = floorModeOf(worldToZoneCanvas(config), lowerBelow);
  if (mode === "switch" && level === "lower" && base.lower?.radarImage) config.radarImage = base.lower.radarImage;
  return { config, mode, lowerBelow };
}

/** Between the world and the tool canvas, floors included. */
export interface Plane {
  mode: FloorMode;
  toCanvas: (p: Pt, level: string) => Pt;
  toWorld: (p: Pt) => { point: Pt; level: string };
  /** Which floors a zone is drawn on ("" on a side-by-side picture = both). */
  floorsOf: (level: string | undefined) => string[];
}

/** `shown` = the floor on screen when the map switches between two, else "". */
export function makePlane(to: ToCanvas, from: ToWorld, mode: FloorMode, shown: string, lowerBelow: number | undefined): Plane {
  return {
    mode,
    toCanvas: ([x, y], level) => {
      const c = to(x, y, mode === "side" ? floorHeight(level, lowerBelow) : undefined);
      return [c.x, c.y];
    },
    toWorld: ([cx, cy]) => {
      const w = from(cx, cy);
      return { point: [w.x, w.y], level: mode === "side" ? w.level || "upper" : shown };
    },
    floorsOf: (level) => (mode === "side" ? (level ? [level] : ["upper", "lower"]) : [shown]),
  };
}
