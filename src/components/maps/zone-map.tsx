"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Maximize2, ZoomIn } from "lucide-react";
import { TOOL_CANVAS_SIZE, drawFloorLabel, drawRadarBackground, floorOf, makeWorldToCanvas } from "@/lib/canvas/radar";
import { density, drawHeatmapLayer, HEATMAP_LEGEND_GRADIENT } from "@/lib/canvas/heatmap-layer";
import {
  balancePaint,
  balanceText,
  cameraOn,
  clearSpots,
  dot,
  drawRegionTags,
  drawShots,
  drawZoneLabels,
  drawZones,
  labelRank,
  mark,
  outlineRegions,
  outlineZone,
  RING,
  ringZone,
  SIDE_COLOUR,
  WHOLE_MAP,
  type Camera,
  type RegionTag,
  type ZoneLabel,
} from "@/lib/canvas/zone-balance";
import type { Box } from "@/lib/canvas/zone-regions";
import { CANVAS_COLORS } from "@/lib/canvas/palette";
import { onlyZone, type Balance, type HeatEvent, type HeatPoint, type RegionBalance, type ZoneDetail, type ZoneVerdict } from "@/lib/analysis/duel-zones";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { MapViewport } from "./map-viewport";
import { useCanvasUiScale } from "./use-canvas";
import { regionName } from "./zone-list";
import type { MapRadar, ZoneScene } from "./zone-scene";

/** Reach of a tap on a point, before the marker scale. */
const TAP_RADIUS = 28;
/** Under this width (CSS px, zoom included) the positions with 1–3 duels wait for a closer look. */
const SMALL_MAP = 450;
/** Kills from a position before it is filled: one shot doesn't light up all of A. */
const MIN_SHOTS = 2;

export type ZoneMapLayer =
  | { kind: "balance"; balance: Balance; regions: RegionBalance[] }
  | { kind: "zone"; place: string; detail: ZoneDetail; active: HeatEvent | null }
  | { kind: "points"; points: HeatPoint[]; type: "kills" | "deaths"; single: boolean; picked: HeatEvent | null };

interface ZoneMapProps {
  mapName: string;
  radar: MapRadar;
  /** The floor on screen, on a map that shows one at a time. */
  level: string;
  scene: ZoneScene | null;
  layer: ZoneMapLayer;
  hover: string | null;
  onHover: (place: string | null) => void;
  onPlace: (place: string) => void;
  onPoint: (event: HeatEvent | null) => void;
  /** Shown in the middle of an empty map. */
  hint: string | null;
  label: string;
}

