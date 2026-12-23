"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { MapViewport } from "@/components/maps/map-viewport";
import { useCanvasUiScale, useRadarImage } from "@/components/maps/use-canvas";
import { GRENADE_PATH, VERDICT_TOKEN } from "@/components/maps/utility-icons";
import { needsLeader, placeCaption, spreadCircles, type Circle, type Spread } from "@/components/maps/utility-targets";
import type { GrenadeKind } from "@/lib/analysis/utility";
import type { ThrowVerdict } from "@/lib/analysis/utility-verdict";
import { CANVAS_COLORS, GRENADE_STYLE } from "@/lib/canvas/palette";
import { drawFloorLabel, drawRadarBackground, type RadarConfig } from "@/lib/canvas/radar";
import { useT } from "@/lib/i18n/client";
import { ThrowIcon } from "./lineup-mark";
import { VERDICT_KEY, placeName, type LineupItem, type Px } from "./types";

/** Drawn in the radar's 1024 units on a canvas twice as dense, like the /grenades map. */
const SIZE = 1024;
const DENSITY = 2;
/** `useCanvasUiScale` is 1 on a 720 px wide map. */
const CSS_PX = SIZE / 720;
/** Below this width (CSS px) markers are smaller. */
const NARROW_UI = 1.7;
/** More circles than this and only the picked one is named. */
const MAX_NAMED = 14;
/** What isn't picked, while something is. */
const DIMMED = 0.35;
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

/** Circle at the landing (`home`), moved off its neighbours. */
interface Node extends Spread<Circle> {
  item: LineupItem;
  /** Of its row. */
  no: number;
  minor: boolean;
  /** A small one under another circle: not drawn until picked in the list or the map is zoomed. */
  covered: boolean;
}

const NO_ITEMS: LineupItem[] = [];

interface Props {
  config: RadarConfig;
  mapName: string;
  items: LineupItem[];
  /** Small circles, where no big one is in the way. */
  minor?: LineupItem[];
  /** Row numbers by key. */
  no: ReadonlyMap<string, number>;
  selected: string | null;
  onSelect: (key: string) => void;
  /** Where the player's own grenade landed (practice after a mistake). */
  mark?: Px | null;
  label: string;
}

/**
 * Every lineup of the list on the radar: where it lands, from where, and what
 * each throw gave. Circles never move when one is picked: that one is drawn at
 * its true landing, over the rest, and the rest is dimmed. A tap picks the nearest one, the same as its row; pinch and
 * the buttons zoom like on every map.
 */
export function LineupMap({ config, mapName, items, minor = NO_ITEMS, no, selected, onSelect, mark, label }: Props) {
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
  const { nodes, on } = useMemo(() => pick(layout(items, minor, no, ui), selected, ui), [items, minor, no, selected, ui]);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    drawRadarBackground(ctx, radar, mapName);
    drawFloorLabel(ctx, config, lower, ui);
    ctx.setTransform(DENSITY, 0, 0, DENSITY, 0, 0);
    drawScene(ctx, nodes, on, mark ?? null, ui);
  }, [nodes, on, mark, ui, radar, mapName, config, lower, fonts]);

  const onTap = (p: { x: number; y: number }) => {
    const [x, y] = [p.x / DENSITY, p.y / DENSITY];
    // A finger needs 44 px, whatever the marker's size.
    const reach = 22 * ui * CSS_PX;
    let best: Node | null = null;
    let bestGap = Infinity;
    for (const n of on ? [on, ...nodes] : nodes) {
      const d = Math.hypot(n.x - x, n.y - y);
      if (d > Math.max(n.r, reach) || d - n.r >= bestGap) continue;
      best = n;
      bestGap = d - n.r;
    }
    if (best) onSelect(best.item.key);
  };

  const mixed = items.some((i) => !i.way);
  const seen = new Set([...items, ...minor].flatMap((i) => i.throws.map((x) => x.verdict)));
  return (
    <div className="grow bg-[var(--canvas)]">
      <div className="@[60rem]/studio:sticky @[60rem]/studio:top-0">
        {/* A little narrower on a low screen, so the legend stays in view. */}
        <MapViewport canvasRef={canvasRef} size={SIZE * DENSITY} onZoomChange={setZoom} onTap={onTap} label={label} className="mx-auto max-w-[19.5rem] rounded-none border-0 shadow-none sm:max-w-none lg:max-w-[max(24rem,calc(100dvh-16rem))]" />
        {(seen.size > 0 || mixed) && (
          <ul className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 border-t border-[var(--border)] px-3 py-2 text-xs text-[var(--text-secondary)] sm:px-5">
            {VERDICTS.filter((v) => seen.has(v)).map((v) => (
              <li key={v} className="flex items-center gap-1.5">
                {v === "none" ? <ThrowIcon type="SMOKE" verdict={v} className="h-3.5 w-3.5" /> : <span aria-hidden className="h-2 w-2 rounded-full" style={{ backgroundColor: VERDICT_TOKEN[v] }} />}
                {t(VERDICT_KEY[v])}
              </li>
            ))}
            {mixed && (
              <li className="flex items-center gap-1.5">
                <span aria-hidden className="h-3.5 w-3.5 rounded-full border-2 border-dashed border-[var(--text-secondary)]" />
                <span className="lowercase">{t("lineups.mixed")}</span>
              </li>
            )}
          </ul>
        )}
      </div>
    </div>
  );
}

