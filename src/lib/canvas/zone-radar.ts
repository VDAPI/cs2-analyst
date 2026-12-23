/** The radar as /callouts needs it: which floor a zone, a click and a brush stroke are on. */
import { drawRadarBackground, makeCanvasToWorld, makeWorldToCanvas, type RadarConfig, type WorldToCanvas } from "./radar";
import { MAP_CONFIGS } from "@/lib/utils/maps";
import type { Pt } from "./zone-mask";

/**
 * How a map's floors are drawn: one floor, both side by side on one picture,
 * or one at a time with a switch (they overlap on the radar).
 */
export type FloorMode = "one" | "side" | "switch";

type ToWorld = (cx: number, cy: number) => { x: number; y: number; level: string };

export const drawZoneRadar = drawRadarBackground;
export const worldToZoneCanvas = (config: RadarConfig): WorldToCanvas => makeWorldToCanvas(config);
export const zoneCanvasToWorld = (config: RadarConfig): ToWorld => makeCanvasToWorld(config);

/** A height on the given floor; undefined on a map with one. */
export const floorHeight = (level: string, lowerBelow: number | undefined) =>
  lowerBelow == null ? undefined : level === "lower" ? lowerBelow - 1 : lowerBelow + 1;

export function floorModeOf(to: WorldToCanvas, lowerBelow: number | undefined): FloorMode {
  if (lowerBelow == null) return "one";
  const [up, down] = ["upper", "lower"].map((l) => to(0, 0, floorHeight(l, lowerBelow)));
  return Math.hypot(up.x - down.x, up.y - down.y) > 1 ? "side" : "switch";
}

/** Radar config and floor layout of a map; `level` = the floor asked for on a map with a switch. */
export function zoneRadar(map: string, level: string): { config: RadarConfig; mode: FloorMode; lowerBelow: number | undefined } {
  const base = MAP_CONFIGS[map];
  const lowerBelow = base.lower?.below;
  const config: RadarConfig = { ...base };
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
export function makePlane(to: WorldToCanvas, from: ToWorld, mode: FloorMode, shown: string, lowerBelow: number | undefined): Plane {
  return {
    mode,
    toCanvas: ([x, y], level) => {
      const c = to(x, y, mode === "side" ? floorHeight(level, lowerBelow) : undefined);
      return [c.x, c.y];
    },
    toWorld: ([cx, cy]) => {
      const w = from(cx, cy);
      return { point: [w.x, w.y], level: mode === "side" ? w.level : shown };
    },
    floorsOf: (level) => (mode === "side" ? (level ? [level] : ["upper", "lower"]) : [shown]),
  };
}
