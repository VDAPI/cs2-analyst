"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MapViewport } from "./map-viewport";
import { useCanvasUiScale, useRadarImage } from "./use-canvas";
import { GRENADE_PATH } from "./utility-icons";
import { asRing, beamCurve, cameraOn, countOf, enterView, inView, layoutTargets, placeCaptions, shareNames, strongestBeams, WHOLE_MAP, type Camera, type TargetNode } from "./utility-layout";
import { listed, MIN_JUDGED, needsLeader, sourceBeams, wasteOf, type Circle, type UtilityEvent, type UtilityTarget } from "./utility-targets";
import { type ThrowVerdict } from "@/lib/analysis/utility-verdict";
import { CANVAS_COLORS, GRENADE_STYLE } from "@/lib/canvas/palette";
import { drawFloorLabel, drawRadarBackground, floorOf, makeWorldToCanvas, type RadarConfig, type WorldToCanvas } from "@/lib/canvas/radar";
import type { Point3 } from "@/lib/analysis/utility";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";

/** Drawn in 1024 units on a canvas twice as dense, so captions stay sharp on phones and when zoomed in. */
const SIZE = 1024;
const DENSITY = 2;
/** `useCanvasUiScale` is 1 on a 720 px wide map. */
const CSS_PX = SIZE / 720;
/** Below this width (CSS px) the map shows fewer, smaller markers. */
const NARROW_UI = 1.7;
/** `--text-disabled`, not in CANVAS_COLORS: empty grenades step back until they are the topic. */
const WASTED_QUIET = "#4A4560";

/** The whole-map button with its margin, CSS px. */
const BUTTON = { w: 190, h: 56 };
/** Sources of several parts with one name this close (CSS px) are one dot. */
const SAME_SOURCE = 14;

const isPicked = (x: UtilityTarget, selected: string | null) => selected != null && (x.key === selected || x.parent === selected);

const NO_FOCUS: readonly UtilityEvent[] = [];
const NO_AREA: readonly Point3[] = [];

const VERDICT_COLOR: Record<ThrowVerdict, string> = {
  worked: CANVAS_COLORS.good,
  wasted: CANVAS_COLORS.textTertiary,
  team: CANVAS_COLORS.mistake,
  none: GRENADE_STYLE.SMOKE.line,
};

interface Props {
  /** From `groupTargets`; a big one may come in parts (`splitTarget`). */
  targets: UtilityTarget[];
  mapName: string;
  mapConfig: RadarConfig | null;
  /** Counts and rings show what gave nothing instead of what worked. */
  waste?: boolean;
  /** Key of the picked target or of one part; the rest of the map steps back. */
  selected?: string | null;
  onSelect?: (key: string | null) => void;
  /** Grenades of the picked target to trace: their real path from hand to landing. */
  focus?: readonly UtilityEvent[];
  /** What the map opens on, enlarged when it lies close together; a button shows the whole map. Keep it steady while filters change. */
  area?: readonly Point3[];
  label: string;
  className?: string;
  /** Overlays that don't zoom (loading, empty). */
  children?: React.ReactNode;
}

/**
 * Where grenades land and what they gave: one ring per place, coloured by
 * verdict, with beams from where they were thrown. Takes ready data (one match
 * or many) and fetches nothing.
 */
