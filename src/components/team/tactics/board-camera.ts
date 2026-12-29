/** Which part of the map the tactic stage shows. Pure, covered by scripts/team-tests/tactics.ts. */
import { actionPoints } from "@/lib/canvas/board-draw";
import type { RadarConfig } from "@/lib/canvas/radar";
import type { BoardSide, BoardStep, XY } from "@/lib/team/board";
import { thrownIn } from "@/lib/team/board-time";

const FULL = { x: 0, y: 0, w: 1024, h: 1024 };
const MARGIN = 0.02;

/** A close-up shows at least this share of the radar, so the viewer still knows where on the map it is. */
const CLOSE_UP_SPAN = 0.42;
/** Room around the marks for tokens and names, px: a phone has little to give. */
const padOf = (w: number, h: number) => Math.min(90, Math.max(40, Math.min(w, h) * 0.12));

/** Top of the stage a close-up leaves to its button and the clock, px. */
const TOP_STRIP = 44;

export interface View {
  zoom: number;
  cx: number;
  cy: number;
}
export const WHOLE: View = { zoom: 1, cx: 0.5, cy: 0.5 };

/** Whole when closer would hardly help. */
const LEAST_ZOOM = 1.2;
/** Everyone of ours is in the picture as long as it can still be this close; then only those who do something. */
const WITH_ALL_ZOOM = 1.4;

/** Where the step happens, as large as it fits; the whole map when nothing happens. */
export function closeUp(steps: BoardStep[], at: number, ours: BoardSide | null, fit: number, w: number, h: number): View {
  const items = steps[at]?.items ?? [];
  // What is left of an earlier step's smokes is not worth stepping back for.
  if (!items.some((i) => i.kind !== "player" && (i.kind !== "util" || thrownIn(steps, at, i.id)))) return WHOLE;
  const action = actionPoints(steps, at);
  const all = [...action, ...items.flatMap((i): XY[] => (i.kind === "player" && (!ours || i.side === ours) ? [[i.x, i.y]] : []))];
  const pad = padOf(w, h);
  const around = (points: XY[]): View => {
    const [xs, ys] = [points.map((p) => p[0]), points.map((p) => p[1])];
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const room = [w - 2 * pad, h - TOP_STRIP - 2 * pad];
    const zoom = Math.min(room[0] / Math.max(x1 - x0, 1e-3), room[1] / Math.max(y1 - y0, 1e-3), Math.min(w, h) / CLOSE_UP_SPAN) / fit;
    return { zoom, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 - TOP_STRIP / 2 / (fit * zoom) };
  };
  const wide = around(all);
  const view = wide.zoom >= WITH_ALL_ZOOM ? wide : around(action);
  return view.zoom < LEAST_ZOOM ? WHOLE : view;
}

/** The camera on its way from one step's close-up to the next. */
export function between(a: View, b: View, t: number): View {
  const k = t * t * (3 - 2 * t);
  const mix = (from: number, to: number) => from + (to - from) * k;
  return { zoom: a.zoom * (b.zoom / a.zoom) ** k, cx: mix(a.cx, b.cx), cy: mix(a.cy, b.cy) };
}

const contentBox = (config: RadarConfig | null) => {
  const c = config?.content ?? FULL;
  return { x0: c.x / 1024 - MARGIN, y0: c.y / 1024 - MARGIN, x1: (c.x + c.w) / 1024 + MARGIN, y1: (c.y + c.h) / 1024 + MARGIN };
};

/** Side of the whole radar in pixels that makes the drawn map fit the box. */
export function fitSize(config: RadarConfig | null, w: number, h: number): number {
  const b = contentBox(config);
  return Math.min(w / (b.x1 - b.x0), h / (b.y1 - b.y0));
}

/** Size and corner of the radar in pixels for a view, kept so the drawn map fills the box (but for the strip on top of a close-up). */
export function placeMap(config: RadarConfig | null, fit: number, box: { w: number; h: number }, view: View) {
  const size = fit * view.zoom;
  const b = contentBox(config);
  const inside = (c: number, from: number, to: number, half: number) => (to - from <= 2 * half ? (from + to) / 2 : Math.min(to - half, Math.max(from + half, c)));
  const cx = inside(view.cx, b.x0, b.x1, box.w / 2 / size);
  const cy = inside(view.cy, b.y0 - (view.zoom > 1 ? TOP_STRIP / size : 0), b.y1, box.h / 2 / size);
  return { size, cx, cy, ox: box.w / 2 - cx * size, oy: box.h / 2 - cy * size };
}
