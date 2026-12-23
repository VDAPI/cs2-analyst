import { getMapConfig } from "@/lib/utils/maps";

/**
 * The drawn part of each radar image, in pixels of the 1024 × 1024 picture
 * (x, y, width, height), for a preview that isn't square.
 */
export interface RadarCrop {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const FULL_RADAR: RadarCrop = { x: 0, y: 0, w: 1024, h: 1024 };

/** The box around the drawn map, both floors included; a map without a radar config shows the whole picture. */
export function radarCrop(mapName: string): RadarCrop {
  return getMapConfig(mapName)?.content ?? FULL_RADAR;
}
