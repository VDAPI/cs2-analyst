"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { MapViewport } from "@/components/maps/map-viewport";
import { useCanvasUiScale, useRadarImage } from "@/components/maps/use-canvas";
import { GRENADE_PATH, GrenadeIcon, VERDICT_TOKEN } from "@/components/maps/utility-icons";
import { placeCaption, spreadCircles, type Circle } from "@/components/maps/utility-targets";
import type { GrenadeKind } from "@/lib/analysis/utility";
import type { ThrowVerdict } from "@/lib/analysis/utility-verdict";
import { CANVAS_COLORS, GRENADE_STYLE } from "@/lib/canvas/palette";
import { drawFloorLabel, drawRadarBackground, type RadarConfig } from "@/lib/canvas/radar";
import { useT } from "@/lib/i18n/client";
import { VERDICT_KEY, type LineupItem, type Px } from "./types";

/** Drawn in the radar's 1024 units on a canvas twice as dense, like the /grenades map. */
const SIZE = 1024;
const DENSITY = 2;
/** `useCanvasUiScale` is 1 on a 720 px wide map. */
const CSS_PX = SIZE / 720;
/** Below this width (CSS px) markers are smaller. */
const NARROW_UI = 1.7;
/** More circles than this and only the picked one is named. */
const MAX_NAMED = 14;
/** One arc per throw up to here; more would only be dots. */
const SEGMENTS_MAX = 10;
const VERDICTS: ThrowVerdict[] = ["worked", "wasted", "team", "none"];
const VERDICT_COLOR: Record<ThrowVerdict, string> = {
  worked: CANVAS_COLORS.good,
  wasted: CANVAS_COLORS.textTertiary,
  team: CANVAS_COLORS.mistake,
  none: GRENADE_STYLE.SMOKE.line,
};
/** `--accent-hover`: the picked lineup, as in its row. */
const PICKED = "#B08CFF";

type Box = Parameters<typeof placeCaption>[4][number];

/** Circle at the landing, moved off its neighbours; the start stays exact. */
interface Node extends Circle {
  item: LineupItem;
  minor: boolean;
}

interface Props {
  config: RadarConfig;
  mapName: string;
  items: LineupItem[];
  /** Shown as small dots. */
  minor?: LineupItem[];
  selected: string | null;
  onSelect: (key: string) => void;
  /** Where the player's own grenade landed (practice after a mistake). */
  mark?: Px | null;
  label: string;
}

/**
 * Every lineup of the list on the radar: where it lands, from where, and what
 * each throw gave. A tap picks the nearest one, the same as its row; pinch and
 * the buttons zoom like on every map.
 */
