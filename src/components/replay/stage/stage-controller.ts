/**
 * The map's canvas: camera, gestures and the replay's only animation loop
 * (advance the playhead, draw the scene, draw the tools' layers). No React:
 * it reads the replay-player store directly. While paused it draws only when
 * something changed.
 */
import { CANVAS_COLORS } from "@/lib/canvas/palette";
import { makeCanvasToWorld, makeWorldToCanvas, type CanvasToWorld, type RadarConfig } from "@/lib/canvas/radar";
import { STAGE_SIZE, createScene, type Scene } from "@/lib/canvas/scene";
import type { FindingView } from "@/lib/findings/view";
import type { Circle } from "@/lib/canvas/spread";
import type { RoundData } from "@/lib/replay/types";
import { playhead, useReplayPlayer } from "@/stores/replay-player";
import { FULL_MAP, cameraOf, clampView, contentBounds, panBy, wholeMap, zoomAt, type Box, type Size } from "./camera";
import { attachGestures } from "./gestures";
import { mistakeAt } from "./mistake";
import type { Project, Stage, StageLayer, StagePoint, StageView } from "./stage-context";

/** Narrower than this (CSS px) the scene draws its small labels. */
const SMALL_STAGE = 560;
/** Time constant of the eased camera, ms. */
const EASE_MS = 110;
const NO_ROUND: RoundData = { frames: [], kills: [], grenadeEvents: [], bombEvents: [], startTick: 0, endTick: 0 };

/** Where the zoom button and the panel handles lie. On touch the button is there only while zoomed in. */
function coversOf({ w, h }: Size, zoomed: boolean): Circle[] {
  const zoom = { x: w - 28, y: 28, r: 22 };
  if (w < SMALL_STAGE) return zoomed || !matchMedia("(pointer: coarse)").matches ? [zoom] : [];
  return [zoom, ...[2, w - 2].flatMap((x) => [h / 2 - 16, h / 2 + 16].map((y) => ({ x, y, r: 20 })))];
}

const sameView = (a: StageView, b: StageView) =>
  Math.abs(a.cx - b.cx) < 0.01 && Math.abs(a.cy - b.cy) < 0.01 && Math.abs(a.zoom - b.zoom) < 1e-4;

export class StageController implements Stage {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private size: Size = { w: 0, h: 0 };
  private dpr = 1;

  private scene: Scene | null = null;
  private content: Box = FULL_MAP;
  private project: Project = (x, y) => ({ x, y });
  private toWorld: CanvasToWorld = (x, y) => ({ x, y, level: "upper" });
  /** World height where the lower level starts; null on one-level maps. */
  private lowerBelow: number | null = null;

  private view: StageView = wholeMap(FULL_MAP);
  /** Where an eased move ends. */
  private target: StageView | null = null;
  private viewListeners = new Set<(view: StageView) => void>();
  private zoomListeners = new Set<() => void>();

  private layers = new Map<string, StageLayer>();
  /** By id: a tool may re-register its layer in the middle of a drag. */
  private dragging: string | null = null;

  private raf = 0;
  private lastTime: number | null = null;
  private reducedMotion = false;
  private roundFindings: { all: FindingView[]; round: number; list: FindingView[] } = { all: [], round: 0, list: [] };

  // ── Stage ────────────────────────────────────────────────────────────────

  addLayer = (id: string, layer: StageLayer) => {
    this.layers.delete(id); // re-adding puts it on top
    this.layers.set(id, layer);
    this.updateCursor(false);
    return () => {
      if (this.layers.get(id) === layer) this.layers.delete(id);
      this.updateCursor(false);
    };
  };

  getView = (): StageView => this.target ?? this.view;

  setView = (view: StageView, opts?: { follow?: boolean }) => {
    const next = clampView(view, this.size, this.content);
    if (opts?.follow && !this.reducedMotion) {
      this.target = next;
    } else {
      this.target = null;
      this.view = next;
    }
    this.zoomListeners.forEach((cb) => cb());
    this.invalidate();
  };

  onViewChange = (cb: (view: StageView) => void) => {
    this.viewListeners.add(cb);
    return () => void this.viewListeners.delete(cb);
  };

  reserveBottom = (px: number) => {
    // The resize observer refits and repaints.
    if (this.canvas) this.canvas.style.height = px > 0 ? `calc(100% - ${px}px)` : "";
  };

  invalidate = () => {
    if (!this.raf && this.canvas) this.raf = requestAnimationFrame(this.frame);
  };

  // ── Buttons ──────────────────────────────────────────────────────────────