/** Where every circle goes, whatever is picked. */
function layout(items: LineupItem[], minor: LineupItem[], no: ReadonlyMap<string, number>, ui: number): Node[] {
  const px = ui * CSS_PX;
  const narrow = ui > NARROW_UI;
  const at = (item: LineupItem, r: number) => ({ item, no: no.get(item.key) ?? 0, x: item.land[0], y: item.land[1], r: r * px });
  const big = spreadCircles(items.map((i) => ({ ...at(i, narrow ? 12 : 15), minor: false, covered: false })), (narrow ? 1.5 : 3) * px, SIZE);
  const out: Node[] = [...big];
  for (const i of minor) {
    const n = at(i, narrow ? 9.5 : 11);
    out.push({ ...n, home: { x: n.x, y: n.y }, minor: true, covered: out.some((o) => !o.covered && Math.hypot(o.x - n.x, o.y - n.y) < o.r + n.r * 0.35) });
  }
  return out;
}

/** The picked one leaves the layout: bigger, at its true landing. */
function pick(all: Node[], selected: string | null, ui: number): { nodes: Node[]; on: Node | null } {
  const n = all.find((x) => x.item.key === selected);
  const nodes = all.filter((x) => x !== n && !x.covered);
  return { nodes, on: n ? { ...n, ...n.home, minor: false, r: ui * CSS_PX * (ui > NARROW_UI ? 15 : 19) } : null };
}

/** `draw` on a layer of its own, then put on the picture at `alpha`: overlapping circles stay solid in it. */
function faded(ctx: CanvasRenderingContext2D, alpha: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const layer = document.createElement("canvas");
  layer.width = ctx.canvas.width;
  layer.height = ctx.canvas.height;
  const g = layer.getContext("2d");
  if (!g) return;
  g.setTransform(DENSITY, 0, 0, DENSITY, 0, 0);
  draw(g);
  ctx.globalAlpha = alpha;
  ctx.drawImage(layer, 0, 0, SIZE, SIZE);
  ctx.globalAlpha = 1;
}

function drawScene(ctx: CanvasRenderingContext2D, nodes: Node[], on: Node | null, mark: Px | null, ui: number) {
  const px = ui * CSS_PX;
  const narrow = ui > NARROW_UI;
  const major = nodes.filter((n) => !n.minor);
  const rest = (g: CanvasRenderingContext2D) => {
    g.globalAlpha = on ? 1 : 0.4;
    for (const n of major) beam(g, n.item.start, n.home, 0, (narrow ? 2 : 3) * px, CANVAS_COLORS.accent, px);
    g.globalAlpha = 1;
    for (const n of major) disc(g, n.item.start, (narrow ? 2.5 : 3.5) * px, CANVAS_COLORS.textTertiary, px);
    for (const n of major) if (needsLeader(n)) leader(g, n, px);
    for (const n of [...nodes].reverse()) circle(g, n, false, px);
  };
  if (on) faded(ctx, DIMMED, rest);
  else rest(ctx);

  if (on) {
    const { start, side } = on.item;
    beam(ctx, start, on, on.r, (narrow ? 4.5 : 6.5) * px, PICKED, px);
    circle(ctx, on, true, px);
    disc(ctx, start, (narrow ? 6 : 7) * px, side === "CT" ? CANVAS_COLORS.ct : side === "T" ? CANVAS_COLORS.t : CANVAS_COLORS.textPrimary, 2 * px);
  }
  if (mark) cross(ctx, mark, px);

  // Names never cover a circle, the picked path or the zoom buttons; beside a picked lineup only its own are read.
  const taken: Box[] = [[SIZE - 52 * px, 0, SIZE, 100 * px]];
  if (on) {
    const from: Circle = { x: on.item.start[0], y: on.item.start[1], r: 7 * px };
    taken.push([on.x - on.r, on.y - on.r, on.x + on.r, on.y + on.r], [from.x - from.r, from.y - from.r, from.x + from.r, from.y + from.r]);
    for (let i = 1; i < 12; i++) {
      const [x, y] = [from.x + ((on.x - from.x) * i) / 12, from.y + ((on.y - from.y) * i) / 12];
      taken.push([x - 5 * px, y - 5 * px, x + 5 * px, y + 5 * px]);
    }
    name(ctx, on, placeName(on.item), [from], taken, (narrow ? 14 : 16) * px, true);
    if (on.item.from !== on.item.to) name(ctx, from, on.item.from, [on], taken, (narrow ? 12 : 14) * px, true);
  } else if (major.length <= MAX_NAMED) {
    for (const n of nodes) taken.push([n.x - n.r, n.y - n.r, n.x + n.r, n.y + n.r]);
    for (const n of major) name(ctx, n, placeName(n.item), nodes.filter((o) => o !== n), taken, (narrow ? 12 : 13) * px, false);
  }
}

