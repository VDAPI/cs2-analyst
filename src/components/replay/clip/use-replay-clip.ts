"use client";

import { useMemo, useRef, useState } from "react";
import { weaponName } from "@/app/(dashboard)/replay/[matchId]/weapon-name";
import { clipPainter, createClipFilm, type ClipFilm } from "@/components/clips/clip-film";
import type { PlayableClip } from "@/components/clips/use-clip-scene";
import { useRadarImage } from "@/components/maps/use-canvas";
import { makeWorldToCanvas, type RadarConfig } from "@/lib/canvas/radar";
import { replayClipText, type ClipDrawing } from "@/lib/clips/clip";
import { killsIn, ownClipDrawings, replayClipShare, topFragger, type ClipRange } from "@/lib/clips/range";
import { useT } from "@/lib/i18n/client";
import { clockAt } from "@/lib/replay/clock";
import { useReplayPlayer, type LoadedRound } from "@/stores/replay-player";
import { useNotes } from "../notes/notes-store";
import { useClipStore } from "./clip-store";

/** The viewer's sketch and saved drawings around the range. Keeps its identity while they stay the same. */
function useDrawings(round: number, range: ClipRange): ClipDrawing[] {
  const viewerId = useNotes((s) => s.viewerId);
  const notes = useNotes((s) => s.notes);
  // A changed note not saved yet: the film has the saved one, like the map.
  const sketch = useNotes((s) => (s.sketch?.noteId ? null : s.sketch));
  const last = useRef<ClipDrawing[]>([]);
  return useMemo(() => {
    const next = ownClipDrawings(round, range, { viewerId, sketch, notes });
    if (JSON.stringify(next) !== JSON.stringify(last.current)) last.current = next;
    return last.current;
  }, [viewerId, notes, sketch, round, range]);
}

/** Whoever the camera could follow: the selected player, else the one with the most kills in the range. */
export interface ClipHero {
  steamId: string;
  name: string;
  side: "CT" | "T";
}

export function useReplayClip(match: { matchId: string; mapName: string; mapConfig: RadarConfig | null }, round: LoadedRound, range: ClipRange) {
  const t = useT();
  const { matchId, mapName, mapConfig } = match;
  const selected = useReplayPlayer((s) => s.selected);
  const wholeMap = useClipStore((s) => s.wholeMap);
  const radar = useRadarImage(mapConfig?.radarImage);
  const worldToCanvas = useMemo(() => makeWorldToCanvas(mapConfig), [mapConfig]);
  const drawings = useDrawings(round.number, range);

  const hero = useMemo<ClipHero | null>(() => {
    const p = round.frames[0]?.players.find((q) => q.steamId === (selected ?? topFragger(round, range)));
    return p ? { steamId: p.steamId, name: p.name, side: p.team } : null;
  }, [round, range, selected]);
  const follows = selected != null && hero != null && !wholeMap;
  const player = follows ? hero : null;

  const live = useMemo<PlayableClip>(() => {
    const steamId = player?.steamId ?? null;
    const text = replayClipText(t, {
      round: round.number,
      clock: clockAt(round, range.from),
      map: mapName,
      player: player?.name ?? null,
      kills: steamId ? killsIn(round, range, steamId).length : 0,
    });
    return {
      matchId,
      mapName,
      mapConfig,
      round: round.number,
      title: text.title,
      subtitle: text.subtitle,
      fileLabel: text.file,
      steamId,
      clip: replayClipShare(round, range, steamId, drawings),
    };
  }, [t, matchId, mapName, mapConfig, round, range, player, drawings]);

  // Nothing that arrives meanwhile (notes, a round loaded again) may stop the recording in progress.
  const [frozen, setFrozen] = useState<PlayableClip | null>(null);
  const clip = frozen ?? live;
  const film = useMemo<ClipFilm>(() => createClipFilm(clip, round, { radar, worldToCanvas, weapon: (key) => weaponName(key, t) }), [clip, round, radar, worldToCanvas, t]);
  const painter = useMemo(() => clipPainter({ mapConfig, mapName }, radar), [mapConfig, mapName, radar]);
  const preview = useMemo(() => film.makeRender(painter), [film, painter]);

  return { clip, film, preview, hero, follows, freeze: () => setFrozen(live), thaw: () => setFrozen(null) };
}
