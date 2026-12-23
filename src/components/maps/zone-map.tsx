"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { TOOL_CANVAS_SIZE, drawEmptyHint, drawFloorLabel, drawRadarBackground, floorOf, makeWorldToCanvas } from "@/lib/canvas/radar";
import { density, drawHeatmapLayer, HEATMAP_LEGEND_GRADIENT } from "@/lib/canvas/heatmap-layer";
import {
  balancePaint,
  balanceText,
  dot,
  drawShots,
  drawZoneLabels,
  drawZones,
  mark,
  outlineZone,
  SIDE_COLOUR,
  type ZoneArea,
  type ZoneLabel,
} from "@/lib/canvas/zone-balance";
import { CANVAS_COLORS } from "@/lib/canvas/palette";
import type { Balance, HeatEvent, HeatPoint, ZoneDetail } from "@/lib/analysis/duel-zones";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { MapViewport } from "./map-viewport";
import { useCanvasUiScale } from "./use-canvas";
import type { MapRadar } from "./zone-scene";

/** Reach of a tap on a point, before the marker scale. */
const TAP_RADIUS = 28;

export type ZoneMapLayer =
  | { kind: "balance"; balance: Balance }
  | { kind: "zone"; place: string; detail: ZoneDetail; active: HeatEvent | null }
  | { kind: "points"; points: HeatPoint[]; type: "kills" | "deaths"; single: boolean; picked: HeatEvent | null };

interface ZoneMapProps {
  mapName: string;
  radar: MapRadar;
  /** The floor on screen, on a map that shows one at a time. */
  level: string;
  scene: { areas: ZoneArea[]; placeAt: (x: number, y: number) => string | null } | null;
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
  const fonts = useCanvasFonts();
  const { config, image, mode } = radar;
  const lower = t("calloutMap.lower");

  const toCanvas = useMemo(() => makeWorldToCanvas(config), [config]);
  const onFloor = useMemo(() => (z: number) => mode !== "switch" || floorOf(config, z) === level, [config, mode, level]);
  const dots = useMemo(
    () => (layer.kind === "points" ? layer.points.filter((p) => onFloor(p.at.z)).map((p) => ({ ...p, ...toCanvas(p.at.x, p.at.y, p.at.z) })) : []),
    [layer, onFloor, toCanvas]
  );
  const heat = useMemo(() => density(dots, TOOL_CANVAS_SIZE), [dots]);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    drawRadarBackground(ctx, image, mapName);
    drawFloorLabel(ctx, config, lower, ui);
    if (hint) return drawEmptyHint(ctx, hint);
    const areas = scene?.areas ?? [];
    const outline = (key: string | null, strong: boolean) => {
      const area = areas.find((a) => a.key === key);
      if (area) outlineZone(ctx, area, strong, ui);
    };

    if (layer.kind === "balance") {
      const { zones } = layer.balance;
      const byPlace = new Map(zones.map((z) => [z.place, z]));
      const busiest = Math.max(1, ...zones.map((z) => z.wins + z.losses));
      drawZones(ctx, areas, (key) => {
        const z = byPlace.get(key);
        return z ? balancePaint(z, busiest) : null;
      }, ui);
      outline(hover, false);
      const labels = zones
        .flatMap((z): Array<ZoneLabel & { n: number }> =>
          z.place === null ? [] : [{ key: z.place, value: balanceText(z.wins, z.losses), strong: z.verdict !== null || z.place === hover, quiet: z.wins + z.losses < 4, n: z.wins + z.losses }]
        )
        .sort((a, b) => Number(b.strong) - Number(a.strong) || b.n - a.n);
      drawZoneLabels(ctx, areas, labels, ui, fonts);
      return;
    }

    if (layer.kind === "zone") {
      const { place, detail, active } = layer;
      const most = Math.max(1, ...detail.from.map((f) => f.here));
      const sides = new Set(detail.deaths.map((d) => d.side));
      // One side shoots: its colour. Both halves together: neutral.
      const colour = sides.size === 1 ? SIDE_COLOUR[sides.has("CT") ? "T" : "CT"] : CANVAS_COLORS.textSecondary;
      const here = new Map(detail.from.map((f) => [f.place, f.here]));
      drawZones(ctx, areas, (key) => {
        const n = here.get(key);
        return n ? { colour, alpha: 0.12 + (0.38 * n) / most } : key === place ? { colour: CANVAS_COLORS.textSecondary, alpha: 0.25 } : null;
      }, ui);
      outline(place, true);
      const shown = detail.deaths.filter((d) => onFloor(d.victim.z));
      const shots = shown.map((d) => ({
        from: toCanvas(d.by.x, d.by.y, d.by.z),
        to: toCanvas(d.victim.x, d.victim.y, d.victim.z),
        side: d.side === "CT" ? ("T" as const) : ("CT" as const),
      }));
      const at = active ? shown.indexOf(active) : -1;
      drawShots(ctx, shots, at < 0 ? null : at, ui);
      const labels: ZoneLabel[] = detail.from.flatMap((f) => (f.place === null || f.place === place ? [] : [{ key: f.place, value: String(f.here), strong: true }]));
      // One unit on this map: kills from there. The share of duels won is in the column.
      const inside = here.get(place);
      drawZoneLabels(ctx, areas, [{ key: place, value: inside ? String(inside) : "", strong: true }, ...labels], ui, fonts);
      return;
    }

