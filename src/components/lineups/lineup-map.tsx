"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MapViewport } from "@/components/maps/map-viewport";
import { useCanvasUiScale, useRadarImage } from "@/components/maps/use-canvas";
import { GRENADE_PATH, VERDICT_TOKEN } from "@/components/maps/utility-icons";
import { inView, WHOLE_MAP } from "@/components/maps/utility-layout";
import { needsLeader, placeCaption, type Circle } from "@/components/maps/utility-targets";
import type { GrenadeKind } from "@/lib/analysis/utility";
import type { ThrowVerdict } from "@/lib/analysis/utility-verdict";
import { CANVAS_COLORS, GRENADE_STYLE } from "@/lib/canvas/palette";
import { drawFloorLabel, drawRadarBackground, floorLabelAt, type RadarConfig } from "@/lib/canvas/radar";
import { useT } from "@/lib/i18n/client";
import { ThrowIcon } from "./lineup-mark";
import { collide, CSS_PX, hasChange, isGroup, layoutNodes, NARROW_UI, openGroup, openingCamera, SIZE, through, type Node } from "./map-layout";
import { VERDICT_KEY, type LineupItem, type Px } from "./types";
import { pageFont } from "@/lib/canvas/page-font";

/** The canvas is twice as dense as the radar's units, like the /grenades map. */
const DENSITY = 2;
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

const NO_ITEMS: LineupItem[] = [];

interface Props {
  config: RadarConfig;
  mapName: string;
  items: LineupItem[];
  /** Small circles: the lineups thrown twice. */
  minor?: LineupItem[];
  /** What the map opens on, enlarged when it lies close together. Steady while filters change. */
  area: LineupItem[];
  /** Row numbers by key. */
  no: ReadonlyMap<string, number>;
  selected: string | null;
  onSelect: (key: string | null) => void;
  /** Where the player's own grenade landed (practice after a mistake). */
  mark?: Px | null;
  label: string;
}

/**
 * Every lineup of the list on the radar: where it lands, from where, and what
 * each throw gave. No number is ever under another circle: where there is no
 * room, one violet circle stands for several and a tap spreads them. The picked
 * one is drawn at its true landing and the rest is dimmed. A tap picks the
 * nearest one, the same as its row; pinch and the buttons zoom like on every map.
 */
