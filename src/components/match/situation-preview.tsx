"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRadarImage } from "@/components/maps/use-canvas";
import { drawClipFrame, fixedCamera, type ClipCamera, type ClipScene } from "@/lib/canvas/clip-render";
import { createScene } from "@/lib/canvas/scene";
import { TOOL_CANVAS_SIZE, makeWorldToCanvas, type RadarConfig } from "@/lib/canvas/radar";
import { CLIP_TICK_RATE } from "@/lib/clips/clip";
import { playersAt } from "@/lib/replay/frames";
import { fetchRoundData, type RoundData } from "@/lib/replay/fetch-round";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { drawMateAway, nearestMate } from "./situation-mate";

type Point = { x: number; y: number };

/** Moves the camera just enough to keep the player off the edges (`w`, `h`: the frame in stage units). */
function keepInFrame(scene: ClipScene, at: number, camera: ClipCamera, w: number, h: number): ClipCamera {
  const me = playersAt(scene.data.frames, at).find((p) => p.steamId === scene.steamId);
  if (!me?.isAlive) return camera;
  const p: Point = scene.worldToCanvas(me.x, me.y, me.z);
  const shift = (d: number, half: number) => Math.sign(d) * Math.max(0, Math.abs(d) - half * KEEP_IN);
  return { ...camera, cx: camera.cx + shift(p.x - camera.cx, w / 2), cy: camera.cy + shift(p.y - camera.cy, h / 2) };
}

/** The still stops this long before the moment: a dead player has no view cone. */
const STILL_BEFORE_TICKS = 12;
const HOLD_MS = 900;
/** Share of the frame's width / height the two players may be apart. */
const FIT_W = 0.6;
const FIT_H = 0.5;
/** Closer than this the radar turns to mush; farther out the enemy stays off the frame. */
const MAX_ZOOM = 3;
const MIN_ZOOM = 1.6;
/** The camera moves only when the player gets this close to the edge (share of half the frame). */
const KEEP_IN = 0.62;
/** Dying alone: the frame leans this far (share of half of it) to where the nearest teammate was. */
const LEAN = 0.3;

export interface SituationPreviewProps {
  matchId: string;
  mapName: string;
  mapConfig: RadarConfig | null;
  share?: string | null;
  round: number;
  /** The moment the still frame shows. */
  tick: number;
  /** Ticks the loop plays. */
  from: number;
  to: number;
  steamId: string;
  target: string | null;
  severity: "high" | "medium" | "low";
  /** A mistake happened at `tick`: marks it on the map. */
  mistake: boolean;
  /** The player died alone: how far the nearest teammate was ("10,3 s"), for the line to them or the arrow at the edge of the frame. */
  mate?: string | null;
  /** Loops while true; the caller decides about reduced motion. */
  playing: boolean;
  className?: string;
}

/**
 * A few seconds of the match around one moment, at any aspect ratio: loops
 * while `playing`, else one still frame. The clip with controls and download
 * is in the window it opens. Off screen it neither loads nor plays.
 */
