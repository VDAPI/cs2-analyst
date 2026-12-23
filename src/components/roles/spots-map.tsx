"use client";

import { useEffect, useRef, useState } from "react";
import { Panel } from "@/components/studio";
import { Segmented } from "@/components/tools/segmented";
import { InfoPopover } from "@/components/ui";
import { MapViewport } from "@/components/maps/map-viewport";
import { useCanvasUiScale, useRadarImage } from "@/components/maps/use-canvas";
import { CANVAS_COLORS } from "@/lib/canvas/palette";
import { drawFloorLabel, drawRadarBackground, makeWorldToCanvas, TOOL_CANVAS_SIZE, type RadarConfig } from "@/lib/canvas/radar";
import { radarCrop } from "@/lib/studio/radar-crop";
import type { SpotArea } from "@/lib/roles/vs-pro";
import { useT } from "@/lib/i18n/client";
import { MonoNumbers } from "./vs-pro-mono";

/** `--accent-hover`: violet that stays readable as text on the label. */
const ACCENT_TEXT = "#B08CFF";

/** Circle radius on the 1024 px canvas: the area grows with the share of rounds. */
const radius = (share: number) => 7 * Math.sqrt(share);

/** The drawn part of the radar as a square, so the map fills the frame. */
function squareCrop(mapRaw: string) {
  const c = radarCrop(mapRaw);
  const side = Math.min(TOOL_CANVAS_SIZE, Math.max(c.w, c.h) + 40);
  const start = (from: number, length: number) => Math.min(TOOL_CANVAS_SIZE - side, Math.max(0, from + length / 2 - side / 2));
  return { x: start(c.x, c.w), y: start(c.y, c.h), k: TOOL_CANVAS_SIZE / side };
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** One side of the map: its circles, and why a side of the comparison isn't drawn. */
export interface SpotsView {
  side: "CT" | "T";
  /** Whose rings these are: "Pro (anchor)", "Pro" or a player's name. */
  themLabel: string;
  /** "20 występów" of a pool, "3 mecze" of one player. */
  themSample: string;
  /** "4 mecze": the player's matches on this map and side. */
  matches: string;
  areas: SpotArea[];
  youFew: boolean;
  /** "few" = too few matches, "rank" = a rank's positions aren't compared. */
  them: "shown" | "few" | "rank";
}

/**
 * "Pozycje po 20 s". T and CT stand in different places, so the map always
 * shows one side; with both sides selected on the screen the small switch in
 * the panel's bar changes this map only.
 */
export function SpotsPanel({
  mapRaw,
  mapName,
  mapConfig,
  views,
}: {
  mapRaw: string;
  mapName: string;
  mapConfig: RadarConfig | null;
  /** CT first. */
  views: SpotsView[];
}) {
  const t = useT();
  const [side, setSide] = useState(() => (views.find((v) => v.areas.length > 0) ?? views[0]).side);
  const view = views.find((v) => v.side === side) ?? views[0];
  const { themLabel } = view;
  const showThem = view.them === "shown";
  const top = view.areas[0];
  const shares = top && (
    <>
      {!view.youFew && <span className="text-[var(--accent-hover)]">{top.mine}%</span>}
      {showThem && <span className="text-[var(--accent-2)]">{top.them}%</span>}
    </>
  );
  const why = view.them === "rank" ? t("vsPro.positions.onlyPros") : view.them === "few" ? t("vsPro.tooFew", { who: themLabel }) : null;
  const where = (
    <>
      {mapName} · <span className={view.side === "CT" ? "text-[var(--ct-blue)]" : "text-[var(--t-gold)]"}>{view.side}</span>
    </>
  );
  return (
    <Panel
      id="vspro.map"
      title={t("vsPro.positions.title")}
      summary={
        <>
          {top?.place && <span className="truncate font-sans font-normal text-[var(--text-secondary)]">{top.place}</span>}
          {shares}
        </>
      }
      stripSummary={shares}
      actions={
        <>
          <span className="whitespace-nowrap text-[13px] text-[var(--text-secondary)] max-sm:hidden">
            {where} · {view.matches}
          </span>
          <span className="ml-auto flex items-center gap-2">
            {views.length > 1 && (
              <Segmented
                size="sm"
                className="rounded-none border-0 bg-transparent p-0 [&>button]:max-md:min-h-11 [&>button]:max-md:min-w-11"
                label={t("vsPro.positions.side")}
                value={view.side}
                onChange={setSide}
                options={[
                  { value: "T", label: "T", tone: "t" },
                  { value: "CT", label: "CT", tone: "ct" },
                ]}
              />
            )}
            <InfoPopover label={t("vsPro.positions.how")}>
              <p>{t("vsPro.positions.info")}</p>
              {view.them === "rank" && <p className="mt-2">{t("vsPro.positions.whyPros")}</p>}
            </InfoPopover>
          </span>
        </>
      }
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2.5 text-xs text-[var(--text-secondary)] sm:px-5" data-testid="vs-pro-map-legend">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--accent)]" aria-hidden />
          {view.youFew ? t("vsPro.tooFew", { who: t("vsPro.you") }) : t("vsPro.you")}
          <span className="whitespace-nowrap sm:hidden [&>span]:text-xs">· <MonoNumbers text={view.matches} /></span>
        </span>
        {showThem && (
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full border-2 border-[var(--accent-2)]" aria-hidden />
            <span className="truncate">{themLabel}</span>
            <span className="whitespace-nowrap [&>span]:text-xs">· <MonoNumbers text={view.themSample} /></span>
          </span>
        )}
        {why && <span className="text-[var(--text-tertiary)]">{why}</span>}
        <span className="ml-auto whitespace-nowrap sm:hidden">{where}</span>
      </div>
      <SpotsMap mapRaw={mapRaw} mapName={mapName} mapConfig={mapConfig} areas={view.areas} showYou={!view.youFew} showThem={showThem} />
      {/* The canvas in words, for screen readers. */}
      <ul className="sr-only">
        {view.areas.filter((a) => a.place).map((a) => (
          <li key={a.place}>
            {a.place}: {[...(view.youFew ? [] : [`${t("vsPro.you")} ${a.mine}%`]), ...(showThem ? [`${themLabel} ${a.them}%`] : [])].join(", ")}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/**
 * Setup spots 20 s after freeze end, one circle per callout: the player's
 * share of rounds is the violet disc, the pro's share a lime ring drawn on
 * top, so neither hides the other.
 */
function SpotsMap({
  mapRaw,
  mapName,
  mapConfig,
  areas,
  showYou,
  showThem,
}: {
  mapRaw: string;
  mapName: string;
  mapConfig: RadarConfig | null;
  areas: SpotArea[];
  /** False when the player has too few matches here. */
  showYou: boolean;
  /** False when there is nobody to compare with: no rings, no second number. */
  showThem: boolean;
}) {
  const t = useT();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [zoom, setZoom] = useState(1);
  const radar = useRadarImage(mapConfig?.radarImage ?? `/maps/${mapRaw}_radar.png`);
  const ui = useCanvasUiScale(canvasRef, zoom);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    const crop = squareCrop(mapRaw);
    ctx.setTransform(crop.k, 0, 0, crop.k, -crop.x * crop.k, -crop.y * crop.k);
    drawRadarBackground(ctx, radar, mapName);
    drawFloorLabel(ctx, mapConfig, t("calloutMap.lower"), ui / crop.k);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const toCanvas = makeWorldToCanvas(mapConfig);
    const placed = areas.map((a) => {
      const p = toCanvas(a.x, a.y, a.z);
      return { ...a, p: { x: (p.x - crop.x) * crop.k, y: (p.y - crop.y) * crop.k } };
    });
    ctx.save();

    // Yours first, the comparison's rings over them.
    for (const { p, mine } of placed) {
      if (mine <= 0) continue;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius(mine), 0, Math.PI * 2);
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = CANVAS_COLORS.accent;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.lineWidth = 2 * ui;
      ctx.strokeStyle = CANVAS_COLORS.accent;
      ctx.stroke();
    }
    if (showThem) {
      for (const { p, them } of placed) {
        if (them <= 0) continue;
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius(them), 0, Math.PI * 2);
        ctx.lineWidth = 6 * ui;
        ctx.strokeStyle = CANVAS_COLORS.canvas;
        ctx.stroke();
        ctx.lineWidth = 3 * ui;
        ctx.strokeStyle = CANVAS_COLORS.accent2;
        ctx.stroke();
      }
    }

    // Labels: callout, your share, theirs; above or below the circle, wherever nothing is covered.
    const size = 17 * ui;
    const h = size * 1.6;
    const pad = 9 * ui;
    const gap = 8 * ui;
    // The zoom buttons sit over the top right corner.
    const px = TOOL_CANVAS_SIZE / (ctx.canvas.clientWidth || TOOL_CANVAS_SIZE);
    const buttons = { x: TOOL_CANVAS_SIZE - 54 * px, y: 0, w: 54 * px, h: 96 * px };
    const circles: Box[] = placed.map(({ p, mine, them }) => {
      const r = radius(Math.max(mine, showThem ? them : 0));
      return { x: p.x - r, y: p.y - r, w: r * 2, h: r * 2 };
    });
    const css = getComputedStyle(ctx.canvas);
    const nameFont = `600 ${size}px ${css.fontFamily}`;
    const numFont = `600 ${size}px ${css.getPropertyValue("--font-geist-mono").trim() || "monospace"}`;
    const taken = [...circles, buttons];
    placed.forEach(({ p, place, mine, them }, i) => {
      const parts = [
        ...(place ? [{ text: place, font: nameFont, color: CANVAS_COLORS.textPrimary }] : []),
        ...(showYou ? [{ text: `${mine}%`, font: numFont, color: ACCENT_TEXT }] : []),
        ...(showThem ? [{ text: `${them}%`, font: numFont, color: CANVAS_COLORS.accent2 }] : []),
      ].map((part) => {
        ctx.font = part.font;
        return { ...part, w: ctx.measureText(part.text).width };
      });
      const w = parts.reduce((a, b) => a + b.w, 0) + gap * (parts.length - 1) + pad * 2;
      const own = circles[i];
      const near = 5 * ui;
      const clampX = (x: number) => Math.min(TOOL_CANVAS_SIZE - w - 4, Math.max(4, x));
      const xs = [p.x - w / 2, own.x, own.x + own.w - w].map(clampX);
      const options: Box[] = [
        ...xs.map((x) => ({ x, y: own.y - h - near, w, h })),
        ...xs.map((x) => ({ x, y: own.y + own.h + near, w, h })),
        { x: clampX(own.x + own.w + near), y: p.y - h / 2, w, h },
        { x: clampX(own.x - w - near), y: p.y - h / 2, w, h },
      ];
      const covered = (b: Box) => taken.filter((o) => overlaps(b, o)).length + (b.y < 0 || b.y + h > TOOL_CANVAS_SIZE ? 9 : 0);
      const box = options.reduce((best, b) => (covered(b) < covered(best) ? b : best));
      taken.push(box);
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = CANVAS_COLORS.surface1;
      ctx.beginPath();
      ctx.roundRect(box.x, box.y, box.w, box.h, 6 * ui);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.lineWidth = 1 * ui;
      ctx.strokeStyle = CANVAS_COLORS.axis;
      ctx.stroke();
      ctx.textBaseline = "middle";
      let at = box.x + pad;
      for (const part of parts) {
        ctx.font = part.font;
        ctx.fillStyle = part.color;
        ctx.fillText(part.text, at, box.y + h / 2 + size * 0.05);
        at += part.w + gap;
      }
    });
    ctx.restore();
  }, [radar, mapConfig, mapRaw, mapName, areas, showYou, showThem, ui, t]);

  return (
    <div className="grid grow justify-items-center content-start bg-[var(--canvas)]">
      <MapViewport
        onZoomChange={setZoom}
        canvasRef={canvasRef}
        size={TOOL_CANVAS_SIZE}
        label={t("vsPro.positions.label", { map: mapName })}
        className="max-w-[max(20rem,calc(100dvh-220px))] rounded-none border-0 shadow-none"
      />
    </div>
  );
}