export function LineupMap({ config, mapName, items, minor = NO_ITEMS, area, no, selected, onSelect, mark, label }: Props) {
  const t = useT();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const radar = useRadarImage(config.radarImage);
  const [zoom, setZoom] = useState(1);
  const [view, setView] = useState<"near" | "whole" | null>(null);
  const lastZoom = useRef(1);
  // Zooming all the way out, by any control, ends on the whole map, as on /grenades.
  const onZoom = useCallback((next: number) => {
    if (next === 1 && lastZoom.current > 1) setView("whole");
    lastZoom.current = next;
    setZoom(next);
  }, []);
  const ui = useCanvasUiScale(canvasRef, zoom, 720, 3);
  const [opened, setOpened] = useState<string | null>(null);
  const fonts = useFontsReady();
  const lower = t("calloutMap.lower");

  const { near, cut } = useMemo(() => openingCamera(area, mark ?? null), [area, mark]);
  const all = useMemo(() => [...items.map((item) => ({ item, minor: false })), ...minor.map((item) => ({ item, minor: true }))].map((m) => ({ ...m, no: no.get(m.item.key) ?? 0 })), [items, minor, no]);
  const picked = all.find((m) => m.item.key === selected);
  // The picked throw is always seen from the hand to the landing.
  const pickedOut = picked != null && ![picked.item.start, picked.item.land].every((p) => inView(through(near, p), SIZE));
  const whole = pickedOut || (view ? view === "whole" : cut);
  const camera = whole ? WHOLE_MAP : near;
  const rest = useMemo(() => layoutNodes(all, camera, ui), [all, camera, ui]);
  const { front, back } = useMemo(() => {
    const px = ui * CSS_PX;
    const group = rest.find((n) => isGroup(n) && idOf(n) === opened);
    const front: Node[] = picked ? [pickedNode(picked, through(camera, picked.item.land), ui)] : group ? openGroup(group, camera, ui) : [];
    // What lies under them is left out, not half covered.
    return { front, back: rest.filter((n) => n !== group && !(picked && !isGroup(n) && n.members[0].item === picked.item) && !front.some((f) => collide(f, n, px))) };
  }, [rest, picked, opened, camera, ui]);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    const k = camera.k * DENSITY;
    ctx.setTransform(camera.k, 0, 0, camera.k, -camera.x * k, -camera.y * k);
    drawRadarBackground(ctx, radar, mapName);
    // Not half of it, at the edge of a close view.
    const floor = floorLabelAt(config);
    if (floor && inView(through(camera, [floor.x, floor.y]), SIZE)) drawFloorLabel(ctx, config, lower, ui / camera.k);
    ctx.setTransform(DENSITY, 0, 0, DENSITY, 0, 0);
    const at = (p: Px): Px => {
      const { x, y } = through(camera, p);
      return [x, y];
    };
    drawScene(ctx, { back, front, picked: picked != null, mark: mark ? at(mark) : null, at, ui });
  }, [back, front, picked, camera, mark, ui, radar, mapName, config, lower, fonts]);

  const onTap = (p: { x: number; y: number }) => {
    const [x, y] = [p.x / DENSITY, p.y / DENSITY];
    // A finger needs 44 px, whatever the marker's size.
    const reach = 22 * ui * CSS_PX;
    let best: Node | null = null;
    let bestGap = Infinity;
    for (const n of picked || front.length === 0 ? [...front, ...back] : front) {
      const d = Math.hypot(n.x - x, n.y - y);
      if (d > Math.max(n.r, reach) || d - n.r >= bestGap) continue;
      best = n;
      bestGap = d - n.r;
    }
    const group = best && isGroup(best) ? idOf(best) : null;
    setOpened(group);
    const key = best && !group ? best.members[0].item.key : null;
    onSelect(key === selected ? null : key);
  };

  const mixed = items.some((i) => !i.way);
  const seen = new Set([...items, ...minor].flatMap((i) => i.throws.map((x) => x.verdict)));
  const groups = back.some(isGroup);
  const legend = (seen.size > 0 || mixed || groups) && (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--text-secondary)] sm:grow">
      {VERDICTS.filter((v) => seen.has(v)).map((v) => (
        <li key={v} className="flex items-center gap-1.5">
          <span aria-hidden className="grid w-3.5 justify-items-center">
            {v === "none" ? <ThrowIcon type="SMOKE" verdict={v} className="h-3.5 w-3.5" /> : <span className="h-2 w-2 rounded-full" style={{ backgroundColor: VERDICT_TOKEN[v] }} />}
          </span>
          {t(VERDICT_KEY[v])}
        </li>
      ))}
      {mixed && (
        <li className="flex items-center gap-1.5 whitespace-nowrap">
          <span aria-hidden className="h-3.5 w-3.5 rounded-full border-2 border-dashed border-[var(--text-secondary)]" />
          <span className="lowercase">{t("lineups.mixed")}</span>
        </li>
      )}
      {groups && (
        <li className="flex items-center gap-1.5 whitespace-nowrap">
          <span aria-hidden className="h-3.5 w-3.5 rounded-full bg-[var(--accent)]" />
          {t("lineups.group")}
        </li>
      )}
    </ul>
  );
  // Not on the map, where it would cover numbers.
  const toggle = near !== WHOLE_MAP && !pickedOut && (
    <button
      type="button"
      onClick={() => setView(whole ? "near" : "whole")}
      className="h-9 shrink-0 rounded-lg border border-[var(--border)] px-3 text-[13px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none max-sm:px-1 pointer-coarse:h-11"
    >
      {t(whole ? "lineups.closeUp" : "lineups.wholeMap")}
    </button>
  );
  return (
    <div className="grow bg-[var(--canvas)]">
      <div className="@[60rem]/studio:sticky @[60rem]/studio:top-0">
        {/* A little narrower on a low screen, so the legend stays in view. On a phone the map leaves room for the list, and what goes with it stands beside it. */}
        <MapViewport
          canvasRef={canvasRef}
          size={SIZE * DENSITY}
          onZoomChange={onZoom}
          onTap={onTap}
          label={label}
          className="mx-auto rounded-none border-0 shadow-none max-sm:aspect-auto max-sm:h-60 max-sm:[&_canvas]:w-auto lg:max-w-[max(24rem,calc(100dvh-16rem))]"
        >
          {zoom === 1 && (
            <div className="absolute bottom-2 left-61 right-2 grid gap-2 sm:hidden">
              {legend}
              {toggle}
            </div>
          )}
        </MapViewport>
        <div className="flex items-center gap-3 border-t border-[var(--border)] px-3 py-1.5 empty:hidden max-sm:hidden sm:px-5">
          {legend}
          {toggle}
        </div>
      </div>
    </div>
  );
}

