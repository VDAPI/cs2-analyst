"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Maximize2, ZoomIn } from "lucide-react";
import { useRadarImage } from "@/components/maps/use-canvas";
import { drawBoardItems, hasAction, nadeCallouts, nadeLeft, planLabels, playClock, playFrame, spreadTokens, stepMs, thrownIn, tokenGap, tokenNumbers, type BoardLabels, type PlayFrame } from "@/lib/canvas/board-draw";
import { pageFont } from "@/lib/canvas/page-font";
import { CANVAS_COLORS } from "@/lib/canvas/palette";
import type { RadarConfig } from "@/lib/canvas/radar";
import { clockText, type BoardItem, type BoardSide, type BoardStep, type XY } from "@/lib/team/board";
import { placeAt, type BoardPlace } from "@/lib/team/board-place-name";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { SMALL_MAP, WHOLE, between, closeUp, fitSize, placeMap, type View } from "./board-camera";

/** What the pointer does on the map; positions are board coordinates, `tol` is a fingertip in them. */
export interface StageInput {
  /** Would a touch here be for the board? No = it may scroll the page. */
  grabs: (p: XY, tol: number) => boolean;
  /** False leaves the gesture to panning. */
  down: (p: XY, tol: number) => boolean;
  move: (p: XY) => void;
  up: (p: XY) => void;
  cancel: () => void;
}

export interface StageView {
  /** Board point → pixels inside the stage. */
  toPx: (p: XY) => { x: number; y: number };
  width: number;
  height: number;
}

/** Playback from the shown step to step `to`; past the last step plays that step's own action. */
export interface StageRun {
  to: number;
}

interface BoardStageProps {
  config: RadarConfig | null;
  mapName: string;
  steps: BoardStep[];
  step: number;
  ours: BoardSide | null;
  places: BoardPlace[];
  label: string;
  selectedId?: string | null;
  draft?: BoardItem | null;
  run?: StageRun | null;
  onStep?: (step: number) => void;
  onEnd?: () => void;
  input?: StageInput;
  /** Bigger marks for a room looking at one screen. */
  big?: boolean;
  /** Cross-hair instead of the hand. */
  precise?: boolean;
  overlay?: (view: StageView) => React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}

const MAX_ZOOM = 6;
const HOLD_MS = 900;

interface PaintOptions {
  config: RadarConfig | null;
  mapName: string;
  radar: HTMLImageElement | null;
  steps: BoardStep[];
  step: number;
  ours: BoardSide | null;
  places: BoardPlace[];
  size: number;
  ui: number;
  frame?: PlayFrame | null;
  selectedId?: string | null;
  draft?: BoardItem | null;
  /** The part of the board that is visible, in pixels from the radar's corner: names stay inside. */
  visible?: { x: number; y: number; w: number; h: number };
}

/** Draws one step with the radar's corner at the context's origin; the PNG export uses it too. */
export function paintBoard(ctx: CanvasRenderingContext2D, o: PaintOptions & { labels?: BoardLabels }) {
  const { size, step, steps } = o;
  if (o.radar) {
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(o.radar, 0, 0, size, size);
  } else {
    ctx.fillStyle = CANVAS_COLORS.grid;
    ctx.font = `700 ${size * 0.06}px ${pageFont("display")}`;
    ctx.textAlign = "center";
    ctx.fillText(o.mapName.toUpperCase(), size / 2, size / 2);
  }
  const own = steps[step].items;
  const items = [...spreadTokens(o.frame?.items ?? own, tokenGap(size, o.ui)), ...(o.draft ? [o.draft] : [])];
  const nades = own.filter((i) => i.kind === "util");
  const left = leftOf(steps, step);
  const thrown = new Set(nades.filter((n) => thrownIn(steps, step, n.id)).map((n) => n.id));
  if (o.draft) thrown.add(o.draft.id);
  drawBoardItems(ctx, items, {
    size,
    ui: o.ui,
    unitPx: unitPxOf(o.config, size),
    ours: o.ours,
    selectedId: o.selectedId,
    numbers: tokenNumbers(steps),
    thrown,
    flying: o.frame?.flying,
    left,
    callouts: nadeCallouts(nades, placesOf(own, o.places), left),
    labels: o.labels ?? labelsOf(o),
    playing: !!o.frame,
  });
}

