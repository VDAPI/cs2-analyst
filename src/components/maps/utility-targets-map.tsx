"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { MapViewport } from "./map-viewport";
import { useCanvasUiScale, useRadarImage } from "./use-canvas";
import { GRENADE_PATH } from "./utility-icons";
import {
  MIN_JUDGED,
  placeCaption,
  sourceBeams,
  spreadCircles,
  wasteOf,
  type Circle,
  type UtilityEvent,
  type UtilityTarget,
} from "./utility-targets";
import { CANVAS_COLORS, GRENADE_STYLE } from "@/lib/canvas/palette";
import { drawFloorLabel, drawRadarBackground, makeWorldToCanvas, type RadarConfig, type WorldToCanvas } from "@/lib/canvas/radar";
import type { ThrowVerdict } from "@/lib/analysis/utility-verdict";
import { useT } from "@/lib/i18n/client";

/** Drawn in 1024 units on a canvas twice as dense, so captions stay sharp on phones and when zoomed in. */
const SIZE = 1024;
const DENSITY = 2;
/** `useCanvasUiScale` is 1 on a 720 px wide map. */
const CSS_PX = SIZE / 720;
/** Below this width (CSS px) the map shows fewer, smaller markers. */
const NARROW_UI = 1.7;
/** Grenades from one place that earn a beam before the target is picked. */
const BEAM_MIN = 3;

/** `--text-disabled`, not in CANVAS_COLORS: empty grenades step back until they are the topic. */
const WASTED_QUIET = "#4A4560";

const NO_FOCUS: readonly UtilityEvent[] = [];

const VERDICT_COLOR: Record<ThrowVerdict, string> = {
  worked: CANVAS_COLORS.good,
  wasted: CANVAS_COLORS.textTertiary,
  team: CANVAS_COLORS.mistake,
  none: GRENADE_STYLE.SMOKE.line,
};

interface Props {
  /** From `groupTargets`, in the order they matter: the first ones get captions. */
  targets: UtilityTarget[];
  mapName: string;
  mapConfig: RadarConfig | null;
  /** Counts and rings show what gave nothing instead of what worked. */
  waste?: boolean;
  /** Key of the picked target; the rest of the map steps back. */
  selected?: string | null;
  onSelect?: (key: string | null) => void;
  /** Grenades of the picked target to trace: their real path from hand to landing. */
  focus?: readonly UtilityEvent[];
  label: string;
  className?: string;
  /** Overlays that don't zoom (loading, empty). */
  children?: React.ReactNode;
}

interface Node extends Circle {
  target: UtilityTarget;
  /** Number in the middle; 0 = nothing rated here (mostly smokes). */
  count: number;
  big: boolean;
}

/**
 * Where grenades land and what they gave: one ring per place, coloured by
 * verdict, with beams from where they were thrown. Takes ready data (one match
 * or many) and fetches nothing.
 */
export function UtilityTargetsMap({ targets, mapName, mapConfig, waste = false, selected = null, onSelect, focus, label, className, children }: Props) {
  const t = useT();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const radar = useRadarImage(mapConfig?.radarImage);
  const [zoom, setZoom] = useState(1);
  const ui = useCanvasUiScale(canvasRef, zoom);
  const fontsReady = useFontsReady();
  const lower = t("calloutMap.lower");
  const project = useMemo(() => makeWorldToCanvas(mapConfig, SIZE), [mapConfig]);
  const nodes = useMemo(() => layout(targets, project, ui, waste, selected), [targets, project, ui, waste, selected]);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    drawRadarBackground(ctx, radar, mapName);
    drawFloorLabel(ctx, mapConfig, lower, ui);
    ctx.setTransform(DENSITY, 0, 0, DENSITY, 0, 0);
    drawScene(ctx, nodes, project, ui * CSS_PX, waste, selected, focus ?? NO_FOCUS, (name) => t("grenadesView.from", { place: name }));
  }, [nodes, project, ui, waste, selected, focus, radar, mapName, mapConfig, lower, fontsReady, t]);

  const onTap = (p: { x: number; y: number }) => {
    const x = p.x / DENSITY;
    const y = p.y / DENSITY;
    // A finger needs 44 px, whatever the marker's size.
    const reach = 22 * ui * CSS_PX;
    let best: Node | null = null;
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
    <MapViewport canvasRef={canvasRef} size={SIZE * DENSITY} onZoomChange={setZoom} onTap={onSelect ? onTap : undefined} label={label} className={className}>
      {children}
    </MapViewport>
  );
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

