/**
 * The radar as the scene shows it (brighter floor, outlined walls) and its
 * floor mask, prepared once per image and kept. Browser-only.
 */
import { CANVAS_COLORS } from "./palette";
import { buildFloorMask, type FloorMask } from "./floor-mask";

/** Turn off once the map files come ready to use (Maps department): the image is then drawn as it is. */
const ENHANCE_RADAR = true;

const MASK_SIZE = 1024;
const OUT_SIZE = 2048;
const OUTLINE_PX = 2.4;
/** Maps kept in memory (20 MB each); a page rarely shows more than one. */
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
  const prepared = build(radar);
  if (!prepared) return null;
  if (kept.size >= MAX_KEPT) kept.delete([...kept.keys()][0]);
  kept.set(radar.src, prepared);
  return prepared;
}

function surface(size: number, reads = false): CanvasRenderingContext2D | null {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  return c.getContext("2d", { willReadFrequently: reads });
}

function build(radar: HTMLImageElement): PreparedRadar | null {
  const small = surface(MASK_SIZE, true);
  if (!small) return null;
  small.drawImage(radar, 0, 0, MASK_SIZE, MASK_SIZE);
  const pixels = small.getImageData(0, 0, MASK_SIZE, MASK_SIZE);
  const mask = buildFloorMask(pixels.data, MASK_SIZE);
  if (!ENHANCE_RADAR) return { image: radar, half: radar, mask };

  const line = surface(OUT_SIZE);
  const out = surface(OUT_SIZE);
  if (!line || !out) return { image: radar, half: radar, mask };
  brighten(pixels.data, mask);
  small.putImageData(pixels, 0, 0);

  // Outline: the floor's shape stamped in a circle under the floor itself.
  line.drawImage(small.canvas, 0, 0, OUT_SIZE, OUT_SIZE);
  line.globalCompositeOperation = "source-in";
  line.fillStyle = CANVAS_COLORS.textTertiary;
  line.fillRect(0, 0, OUT_SIZE, OUT_SIZE);
  out.globalAlpha = 0.75;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * 2 * Math.PI;
    out.drawImage(line.canvas, Math.cos(a) * OUTLINE_PX, Math.sin(a) * OUTLINE_PX);
  }
  out.globalAlpha = 1;
  out.globalCompositeOperation = "destination-out";
  out.drawImage(small.canvas, 0, 0, OUT_SIZE, OUT_SIZE);
  out.globalCompositeOperation = "source-over";
  out.drawImage(small.canvas, 0, 0, OUT_SIZE, OUT_SIZE);
  const half = surface(OUT_SIZE / 2);
  if (!half) return { image: out.canvas, half: out.canvas, mask };
  half.imageSmoothingQuality = "high";
  half.drawImage(out.canvas, 0, 0, OUT_SIZE / 2, OUT_SIZE / 2);
  return { image: out.canvas, half: half.canvas, mask };
}

/** Grey, lighter, more contrast, 40% violet tint; decorative specks off the floor removed. In place. */
function brighten(d: Uint8ClampedArray, mask: FloorMask) {
  const n = mask.size;
  const { floor } = mask;
  const tint = [1, 3, 5].map((i) => parseInt(CANVAS_COLORS.surface4.slice(i, i + 2), 16));
  for (let i = 0; i < n * n; i++) {
    const o = i * 4;
    if (d[o + 3] === 0) continue;
    // One pixel past the floor stays: it holds the smooth edge.
    if (!floor[i] && !floor[i - 1] && !floor[i + 1] && !floor[i - n] && !floor[i + n]) {
      d[o + 3] = 0;
      continue;
    }
    const grey = 0.2126 * d[o] + 0.7152 * d[o + 1] + 0.0722 * d[o + 2];
    const lit = Math.min(255, Math.max(0, (Math.min(255, grey * 1.38) - 127.5) * 1.15 + 127.5));
    d[o] = lit * 0.6 + tint[0] * 0.4;
    d[o + 1] = lit * 0.6 + tint[1] * 0.4;
    d[o + 2] = lit * 0.6 + tint[2] * 0.4;
  }
}