    drawHeatmapLayer(ctx, heat);
    if (layer.single) {
      for (const p of dots) {
        if (layer.type === "deaths") mark(ctx, p.x, p.y, 4 * ui, SIDE_COLOUR[p.side], ui);
        else dot(ctx, p.x, p.y, 4.5 * ui, SIDE_COLOUR[p.side], ui);
        if (!p.event.hs) continue;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 7.5 * ui, 0, Math.PI * 2);
        ctx.strokeStyle = CANVAS_COLORS.textPrimary;
        ctx.lineWidth = 1.5 * ui;
        ctx.stroke();
      }
    }
    const picked = dots.find((p) => p.event === layer.picked);
    if (picked) {
      ctx.beginPath();
      ctx.arc(picked.x, picked.y, 14 * ui, 0, Math.PI * 2);
      ctx.strokeStyle = CANVAS_COLORS.accent;
      ctx.lineWidth = 3.5 * ui;
      ctx.stroke();
    }
  }, [image, config, mapName, lower, hint, scene, layer, hover, ui, fonts, dots, heat, toCanvas, onFloor]);

  const tap = ({ x, y }: { x: number; y: number }) => {
    if (layer.kind !== "points") {
      const place = scene?.placeAt(x, y);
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
          // next to a long list of deaths the map stays in view (-6: the shell's padding).
          className={cn("mx-auto max-w-[max(320px,calc(100dvh-272px))] @[60rem]/studio:sticky @[60rem]/studio:-top-6", hover && layer.kind !== "points" && "[&_canvas]:cursor-pointer")}
          onPointerMove={(e) => {
            if (e.pointerType !== "mouse" || layer.kind === "points" || !canvasRef.current) return;
            const box = canvasRef.current.getBoundingClientRect();
            const k = TOOL_CANVAS_SIZE / box.width;
            const place = scene?.placeAt((e.clientX - box.left) * k, (e.clientY - box.top) * k) ?? null;
            if (place !== hover) onHover(place);
          }}
          onPointerLeave={() => hover && onHover(null)}
        >
          <MapViewport canvasRef={canvasRef} size={TOOL_CANVAS_SIZE} onTap={tap} onZoomChange={setZoom} label={label} className="rounded-none border-0 shadow-none" />
        </div>
      </div>
      <Legend layer={layer} top={heat.top} />
    </>
  );
}

/** Only what is on the map right now. */
function Legend({ layer, top }: { layer: ZoneMapLayer; top: number }) {
  const t = useT();
  const box = (className: string) => <span aria-hidden className={cn("h-3 w-3 shrink-0 rounded-[3px]", className)} />;
  const item = "flex items-center gap-1.5";
  return (
    <div className="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-1 border-t border-[var(--border)] bg-[var(--surface-1)] px-3 py-2 text-xs text-[var(--text-secondary)] sm:px-5 @[60rem]/studio:sticky @[60rem]/studio:-bottom-6">
      {layer.kind === "balance" && (
        <>
          {layer.balance.zones.some((z) => z.verdict) ? (
            <>
              <span className={item}>{box("bg-[var(--mistake)] opacity-70")}{t("heatmaps.worse")}</span>
              <span className={item}>{box("bg-[var(--good)] opacity-70")}{t("heatmaps.better")}</span>
              <span className={item}>{box("bg-[var(--text-secondary)] opacity-50")}{t("heatmaps.same")}</span>
            </>
          ) : (
            layer.balance.zones.some((z) => z.place !== null) && <span className={item}>{box("bg-[var(--text-secondary)] opacity-60")}{t("heatmaps.busier")}</span>
          )}
        </>
      )}
      {layer.kind === "zone" && (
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
              <span className={item}>{box("bg-[var(--ct-blue)]")}CT</span>
              <span className={item}>{box("bg-[var(--t-gold)]")}T</span>
              <span className={item}>{box("rounded-full border border-[var(--text-primary)]")}{t("heatmaps.ring")}</span>
            </>
          )}
        </>
      )}
    </div>
  );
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
