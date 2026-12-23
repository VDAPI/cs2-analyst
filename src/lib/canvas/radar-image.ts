/**
 * The radar and its floor mask, prepared once per image and kept.
 * The pictures are ready to draw (scripts/build-radars.py). Browser-only.
 */
import { buildFloorMask, type FloorMask } from "./floor-mask";

/** Side of the mask and of the small copy. */
const SMALL_SIZE = 1024;
/** Maps kept in memory (about 7 MB each); a page rarely shows more than one. */
const MAX_KEPT = 2;

export interface PreparedRadar {
  image: CanvasImageSource;
  /** At half the size, for zoomed-out views: fast smoothing looks clean only up to 2:1. */
  half: CanvasImageSource;
  mask: FloorMask;
}

const kept = new Map<string, PreparedRadar>();

export function prepareRadar(radar: HTMLImageElement): PreparedRadar | null {
  const known = kept.get(radar.src);
  if (known) return known;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SMALL_SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(radar, 0, 0, SMALL_SIZE, SMALL_SIZE);
  const mask = buildFloorMask(ctx.getImageData(0, 0, SMALL_SIZE, SMALL_SIZE).data, SMALL_SIZE);
  const prepared = { image: radar, half: canvas, mask };
  if (kept.size >= MAX_KEPT) kept.delete([...kept.keys()][0]);
  kept.set(radar.src, prepared);
  return prepared;
}