export function UtilityTargetsMap({ targets, mapName, mapConfig, waste = false, selected = null, onSelect, focus = NO_FOCUS, area = NO_AREA, label, className, children }: Props) {
  const t = useT();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const radar = useRadarImage(mapConfig?.radarImage);
  const [zoom, setZoom] = useState(1);
  const [whole, setWhole] = useState(false);
  const lastZoom = useRef(1);
  // Zooming all the way out, by any control, ends on the whole map.
  const onZoom = useCallback((next: number) => {
    if (next === 1 && lastZoom.current > 1) setWhole(true);
    lastZoom.current = next;
    setZoom(next);
  }, []);
  const ui = useCanvasUiScale(canvasRef, zoom);
  const fontsReady = useFontsReady();
  const lower = t("calloutMap.lower");
  const base = useMemo(() => makeWorldToCanvas(mapConfig, SIZE), [mapConfig]);
  const close = useMemo(() => cameraOn(area.map((p) => base(p.x, p.y, p.z)), SIZE), [area, base]);
  const pickedOut = targets.some((x) => isPicked(x, selected) && !inView(through(close, base)(x.at.x, x.at.y, x.at.z), SIZE));
  // A target picked in the list is always on screen.
  const button = close !== WHOLE_MAP && !pickedOut;
  const camera = whole || pickedOut ? WHOLE_MAP : close;
  const project = useMemo(() => through(camera, base), [camera, base]);
  const px = ui * CSS_PX;
  const narrow = ui > NARROW_UI;
  const placed = useMemo(
    () => layoutTargets(targets, (p) => project(p.x, p.y, p.z), px, narrow, SIZE),
    [targets, project, px, narrow]
  );
  const nodes = useMemo(
    () => placed.filter((n) => !waste || wasteOf(n.target) > 0).map((n) => (isPicked(n.target, selected) ? asRing(n, px, narrow) : n)),
    [placed, waste, selected, px, narrow]
  );
  // The button moves to the other corner when a ring stands under it.
  const right = nodes.some((n) => n.big && n.x - n.r < BUTTON.w * px && n.y + n.r > SIZE - BUTTON.h * px);
  // Targets on the lower floor that the close view leaves out; their grenades are counted as in the rings.
  const below = useMemo(
    () => (camera === WHOLE_MAP ? [] : targets.filter((x) => (!waste || wasteOf(x) > 0) && floorOf(mapConfig, x.at.z) === "lower" && !inView(project(x.at.x, x.at.y, x.at.z), SIZE))),
    [camera, targets, waste, mapConfig, project]
  );
  const belowCount = below.reduce((n, x) => n + countOf(x, waste), 0);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    const k = camera.k * DENSITY;
    ctx.setTransform(camera.k, 0, 0, camera.k, -camera.x * k, -camera.y * k);
    drawRadarBackground(ctx, radar, mapName);
    drawFloorLabel(ctx, mapConfig, lower, ui / camera.k);
    ctx.setTransform(DENSITY, 0, 0, DENSITY, 0, 0);
    drawScene(ctx, { nodes, project, px, narrow, waste, button: button && (right ? "right" : "left"), chosen: nodes.filter((n) => isPicked(n.target, selected)), focus, fromLabel: (name) => t("grenadesView.from", { place: name }) });
  }, [nodes, project, camera, px, ui, narrow, waste, button, right, selected, focus, radar, mapName, mapConfig, lower, fontsReady, t]);

  const onTap = (p: { x: number; y: number }) => {
    const x = p.x / DENSITY;
    const y = p.y / DENSITY;
    // A finger needs 44 px, whatever the marker's size.
    const reach = 22 * px;
    let best: TargetNode | null = null;
    let bestGap = Infinity;
    for (const n of nodes) {
      const d = Math.hypot(n.x - x, n.y - y);
      if (d > Math.max(n.r, reach) || d - n.r >= bestGap) continue;
      best = n;
      bestGap = d - n.r;
    }
    onSelect?.(best && best.target.key !== selected ? best.target.key : null);
  };

  return (
    <MapViewport canvasRef={canvasRef} size={SIZE * DENSITY} onZoomChange={onZoom} onTap={onSelect ? onTap : undefined} label={label} className={className}>
      {button && (
        <button
          type="button"
          onClick={() => setWhole(!whole)}
          className={cn("absolute bottom-2 flex h-9 items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--glass-bg)] px-3 text-[13px] font-semibold text-[var(--text-secondary)] backdrop-blur-md hover:text-[var(--text-primary)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11", right ? "right-2" : "left-2")}
        >
          {t(whole ? "grenadesView.closeUp" : "grenadesView.wholeMap")}
          {below.length > 0 && (
            <span className="text-[var(--text-primary)]">
              ▼ {lower} {belowCount > 0 && <span className="font-mono tabular-nums">{belowCount}</span>}
            </span>
          )}
        </button>
      )}
      {children}
    </MapViewport>
  );
}