/** From a circle that had to move to where the grenade really landed. */
function leader(ctx: CanvasRenderingContext2D, n: Node, px: number) {
  ctx.beginPath();
  ctx.moveTo(n.x, n.y);
  ctx.lineTo(n.home.x, n.home.y);
  ctx.lineWidth = 1.25 * px;
  ctx.strokeStyle = CANVAS_COLORS.textSecondary;
  ctx.stroke();
  disc(ctx, [n.home.x, n.home.y], 2.5 * px, CANVAS_COLORS.textPrimary, 0.75 * px);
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

/** Thin at the hand, thick at the landing: which way it flies reads without an arrow. `r`: stops this far from the landing. */
function beam(ctx: CanvasRenderingContext2D, [ax, ay]: Px, to: { x: number; y: number }, r: number, w: number, color: string, px: number) {
  const [dx, dy] = [to.x - ax, to.y - ay];
  const len = Math.hypot(dx, dy);
  if (len < r + 6 * px) return;
  const [ux, uy] = [dx / len, dy / len];
  const [ex, ey] = [to.x - ux * r, to.y - uy * r];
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

/** The landing: the grenade's shape with the row's number, and one arc per throw in the colour of what it gave. Dashed = thrown in different ways. */
function circle(ctx: CanvasRenderingContext2D, n: Node, on: boolean, px: number) {
  const { type, throws, way } = n.item;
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
    arc(n.r - 0.75 * px, 0, Math.PI * 2, 1.25 * px, n.minor ? CANVAS_COLORS.deathGray : GRENADE_STYLE.SMOKE.line);
  } else {
    const step = (Math.PI * 2) / verdicts.length;
    const gap = verdicts.length > 1 ? (2.5 * px) / n.r : 0;
    if (!way) ctx.setLineDash([2.5 * px, 2 * px]);
    verdicts.forEach((v, i) => {
      // No verdict is a thin line, never one more shade of grey.
      const w = (v === "none" ? 1 : 3) * px;
      arc(n.r - w / 2, -Math.PI / 2 + i * step + gap / 2, -Math.PI / 2 + (i + 1) * step - gap / 2, w, VERDICT_COLOR[v]);
    });
    ctx.setLineDash([]);
  }
  if (on) arc(n.r + 3 * px, 0, Math.PI * 2, 2 * px, PICKED);

  let path = paths.get(type);
  if (!path) paths.set(type, (path = new Path2D(GRENADE_PATH[type])));
  const size = n.r * 1.6;
  ctx.save();
  ctx.translate(n.x - size / 2, n.y - size / 2);
  ctx.scale(size / 24, size / 24);
  ctx.fillStyle = CANVAS_COLORS.accent;
  ctx.fill(path, "evenodd");
  ctx.restore();
  ctx.font = `600 ${Math.max(12 * px, n.r * 0.95)}px geistMono, "Geist Mono", monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  // The dark edge keeps the number readable on the shape, and the shape around it.
  ctx.lineJoin = "round";
  ctx.lineWidth = 2.5 * px;
  ctx.strokeStyle = CANVAS_COLORS.canvas;
  ctx.strokeText(String(n.no), n.x, n.y + 0.5 * px);
  ctx.fillStyle = CANVAS_COLORS.textPrimary;
  ctx.fillText(String(n.no), n.x, n.y + 0.5 * px);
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

function name(ctx: CanvasRenderingContext2D, own: Circle, text: string | null, others: Circle[], taken: Box[], size: number, strong: boolean) {
  if (!text) return;
  ctx.font = `600 ${size}px "Chakra Petch", sans-serif`;
  const w = ctx.measureText(text).width + size * 0.6;
  const h = size * 1.3;
  const box = placeCaption(own, w, h, others, taken, SIZE, size * 4);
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