const idOf = (n: Node) => n.members.map((m) => m.item.key).join("|");

/** The picked one leaves the layout: bigger, at its true landing. */
const pickedNode = (m: Node["members"][number], at: { x: number; y: number }, ui: number): Node => ({ members: [m], ...at, home: at, r: ui * CSS_PX * (ui > NARROW_UI ? 15 : 19) });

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

interface Scene {
  /** Circles at rest; dimmed when there is a `front`. */
  back: Node[];
  /** The picked one, or an opened group. */
  front: Node[];
  picked: boolean;
  mark: Px | null;
  at: (p: Px) => Px;
  ui: number;
}

function drawScene(ctx: CanvasRenderingContext2D, { back, front, picked, mark, at, ui }: Scene) {
  const px = ui * CSS_PX;
  const narrow = ui > NARROW_UI;
  /** Paths, starts, lines to the true landing, circles: nothing thin runs over a number. */
  const draw = (g: CanvasRenderingContext2D, nodes: Node[], alpha: number) => {
    const throws = nodes.flatMap((n) => n.members.filter((m) => !m.minor || nodes === front).map((m) => ({ start: at(m.item.start), land: at(m.item.land) })));
    g.globalAlpha = alpha;
    for (const { start, land } of throws) beam(g, start, { x: land[0], y: land[1] }, 0, (narrow ? 2 : 3) * px, CANVAS_COLORS.accent, px);
    g.globalAlpha = 1;
    for (const { start } of throws) disc(g, start, (narrow ? 2.5 : 3.5) * px, CANVAS_COLORS.textTertiary, px);
    for (const n of nodes) if (!isGroup(n) && needsLeader(n)) leader(g, n, px);
    for (const n of nodes) circle(g, n, false, px);
  };
  if (front.length > 0) faded(ctx, DIMMED, (g) => draw(g, back, 1));
  else draw(ctx, back, 0.4);

  // Names never cover a circle, the picked path or the zoom buttons; beside a picked lineup only its own are read.
  const taken: Box[] = [[SIZE - 52 * px, 0, SIZE, 100 * px]];
  if (picked) {
    const [on] = front;
    const { item } = on.members[0];
    const start = at(item.start);
    beam(ctx, start, on, on.r, (narrow ? 4.5 : 6.5) * px, PICKED, px);
    circle(ctx, on, true, px);
    disc(ctx, start, (narrow ? 6 : 7) * px, item.side === "CT" ? CANVAS_COLORS.ct : item.side === "T" ? CANVAS_COLORS.t : CANVAS_COLORS.textPrimary, 2 * px);
    const from: Circle = { x: start[0], y: start[1], r: 7 * px };
    taken.push([on.x - on.r, on.y - on.r, on.x + on.r, on.y + on.r], [from.x - from.r, from.y - from.r, from.x + from.r, from.y + from.r]);
    for (let i = 1; i < 12; i++) {
      const [x, y] = [from.x + ((on.x - from.x) * i) / 12, from.y + ((on.y - from.y) * i) / 12];
      taken.push([x - 5 * px, y - 5 * px, x + 5 * px, y + 5 * px]);
    }
    // Over a dimmed number only when there is no other place.
    const quiet = [...taken, ...back.map((n): Box => [n.x - n.r, n.y - n.r, n.x + n.r, n.y + n.r])];
    const own = name(ctx, on, item.to, [from], quiet, (narrow ? 14 : 16) * px, true) ?? name(ctx, on, item.to, [from], taken, (narrow ? 14 : 16) * px, true);
    if (own) taken.push(own);
    if (item.from !== item.to) name(ctx, from, item.from, [on], taken, (narrow ? 12 : 14) * px, true);
  } else if (front.length > 0) {
    draw(ctx, front, 0.7);
  } else if (back.length <= MAX_NAMED) {
    for (const n of back) taken.push([n.x - n.r, n.y - n.r, n.x + n.r, n.y + n.r]);
    for (const n of back) if (!isGroup(n) && !n.members[0].minor) name(ctx, n, n.members[0].item.to, back.filter((o) => o !== n), taken, (narrow ? 12 : 13) * px, false);
  }
  if (mark) cross(ctx, mark, px);
}

