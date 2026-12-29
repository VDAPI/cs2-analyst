"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Maximize2, ZoomIn } from "lucide-react";
import { useRadarImage } from "@/components/maps/use-canvas";
import { drawBoardItems, hasAction, hitBoardItem, nadeCallouts, planLabels, playFrame, spreadTokens, tokenGap, tokenNumbers, type BoardLabels, type PlayFrame } from "@/lib/canvas/board-draw";
import { pageFont } from "@/lib/canvas/page-font";
import { CANVAS_COLORS } from "@/lib/canvas/palette";
import type { RadarConfig } from "@/lib/canvas/radar";
import { clockText, playerIn, type BoardItem, type BoardSide, type BoardStep, type XY } from "@/lib/team/board";
import { placeAt, type BoardPlace } from "@/lib/team/board-place-name";
import { nadeLeft, playClock, stepMs, stepWindow, thrownIn } from "@/lib/team/board-time";
import { earlyShares, floorCut, layWays, type LaidWay } from "@/lib/team/board-ways";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { WHOLE, between, closeUp, fitSize, placeMap, type View } from "./board-camera";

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

export interface StageFrame {
  step: number;
  t: number;
  /** Grenades in the air. */
  flying: string[];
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
  /** Every frame of the playback, and null when it stops: for what moves along without React. */
  onFrame?: (frame: StageFrame | null) => void;
  input?: StageInput;
  /** Without `input`: a player was tapped, or nothing (null). */
  onPlayer?: (id: string | null) => void;
  /** The player whose job is shown; the rest steps back. */
  focus?: string | null;
  /** False when a list next to the map has the nicks. */
  names?: boolean;
  /** Bigger marks for a room looking at one screen, with the step's clock, name and note in a bar above the map. */
  big?: boolean;
  /** At the end of that bar. */
  bar?: React.ReactNode;
  title?: string;
  /** Under the title: what tactic this is. */
  sub?: string;
  note?: string;
  /** Cross-hair instead of the hand. */
  precise?: boolean;
  overlay?: (view: StageView) => React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}

const MAX_ZOOM = 6;
const HOLD_MS = 900;

interface PlanOptions {
  config: RadarConfig | null;
  steps: BoardStep[];
  step: number;
  places: BoardPlace[];
  size: number;
  ui: number;
  names?: boolean;
  /** The part of the board that is visible, in pixels from the radar's corner: names stay inside. */
  visible?: { x: number; y: number; w: number; h: number };
}

interface PaintOptions extends PlanOptions {
  mapName: string;
  radar: CanvasImageSource | null;
  ours: BoardSide | null;
  frame?: PlayFrame | null;
  selectedId?: string | null;
  focus?: string | null;
  draft?: BoardItem | null;
}

/** Everything about a step that stays the same while it is played: worked out once, not per frame. */
interface StepPlan {
  ways: Map<string, LaidWay>;
  early: Map<string, number>;
  labels: BoardLabels;
  left: Map<string, number>;
  thrown: Set<string>;
  callouts: Map<string, string>;
  /** Without the times: while it plays the clock says them. */
  placeNames: Map<string, string>;
  numbers: Map<string, string>;
}

const unitPxOf = (config: RadarConfig | null, size: number) => (config ? size / (config.scale * config.width) : size / 5120);

export function planStep({ config, steps, step, places, size, ui, names, visible }: PlanOptions): StepPlan {
  const own = steps[step].items;
  const nades = own.filter((i) => i.kind === "util");
  const left = new Map(nades.flatMap((n) => { const s = nadeLeft(steps, step, n); return s == null ? [] : [[n.id, s] as const]; }));
  const thrown = new Set(nades.filter((n) => thrownIn(steps, step, n.id)).map((n) => n.id));
  const placeNames = new Map(nades.flatMap((n) => { const name = placeAt(places, [n.x, n.y]); return name ? [[n.id, name] as const] : []; }));
  const callouts = nadeCallouts(nades, placeNames, left);
  for (const n of nades) if (n.clock != null && thrown.has(n.id)) callouts.set(n.id, [clockText(n.clock), placeNames.get(n.id)].filter(Boolean).join(" "));
  // What is gone is only a trace: it needs no room.
  const items = spreadTokens(own, tokenGap(size, ui)).filter((i) => left.get(i.id) !== 0);
  const ways = layWays(items, { size, ui, cut: floorCut(config) });
  const labels = planLabels(items, callouts, { size, ui, unitPx: unitPxOf(config, size), visible: visible ?? { x: 0, y: 0, w: size, h: size }, names, ways, thrown });
  return { ways, early: earlyShares(items, ways, stepWindow(steps, step)), labels, left, thrown, callouts, placeNames, numbers: tokenNumbers(steps) };
}