export function SituationPreview({ matchId, mapName, mapConfig, share, round, tick, from, to, steamId, target, severity, mistake, mate, playing, className }: SituationPreviewProps) {
  const t = useT();
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const [data, setData] = useState<{ id: string; round: RoundData } | null>(null);
  const [failed, setFailed] = useState(false);
  const [seen, setSeen] = useState(false);
  const [visible, setVisible] = useState(false);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const radar = useRadarImage(mapConfig?.radarImage);
  const worldToCanvas = useMemo(() => makeWorldToCanvas(mapConfig), [mapConfig]);
  const still = tick - STILL_BEFORE_TICKS;
  const id = `${round}:${tick}`;

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => {
      setVisible(e.isIntersecting);
      if (e.isIntersecting) setSeen(true);
    }, { rootMargin: "120px" });
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    io.observe(el);
    ro.observe(el);
    return () => {
      io.disconnect();
      ro.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!seen) return;
    const ctrl = new AbortController();
    setFailed(false);
    fetchRoundData(matchId, round, {
      interval: 4,
      from,
      to,
      share,
      signal: ctrl.signal,
    })
      .then((d) => (d.frames.length > 0 ? setData({ id, round: d }) : setFailed(true)))
      .catch(() => !ctrl.signal.aborted && setFailed(true));
    return () => ctrl.abort();
  }, [seen, matchId, round, id, from, to, share]);

  // The previous frame stays up while another round loads, so switching rounds never flashes.
  const ready = data?.id === id;
  const scene = useMemo<ClipScene | null>(
    () =>
      data && ready
        ? { data: data.round, worldToCanvas, steamId, targetSteamId: target, severity, marker: mistake, focus: tick }
        : null,
    [data, ready, worldToCanvas, steamId, target, severity, mistake, tick]
  );
  // One per canvas (it remembers where the labels sit), and only once there is something to draw.
  const painter = useMemo(() => (ready ? createScene({ map: mapConfig, radar, mapName }) : null), [ready, mapConfig, radar, mapName]);
  const mateId = useMemo(() => (scene && mate ? nearestMate(scene.data.frames, tick, steamId) : null), [scene, mate, tick, steamId]);
  const camera = useMemo<ClipCamera | null>(() => {
    if (!scene || size.w === 0) return null;
    const at = scene.data.frames.filter((f) => f.tick <= still).at(-1) ?? scene.data.frames[0];
    const pos = (id: string | null) => {
      const p = at.players.find((q) => q.steamId === id);
      return p ? worldToCanvas(p.x, p.y, p.z) : null;
    };
    const [me, foe] = [pos(steamId), pos(target)];
    if (!me || !foe) return fixedCamera({ ...scene, focus: still });
    // Both players, as large as the card allows: apart enough for their labels, never off its edges.
    const dx = Math.abs(me.x - foe.x) / TOOL_CANVAS_SIZE;
    const dy = Math.abs(me.y - foe.y) / TOOL_CANVAS_SIZE;
    const fit = Math.min(FIT_W / Math.max(dx, 0.01), (FIT_H * size.h) / size.w / Math.max(dy, 0.01));
    const zoom = Math.min(MAX_ZOOM, fit);
    if (zoom < MIN_ZOOM) return { cx: me.x, cy: me.y, zoom: MIN_ZOOM };
    const friend = pos(mateId);
    const way = friend ? Math.hypot(friend.x - me.x, friend.y - me.y) : 0;
    const lean = (d: number, side: number) => (way > 0 ? (d / way) * LEAN * (side / 2) : 0);
    const w = TOOL_CANVAS_SIZE / zoom;
    return {
      cx: (me.x + foe.x) / 2 + lean((friend?.x ?? 0) - me.x, w),
      cy: (me.y + foe.y) / 2 + lean((friend?.y ?? 0) - me.y, (w * size.h) / size.w),
      zoom,
    };
  }, [scene, size, still, steamId, target, mateId, worldToCanvas]);

  const draw = useCallback(
    (at: number) => {
      const el = canvas.current;
      const ctx = el?.getContext("2d");
      if (!el || !ctx || !scene || !camera || !painter) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.round(size.w * dpr);
      const h = Math.round(size.h * dpr);
      if (el.width !== w || el.height !== h) {
        el.width = w;
        el.height = h;
      }
      // The renderer centres on a w×w square; move the camera so its centre lands mid-card.
      const k = (w / TOOL_CANVAS_SIZE) * camera.zoom;
      const view = keepInFrame(scene, at, camera, w / k, h / k);
      // A frame taller than wide has no strip under it to hide.
      drawClipFrame(ctx, w, painter, scene, {
        at,
        camera: { ...view, cy: view.cy + (w - h) / 2 / k },
        px: dpr,
        inset: { top: 0, bottom: Math.max(0, w - h) / dpr },
      });
      // The seconds were measured at the mistake: before it both still run, and the number would be wrong.
      if (mateId && mate && at >= still) {
        const css = k / dpr;
        const toFrame = (p: Point): Point => ({ x: size.w / 2 + (p.x - view.cx) * css, y: size.h / 2 + (p.y - view.cy) * css });
        const people = playersAt(scene.data.frames, at);
        const [me, friend] = [steamId, mateId].map((id) => people.find((p) => p.steamId === id));
        if (me && friend?.isAlive) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          // On the player's own floor: the other one is drawn elsewhere on the radar.
          drawMateAway(ctx, { from: toFrame(worldToCanvas(me.x, me.y, me.z)), to: toFrame(worldToCanvas(friend.x, friend.y, me.z)), side: friend.team, away: mate, label: t("raport.gora.fact.mate", { s: mate }), frame: size });
          ctx.setTransform(1, 0, 0, 1, 0, 0);
        }
      }
      if (bar.current) bar.current.style.transform = `scaleX(${Math.min(1, Math.max(0, (at - from) / (to - from)))})`;
    },
    [scene, camera, painter, size, from, to, still, mateId, mate, steamId, worldToCanvas, t]
  );

  useEffect(() => {
    draw(still);
    if (!playing || !visible || !scene) return;
    let at = from;
    let last = performance.now();
    let hold = 0;
    let raf = requestAnimationFrame(function step(now: number) {
      const dt = Math.min(100, now - last);
      last = now;
      if (at < to) at = Math.min(to, at + (dt / 1000) * CLIP_TICK_RATE);
      else if ((hold += dt) > HOLD_MS) {
        hold = 0;
        at = from;
      }
      draw(at);
      raf = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(raf);
  }, [draw, playing, visible, scene, still, from, to]);

  return (
    <div ref={wrap} className={cn("relative overflow-hidden bg-[var(--canvas)]", className)}>
      {mapConfig?.radarImage && (
        <span
          aria-hidden
          className="absolute inset-0 bg-cover bg-center opacity-20 grayscale"
          style={{ backgroundImage: `url(${mapConfig.radarImage})` }}
        />
      )}
      {!ready && !failed && (
        <span aria-hidden className="absolute inset-0 overflow-hidden">
          <span className="block h-full w-2/5 animate-progress-indeterminate bg-gradient-to-r from-transparent via-[var(--accent-muted)] to-transparent" />
        </span>
      )}
      <canvas
        ref={canvas}
        role="img"
        aria-label={t("raport.gora.clip.preview")}
        className={cn("absolute inset-0 h-full w-full transition-opacity duration-200", data ? "opacity-100" : "opacity-0")}
      />
      {/* The loop's progress, with the moment on it. */}
      <span aria-hidden className={cn("absolute inset-x-0 bottom-0 h-[3px] bg-[var(--surface-4)]", !(playing && ready) && "hidden")}>
        <span ref={bar} className="absolute inset-0 origin-left bg-[var(--accent)]" />
        {mistake && <i className="absolute inset-y-0 w-[3px] bg-[var(--mistake)]" style={{ left: `${((tick - from) / (to - from)) * 100}%` }} />}
      </span>
      {failed && (
        <span className="absolute inset-0 flex items-center justify-center bg-[var(--overlay)] text-sm text-[var(--text-tertiary)]">
          {t("raport.gora.clip.noData")}
        </span>
      )}
    </div>
  );
}