function layout(targets: UtilityTarget[], project: WorldToCanvas, ui: number, waste: boolean, selected: string | null): Node[] {
  const px = ui * CSS_PX;
  const narrow = ui > NARROW_UI;
  const max = narrow ? 8 : 12;
  const counted = targets
    .map((target) => ({ target, count: waste ? wasteOf(target) : target.judged }))
    .filter(({ target, count }) => (waste ? count > 0 : target.events.length > 0));
  const nodes = counted.map(({ target, count }, i): Node => {
    const big = i < max || target.key === selected;
    const p = project(target.at.x, target.at.y, target.at.z);
    const css = !big ? 4 : target.judged < MIN_JUDGED ? (narrow ? 10 : 12) : narrow ? 11 + Math.sqrt(target.judged) * 1.2 : 12 + Math.sqrt(target.judged) * 2.6;
    return { x: p.x, y: p.y, r: css * px, target, count, big };
  });
  const big = spreadCircles(nodes.filter((n) => n.big), 4 * px, SIZE);
  // A small dot under a ring would only be a smudge: the list still has it.
  const small = nodes.filter((n) => !n.big && big.every((b) => Math.hypot(b.x - n.x, b.y - n.y) > b.r + n.r));
  return [...big, ...small];
}

const smokesIn = (target: UtilityTarget) => target.events.filter((e) => e.type === "SMOKE").length;

const font = (weight: number, px: number, family: "display" | "mono") =>
  `${weight} ${px}px ${family === "display" ? '"Chakra Petch", sans-serif' : '"Geist Mono", monospace'}`;

