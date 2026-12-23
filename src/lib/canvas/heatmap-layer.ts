/**
 * Density of kills or deaths ("Punkty" on /heatmaps). One event adds a bell of
 * height 1, so a pixel's value reads as "events at one spot" and the legend can
 * carry real numbers. The scale follows the sample: its top is the busiest spot
 * on the map, never under MIN_TOP, so two kills don't look like a lot. One hue
 * from faint to bright: density is not good or bad, so no red and no green.
 */

/** Cells per side; the picture is blurry anyway, and it is scaled up smoothly. */
const GRID = 256;
/** Bell width (standard deviation) in grid cells. */
const SIGMA = 3.2;
const REACH = Math.ceil(SIGMA * 3);
/** The top of the scale is at least this many events. */
const MIN_TOP = 4;

/** t, red, green, blue, alpha: `--accent` up to `--text-primary`. */
const STOPS = [
  [0, 155, 107, 255, 0],
  [0.12, 155, 107, 255, 0.3],
  [0.5, 176, 140, 255, 0.72],
  [1, 243, 240, 255, 0.95],
] as const;

export const HEATMAP_LEGEND_GRADIENT = `linear-gradient(to right, ${STOPS.slice(1)
  .map(([t, r, g, b, a]) => `rgba(${r},${g},${b},${a}) ${Math.round(t * 100)}%`)
  .join(", ")})`;

export interface Density {
  values: Float32Array;
  /** Events at one spot at the bright end of the scale. */
  top: number;
}

/** Bells summed over the map; points in canvas pixels of a `size` × `size` canvas. Pure. */
export function density(points: ReadonlyArray<{ x: number; y: number }>, size: number): Density {
  const values = new Float32Array(GRID * GRID);
  let peak = 0;
  for (const p of points) {
    // Centred on a cell, so n events at one spot peak at exactly n.
    const cx = Math.floor((p.x / size) * GRID) + 0.5;
    const cy = Math.floor((p.y / size) * GRID) + 0.5;
    for (let y = Math.max(0, Math.floor(cy - REACH)); y <= Math.min(GRID - 1, Math.ceil(cy + REACH)); y++)
      for (let x = Math.max(0, Math.floor(cx - REACH)); x <= Math.min(GRID - 1, Math.ceil(cx + REACH)); x++) {
        const v = (values[y * GRID + x] += Math.exp(-((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2) / (2 * SIGMA * SIGMA)));
        if (v > peak) peak = v;
      }
  }
  return { values, top: Math.max(MIN_TOP, Math.round(peak)) };
}

function colour(t: number): [number, number, number, number] {
  const i = Math.max(1, STOPS.findIndex((s) => t <= s[0]));
  const [from, to] = [STOPS[i - 1], STOPS[i]];
  const f = (t - from[0]) / (to[0] - from[0]);
  const mix = (k: 1 | 2 | 3 | 4) => from[k] + (to[k] - from[k]) * f;
  return [mix(1), mix(2), mix(3), mix(4) * 255];
}

/** Paints a density over the whole canvas. */
export function drawHeatmapLayer(ctx: CanvasRenderingContext2D, { values, top }: Density) {
  const off = document.createElement("canvas");
  off.width = off.height = GRID;
  const g = off.getContext("2d");
  if (!g) return;
  const image = g.createImageData(GRID, GRID);
  for (let i = 0; i < values.length; i++) if (values[i] > 0.02) image.data.set(colour(Math.min(1, values[i] / top)), i * 4);
  g.putImageData(image, 0, 0);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(off, 0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.restore();
}