/** World → canvas as seen by the camera. */
function through(camera: Camera, base: WorldToCanvas): WorldToCanvas {
  return (x, y, z) => {
    const p = base(x, y, z);
    return { x: (p.x - camera.x) * camera.k, y: (p.y - camera.y) * camera.k };
  };
}

/** Canvas text drawn before the web font has loaded would keep the fallback font. */
function useFontsReady(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    void document.fonts.ready.then(() => live && setReady(true));
    return () => {
      live = false;
    };
  }, []);
  return ready;
}

const smokesIn = (target: UtilityTarget) => target.events.filter((e) => e.type === "SMOKE").length;

type FontFamily = "display" | "mono";
/** The one place that names the map's fonts. */
const fontFamily = (family: FontFamily) => (family === "display" ? '"Chakra Petch", sans-serif' : '"Geist Mono", monospace');
const font = (weight: number, px: number, family: FontFamily) => `${weight} ${px}px ${fontFamily(family)}`;

interface Scene {
  nodes: TargetNode[];
  project: WorldToCanvas;
  /** One CSS pixel. */
  px: number;
  narrow: boolean;
  waste: boolean;
  /** The bottom corner the whole-map button stands in. */
  button: "left" | "right" | false;
  /** The picked target, all its parts or one of them; empty = nothing picked. */
  chosen: TargetNode[];
  focus: readonly UtilityEvent[];
  fromLabel: (place: string) => string;
}

function drawScene(ctx: CanvasRenderingContext2D, { nodes, project, px, narrow, waste, button, chosen, focus, fromLabel }: Scene) {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const any = chosen.length > 0;
  if (any) {
    ctx.fillStyle = "rgba(8, 7, 13, 0.5)";
    ctx.fillRect(0, 0, SIZE, SIZE);
  }

  // The buttons in the corners cover whatever is under them.
  const boxes: Array<[number, number, number, number]> = [[SIZE - 52 * px, 0, SIZE, 100 * px]];
  if (button) boxes.push([button === "left" ? 0 : SIZE - BUTTON.w * px, SIZE - BUTTON.h * px, button === "left" ? BUTTON.w * px : SIZE, SIZE]);

  // Beams first, so every ring and caption stays on top of them.
  const traced = any && focus.length > 0;
  const shown = (n: TargetNode) => ({ n, events: listed(n.target.events, waste) });
  const beams = any
    ? traced
      ? sourceBeams(focus).map((beam) => ({ n: chosen[0], beam }))
      : chosen.flatMap((n) => sourceBeams(shown(n).events).map((beam) => ({ n, beam })))
    : strongestBeams(nodes.filter((n) => n.big).map(shown)).map(({ to, beam }) => ({ n: to.n, beam }));
  const sources: Array<Circle & { name: string | null; seen: boolean }> = [];
  for (const { n, beam } of beams) {
    const from = project(beam.at.x, beam.at.y, beam.at.z);
    if (Math.hypot(n.x - from.x, n.y - from.y) < n.r + 8 * px) continue;
    // The traced grenades draw their own exact lines.
    if (!traced) drawBeam(ctx, from, n, (1.2 + Math.min(beam.count, 8) * 0.9) * px * (narrow ? 0.8 : 1), any);
    if (any && !sources.some((s) => s.name === beam.name && Math.hypot(s.x - from.x, s.y - from.y) < SAME_SOURCE * px)) {
      const seen = inView(from, SIZE);
      sources.push({ ...(seen ? from : enterView(from, n, boxes, SIZE)), r: 3.5 * px, name: beam.name, seen });
    }
  }
  for (const s of sources) if (s.seen) dot(ctx, s.x, s.y, s.r, CANVAS_COLORS.accent);

  const landings = focus.map((e): Circle => ({ ...project(e.land.x, e.land.y, e.land.z), r: 10 * px }));
  ctx.font = font(600, (narrow ? 12 : 13.5) * px, "display");
  const h = 17 * px;
  // A spot under a picked ring of the same name shows no dot: nothing to name.
  const visible = sources.filter((s) => !chosen.some((n) => n.name === s.name && Math.hypot(n.x - s.x, n.y - s.y) < n.r));
  const label = (own: Circle, text: string | null, must: boolean, twins: Circle[] = []) => (text ? [{ own, twins, text, must, w: ctx.measureText(text).width + 8 * px }] : []);
  const labels = any
    ? [...label(chosen[0], chosen[0].target.name, true), ...shareNames(visible, px).flatMap((s) => label(s.own, fromLabel(s.names.join(", ")), true, s.twins))]
    : nodes.flatMap((n) => (n.big ? label(n, n.target.name, n.target.judged >= MIN_JUDGED) : []));
  // Captions of a picked target may cover the rings that stepped back.
  const obstacles = any ? { circles: [...chosen, ...sources, ...landings], boxes } : { circles: nodes.filter((n) => n.big), dots: nodes.filter((n) => !n.big), boxes };
  const captions = placeCaptions(labels, obstacles, h, px, SIZE);

  // Thin lines under the rings, to the true spot of a ring pushed aside.
  ctx.strokeStyle = CANVAS_COLORS.textTertiary;
  ctx.lineWidth = 1 * px;
  for (const n of nodes) {
    if (!n.big || !needsLeader(n) || (any && !chosen.includes(n))) continue;
    line(ctx, n, n.home);
    dot(ctx, n.home.x, n.home.y, 2.5 * px, CANVAS_COLORS.textSecondary);
  }

  for (const { from, to } of captions.flatMap((c) => c?.lines ?? [])) line(ctx, from, to);

  for (const n of nodes) {
    // Traced grenades land on the picked ring: it steps back for them.
    ctx.globalAlpha = any && (!chosen.includes(n) || traced) ? 0.4 : 1;
    if (n.big) drawRing(ctx, n, px, waste, chosen.includes(n), narrow);
    else dot(ctx, n.x, n.y, n.r, CANVAS_COLORS.deathGray);
  }
  ctx.globalAlpha = 1;
  if (any) drawThrows(ctx, focus, landings, project, px);

  ctx.font = font(600, (narrow ? 12 : 13.5) * px, "display");
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  captions.forEach((caption, i) => {
    if (!caption) return;
    const [x0, y0, x1, y1] = caption.box;
    ctx.fillStyle = "rgba(8, 7, 13, 0.78)";
    ctx.beginPath();
    ctx.roundRect(x0, y0, x1 - x0, h, 4 * px);
    ctx.fill();
    ctx.fillStyle = any ? CANVAS_COLORS.textPrimary : CANVAS_COLORS.textSecondary;
    ctx.fillText(labels[i].text, x0 + 4 * px, (y0 + y1) / 2 + 0.5 * px);
  });
}

