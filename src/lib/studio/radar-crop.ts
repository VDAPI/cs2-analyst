/**
 * The drawn part of each radar image, in pixels of the 1024 × 1024 file
 * (x, y, width, height). The files have wide empty margins; a preview that
 * shows only this box is up to 40% larger on the same screen.
 */
export interface RadarCrop {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const FULL_RADAR: RadarCrop = { x: 0, y: 0, w: 1024, h: 1024 };

const CROPS: Record<string, RadarCrop> = {
  de_ancient: { x: 115, y: 65, w: 770, h: 884 },
  de_anubis: { x: 141, y: 15, w: 757, h: 983 },
  de_cache: { x: 19, y: 164, w: 959, h: 724 },
  de_dust2: { x: 42, y: 3, w: 944, h: 1014 },
  de_inferno: { x: 58, y: 54, w: 927, h: 907 },
  de_mirage: { x: 90, y: 145, w: 865, h: 760 },
  de_overpass: { x: 151, y: 8, w: 796, h: 1016 },
  de_train: { x: 17, y: 57, w: 1001, h: 911 },
  de_vertigo: { x: 105, y: 115, w: 725, h: 794 },
};

/** Maps without an entry (Nuke fills its file) show the whole radar. */
export function radarCrop(mapName: string): RadarCrop {
  return CROPS[mapName] ?? FULL_RADAR;
}