export function LineupMap({ config, mapName, items, minor = [], selected, onSelect, mark, label }: Props) {
  const t = useT();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const radar = useRadarImage(config.radarImage);
  const [zoom, setZoom] = useState(1);
  const ui = useCanvasUiScale(canvasRef, zoom);
  const [fonts, setFonts] = useState(false);
  useEffect(() => {
    let live = true;
    void document.fonts.ready.then(() => live && setFonts(true));
    return () => {
      live = false;
    };
  }, []);
  const lower = t("calloutMap.lower");
  const nodes = useMemo(() => layout(items, minor, selected, ui), [items, minor, selected, ui]);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    drawRadarBackground(ctx, radar, mapName);
    drawFloorLabel(ctx, config, lower, ui);
    ctx.setTransform(DENSITY, 0, 0, DENSITY, 0, 0);
    drawScene(ctx, nodes, selected, mark ?? null, ui);
  }, [nodes, selected, mark, ui, radar, mapName, config, lower, fonts]);

  const onTap = (p: { x: number; y: number }) => {
    const [x, y] = [p.x / DENSITY, p.y / DENSITY];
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
    if (best) onSelect(best.item.key);
  };

  const seen = new Set([...items, ...minor].flatMap((i) => i.throws.map((x) => x.verdict)));
  return (
    <div className="grow bg-[var(--canvas)]">
      <div className="@[60rem]/studio:sticky @[60rem]/studio:top-0">
        {/* A little narrower on a low screen, so the legend stays in view. */}
        <MapViewport canvasRef={canvasRef} size={SIZE * DENSITY} onZoomChange={setZoom} onTap={onTap} label={label} className="mx-auto rounded-none border-0 shadow-none lg:max-w-[max(24rem,calc(100dvh-16rem))]" />
        {seen.size > 0 && (
          <ul className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 border-t border-[var(--border)] px-3 py-2 text-xs text-[var(--text-secondary)] sm:px-5">
            {VERDICTS.filter((v) => seen.has(v)).map((v) => (
              <li key={v} className="flex items-center gap-1.5">
                {v === "none" ? <GrenadeIcon type="SMOKE" verdict={v} className="h-3.5 w-3.5" /> : <span aria-hidden className="h-2 w-2 rounded-full" style={{ backgroundColor: VERDICT_TOKEN[v] }} />}
                {t(VERDICT_KEY[v])}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function layout(items: LineupItem[], minor: LineupItem[], selected: string | null, ui: number): Node[] {
  const px = ui * CSS_PX;
  const narrow = ui > NARROW_UI;
  const node = (item: LineupItem, isMinor: boolean): Node => {
    const on = item.key === selected;
    const small = isMinor && !on;
    return { item, minor: small, x: item.land[0], y: item.land[1], r: px * (small ? (narrow ? 7 : 9) : on ? (narrow ? 15 : 19) : narrow ? 12 : 15) };
  };
  return spreadCircles([...items.map((i) => node(i, false)), ...minor.map((i) => node(i, true))], (narrow ? 2 : 4) * px, SIZE);
}

function drawScene(ctx: CanvasRenderingContext2D, nodes: Node[], selected: string | null, mark: Px | null, ui: number) {
  const px = ui * CSS_PX;
  const narrow = ui > NARROW_UI;
  const on = nodes.find((n) => n.item.key === selected) ?? null;

  // Flight paths first, so every circle and name stays on top of them.
  for (const n of [...nodes].sort((a, b) => Number(a === on) - Number(b === on))) {
    if (n.minor) continue;
    ctx.globalAlpha = n === on ? 0.95 : on ? 0.35 : 0.5;
    beam(ctx, n, px * (n === on ? (narrow ? 4.5 : 6.5) : narrow ? 2.5 : 3.5), n === on ? PICKED : CANVAS_COLORS.accent, px);
  }
  ctx.globalAlpha = 1;
  for (const n of nodes) if (!n.minor && n !== on) disc(ctx, n.item.start, (narrow ? 3 : 4) * px, CANVAS_COLORS.textTertiary, px);
  if (on) disc(ctx, on.item.start, (narrow ? 5 : 6) * px, on.item.side === "CT" ? CANVAS_COLORS.ct : on.item.side === "T" ? CANVAS_COLORS.t : CANVAS_COLORS.textPrimary, 1.5 * px);

  for (const n of nodes) circle(ctx, n, n === on, px);
  if (mark) cross(ctx, mark, px);

  // Names never cover a circle, the picked path or the zoom buttons.
  const taken: Box[] = nodes.map((n) => [n.x - n.r, n.y - n.r, n.x + n.r, n.y + n.r]);
  taken.push([SIZE - 52 * px, 0, SIZE, 100 * px]);
  const from: Circle | null = on && { x: on.item.start[0], y: on.item.start[1], r: 6 * px };
  if (on && from) {
    taken.push([from.x - from.r, from.y - from.r, from.x + from.r, from.y + from.r]);
    for (let i = 1; i < 12; i++) {
      const [x, y] = [from.x + ((on.x - from.x) * i) / 12, from.y + ((on.y - from.y) * i) / 12];
      taken.push([x - 5 * px, y - 5 * px, x + 5 * px, y + 5 * px]);
    }
    name(ctx, on, on.item.to, nodes, taken, (narrow ? 14 : 16) * px, true);
    if (on.item.from !== on.item.to) name(ctx, from, on.item.from, nodes, taken, (narrow ? 12 : 14) * px, true);
  }
  const major = nodes.filter((n) => !n.minor);
  if (major.length <= MAX_NAMED) for (const n of major) if (n !== on) name(ctx, n, n.item.to, nodes, taken, (narrow ? 12 : 13) * px, false);
}

function disc(ctx: CanvasRenderingContext2D, [x, y]: Px, r: number, color: string, edge: number) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = edge;
  ctx.strokeStyle = CANVAS_COLORS.canvas;
  ctx.stroke();
}

/** Thin at the hand, thick at the landing: which way it flies reads without an arrow. */
function beam(ctx: CanvasRenderingContext2D, n: Node, w: number, color: string, px: number) {
  const [ax, ay] = n.item.start;
  const [dx, dy] = [n.x - ax, n.y - ay];
  const len = Math.hypot(dx, dy);
  if (len < n.r + 6 * px) return;
  const [ux, uy] = [dx / len, dy / len];
  const [ex, ey] = [n.x - ux * n.r, n.y - uy * n.r];
  const [cx, cy] = [(ax + ex) / 2 - dy * 0.07, (ay + ey) / 2 + dx * 0.07];
  ctx.beginPath();
  ctx.moveTo(ax + uy * 0.6 * px, ay - ux * 0.6 * px);
  ctx.quadraticCurveTo(cx + uy * w * 0.5, cy - ux * w * 0.5, ex + uy * w, ey - ux * w);
  ctx.lineTo(ex - uy * w, ey + ux * w);
  ctx.quadraticCurveTo(cx - uy * w * 0.5, cy + ux * w * 0.5, ax - uy * 0.6 * px, ay + ux * 0.6 * px);
  ctx.fillStyle = color;
  ctx.fill();
}

const paths = new Map<GrenadeKind, Path2D>();

/** The landing: the grenade's shape, and one arc per throw in the colour of what it gave. */
function circle(ctx: CanvasRenderingContext2D, n: Node, on: boolean, px: number) {
  const { type, throws } = n.item;
  ctx.globalAlpha = n.minor ? 0.75 : 1;
  ctx.beginPath();
  ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
  ctx.fillStyle = CANVAS_COLORS.canvas;
  ctx.fill();
  const arc = (r: number, a: number, b: number, w: number, color: string) => {
    ctx.beginPath();
    ctx.arc(n.x, n.y, r, a, b);
    ctx.lineWidth = w;
    ctx.strokeStyle = color;
    ctx.stroke();
  };
  const verdicts = VERDICTS.flatMap((v) => throws.filter((t) => t.verdict === v).map(() => v));
  if (n.minor || verdicts.length === 0 || verdicts.length > SEGMENTS_MAX) {
    arc(n.r - 1 * px, 0, Math.PI * 2, (n.minor ? 1 : 2) * px, n.minor ? CANVAS_COLORS.deathGray : GRENADE_STYLE.SMOKE.line);
  } else {
    const step = (Math.PI * 2) / verdicts.length;
    const gap = verdicts.length > 1 ? (2.5 * px) / n.r : 0;
    verdicts.forEach((v, i) => arc(n.r - 1.5 * px, -Math.PI / 2 + i * step + gap / 2, -Math.PI / 2 + (i + 1) * step - gap / 2, 3 * px, VERDICT_COLOR[v]));
  }
  if (on) arc(n.r + 3 * px, 0, Math.PI * 2, 2 * px, PICKED);

  let path = paths.get(type);
  if (!path) paths.set(type, (path = new Path2D(GRENADE_PATH[type])));
  const size = n.r * (n.minor ? 1.25 : 1.05);
  ctx.save();
  ctx.translate(n.x - size / 2, n.y - size / 2);
  ctx.scale(size / 24, size / 24);
  ctx.fillStyle = CANVAS_COLORS.textPrimary;
  ctx.fill(path, "evenodd");
  ctx.restore();
  ctx.globalAlpha = 1;
}

function cross(ctx: CanvasRenderingContext2D, [x, y]: Px, px: number) {
  const d = 7 * px;
  ctx.beginPath();
  ctx.moveTo(x - d, y - d);
  ctx.lineTo(x + d, y + d);
  ctx.moveTo(x + d, y - d);
  ctx.lineTo(x - d, y + d);
  ctx.lineCap = "round";
  ctx.lineWidth = 3.5 * px;
  ctx.strokeStyle = CANVAS_COLORS.mistake;
  ctx.stroke();
}

function name(ctx: CanvasRenderingContext2D, own: Circle, text: string | null, nodes: Node[], taken: Box[], size: number, strong: boolean) {
  if (!text) return;
  ctx.font = `600 ${size}px "Chakra Petch", sans-serif`;
  const w = ctx.measureText(text).width + size * 0.6;
  const h = size * 1.3;
  const box = placeCaption(own, w, h, nodes.filter((n) => n !== own), taken, SIZE, size * 4);
  if (!box) return;
  ctx.globalAlpha = 0.75;
  ctx.fillStyle = CANVAS_COLORS.canvas;
  ctx.beginPath();
  ctx.roundRect(box[0], box[1], w, h, size * 0.25);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = strong ? CANVAS_COLORS.textPrimary : CANVAS_COLORS.textSecondary;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, box[0] + w / 2, box[1] + h / 2);
}