const unitPxOf = (config: RadarConfig | null, size: number) => (config ? size / (config.scale * config.width) : size / 5120);

/** Seconds left of the smokes and fires thrown earlier. */
const leftOf = (steps: BoardStep[], step: number) =>
  new Map(steps[step].items.flatMap((i) => { const s = i.kind === "util" ? nadeLeft(steps, step, i) : null; return s == null ? [] : [[i.id, s] as const]; }));

const placesOf = (items: BoardItem[], places: BoardPlace[]) =>
  new Map(items.flatMap((i) => { const name = i.kind === "util" && placeAt(places, [i.x, i.y]); return name ? [[i.id, name] as const] : []; }));

function labelsOf({ config, steps, step, places, size, ui, visible }: Pick<PaintOptions, "config" | "steps" | "step" | "places" | "size" | "ui" | "visible">): BoardLabels {
  const left = leftOf(steps, step);
  // What is gone is only a trace: it needs no room.
  const items = spreadTokens(steps[step].items, tokenGap(size, ui)).filter((i) => left.get(i.id) !== 0);
  const callouts = nadeCallouts(items.filter((i) => i.kind === "util"), placesOf(items, places), left);
  return planLabels(items, callouts, { size, ui, unitPx: unitPxOf(config, size), visible: visible ?? { x: 0, y: 0, w: size, h: size } });
}

/**
 * The map of a tactic: as large as its box allows, wheel or pinch to zoom, drag
 * the floor to move it, and the playback between steps. Editing comes in
 * through `input`; without it the stage only shows.
 */