  isZoomed = () => this.getView().zoom > 1.001;
  /** For useSyncExternalStore. */
  onZoom = (cb: () => void) => {
    this.zoomListeners.add(cb);
    return () => void this.zoomListeners.delete(cb);
  };
  zoomBy = (factor: number) =>
    this.userView(zoomAt(this.getView(), this.size, this.content, factor, this.size.w / 2, this.size.h / 2), true);
  showWholeMap = () => this.userView(wholeMap(this.content), true);

  // ── Mounting ─────────────────────────────────────────────────────────────

  setMap(map: RadarConfig | null, radar: HTMLImageElement | null, mapName: string) {
    const wasWhole = !this.isZoomed();
    this.scene = createScene({ map, radar, mapName });
    this.project = makeWorldToCanvas(map, STAGE_SIZE);
    this.toWorld = makeCanvasToWorld(map, STAGE_SIZE);
    this.lowerBelow = map?.lower?.posX != null ? map.lower.below : null;
    this.content = radar ? contentBounds(radar) : FULL_MAP;
    this.setView(wasWhole ? wholeMap(this.content) : this.view);
  }

  attach(canvas: HTMLCanvasElement): () => void {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.lastTime = null;

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onMotion = () => {
      this.reducedMotion = motion.matches;
      this.invalidate();
    };
    onMotion();
    motion.addEventListener("change", onMotion);

    const resize = new ResizeObserver(() => {
      this.fit();
      // At once, or the resized (blank) canvas would show for a frame.
      this.paint();
    });
    resize.observe(canvas);

    const detachGestures = attachGestures(canvas, {
      toolDown: (x, y) => {
        const id = this.topTool();
        if (id == null || !this.layers.get(id)?.pointer?.down(this.point(x, y))) return false;
        this.dragging = id;
        return true;
      },
      toolMove: (x, y) => this.dragged()?.move(this.point(x, y)),
      toolUp: (x, y) => {
        this.dragged()?.up(this.point(x, y));
        this.dragging = null;
      },
      toolCancel: () => {
        this.dragged()?.cancel();
        this.dragging = null;
      },
      pan: (dx, dy) => this.userView(panBy(this.view, this.size, this.content, dx, dy)),
      zoom: (factor, x, y) => this.userView(zoomAt(this.view, this.size, this.content, factor, x, y)),
      tap: (x, y) => {
        const { select, setSelected } = useReplayPlayer.getState();
        const id = this.playerAt(x, y);
        if (id) select(id);
        else setSelected(null);
      },
      hover: (x, y) => this.updateCursor(this.playerAt(x, y) !== null),
    });

    const unsubscribe = useReplayPlayer.subscribe(this.invalidate);
    const onVisibility = () => {
      const s = useReplayPlayer.getState();
      if (document.hidden && s.playing) s.pause();
    };
    document.addEventListener("visibilitychange", onVisibility);
    // Labels measured with a fallback font would stay wrong while paused.
    void document.fonts?.ready.then(this.invalidate);

    this.fit();
    this.updateCursor(false);
    this.invalidate();
    return () => {
      motion.removeEventListener("change", onMotion);
      document.removeEventListener("visibilitychange", onVisibility);
      resize.disconnect();
      detachGestures();
      unsubscribe();
      cancelAnimationFrame(this.raf);
      this.raf = 0;
      this.canvas = null;
      this.ctx = null;
    };
  }

  // ── Loop ─────────────────────────────────────────────────────────────────

  private frame = (now: number) => {
    this.raf = 0;
    const elapsed = this.lastTime == null ? 0 : Math.max(0, now - this.lastTime);
    this.lastTime = now;
    const { playing, advance } = useReplayPlayer.getState();
    if (playing) advance(elapsed);
    this.ease(elapsed);
    this.paint();
    if (useReplayPlayer.getState().playing || this.target) this.invalidate();
    else this.lastTime = null;
  };

  private ease(elapsed: number) {
    const to = this.target;
    if (!to) return;
    const k = 1 - Math.exp(-elapsed / EASE_MS);
    const v = this.view;
    this.view = { cx: v.cx + (to.cx - v.cx) * k, cy: v.cy + (to.cy - v.cy) * k, zoom: v.zoom * (to.zoom / v.zoom) ** k };
    if (Math.hypot(to.cx - this.view.cx, to.cy - this.view.cy) < 0.3 && Math.abs(to.zoom / this.view.zoom - 1) < 0.002) {
      this.view = to;
      this.target = null;
    }
  }

