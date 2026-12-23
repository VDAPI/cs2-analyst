/**
 * Where a map's floor is, read from the radar image's transparency, and the
 * view cone cut by walls and smokes. Pure (typed arrays in, points out), so
 * `scripts/test-scene.ts` runs it without a browser.
 *
 * It knows neither crates nor heights: the radar has one flat outline.
 */

export interface FloorMask {
  /** Pixels per side. */
  size: number;
  /** 1 = floor. */
  floor: Uint8Array;
  /** Floor plus thin lines painted on it (bombsite frames), which don't block sight. */
  sight: Uint8Array;
}

/** Floor specks smaller than this are a decorative pattern of the radar file. */
const MIN_ISLAND_PX = 200;
/** Holes at least this big are walls whatever their shape. */
const MAX_LINE_PX = 600;
/** A wall this thin is a door frame or a drawn line: sight passes. */
const WALL_GAP_PX = 4;
/** Someone on a ledge can stand a few pixels off the outline. */
const OFF_FLOOR_PX = 10;

/** Calls `each` with every 4-connected group of pixels holding `value`. A million pixels, so no callbacks inside. */
function regions(map: Uint8Array, value: 0 | 1, n: number, each: (pixels: Int32Array) => void) {
  const total = n * n;
  const seen = new Uint8Array(total);
  const queue = new Int32Array(total);
  for (let start = 0; start < total; start++) {
    if (seen[start] || map[start] !== value) continue;
    let tail = 0;
    queue[tail++] = start;
    seen[start] = 1;
    for (let head = 0; head < tail; head++) {
      const i = queue[head];
      const x = i % n;
      if (x > 0 && !seen[i - 1] && map[i - 1] === value) seen[(queue[tail++] = i - 1)] = 1;
      if (x < n - 1 && !seen[i + 1] && map[i + 1] === value) seen[(queue[tail++] = i + 1)] = 1;
      if (i >= n && !seen[i - n] && map[i - n] === value) seen[(queue[tail++] = i - n)] = 1;
      if (i < total - n && !seen[i + n] && map[i + n] === value) seen[(queue[tail++] = i + n)] = 1;
    }
    each(queue.subarray(0, tail));
  }
}

/** `rgba`: the radar drawn at `size`×`size`. */
export function buildFloorMask(rgba: Uint8ClampedArray, size: number): FloorMask {
  const n = size;
  const floor = new Uint8Array(n * n);
  for (let i = 0; i < n * n; i++) floor[i] = rgba[i * 4 + 3] > 128 ? 1 : 0;
  regions(floor, 1, n, (px) => {
    if (px.length < MIN_ISLAND_PX) for (const i of px) floor[i] = 0;
  });

  const sight = floor.slice();
  // The middle of a 5×5 hole = something thicker than a painted line.
  const thick = (i: number) => {
    const x = i % n;
    const y = (i / n) | 0;
    if (x < 2 || y < 2 || x > n - 3 || y > n - 3) return true;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (floor[i + dy * n + dx]) return false;
    return true;
  };
  regions(floor, 0, n, (px) => {
    if (px.length >= MAX_LINE_PX || px.some(thick)) return;
    for (const i of px) sight[i] = 1;
  });
  return { size, floor, sight };
}

export interface ConeSmoke {
  x: number;
  y: number;
  r: number;
}

/** CS2's horizontal field of view on a 16:9 screen (fov 90 on 4:3) is ~106°. */
export const VIEW_HALF_ANGLE = (53 * Math.PI) / 180;
const RAYS = 200;

/**
 * Outline of what a player at (`x`, `y`) looking along `angle` (radians,
 * y down) can see, as x, y pairs in mask pixels: each ray stops at the first
 * wall or smoke. Null when they stand in a smoke. `mask` null = open ground.
 */
export function castCone(
  mask: FloorMask | null,
  x: number,
  y: number,
  angle: number,
  length: number,
  smokes: ConeSmoke[]
): Float32Array | null {
  if (smokes.some((s) => Math.hypot(s.x - x, s.y - y) <= s.r)) return null;
  const out = new Float32Array((RAYS + 1) * 2);
  for (let i = 0; i <= RAYS; i++) {
    const b = angle - VIEW_HALF_ANGLE + (2 * VIEW_HALF_ANGLE * i) / RAYS;
    const dx = Math.cos(b);
    const dy = Math.sin(b);
    let end = length;
    for (const s of smokes) {
      const along = (s.x - x) * dx + (s.y - y) * dy;
      const off2 = (s.x - x) ** 2 + (s.y - y) ** 2 - along * along;
      if (along > 0 && off2 < s.r * s.r) end = Math.min(end, along - Math.sqrt(s.r * s.r - off2));
    }
    const reach = mask ? rayLength(mask, x, y, dx, dy, end) : end;
    out[i * 2] = x + dx * reach;
    out[i * 2 + 1] = y + dy * reach;
  }
  return out;
}

function rayLength(mask: FloorMask, x: number, y: number, dx: number, dy: number, end: number): number {
  const { size, sight } = mask;
  let last = 0;
  let gap = 0;
  let onFloor = false;
  for (let s = 0; s < end; s++) {
    const px = Math.floor(x + dx * s);
    const py = Math.floor(y + dy * s);
    if (px < 0 || py < 0 || px >= size || py >= size) break;
    if (sight[py * size + px]) {
      last = s;
      gap = 0;
      onFloor = true;
    } else if (++gap > (onFloor ? WALL_GAP_PX : OFF_FLOOR_PX)) break;
  }
  return last;
}