/** The radar with one of the three layers of /heatmaps on it. */
export function ZoneMap({ mapName, radar, level, scene, layer, hover, onHover, onPlace, onPoint, hint, label }: ZoneMapProps) {
  const t = useT();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [zoom, setZoom] = useState(1);
  const ui = useCanvasUiScale(canvasRef, zoom);
  /** Canvas units in a CSS pixel: text keeps its size on every screen. */
  const px = useCanvasUiScale(canvasRef, zoom, TOOL_CANVAS_SIZE, 8);
  const small = (TOOL_CANVAS_SIZE / (px * Math.sqrt(zoom))) * zoom < SMALL_MAP;
  const fonts = useCanvasFonts();
  const { config, image, mode } = radar;
  const lower = t("calloutMap.lower");

  const toCanvas = useMemo(() => makeWorldToCanvas(config), [config]);
  const onFloor = useMemo(() => (z: number) => mode !== "switch" || floorOf(config, z) === level, [config, mode, level]);
  const dots = useMemo(
    () => (layer.kind === "points" ? layer.points.filter((p) => onFloor(p.at.z)).map((p) => ({ ...p, ...toCanvas(p.at.x, p.at.y, p.at.z) })) : []),
    [layer, onFloor, toCanvas]
  );
  const shares = layer.kind === "balance" ? layer.balance : null;
  const roomy = useMemo(
    () =>
      scene && shares && clearSpots(scene.areas, scene.spots, new Map(shares.zones.flatMap((z) => (z.place === null ? [] : [[z.place, z.wins + z.losses]]))), scene.placeAt),
    [scene, shares]
  );
  const labels = useRef<Array<{ key: string; box: Box }>>([]);
  const heat = useMemo(() => density(dots, TOOL_CANVAS_SIZE), [dots]);

  // ─── An opened position comes closer ────────────────────
  const place = layer.kind === "zone" ? layer.place : null;
  const detail = layer.kind === "zone" ? layer.detail : null;
  const shots = useMemo(
    () =>
      (detail?.deaths ?? [])
        .filter((d) => onFloor(d.victim.z))
        .map((d) => ({
          death: d,
          from: toCanvas(d.by.x, d.by.y, d.by.z),
          to: toCanvas(d.victim.x, d.victim.y, d.victim.z),
          side: d.side === "CT" ? ("T" as const) : ("CT" as const),
        })),
    [detail, onFloor, toCanvas]
  );
  const close = useMemo(() => {
    const spot = place === null ? undefined : scene?.spots.get(place);
    return cameraOn([...(spot ? [spot] : []), ...shots.flatMap((s) => [s.from, s.to])], TOOL_CANVAS_SIZE);
  }, [place, scene, shots]);
  const [wide, setWide] = useState(false);
  const camera = useCamera(wide || place === null ? WHOLE_MAP : close);
  // The viewer's own zoom gives way to the camera's: a new viewport starts at the whole map.
  const [viewport, setViewport] = useState(0);
  const [seen, setSeen] = useState(place);
  if (seen !== place) {
    setSeen(place);
    setWide(false);
    if (zoom !== 1) setViewport((n) => n + 1);
  }

  useEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    // Shapes are drawn on the map, `camera` closer; text on the canvas, in its own size.
    const { k } = camera;
    const pen = ui / k;
    const view = ({ x, y }: { x: number; y: number }) => ({ x: (x - camera.x) * k, y: (y - camera.y) * k });
    const areaAt = (x: number, y: number) => scene?.placeAt(x / k + camera.x, y / k + camera.y) ?? null;
    const onMap = () => ctx.setTransform(k, 0, 0, k, -camera.x * k, -camera.y * k);
    const onCanvas = () => ctx.resetTransform();
    onCanvas();
    drawRadarBackground(ctx, image, mapName);
    labels.current = [];
    if (hint) return;
    onMap();
    if (image && k > 1) {
      // The picture has twice the canvas' detail: sharp also up close.
      ctx.fillStyle = CANVAS_COLORS.canvas;
      ctx.fillRect(0, 0, TOOL_CANVAS_SIZE, TOOL_CANVAS_SIZE);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(image, 0, 0, TOOL_CANVAS_SIZE, TOOL_CANVAS_SIZE);
    }
    const floor = drawFloorLabel(ctx, config, lower, pen);
    // The buttons cover two corners of the map; other labels keep off them and off the floor's name.
    const covered: Box[] = [[TOOL_CANVAS_SIZE - 52 * px, 0, TOOL_CANVAS_SIZE, 94 * px]];
    if (floor) {
      const at = view(floor);
      covered.push([at.x, at.y, at.x + floor.w * k, at.y + floor.h * k]);
    }
    if (place !== null) covered.push([0, 0, 150 * px, 52 * px]);
    const { areas, regions, spots } = scene ?? { areas: [], regions: [], spots: new Map<string, { x: number; y: number }>() };
    const filled = new Set(areas.map((a) => a.key));
    const outline = (key: string | null, strong: boolean) => {
      const area = areas.find((a) => a.key === key);
      const spot = key === null ? undefined : spots.get(key);
      if (area) outlineZone(ctx, area, strong, pen);
      else if (spot) ringZone(ctx, spot, strong, pen);
    };

    if (layer.kind === "balance") {
      const { zones } = layer.balance;
      const byPlace = new Map(zones.map((z) => [z.place, z]));
      const busiest = Math.max(1, ...zones.map((z) => z.wins + z.losses));
      drawZones(ctx, areas, (key) => {
        const z = byPlace.get(key);
        return z ? balancePaint(z, busiest) : null;
      }, pen);
      outline(hover, false);
      const wanted = zones
        .flatMap((z): Array<ZoneLabel & { n: number }> => {
          const n = z.wins + z.losses;
          const on = z.place === hover;
          if (z.place === null || (small && n < 4 && !on)) return [];
          return [{ key: z.place, value: balanceText(z.wins, z.losses), strong: z.verdict !== null || on, rank: on ? "must" : labelRank(n), verdict: filled.has(z.place) ? null : z.verdict, n }];
        })
        .sort((a, b) => Number(b.rank === "must") - Number(a.rank === "must") || b.n - a.n);
      const tags = layer.regions.flatMap((r): RegionTag[] => {
        const area = regions.find((a) => a.region === r.region);
        // A region of one position is that position: it already has the colour.
        return r.verdict && area && !onlyZone(r) ? [{ area: { ...area, ends: area.ends.map(view) }, verdict: r.verdict, text: `${regionName(t, r.region)} ${balanceText(r.wins, r.losses)}` }] : [];
      });
      outlineRegions(ctx, tags, pen);
      onCanvas();
      const at = new Map([...(roomy ?? spots)].map(([key, p]) => [key, view(p)]));
      const boxes = drawRegionTags(ctx, tags, wanted.flatMap((l) => at.get(l.key) ?? []), covered, px, fonts.names);
      labels.current = drawZoneLabels(ctx, at, wanted, px, fonts, areaAt, k, { covered: [...covered, ...boxes] });
      return;
    }

    if (layer.kind === "zone") {
      const { detail, active } = layer;
      const most = Math.max(MIN_SHOTS * 2, ...detail.from.map((f) => f.here));
      const sides = new Set(detail.deaths.map((d) => d.side));
      // One side shoots: its colour. Both halves together: neutral.
      const colour = sides.size === 1 ? SIDE_COLOUR[sides.has("CT") ? "T" : "CT"] : CANVAS_COLORS.textSecondary;
      const here = new Map(detail.from.map((f) => [f.place, f.here]));
      drawZones(ctx, areas, (key) => {
        const n = here.get(key) ?? 0;
        return n >= MIN_SHOTS ? { colour, alpha: 0.08 + (0.34 * n) / most } : key === layer.place ? { colour: CANVAS_COLORS.textSecondary, alpha: 0.25 } : null;
      }, pen);
      outline(layer.place, true);
      const at = active ? shots.findIndex((s) => s.death === active) : -1;
      drawShots(ctx, shots, at < 0 ? null : at, pen);
      onCanvas();
      const spotsNow = new Map([...spots].map(([key, p]) => [key, view(p)]));
      const own = spotsNow.get(layer.place);
      // Over the ring, not in it: the shots end there.
      const ring: Box[] = [];
      if (own && !filled.has(layer.place)) {
        const r = RING * k + 3 * px;
        ring.push([own.x - r, own.y - r, own.x + r, own.y + r]);
        spotsNow.set(layer.place, { x: own.x, y: own.y - r - 14 * px });
      }
      const wanted: ZoneLabel[] = detail.from.flatMap((f) => (f.place === null || f.place === layer.place ? [] : [{ key: f.place, value: String(f.here), strong: false, rank: f.here >= MIN_SHOTS ? "must" : "last" }]));
      // One unit on this map: kills from there. The share of duels won is in the column.
      const inside = here.get(layer.place);
      const blocked = shots.flatMap((s) => [s.from, s.to]).map((p): Box => {
        const { x, y } = view(p);
        return [x - 6 * ui, y - 6 * ui, x + 6 * ui, y + 6 * ui];
      });
      labels.current = drawZoneLabels(ctx, spotsNow, [{ key: layer.place, value: inside ? String(inside) : "", strong: true, rank: "must" }, ...wanted], px, fonts, areaAt, k, { blocked: [...blocked, ...ring], covered });
      return;
    }

    drawHeatmapLayer(ctx, heat);
    if (layer.single) {
      for (const p of dots) {
        if (layer.type === "deaths") mark(ctx, p.x, p.y, 4 * pen, SIDE_COLOUR[p.side], pen);
        else dot(ctx, p.x, p.y, 4.5 * pen, SIDE_COLOUR[p.side], pen);
        if (!p.event.hs) continue;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 7.5 * pen, 0, Math.PI * 2);
        ctx.strokeStyle = CANVAS_COLORS.textPrimary;
        ctx.lineWidth = 1.5 * pen;
        ctx.stroke();
      }
    }
    const picked = dots.find((p) => p.event === layer.picked);
    if (picked) {
      ctx.beginPath();
      ctx.arc(picked.x, picked.y, 14 * pen, 0, Math.PI * 2);
      ctx.strokeStyle = CANVAS_COLORS.accent;
      ctx.lineWidth = 3.5 * pen;
      ctx.stroke();
    }
  }, [image, config, mapName, lower, hint, scene, roomy, layer, place, hover, ui, px, small, fonts, dots, shots, heat, camera, viewport, t]);

  /** The label first: a position under another one can only be reached by it. */
  const placeAt = (x: number, y: number) =>
    labels.current.find(({ box }) => x >= box[0] && x <= box[2] && y >= box[1] && y <= box[3])?.key ??
    scene?.placeAt(x / camera.k + camera.x, y / camera.k + camera.y) ??
    null;

  const tap = ({ x, y }: { x: number; y: number }) => {
    if (layer.kind !== "points") {
      const place = placeAt(x, y);
      if (place) onPlace(place);
      return;
    }
    let best: HeatEvent | null = null;
    let reach = TAP_RADIUS * ui;
    for (const p of dots) {
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < reach) {
        reach = d;
        best = p.event;
      }
    }
    onPoint(best);
  };

  return (
    <>
      <div className="grow bg-[var(--canvas)]">
        <div
          // Legend and all of the map on one screen, also on a low laptop display;
          // next to a long list of deaths the map stays in view.
          className={cn("mx-auto max-w-[max(320px,calc(100dvh-272px))] @[60rem]/studio:sticky @[60rem]/studio:top-0", hover && layer.kind !== "points" && "[&_canvas]:cursor-pointer")}
          onPointerMove={(e) => {
            if (e.pointerType !== "mouse" || layer.kind === "points" || !canvasRef.current) return;
            const box = canvasRef.current.getBoundingClientRect();
            const k = TOOL_CANVAS_SIZE / box.width;
            const place = placeAt((e.clientX - box.left) * k, (e.clientY - box.top) * k);
            if (place !== hover) onHover(place);
          }}
          onPointerLeave={() => hover && onHover(null)}
        >
          <MapViewport key={viewport} canvasRef={canvasRef} size={TOOL_CANVAS_SIZE} onTap={tap} onZoomChange={setZoom} label={label} className="rounded-none border-0 shadow-none">
            {hint && <p className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-[var(--text-tertiary)]">{hint}</p>}
            {place !== null && close.k > 1 && (
              <button
                type="button"
                onClick={() => setWide(!wide)}
                className="absolute left-2 top-2 flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--glass-bg)] px-2.5 text-xs font-semibold text-[var(--text-secondary)] backdrop-blur-md transition-colors hover:text-[var(--text-primary)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11"
              >
                {wide ? <ZoomIn className="h-4 w-4" aria-hidden /> : <Maximize2 className="h-4 w-4" aria-hidden />}
                {t(wide ? "calloutMap.zoomIn" : "heatmaps.wholeMap")}
              </button>
            )}
          </MapViewport>
        </div>
      </div>
      <Legend layer={layer} top={heat.top} drawn={scene?.spots} />
    </>
  );
}

