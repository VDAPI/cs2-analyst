"use client";

import { useMemo, useRef, useState } from "react";
import { weaponName } from "@/app/(dashboard)/replay/[matchId]/weapon-name";
import { clipPainter, createClipFilm, type ClipFilm } from "@/components/clips/clip-film";
import type { PlayableClip } from "@/components/clips/use-clip-scene";
import { useRadarImage } from "@/components/maps/use-canvas";
import { makeWorldToCanvas, type RadarConfig } from "@/lib/canvas/radar";
import { replayClipText, type ClipDrawing } from "@/lib/clips/clip";
import { drawingsIn, killsIn, replayClipShare, topFragger, type ClipRange } from "@/lib/clips/range";
import { useT } from "@/lib/i18n/client";
import { clockAt } from "@/lib/replay/clock";
import { noteShapes } from "@/lib/replay/notes";
import { useReplayPlayer, type LoadedRound } from "@/stores/replay-player";
import { useNotes } from "../notes/notes-store";
import { useClipStore } from "./clip-store";

/** The sketch and the saved drawings around the range. Keeps its identity while they stay the same. */
function useDrawings(round: number, range: ClipRange): ClipDrawing[] {
  const notes = useNotes((s) => s.notes);
  const sketch = useNotes((s) => s.sketch);
  const last = useRef<ClipDrawing[]>([]);
  return useMemo(() => {
    const saved = notes.filter((n) => n.roundNumber === round).map((n) => ({ tick: n.tick, shapes: noteShapes(n), ...(n.text && { text: n.text }) }));
    const own = sketch && sketch.round === round ? [{ tick: sketch.tick, shapes: sketch.shapes }] : [];
    const next = drawingsIn([...own, ...saved], range);
    if (JSON.stringify(next) !== JSON.stringify(last.current)) last.current = next;
    return last.current;
  }, [notes, sketch, round, range]);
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

  // A teammate's new note must not stop the recording in progress.
  const [frozen, setFrozen] = useState<PlayableClip | null>(null);
  const clip = frozen ?? live;
  const film = useMemo<ClipFilm>(() => createClipFilm(clip, round, { radar, worldToCanvas, weapon: (key) => weaponName(key, t) }), [clip, round, radar, worldToCanvas, t]);
  const painter = useMemo(() => clipPainter({ mapConfig, mapName }, radar), [mapConfig, mapName, radar]);
  const preview = useMemo(() => film.makeRender(painter), [film, painter]);

  return { clip, film, preview, hero, follows, freeze: () => setFrozen(live), thaw: () => setFrozen(null) };
}
