"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { weaponName } from "@/app/(dashboard)/replay/[matchId]/weapon-name";
import { useRadarImage } from "@/components/maps/use-canvas";
import { makeWorldToCanvas, type RadarConfig } from "@/lib/canvas/radar";
import type { ClipShare } from "@/lib/clips/clip";
import { useT } from "@/lib/i18n/client";
import { fetchRoundData } from "@/lib/replay/fetch-round";
import type { RoundData, Side } from "@/lib/replay/types";
import { createClipFilm, type RenderClip } from "./clip-film";

/** One clip to play: a highlight on the list or behind a public link. Serialisable. */
export interface PlayableClip {
  matchId: string;
  mapName: string;
  mapConfig: RadarConfig | null;
  round: number;
  /** Drawn in the corner of the frame, on the page and in the file. */
  title: string;
  subtitle: string;
  /** Who the camera follows; null: the whole map. */
  steamId: string | null;
  clip: ClipShare;
  /** Token of the public link the clip is watched through. */
  share?: string | null;
  /** In the file's name instead of the title. */
  fileLabel?: string;
}

/** Stored replay frames are 4 ticks apart. */
const INTERVAL = 4;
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

/**
 * Loads the clip's stretch of the round. `makeRender` gives the function that
 * draws it; one per canvas, because the scene remembers where its labels are.
 */
export function useClipScene(c: PlayableClip) {
  const t = useT();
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

  const film = useMemo(() => (data ? createClipFilm(c, data, { radar, worldToCanvas, weapon: (key) => weaponName(key, t) }) : null), [data, c, radar, worldToCanvas, t]);
  const makeRender: (() => RenderClip) | null = film?.makeRender ?? null;

  /** Side of the player the clip follows, for the marks. */
  const side: Side = data?.frames[0]?.players.find((p) => p.steamId === c.steamId)?.team ?? "CT";
  return { status, makeRender, side, retry };
}