/** Draws one step with the radar's corner at the context's origin; the PNG export uses it too. */
export function paintBoard(ctx: CanvasRenderingContext2D, o: PaintOptions, plan: StepPlan = planStep(o)) {
  const { size, step, steps, draft, frame } = o;
  if (o.radar) {
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(o.radar, 0, 0, size, size);
  } else {
    ctx.fillStyle = CANVAS_COLORS.grid;
    ctx.font = `700 ${size * 0.06}px ${pageFont("display")}`;
    ctx.textAlign = "center";
    ctx.fillText(o.mapName.toUpperCase(), size / 2, size / 2);
  }
  // The way being drawn replaces the one he has.
  const own = draft?.kind === "arrow" && draft.by ? steps[step].items.filter((i) => !(i.kind === "arrow" && i.by === draft.by)) : steps[step].items;
  drawBoardItems(ctx, [...spreadTokens(frame?.items ?? own, tokenGap(size, o.ui)), ...(draft ? [draft] : [])], {
    size,
    ui: o.ui,
    unitPx: unitPxOf(o.config, size),
    ours: o.ours,
    selectedId: o.selectedId,
    // Once he is dead the rest of the tactic is what there is to see.
    focus: o.focus && playerIn(steps[step], o.focus) ? o.focus : null,
    numbers: plan.numbers,
    thrown: draft ? new Set([...plan.thrown, draft.id]) : plan.thrown,
    frame,
    left: plan.left,
    callouts: frame ? plan.placeNames : plan.callouts,
    ways: plan.ways,
    early: plan.early,
    labels: plan.labels,
  });
}

const scaled = new WeakMap<HTMLImageElement, HTMLCanvasElement>();
/** The 2048 px radar at the size it is shown, scaled once instead of on every frame. */
function radarAt(radar: HTMLImageElement, px: number): CanvasImageSource {
  const had = scaled.get(radar);
  if (had?.width === px) return had;
  const out = document.createElement("canvas");
  out.width = out.height = px;
  const ctx = out.getContext("2d");
  if (!ctx) return radar;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(radar, 0, 0, px, px);
  scaled.set(radar, out);
  return out;
}

/**
 * The map of a tactic: as large as its box allows, wheel or pinch to zoom, drag
 * the floor to move it, and the playback between steps. Editing comes in
 * through `input`; without it the stage only shows.
 */