export function BoardStage({ config, mapName, steps, step, ours, places, label, selectedId, draft, run, onStep, onEnd, input, big, precise, overlay, children, className }: BoardStageProps) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [rect, setRect] = useState({ w: 0, h: 0 });
  /** Where the viewer moved the map to; null = the step's own view. */
  const [held, setHeld] = useState<View | null>(null);
  /** On a small map: all of it instead of the close-ups. */
  const [whole, setWhole] = useState(false);
  const [frame, setFrame] = useState<{ at: number; t: number } | null>(null);
  const radar = useRadarImage(config?.radarImage);
  const [fonts, setFonts] = useState(0);
  const t = useT();

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setRect({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // A canvas is not redrawn by itself once its font has arrived.
  useEffect(() => {
    const onFonts = () => setFonts((n) => n + 1);
    document.fonts.addEventListener("loadingdone", onFonts);
    return () => document.fonts.removeEventListener("loadingdone", onFonts);
  }, []);

  const live = useRef({ steps, step, onStep, onEnd });
  live.current = { steps, step, onStep, onEnd };
  const at = frame ? Math.min(frame.at, steps.length - 1) : step;
  const fit = fitSize(config, rect.w, rect.h);
  const small = fit > 0 && fit < SMALL_MAP;
  // Worked out when a step opens and then left alone: the map must not move under the finger that edits it.
  const [here, next] = useMemo(() => {
    if (!small) return [WHOLE, WHOLE];
    const all = live.current.steps;
    return [at, Math.min(at + 1, steps.length - 1)].map((n) => closeUp(all, n, ours, fit, rect.w, rect.h));
  }, [at, fit, ours, rect, small, steps.length]);
  useEffect(() => {
    if (small) setHeld(null);
  }, [small, step]);
  const own = whole ? WHOLE : here;
  const view = held ?? (frame && !whole ? between(here, next, frame.t) : own);

  const place = useCallback((v: View) => placeMap(config, fit, rect, v), [config, fit, rect]);
  const { zoom, cx, cy } = view;
  const geometry = useMemo(() => place({ zoom, cx, cy }), [cx, cy, place, zoom]);
  const ui = big ? Math.min(2.2, Math.max(1.1, Math.min(rect.w, rect.h) / 520)) : 1;

  const { size, ox, oy } = geometry;
  const playing = !!frame;
  // While it plays the camera moves every frame: the names keep the sides they had where the step starts.
  const still = useMemo(() => (playing && !held ? place(own) : geometry), [geometry, held, own, place, playing]);
  const labels = useMemo(() => {
    if (still.size <= 0) return undefined;
    const plan = labelsOf({ config, steps, step: at, places, size: still.size, ui, visible: { x: -still.ox, y: -still.oy, w: rect.w, h: rect.h } });
    // Moving names run into each other on a phone; the numbers are enough until the next stop.
    return playing && small ? { ...plan, names: new Map() } : plan;
  }, [at, config, places, playing, rect, small, steps, still, ui]);

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx || rect.w === 0) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const [w, h] = [Math.round(rect.w * dpr), Math.round(rect.h * dpr)];
    if (el.width !== w || el.height !== h) [el.width, el.height] = [w, h];
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.setTransform(dpr, 0, 0, dpr, ox * dpr, oy * dpr);
    paintBoard(ctx, { config, mapName, radar, steps, step: at, ours, places, size, ui, labels, frame: frame && playFrame(steps, at, frame.t), selectedId: frame ? null : selectedId, draft });
  }, [at, config, draft, frame, labels, mapName, ours, ox, oy, places, radar, rect, selectedId, size, steps, ui, fonts]);

  // ─── Playback ───
  useEffect(() => {
    if (!run) return;
    let raf = 0;
    let i = live.current.step;
    let start = performance.now();
    const tick = (now: number) => {
      const { steps: all, onStep: moved, onEnd: ended } = live.current;
      const last = i >= all.length - 1;
      if (now - start >= stepMs(all, i) && !last) {
        i++;
        start = now;
        moved?.(i);
      }
      const over = i >= run.to || (i >= all.length - 1 && (!hasAction(all, i) || (last && now - start >= stepMs(all, i) + HOLD_MS)));
      if (over) {
        setFrame(null);
        ended?.();
        return;
      }
      setFrame({ at: i, t: Math.min(1, Math.max(0, (now - start) / stepMs(all, i))) });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      setFrame(null);
    };
  }, [run]);

  // ─── Pan, zoom and the tools ───
  const geo = useRef({ ...geometry, zoom });
  geo.current = { ...geometry, zoom };
  const toBoard = useCallback((clientX: number, clientY: number): XY => {
    const r = box.current!.getBoundingClientRect();
    return [(clientX - r.left - geo.current.ox) / geo.current.size, (clientY - r.top - geo.current.oy) / geo.current.size];
  }, []);
  /** About 20 px whatever the zoom. */
  const tolerance = () => 20 / geo.current.size;

  /** Moves the map; the next event of the same frame already counts from there. */
  const hold = useCallback((v: View) => {
    geo.current = { ...place(v), zoom: v.zoom };
    setHeld(v);
  }, [place]);
  /** Zoom by `k` around a point of the stage. */
  const zoomAt = useCallback((k: number, clientX: number, clientY: number) => {
    const { cx, cy, size: s, zoom: now } = geo.current;
    const zoom = Math.min(MAX_ZOOM, Math.max(1, now * k));
    const r = box.current!.getBoundingClientRect();
    const [dx, dy] = [clientX - r.left - r.width / 2, clientY - r.top - r.height / 2];
    const next = (s / now) * zoom;
    hold({ zoom, cx: cx + dx / s - dx / next, cy: cy + dy / s - dy / next });
  }, [hold]);

  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const mode = useRef<"idle" | "tool" | "pan" | "pinch">("idle");
  const busy = !!run;

  const inputRef = useRef(input);
  inputRef.current = busy ? undefined : input;
  const zoomed = zoom > 1.01;
  const zoomedRef = useRef(zoomed);
  zoomedRef.current = zoomed;

  // Both need a non-passive listener: React's own can't stop the page from scrolling.
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomAt(Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015)), e.clientX, e.clientY);
    };
    const onTouch = (e: TouchEvent) => {
      const f = e.touches[0];
      if (e.touches.length > 1 || zoomedRef.current || inputRef.current?.grabs(toBoard(f.clientX, f.clientY), tolerance())) e.preventDefault();
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("touchstart", onTouch, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("touchstart", onTouch);
    };
  }, [toBoard, zoomAt]);

  const spread = () => {
    const [a, b] = [...pointers.current.values()];
    return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  };

  function onPointerDown(e: React.PointerEvent) {
    if (e.button > 1) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      if (mode.current === "tool") inputRef.current?.cancel();
      mode.current = "pinch";
      return;
    }
    if (pointers.current.size > 2) return;
    mode.current = e.button === 0 && inputRef.current?.down(toBoard(e.clientX, e.clientY), tolerance()) ? "tool" : "pan";
  }

  function onPointerMove(e: React.PointerEvent) {
    const last = pointers.current.get(e.pointerId);
    if (!last) return;
    if (mode.current === "tool") return inputRef.current?.move(toBoard(e.clientX, e.clientY));
    const before = mode.current === "pinch" && pointers.current.size >= 2 ? spread() : null;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pan = (dx: number, dy: number) => hold({ zoom: geo.current.zoom, cx: geo.current.cx - dx / geo.current.size, cy: geo.current.cy - dy / geo.current.size });
    if (before) {
      const now = spread();
      zoomAt(now.d / Math.max(1, before.d), now.x, now.y);
    } else if (mode.current === "pan") pan(e.clientX - last.x, e.clientY - last.y);
  }

  function onPointerUp(e: React.PointerEvent) {
    if (!pointers.current.delete(e.pointerId)) return;
    if (mode.current === "tool") {
      if (e.type === "pointercancel") inputRef.current?.cancel();
      else inputRef.current?.up(toBoard(e.clientX, e.clientY));
    }
    // After a pinch the finger that stays must not start drawing.
    mode.current = pointers.current.size > 0 ? "pan" : "idle";
  }

  const stage: StageView = { toPx: ([x, y]) => ({ x: x * size + ox, y: y * size + oy }), width: rect.w, height: rect.h };
  const clock = frame ? playClock(steps, at, frame.t) : null;

  return (
    <div ref={box} className={cn("relative min-h-0 min-w-0 overflow-hidden bg-[var(--canvas)]", className)}>
      <canvas
        ref={canvas}
        role="img"
        aria-label={label}
        className={cn("absolute inset-0 h-full w-full select-none", precise && !busy ? "cursor-crosshair" : zoomed ? "cursor-grab active:cursor-grabbing" : "cursor-default")}
        style={{ touchAction: zoomed || precise ? "none" : "pan-y" }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onContextMenu={(e) => e.preventDefault()}
      />
      {clock != null && (
        <span className={cn("pointer-events-none absolute left-3 top-2 font-mono font-semibold tabular-nums text-[var(--text-primary)] [text-shadow:0_0_6px_var(--canvas)]", big ? "text-5xl" : "text-3xl")}>
          {clockText(clock)}
        </span>
      )}
      {rect.w > 0 && !busy && overlay?.(stage)}
      {children}
      {(zoomed || here.zoom > 1) && (
        <button
          type="button"
          onClick={() => {
            setHeld(null);
            setWhole(zoomed);
          }}
          className="absolute right-2 top-2 flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-hover)] bg-[var(--surface-1)] px-2.5 text-[13px] font-semibold text-[var(--text-primary)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11"
        >
          {zoomed ? <Maximize2 className="h-4 w-4" aria-hidden /> : <ZoomIn className="h-4 w-4" aria-hidden />}
          {t(zoomed ? "teamTactics.wholeMap" : "teamTactics.closeUp")}
        </button>
      )}
    </div>
  );
}
