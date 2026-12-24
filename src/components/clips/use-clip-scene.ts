"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { weaponName } from "@/app/(dashboard)/replay/[matchId]/weapon-name";
import { useRadarImage } from "@/components/maps/use-canvas";
import { makeWorldToCanvas, type RadarConfig } from "@/lib/canvas/radar";
import type { ClipPin } from "@/lib/canvas/clip-render";
import type { ClipShare } from "@/lib/clips/clip";
import { filmMarks } from "@/lib/clips/range";
import { useT } from "@/lib/i18n/client";
import { fetchRoundData } from "@/lib/replay/fetch-round";
import type { RoundData } from "@/lib/replay/types";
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
  /** Numbered notes of a shared moment, listed beside it: on the page only, a file has no list. */
  pins?: ClipPin[];
}

/** Stored replay frames are 4 ticks apart. */
const INTERVAL = 4;
/** Clips kept in memory while going through the list. */
const CACHE_SIZE = 12;

/** The round has no stored 2D data: trying again can't help. */
class NoReplayData extends Error {}

/** Why the round didn't load: the loader itself doesn't tell a missing round from a broken connection. */
async function isMissing(c: PlayableClip): Promise<boolean> {
  const q = new URLSearchParams({ round: String(c.round), from: "0", to: "0", ...(c.share && { share: c.share }) });
  const res = await fetch(`/api/matches/${c.matchId}/ticks?${q}`).catch(() => null);
  return res?.status === 404;
}

const cache = new Map<string, Promise<RoundData>>();

function loadClipData(c: PlayableClip): Promise<RoundData> {
  const { from, to } = c.clip;
  const key = [c.matchId, c.round, from, to].join();
  const hit = cache.get(key);
  if (hit) return hit;
  const data = fetchRoundData(c.matchId, c.round, { interval: INTERVAL, from: from - INTERVAL, to: to + INTERVAL, share: c.share }).then(
    (d) => {
      if (d.frames.length === 0) throw new NoReplayData();
      return d;
    },
    async (err) => {
      throw (await isMissing(c)) ? new NoReplayData() : err;
    }
  );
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
  const [loaded, setLoaded] = useState<{ clip: PlayableClip; data: RoundData | "error" | "missing" } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const radar = useRadarImage(c.mapConfig?.radarImage);
  const worldToCanvas = useMemo(() => makeWorldToCanvas(c.mapConfig), [c.mapConfig]);

  useEffect(() => {
    let current = true;
    loadClipData(c).then(
      (data) => current && setLoaded({ clip: c, data }),
      (err) => current && setLoaded({ clip: c, data: err instanceof NoReplayData ? "missing" : "error" })
    );
    return () => {
      current = false;
    };
  }, [c, attempt]);

  const retry = useCallback(() => {
    setLoaded(null);
    setAttempt((n) => n + 1);
  }, []);

  const answer = loaded?.clip === c ? loaded.data : null;
  const data = typeof answer === "object" ? answer : null;
  const status = answer == null ? "loading" : typeof answer === "string" ? answer : "ready";

  const film = useMemo(() => (data ? createClipFilm(c, data, { radar, worldToCanvas, weapon: (key) => weaponName(key, t) }) : null), [data, c, radar, worldToCanvas, t]);
  const makeRender: (() => RenderClip) | null = film?.makeRender ?? null;

  /** Null until the round is here: whose kill it was isn't known before. */
  const marks = useMemo(() => data && filmMarks(data, c.clip, c.steamId), [data, c]);
  return { status, makeRender, marks, retry };
}