export function BoardStage({ config, mapName, steps, step, ours, places, label, selectedId, draft, run, onStep, onEnd, onFrame, input, onPlayer, focus, names, big, bar, title, sub, note, precise, overlay, children, className }: BoardStageProps) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const [rect, setRect] = useState({ w: 0, h: 0 });
  /** Where the viewer moved the map to; null = the step's own view. */
  const [held, setHeld] = useState<View | null>(null);
  /** All of the map instead of the close-ups. */
  const [whole, setWhole] = useState(false);
  const radar = useRadarImage(config?.radarImage);
  const [fonts, setFonts] = useState(0);
  const t = useT();

  /** The size of the stage, but not under a finger: picking a player opens his job below, and the map must stay where it is being touched. */
  const measure = useRef(() => {
    const el = box.current;
    if (el && pointers.current.size === 0) setRect((had) => (had.w === el.clientWidth && had.h === el.clientHeight ? had : { w: el.clientWidth, h: el.clientHeight }));
  });

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => measure.current());
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // A canvas is not redrawn by itself once its font has arrived.
  useEffect(() => {
    const onFonts = () => setFonts((n) => n + 1);
    document.fonts.addEventListener("loadingdone", onFonts);
    return () => document.fonts.removeEventListener("loadingdone", onFonts);
  }, []);

  const busy = !!run;
  const live = useRef({ steps, step, busy, onStep, onEnd, onFrame });
  live.current = { steps, step, busy, onStep, onEnd, onFrame };
  const fit = fitSize(config, rect.w, rect.h);
  // Worked out when a step opens and then left alone: the map must not move under the finger that edits it.
  const own = useMemo(() => (fit > 0 ? closeUp(live.current.steps, step, ours, fit, rect.w, rect.h) : WHOLE), [step, fit, ours, rect]);
  useEffect(() => {
    // Not in the middle of a playback: the picture would jump.
    if (!live.current.busy) setHeld(null);
  }, [step]);
  const { zoom, cx, cy } = held ?? (whole ? WHOLE : own);

  const place = useCallback((v: View) => placeMap(config, fit, rect, v), [config, fit, rect]);
  const geometry = useMemo(() => place({ zoom, cx, cy }), [cx, cy, place, zoom]);
  const ui = big ? Math.min(2, Math.max(1.1, Math.min(rect.w, rect.h) / 560)) : 1;
  const { size, ox, oy } = geometry;

  const plan = useCallback(
    (n: number, g: { size: number; ox: number; oy: number }) => planStep({ config, steps, step: n, places, size: g.size, ui, names, visible: { x: -g.ox, y: -g.oy, w: rect.w, h: rect.h } }),
    [config, names, places, rect, steps, ui]
  );
  const still = useMemo(() => (size > 0 && !busy ? plan(step, { size, ox, oy }) : null), [busy, ox, oy, plan, size, step]);

  const paint = useCallback(
    (g: { size: number; ox: number; oy: number }, n: number, stepPlan: StepPlan, over: Pick<PaintOptions, "frame" | "selectedId" | "draft">, moving: boolean) => {
      const el = canvas.current;
      const ctx = el?.getContext("2d");
      if (!el || !ctx || rect.w === 0) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const [w, h] = [Math.round(rect.w * dpr), Math.round(rect.h * dpr)];
      if (el.width !== w || el.height !== h) [el.width, el.height] = [w, h];
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.setTransform(dpr, 0, 0, dpr, g.ox * dpr, g.oy * dpr);
      const px = Math.round(g.size * dpr);
      paintBoard(ctx, { config, mapName, radar: radar && !moving && px <= 2600 ? radarAt(radar, px) : radar, steps, step: n, ours, places, size: g.size, ui, focus, ...over }, stepPlan);
    },
    [config, focus, mapName, ours, places, radar, rect, steps, ui]
  );

  useEffect(() => {
    if (still && !busy) paint({ size, ox, oy }, step, still, { selectedId, draft }, false);
    // `fonts` only says: draw it again.
  }, [busy, draft, fonts, ox, oy, paint, selectedId, size, step, still]);

  // ─── Playback: draws by itself, React only hears about the next step ───
  const show = { held, whole, place, plan, paint };
  const latest = useRef(show);
  latest.current = show;
  const clockLabel = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!run) return;
    const all = live.current.steps;
    let raf = 0;
    let i = live.current.step;
    let start = performance.now();
    let plans: { of: typeof plan; at: Map<number, { view: View; plan: StepPlan }> } | null = null;
    /** The plan of a step at its own view; anew when the map changed its size. */
    const planOf = (n: number) => {
      const { plan: make, place: put, whole: wholeMap, held: by } = latest.current;
      if (plans?.of !== make) plans = { of: make, at: new Map() };
      let had = plans.at.get(n);
      if (!had) {
        const view = by ?? (wholeMap ? WHOLE : closeUp(all, n, ours, fit, rect.w, rect.h));
        had = { view, plan: make(n, put(view)) };
        // Moving names run into each other: the numbers are enough until the next stop.
        had.plan.labels.names.clear();
        plans.at.set(n, had);
      }
      return had;
    };
    const tick = (now: number) => {
      const { onStep: moved, onEnd: ended } = live.current;
      const last = i >= all.length - 1;
      if (now - start >= stepMs(all, i) && !last) {
        i++;
        start = now;
        moved?.(i);
      }
      const over = i >= run.to || (i >= all.length - 1 && (!hasAction(all, i) || (last && now - start >= stepMs(all, i) + HOLD_MS)));
      if (over) return ended?.();
      const t = Math.min(1, Math.max(0, (now - start) / stepMs(all, i)));
      const { held: by, place: put, paint: draw } = latest.current;
      const here = planOf(i);
      const next = i < all.length - 1 ? planOf(i + 1).view : here.view;
      const view = by ?? between(here.view, next, t);
      const g = put(view);
      geo.current = { ...g, zoom: view.zoom };
      const frame = playFrame(all, i, t, here.plan.ways);
      draw(g, i, here.plan, { frame }, here.view !== next && !by);
      const clock = playClock(all, i, t);
      if (clockLabel.current) clockLabel.current.textContent = clock == null ? "" : clockText(clock);
      live.current.onFrame?.({ step: i, t, flying: [...frame.nades].flatMap(([id, n]) => (n.phase === "fly" ? [id] : [])) });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      live.current.onFrame?.(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a resize goes through `latest`; the playback must not start over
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

  const mode = useRef<"idle" | "tool" | "pan" | "pinch">("idle");
  /** Where a finger went down, while it may still be a tap. */
  const tap = useRef<{ x: number; y: number } | null>(null);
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
    tap.current = { x: e.clientX, y: e.clientY };
    mode.current = e.button === 0 && inputRef.current?.down(toBoard(e.clientX, e.clientY), tolerance()) ? "tool" : "pan";
  }

  function onPointerMove(e: React.PointerEvent) {
    const last = pointers.current.get(e.pointerId);
    if (!last) return;
    if (tap.current && Math.hypot(e.clientX - tap.current.x, e.clientY - tap.current.y) > 8) tap.current = null;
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
    if (mode.current === "pan" && tap.current && !input && onPlayer && e.type === "pointerup") {
      const hit = hitBoardItem(spreadTokens(steps[step].items, tokenGap(geo.current.size, ui)).filter((i) => i.kind === "player"), ...toBoard(e.clientX, e.clientY), tolerance(), 0);
      onPlayer(hit && hit.id !== focus ? hit.id : null);
    }
    tap.current = null;
    // After a pinch the finger that stays must not start drawing.
    mode.current = pointers.current.size > 0 ? "pan" : "idle";
    measure.current();
  }

  const stage: StageView = { toPx: ([x, y]) => ({ x: x * size + ox, y: y * size + oy }), width: rect.w, height: rect.h };

  // Room for a note on every step once one has it: the map must not change its size between them.
  const noted = big && steps.some((s) => s.note);
  // Two elements: the running one belongs to the playback, not to React.
  const running = <span key="run" ref={clockLabel} className={cn("block font-mono font-semibold tabular-nums", big ? "text-4xl leading-none sm:text-6xl" : "text-3xl")} />;

  return (
    <div className={cn("flex min-h-0 min-w-0 flex-col", className)}>
      {big && (
        <div className={cn("grid shrink-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 border-b border-[var(--border)] bg-[var(--surface-1)] pl-3 sm:flex sm:h-[88px] sm:gap-x-5 sm:pl-5 sm:pr-3", noted ? "h-[112px] grid-rows-[60px_44px]" : "h-[60px]")}>
          {(busy || steps[step].clock != null) && <span className="min-w-[4ch] shrink-0 font-mono text-4xl sm:text-6xl">{busy ? running : <span key="still" className="block font-semibold leading-none tabular-nums">{clockText(steps[step].clock!)}</span>}</span>}
          <span className="col-start-2 grid min-w-0 sm:shrink-0">
            {title && <span className="truncate font-display text-lg font-semibold leading-6 sm:text-3xl sm:leading-9">{title}</span>}
            {sub && <span className="truncate text-[13px] leading-5 text-[var(--text-secondary)] sm:text-base sm:leading-6">{sub}</span>}
          </span>
          <span className="col-start-3 flex shrink-0 sm:order-last sm:ml-auto">{bar}</span>
          {note && <span tabIndex={0} className="col-span-full row-start-2 h-full overflow-y-auto whitespace-pre-wrap pr-3 text-sm leading-[21px] text-[var(--text-secondary)] sm:h-auto sm:max-h-[84px] sm:min-w-0 sm:flex-1 sm:border-l sm:border-[var(--border)] sm:pl-5 sm:text-lg sm:leading-7">{note}</span>}
        </div>
      )}
      <div ref={box} className="relative min-h-0 min-w-0 flex-1 overflow-hidden bg-[var(--canvas)]">
      <canvas
        ref={canvas}
        role="img"
        aria-label={label}
        className={cn("absolute left-0 top-0 select-none", precise && !busy ? "cursor-crosshair" : zoomed ? "cursor-grab active:cursor-grabbing" : "cursor-default")}
        style={{ width: rect.w, height: rect.h, touchAction: zoomed || precise ? "none" : "pan-y" }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onContextMenu={(e) => e.preventDefault()}
      />
      {busy && !big && <div className="pointer-events-none absolute left-3 top-2 text-[var(--text-primary)] [text-shadow:0_0_6px_var(--canvas)]">{running}</div>}
      {rect.w > 0 && !busy && overlay?.(stage)}
      {children}
      {(zoomed || own.zoom > 1) && (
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
    </div>
  );
}