/** Only what is on the map right now. */
function Legend({ layer, top, drawn }: { layer: ZoneMapLayer; top: number; drawn: ReadonlyMap<string, unknown> | undefined }) {
  const t = useT();
  const box = (className: string) => <span aria-hidden className={cn("h-3 w-3 shrink-0 rounded-[3px]", className)} />;
  const item = "flex items-center gap-1.5";
  const zones = layer.kind === "balance" ? layer.balance.zones.filter((z) => z.place !== null && drawn?.has(z.place)) : [];
  const outlined = layer.kind === "balance" ? layer.regions.filter((r) => !onlyZone(r)) : [];
  const has = (list: ReadonlyArray<{ verdict: ZoneVerdict }>, verdict: ZoneVerdict) => list.some((z) => z.verdict === verdict);
  const sides = layer.kind === "points" ? (["CT", "T"] as const).filter((s) => layer.points.some((p) => p.side === s)) : [];
  return (
    <div className="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-1 border-t border-[var(--border)] bg-[var(--surface-1)] px-3 py-2 text-xs text-[var(--text-secondary)] sm:px-5 @[60rem]/studio:sticky @[60rem]/studio:bottom-0">
      {has(zones, "bad") && <span className={item}>{box("bg-[var(--mistake)] opacity-70")}{t("heatmaps.zoneBelow")}</span>}
      {has(outlined, "bad") && <span className={item}>{box("border-2 border-[var(--mistake)]")}{t("heatmaps.regionBelow")}</span>}
      {has(zones, "good") && <span className={item}>{box("bg-[var(--good)] opacity-70")}{t("heatmaps.zoneAbove")}</span>}
      {has(outlined, "good") && <span className={item}>{box("border-2 border-[var(--good)]")}{t("heatmaps.regionAbove")}</span>}
      {has(zones, null) && <span className={item}>{box("bg-[var(--text-secondary)] opacity-60")}{t("heatmaps.busier")}</span>}
      {layer.kind === "zone" && layer.detail.losses > 0 && (
        <>
          <span className={item}>
            <svg viewBox="0 0 12 12" className="h-3 w-3" aria-hidden><circle cx="6" cy="6" r="4" fill="currentColor" /></svg>
            {t("heatmaps.shooter")}
          </span>
          <span className={item}>
            <svg viewBox="0 0 12 12" className="h-3 w-3" aria-hidden><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="2.5" /></svg>
            {t("heatmaps.victim")}
          </span>
          <span className={item}>{box("bg-[var(--ct-blue)]")}CT</span>
          <span className={item}>{box("bg-[var(--t-gold)]")}T</span>
          <span>{t("heatmaps.killsFrom")}</span>
        </>
      )}
      {layer.kind === "points" && (
        <>
          <span className={cn(item, "font-mono tabular-nums")}>
            1<span className="h-2.5 w-24 rounded-full" style={{ background: HEATMAP_LEGEND_GRADIENT }} />
            {top}
            <span className="font-sans">{t("heatmaps.scale")}</span>
          </span>
          {layer.single && (
            <>
              {sides.map((s) => (
                <span key={s} className={item}>
                  {box(s === "CT" ? "bg-[var(--ct-blue)]" : "bg-[var(--t-gold)]")}
                  {s}
                </span>
              ))}
              {layer.points.some((p) => p.event.hs) && <span className={item}>{box("rounded-full border border-[var(--text-primary)]")}{t("heatmaps.ring")}</span>}
            </>
          )}
        </>
      )}
    </div>
  );
}