function line(ctx: CanvasRenderingContext2D, from: { x: number; y: number }, to: { x: number; y: number }) {
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(to.x, to.y);
  ctx.stroke();
}

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

/** A bent wedge, thin at the hand and wide at the landing: the direction needs no arrow. */
function drawBeam(ctx: CanvasRenderingContext2D, from: { x: number; y: number }, to: Circle, w: number, strong: boolean) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  const { bend: { x: cx, y: cy }, end: { x: ex, y: ey } } = beamCurve(from, to);
  const nx = -dy / len;
  const ny = dx / len;
  const paint = ctx.createLinearGradient(from.x, from.y, ex, ey);
  const [a, b] = strong ? [0.4, 0.95] : [0.06, 0.45];
  paint.addColorStop(0, `rgba(155, 107, 255, ${a})`);
  paint.addColorStop(1, `rgba(155, 107, 255, ${b})`);
  ctx.fillStyle = paint;
  ctx.beginPath();
  ctx.moveTo(from.x - nx, from.y - ny);
  ctx.quadraticCurveTo(cx - nx * w * 0.6, cy - ny * w * 0.6, ex - nx * w, ey - ny * w);
  ctx.lineTo(ex + nx * w, ey + ny * w);
  ctx.quadraticCurveTo(cx + nx * w * 0.6, cy + ny * w * 0.6, from.x + nx, from.y + ny);
  ctx.fill();
}

