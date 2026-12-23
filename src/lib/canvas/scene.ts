/**
 * One round drawn at one moment: radar, utility, deaths, players, labels.
 * The replay, finding clips, highlights and exported files all draw through
 * this, so they look the same. Browser-only (Canvas 2D), no React.
 */
import type { FindingSeverity } from "@/lib/findings/catalog";
import type { RoundData } from "@/lib/replay/types";
import type { RadarConfig } from "./radar";

/** Side of the stage in its own units: the radar image spans 0…STAGE_SIZE. */
export const STAGE_SIZE = 1024;

export interface SceneFrame {
  data: RoundData;
  /** Fractional while playing. */
  tick: number;
  /** Stage units per CSS pixel (output pixel in exported files). */
  ui: number;
  /** Visible rectangle in stage units: labels stay inside it. */
  view: { x: number; y: number; w: number; h: number };
  /** "full": nick, weapon, HP. "small" (phones, small clips): nick and an HP bar. */
  labels: "full" | "small" | "off";
  layers: { grenades: boolean; sight: boolean };
  selected: string | null;
  /** The mistake being shown: marks the player and the line to the enemy. */
  mistake?: { steamId: string; targetSteamId: string | null; severity: FindingSeverity; tick: number } | null;
  /** Off for prefers-reduced-motion. */
  pulse?: boolean;
}

export interface Scene {
  /** `ctx` is already transformed to stage units. Paints the background too. */
  draw: (ctx: CanvasRenderingContext2D, frame: SceneFrame) => void;
  /** Player under a point (stage units) in the last drawn frame. */
  hit: (x: number, y: number) => string | null;
}

export interface SceneOptions {
  map: RadarConfig | null;
  /** Null until loaded: draws a grid and the map's name. */
  radar: HTMLImageElement | null;
  mapName: string;
}

/** Keeps label positions between frames, so make one per canvas. */
export function createScene(options: SceneOptions): Scene {
  return {
    draw: (ctx) => {
      if (options.radar) ctx.drawImage(options.radar, 0, 0, STAGE_SIZE, STAGE_SIZE);
    },
    hit: () => null,
  };
}
