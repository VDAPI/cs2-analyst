"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRadarImage } from "@/components/maps/use-canvas";
import { drawClipFrame, drawExportOverlay, followCamera, type ClipCamera, type ClipScene } from "@/lib/canvas/clip-render";
import { makeWorldToCanvas, type RadarConfig } from "@/lib/canvas/radar";
import type { ClipShare } from "@/lib/clips/clip";
import { fetchRoundData } from "@/lib/replay/fetch-round";
import { TICK_RATE, type RoundData, type Side } from "@/lib/replay/types";

/** One clip to play: a highlight on the list or behind a public link. Serialisable. */
export interface PlayableClip {
  matchId: string;
  mapName: string;
  mapConfig: RadarConfig | null;
  round: number;
  /** Drawn in the corner of the frame, on the page and in the file. */
  title: string;
  subtitle: string;
  /** Who the camera follows. */
  steamId: string;
  clip: ClipShare;
  /** Token of the public link the clip is watched through. */
  share?: string | null;
}

/** Draws the frame at a game tick on a `size` × `size` canvas; `bare` leaves the title and the kills out. */
export type RenderClip = (ctx: CanvasRenderingContext2D, size: number, tick: number, opts?: { dot?: number; bare?: boolean }) => void;

/** Stored replay frames are 4 ticks apart. */
const INTERVAL = 4;
/** Player dot in an exported file, as a share of its width. */
const EXPORT_DOT = 0.024;
/** Clips kept in memory while going through the list. */
const CACHE_SIZE = 12;

const cache = new Map<string, Promise<RoundData>>();

function loadClipData(c: PlayableClip): Promise<RoundData> {
  const { from, to } = c.clip;
  const key = [c.matchId, c.round, from, to].join();
  const hit = cache.get(key);
  if (hit) return hit;
  const data = fetchRoundData(c.matchId, c.round, { interval: INTERVAL, from: from - INTERVAL, to: to + INTERVAL, share: c.share }).then((d) => {
    if (d.frames.length === 0) throw new Error("no frames");
    return d;
  });
  cache.set(key, data);
  data.catch(() => cache.delete(key));
  if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value!);
  return data;
}

function fontVar(name: string, fallback: string) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v ? `${v}, ${fallback}` : fallback;
}

/** Loads the clip's stretch of the round and gives the one function that draws it. */
export function useClipScene(c: PlayableClip) {
  const [loaded, setLoaded] = useState<{ clip: PlayableClip; data: RoundData | null } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const radar = useRadarImage(c.mapConfig?.radarImage);
  const worldToCanvas = useMemo(() => makeWorldToCanvas(c.mapConfig), [c.mapConfig]);

  useEffect(() => {
    let current = true;
    loadClipData(c).then(
      (data) => current && setLoaded({ clip: c, data }),
      () => current && setLoaded({ clip: c, data: null })
    );
    return () => {
      current = false;
    };
  }, [c, attempt]);

  const retry = useCallback(() => {
    setLoaded(null);
    setAttempt((n) => n + 1);
  }, []);

  const data = loaded?.clip === c ? loaded.data : null;
  const status: "loading" | "ready" | "error" = data ? "ready" : loaded?.clip === c ? "error" : "loading";

  const render = useMemo<RenderClip | null>(() => {
    if (!data) return null;
    const { clip } = c;
    const scene: ClipScene = {
      data,
      worldToCanvas,
      radar,
      steamId: c.steamId,
      targetSteamId: null,
      severity: "low",
      marker: false,
      focus: clip.focus,
      from: clip.from,
    };
    const heroes = clip.players?.length ? clip.players : [c.steamId];
    // Only what the film shows: the heroes' kills from the played segments.
    const own = {
      ...data,
      kills: data.kills.filter(
        (k) => heroes.includes(k.attackerSteamId) && clip.segments.some((s) => k.tick >= s.from && k.tick <= s.to)
      ),
    };
    const overlay = {
      title: c.title,
      subtitle: c.subtitle,
      brand: "CS2 ANALYST",
      displayFont: fontVar("--font-chakra-petch", "sans-serif"),
      monoFont: fontVar("--font-geist-mono", "monospace"),
    };
    // A team play: halfway between everyone in it.
    const camera = (tick: number): ClipCamera => {
      const cams = heroes.map((steamId) => followCamera({ ...scene, steamId }, tick));
      const mean = (f: "cx" | "cy" | "zoom") => cams.reduce((s, x) => s + x[f], 0) / cams.length;
      return { cx: mean("cx"), cy: mean("cy"), zoom: mean("zoom") };
    };
    return (ctx, size, tick, { dot = EXPORT_DOT, bare = false } = {}) => {
      drawClipFrame(ctx, size, scene, tick, camera(tick), size * dot);
      if (!bare) drawExportOverlay(ctx, size, { ...overlay, rel: (tick - clip.focus) / TICK_RATE }, own, tick);
    };
  }, [data, c, worldToCanvas, radar]);

  /** Side of the player the clip follows, for the marks. */
  const side: Side = data?.frames[0]?.players.find((p) => p.steamId === c.steamId)?.team ?? "CT";
  return { status, render, side, retry };
}