function drawRing(ctx: CanvasRenderingContext2D, n: TargetNode, px: number, waste: boolean, chosen: boolean, narrow: boolean) {
  const { target } = n;
  const count = countOf(target, waste);
  dot(ctx, n.x, n.y, n.r, "rgba(8, 7, 13, 0.92)");
  if (target.judged >= MIN_JUDGED) {
    const w = (narrow ? 3.5 : 5) * px;
    const good: [number, string] = [target.worked, waste ? CANVAS_COLORS.surface2 : CANVAS_COLORS.good];
    const empty: Array<[number, string]> = [
      [target.wasted, waste ? CANVAS_COLORS.textTertiary : WASTED_QUIET],
      [target.team, CANVAS_COLORS.mistake],
    ];
    // What is counted starts at the top, as in the bars of the list.
    const parts = waste ? [...empty, good] : [good, ...empty];
    let a = -Math.PI / 2;
    ctx.lineCap = "butt";
    for (const [count, color] of parts) {
      if (count === 0) continue;
      const to = a + (count / target.judged) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(n.x, n.y, n.r - w / 2, a, to);
      ctx.lineWidth = w;
      ctx.strokeStyle = color;
      ctx.stroke();
      a = to;
    }
    ctx.lineCap = "round";
  } else {
    ctx.beginPath();
    ctx.arc(n.x, n.y, n.r - 0.75 * px, 0, Math.PI * 2);
    ctx.lineWidth = 1.5 * px;
    ctx.strokeStyle = CANVAS_COLORS.deathGray;
    ctx.stroke();
  }
  if (chosen) {
    ctx.beginPath();
    ctx.arc(n.x, n.y, n.r + 2.5 * px, 0, Math.PI * 2);
    ctx.lineWidth = 2 * px;
    ctx.strokeStyle = CANVAS_COLORS.textPrimary;
    ctx.stroke();
  }
  if (count === 0) return drawIcon(ctx, smokesIn(target) > 0 ? "SMOKE" : target.events[0].type, n.x, n.y, 13 * px, GRENADE_STYLE.SMOKE.line, true);
  ctx.fillStyle = CANVAS_COLORS.textPrimary;
  ctx.font = font(600, (narrow || target.judged < MIN_JUDGED ? 12 : 15) * px, "mono");
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(count), n.x, n.y + 0.5 * px);
}

const paths = new Map<string, Path2D>();

function drawIcon(ctx: CanvasRenderingContext2D, type: keyof typeof GRENADE_PATH, x: number, y: number, size: number, color: string, outline = false) {
  let path = paths.get(type);
  if (!path) paths.set(type, (path = new Path2D(GRENADE_PATH[type])));
  ctx.save();
  ctx.translate(x - size / 2, y - size / 2);
  ctx.scale(size / 24, size / 24);
  if (outline) {
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = color;
    ctx.stroke(path);
  } else {
    ctx.fillStyle = color;
    ctx.fill(path, "evenodd");
  }
  ctx.restore();
}

/** Single grenades: from the hand to where each went off, in the colour of what it gave. */
function drawThrows(ctx: CanvasRenderingContext2D, events: readonly UtilityEvent[], landings: Circle[], project: WorldToCanvas, px: number) {
  ctx.lineWidth = 1.5 * px;
  ctx.strokeStyle = CANVAS_COLORS.textPrimary;
  ctx.setLineDash([6 * px, 5 * px]);
  events.forEach((e, i) => {
    if (!e.from) return;
    const from = project(e.from.x, e.from.y, e.from.z);
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(landings[i].x, landings[i].y);
    ctx.stroke();
    dot(ctx, from.x, from.y, 4 * px, CANVAS_COLORS.textPrimary);
  });
  ctx.setLineDash([]);
  ctx.lineWidth = 2 * px;
  events.forEach((e, i) => {
    const { x, y, r } = landings[i];
    const color = VERDICT_COLOR[e.verdict];
    dot(ctx, x, y, r, CANVAS_COLORS.canvas);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.strokeStyle = color;
    ctx.stroke();
    drawIcon(ctx, e.type, x, y, 12 * px, color, e.verdict === "none");
  });
}
