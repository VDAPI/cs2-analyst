/**
 * The stage's camera: a view (centre and zoom, in stage units) on a canvas of
 * any shape. Zoom 1 = the map's drawing (`content`, the radar without its
 * empty margins) fits with a small margin. Pure.
 */
import { STAGE_SIZE } from "@/lib/canvas/scene";
import type { StageView } from "./stage-context";

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** CSS pixels. */
export interface Size {
  w: number;
  h: number;
}
/** screen = stage * scale + (tx, ty), in CSS pixels. */
export interface Camera {
  scale: number;
  tx: number;
  ty: number;
}

export const MAX_ZOOM = 6;
export const FULL_MAP: Box = { x: 0, y: 0, w: STAGE_SIZE, h: STAGE_SIZE };
/** Free space around the whole map, CSS pixels: less on a phone, where the map needs the width. */
export const MAP_MARGIN = { wide: 14, phone: 8 };
const marginOf = (size: Size) => (size.w < 560 ? MAP_MARGIN.phone : MAP_MARGIN.wide);

const scaleOf = (zoom: number, size: Size, content: Box) =>
  zoom * Math.max(0.01, Math.min((size.w - 2 * marginOf(size)) / content.w, (size.h - 2 * marginOf(size)) / content.h));

export const wholeMap = (content: Box): StageView => ({ cx: content.x + content.w / 2, cy: content.y + content.h / 2, zoom: 1 });

export function cameraOf(view: StageView, size: Size, content: Box): Camera {
  const scale = scaleOf(view.zoom, size, content);
  return { scale, tx: size.w / 2 - view.cx * scale, ty: size.h / 2 - view.cy * scale };
}

/** Keeps the map on screen: centred along a side it fits in, else never pulled past its edge. */
export function clampView(view: StageView, size: Size, content: Box): StageView {
  const zoom = Math.min(MAX_ZOOM, Math.max(1, view.zoom));
  const scale = scaleOf(zoom, size, content);
  const axis = (c: number, from: number, length: number, visible: number) => {
    const lo = from + (visible / 2 - marginOf(size)) / scale;
    const hi = from + length - (visible / 2 - marginOf(size)) / scale;
    return lo > hi ? from + length / 2 : Math.min(hi, Math.max(lo, c));
  };
  return { cx: axis(view.cx, content.x, content.w, size.w), cy: axis(view.cy, content.y, content.h, size.h), zoom };
}

/** Zoom by `factor` with the screen point (px, py) staying put. */
export function zoomAt(view: StageView, size: Size, content: Box, factor: number, px: number, py: number): StageView {
  const cam = cameraOf(view, size, content);
  const zoom = Math.min(MAX_ZOOM, Math.max(1, view.zoom * factor));
  const scale = scaleOf(zoom, size, content);
  const x = (px - cam.tx) / cam.scale;
  const y = (py - cam.ty) / cam.scale;
  return clampView({ cx: x + (size.w / 2 - px) / scale, cy: y + (size.h / 2 - py) / scale, zoom }, size, content);
}

/** Drag by (dx, dy) CSS pixels. */
export function panBy(view: StageView, size: Size, content: Box, dx: number, dy: number): StageView {
  const { scale } = cameraOf(view, size, content);
  return clampView({ ...view, cx: view.cx - dx / scale, cy: view.cy - dy / scale }, size, content);
}

/** The part of the radar image that isn't transparent, in stage units. */
export function contentBounds(radar: HTMLImageElement): Box {
  const n = 128;
  const probe = document.createElement("canvas");
  probe.width = probe.height = n;
  const g = probe.getContext("2d", { willReadFrequently: true });
  if (!g) return FULL_MAP;
  g.drawImage(radar, 0, 0, n, n);
  const { data } = g.getImageData(0, 0, n, n);
  let x0 = n;
  let y0 = n;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (data[(y * n + x) * 4 + 3] < 24) continue;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  }
  if (x1 < 0) return FULL_MAP;
  const k = STAGE_SIZE / n;
  return { x: x0 * k, y: y0 * k, w: (x1 - x0 + 1) * k, h: (y1 - y0 + 1) * k };
}