/** Several lineups with no room for a circle each: how many, on a solid disc, so it can't be read as a row's number. */
function group(ctx: CanvasRenderingContext2D, n: Node, px: number) {
  disc(ctx, [n.x, n.y], n.r, hasChange(n) ? CANVAS_COLORS.warning : CANVAS_COLORS.accent, 1.5 * px);
  ctx.beginPath();
  ctx.arc(n.x, n.y, n.r - 2.5 * px, 0, Math.PI * 2);
  ctx.lineWidth = px;
  ctx.strokeStyle = CANVAS_COLORS.canvas;
  ctx.stroke();
  ctx.font = `700 ${Math.max(12 * px, n.r * 0.95)}px ${pageFont("mono")}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = CANVAS_COLORS.canvas;
  ctx.fillText(`+${n.members.length}`, n.x, n.y + 0.5 * px);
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
  if (isGroup(n)) return group(ctx, n, px);
  const { item, no, minor } = n.members[0];
  const { type, throws, way } = item;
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
  if (minor || verdicts.length === 0 || verdicts.length > SEGMENTS_MAX) {
    arc(n.r - 0.75 * px, 0, Math.PI * 2, 1.25 * px, minor ? CANVAS_COLORS.deathGray : GRENADE_STYLE.SMOKE.line);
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
  ctx.font = `600 ${Math.max(12 * px, n.r * 0.95)}px ${pageFont("mono")}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  // The dark edge keeps the number readable on the shape, and the shape around it.
  ctx.lineJoin = "round";
  ctx.lineWidth = 2.5 * px;
  ctx.strokeStyle = CANVAS_COLORS.canvas;
  ctx.strokeText(String(no), n.x, n.y + 0.5 * px);
  ctx.fillStyle = CANVAS_COLORS.textPrimary;
  ctx.fillText(String(no), n.x, n.y + 0.5 * px);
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

function name(ctx: CanvasRenderingContext2D, own: Circle, text: string | null, others: Circle[], taken: Box[], size: number, strong: boolean): Box | null {
  if (!text) return null;
  ctx.font = `600 ${size}px ${pageFont("display")}`;
  const w = ctx.measureText(text).width + size * 0.6;
  const h = size * 1.3;
  const box = placeCaption(own, w, h, others, taken, SIZE, size * 4);
  if (!box) return null;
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
  return box;
}