const MOVE_MS = 220;

/** Follows `target` in a short move, at once for those who asked for less motion. */
function useCamera(target: Camera): Camera {
  const [camera, setCamera] = useState(target);
  const now = useRef(camera);
  useEffect(() => {
    const from = now.current;
    if (from.k === target.k && from.x === target.x && from.y === target.y) return;
    const ms = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : MOVE_MS;
    const start = performance.now();
    let id = requestAnimationFrame(function step(time) {
      const p = ms > 0 ? Math.min(1, Math.max(0, (time - start) / ms)) : 1;
      const mix = (a: number, b: number) => (p === 1 ? b : a + (b - a) * (1 - (1 - p) ** 3));
      now.current = { k: mix(from.k, target.k), x: mix(from.x, target.x), y: mix(from.y, target.y) };
      setCamera(now.current);
      if (p < 1) id = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(id);
  }, [target]);
  return camera;
}

/** The page's own fonts for the canvas, again once they have loaded. */
function useCanvasFonts() {
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let live = true;
    void document.fonts?.ready.then(() => live && setLoaded(true));
    return () => {
      live = false;
    };
  }, []);
  return useMemo(() => {
    const css = typeof window === "undefined" ? null : getComputedStyle(document.documentElement);
    const get = (name: string, fallback: string) => css?.getPropertyValue(name).trim() || fallback;
    return { names: get("--font-chakra-petch", "sans-serif"), numbers: get("--font-geist-mono", "monospace") };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new object after loading repaints the canvas
  }, [loaded]);
}