  private paint() {
    const { ctx, scene, size } = this;
    if (!ctx || !scene || !size.w || !size.h) return;
    if (window.devicePixelRatio !== this.dpr) this.fit();
    const s = useReplayPlayer.getState();
    const tick = playhead();
    const { scale, tx, ty } = cameraOf(this.view, size, this.content);
    const ui = 1 / scale;
    const { dpr } = this;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = CANVAS_COLORS.canvas;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.setTransform(scale * dpr, 0, 0, scale * dpr, tx * dpr, ty * dpr);

    const marks = s.round && ![...this.layers.values()].some((l) => l.hidesMistake);
    const mistake = s.round && marks ? mistakeAt(this.findingsOf(s.findings, s.round.number), tick, s.selected, s.activeFindingId) : null;
    ctx.save();
    scene.draw(ctx, {
      data: s.round ?? NO_ROUND,
      tick,
      ui,
      view: { x: -tx * ui, y: -ty * ui, w: size.w * ui, h: size.h * ui },
      labels: !s.layers.names ? "off" : size.w < SMALL_STAGE ? "small" : "full",
      layers: { grenades: s.layers.grenades, sight: s.layers.sight },
      selected: s.selected,
      mistake,
      pulse: !this.reducedMotion,
      covers: [...coversOf(size, this.isZoomed()), ...this.drawnSpots(scale, tx, ty)],
      under: () => s.round && this.drawLayers(tick, ui, true),
    });
    ctx.restore();
    if (s.round) this.drawLayers(tick, ui, false);
  }

  /** The tools' drawings the labels keep off, in CSS pixels. */
  private drawnSpots(scale: number, tx: number, ty: number): Circle[] {
    const out: Circle[] = [];
    for (const layer of this.layers.values()) {
      for (const c of layer.covers?.(this.project, 1 / scale) ?? []) out.push({ x: c.x * scale + tx, y: c.y * scale + ty, r: c.r * scale });
    }
    return out;
  }

  private drawLayers(tick: number, ui: number, under: boolean) {
    const { ctx } = this;
    if (!ctx) return;
    for (const layer of this.layers.values()) {
      if (!layer.draw || (layer.under ?? false) !== under) continue;
      ctx.save();
      layer.draw({ ctx, tick, project: this.project, ui });
      ctx.restore();
    }
  }

  /** The canvas has exactly the pixels it covers on the screen. */
  private fit() {
    const { canvas } = this;
    if (!canvas) return;
    this.dpr = window.devicePixelRatio || 1;
    this.size = { w: canvas.clientWidth, h: canvas.clientHeight };
    const w = Math.round(this.size.w * this.dpr);
    const h = Math.round(this.size.h * this.dpr);
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    this.view = clampView(this.view, this.size, this.content);
    if (this.target) this.target = clampView(this.target, this.size, this.content);
  }

  // ── Helpers ──────────────────────────────────────────────────────────────

  private userView(view: StageView, eased = false) {
    const before = this.getView();
    this.setView(view, { follow: eased });
    const now = this.getView();
    // Dragging the whole map goes nowhere: a viewer of a live session stays in it.
    if (sameView(before, now)) return;
    this.viewListeners.forEach((cb) => cb(now));
  }

  private findingsOf(all: FindingView[], round: number): FindingView[] {
    const c = this.roundFindings;
    if (c.all !== all || c.round !== round) {
      this.roundFindings = { all, round, list: all.filter((f) => f.roundNumber === round) };
    }
    return this.roundFindings.list;
  }

  private toStage(px: number, py: number) {
    const { scale, tx, ty } = cameraOf(this.view, this.size, this.content);
    return { x: (px - tx) / scale, y: (py - ty) / scale, ui: 1 / scale };
  }

  private point(px: number, py: number): StagePoint {
    const p = this.toStage(px, py);
    const world = this.toWorld(p.x, p.y);
    const at = { x: Math.round(world.x * 10) / 10, y: Math.round(world.y * 10) / 10, ui: p.ui };
    return this.lowerBelow == null ? at : { ...at, z: this.lowerBelow + (world.level === "lower" ? -1 : 1) };
  }

  private playerAt(px: number, py: number): string | null {
    const p = this.toStage(px, py);
    return this.scene?.hit(p.x, p.y) ?? null;
  }

  private topTool(): string | null {
    return [...this.layers].reverse().find(([, l]) => l.pointer)?.[0] ?? null;
  }

  private dragged() {
    return this.dragging == null ? null : this.layers.get(this.dragging)?.pointer;
  }

  private updateCursor(overPlayer: boolean) {
    if (!this.canvas) return;
    this.canvas.style.cursor = this.topTool() !== null ? "crosshair" : overPlayer ? "pointer" : this.isZoomed() ? "grab" : "default";
  }
}