function drawScene(
  ctx: CanvasRenderingContext2D,
  nodes: Node[],
  project: WorldToCanvas,
  px: number,
  waste: boolean,
  selectedKey: string | null,
  focus: readonly UtilityEvent[],
  fromLabel: (place: string) => string
) {
  const chosen = nodes.find((n) => n.target.key === selectedKey) ?? null;
  const narrow = px / CSS_PX > NARROW_UI;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (chosen) {
    ctx.fillStyle = "rgba(8, 7, 13, 0.5)";
    ctx.fillRect(0, 0, SIZE, SIZE);
  }
  const shown = (t: UtilityTarget) => (waste ? t.events.filter((e) => e.verdict === "wasted" || e.verdict === "team") : t.events);

  // Beams first, so every ring and caption stays on top of them.
  const sources: Array<Circle & { name: string | null }> = [];
  for (const n of nodes) {
    if (!n.big || (chosen && n !== chosen)) continue;
    const traced = n === chosen && focus.length > 0;
    for (const s of sourceBeams(traced ? focus : shown(n.target))) {
      if (n !== chosen && s.count < BEAM_MIN) continue;
      const from = project(s.at.x, s.at.y, s.at.z);
      if (Math.hypot(n.x - from.x, n.y - from.y) < n.r + 8 * px) continue;
      // The traced grenades draw their own exact lines.
      if (!traced) drawBeam(ctx, from, n, (1.2 + Math.min(s.count, 8) * 0.9) * px * (narrow ? 0.8 : 1), n === chosen);
      if (n === chosen) sources.push({ ...from, r: 3.5 * px, name: s.name });
    }
  }
  for (const s of sources) dot(ctx, s.x, s.y, s.r, CANVAS_COLORS.accent);

  const landings = focus.map((e): Circle => ({ ...project(e.land.x, e.land.y, e.land.z), r: 10 * px }));
  const taken: Array<[number, number, number, number]> = [
    // Captions of a picked target may cover the rings that stepped back.
    ...(chosen ? [chosen, ...sources, ...landings] : nodes),
  ].map((n) => [n.x - n.r, n.y - n.r, n.x + n.r, n.y + n.r]);
  // The zoom buttons in the corner cover whatever is under them.
  taken.push([SIZE - 52 * px, 0, SIZE, 100 * px]);

  for (const n of nodes) {
    // Traced grenades land on the picked ring: it steps back for them.
    ctx.globalAlpha = chosen && (n !== chosen || focus.length > 0) ? 0.4 : 1;
    if (n.big) drawRing(ctx, n, px, waste, n === chosen, narrow);
    else dot(ctx, n.x, n.y, n.r, CANVAS_COLORS.deathGray);
  }
  ctx.globalAlpha = 1;
  if (chosen) drawThrows(ctx, focus, landings, project, px);

  // Captions: the picked target, its sources, then the rest in the given order.
  const h = 17 * px;
  if (chosen) caption(ctx, chosen, chosen.target.name, sources, taken, px, h, narrow, "chosen", waste || narrow ? 0 : smokesIn(chosen.target));
  if (chosen) {
    for (const s of sources) if (s.name) caption(ctx, s, fromLabel(s.name), [chosen, ...sources].filter((o) => o !== s), taken, px, h, narrow, "source", 0);
    return;
  }
  for (const n of nodes) if (n.big) caption(ctx, n, n.target.name, nodes, taken, px, h, narrow, "plain", waste || narrow ? 0 : smokesIn(n.target));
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
  const ex = to.x - (dx / len) * to.r;
  const ey = to.y - (dy / len) * to.r;
  const cx = (from.x + ex) / 2 - dy * 0.1;
  const cy = (from.y + ey) / 2 + dx * 0.1;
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

function drawRing(ctx: CanvasRenderingContext2D, n: Node, px: number, waste: boolean, chosen: boolean, narrow: boolean) {
  const { target } = n;
  dot(ctx, n.x, n.y, n.r, "rgba(8, 7, 13, 0.92)");
  if (target.judged >= MIN_JUDGED) {
    const w = (narrow ? 3.5 : 5) * px;
    const parts: Array<[number, string]> = [
      [target.worked, waste ? CANVAS_COLORS.surface2 : CANVAS_COLORS.good],
      [target.wasted, waste ? CANVAS_COLORS.textTertiary : WASTED_QUIET],
      [target.team, CANVAS_COLORS.mistake],
    ];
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
  if (n.count === 0) return drawIcon(ctx, smokesIn(target) > 0 ? "SMOKE" : target.events[0].type, n.x, n.y, 13 * px, GRENADE_STYLE.SMOKE.line);
  ctx.fillStyle = CANVAS_COLORS.textPrimary;
  ctx.font = font(600, (narrow || target.judged < MIN_JUDGED ? 12 : 15) * px, "mono");
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(n.count), n.x, n.y + 0.5 * px);
}

const paths = new Map<string, Path2D>();

function drawIcon(ctx: CanvasRenderingContext2D, type: keyof typeof GRENADE_PATH, x: number, y: number, size: number, color: string) {
  let path = paths.get(type);
  if (!path) paths.set(type, (path = new Path2D(GRENADE_PATH[type])));
  ctx.save();
  ctx.translate(x - size / 2, y - size / 2);
  ctx.scale(size / 24, size / 24);
  ctx.fillStyle = color;
  ctx.fill(path, "evenodd");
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
    drawIcon(ctx, e.type, x, y, 12 * px, color);
  });
}

function caption(
  ctx: CanvasRenderingContext2D,
  own: Circle,
  text: string | null,
  others: readonly Circle[],
  taken: Array<[number, number, number, number]>,
  px: number,
  h: number,
  narrow: boolean,
  kind: "plain" | "chosen" | "source",
  smokes: number
) {
  if (!text) return;
  ctx.font = font(600, (narrow ? 12 : 13.5) * px, "display");
  const textW = ctx.measureText(text).width;
  const n = smokes > 0 ? String(smokes) : "";
  const extra = n ? (22 + n.length * 7.5) * px : 0;
  const w = textW + extra + 8 * px;
  const box = placeCaption(own, w, h, others.filter((o) => o !== own), taken, SIZE, 26 * px);
  if (!box) return;
  ctx.fillStyle = "rgba(8, 7, 13, 0.78)";
  ctx.beginPath();
  ctx.roundRect(box[0], box[1], w, h, 4 * px);
  ctx.fill();
  const y = (box[1] + box[3]) / 2 + 0.5 * px;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = kind === "plain" ? CANVAS_COLORS.textSecondary : CANVAS_COLORS.textPrimary;
  ctx.fillText(text, box[0] + 4 * px, y);
  if (!n) return;
  drawIcon(ctx, "SMOKE", box[0] + 4 * px + textW + 11 * px, y, 13 * px, GRENADE_STYLE.SMOKE.line);
  ctx.font = font(600, 12 * px, "mono");
  ctx.fillStyle = GRENADE_STYLE.SMOKE.line;
  ctx.fillText(n, box[0] + 4 * px + textW + 20 * px, y);
}
