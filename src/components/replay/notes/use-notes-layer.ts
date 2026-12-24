"use client";

import { useEffect, useMemo } from "react";
import { noteShapes } from "@/lib/replay/notes";
import { noteAlpha } from "@/lib/replay/sketch";
import { playhead, useReplayPlayer } from "@/stores/replay-player";
import { useClipStore } from "../clip/clip-store";
import { useStage, useStageLayer, type StageLayer } from "../stage/stage-context";
import { drawNoteShapes, shapeCovers } from "./draw-shapes";
import { useNotesApi } from "./notes-store";

/** Drawings step back behind the opened one, or while a new one is made. */
const OTHERS_ALPHA = 0.3;

/** A clip carries only its author's drawings, so while one is cut the map shows just those. */
const inFilm = (author: string, viewer: string) => useClipStore.getState().range === null || author === viewer;

/** Draws the notes around this moment, and a sketch that waits. The tools draw the one under the pencil. */
export function useNotesLayer() {
  const store = useNotesApi();
  const stage = useStage();

  const layer = useMemo<StageLayer>(
    () => ({
      under: true,
      draw: ({ ctx, tick, project, ui }) => {
        const { playing, round } = useReplayPlayer.getState();
        const { notes, activeId, sketch, drafts, drawing, viewerId } = store.getState();
        const shown = (n: (typeof notes)[number]) =>
          inFilm(n.author.id, viewerId) &&
          n.roundNumber === round?.number && !(drawing && n.id === sketch?.noteId) && noteAlpha(n.tick, tick) > 0;
        const opened = notes.some((n) => n.id === activeId && shown(n));
        for (const n of notes) {
          if (!shown(n)) continue;
          const alpha = noteAlpha(n.tick, tick) * (drawing || (opened && n.id !== activeId) ? OTHERS_ALPHA : 1);
          drawNoteShapes(ctx, noteShapes(n), project, ui, alpha);
        }
        if (drawing || playing) return;
        for (const s of drafts) if (s.round === round?.number) drawNoteShapes(ctx, s.shapes, project, ui, noteAlpha(s.tick, tick));
        if (sketch?.round === round?.number && sketch) drawNoteShapes(ctx, sketch.shapes, project, ui, noteAlpha(sketch.tick, tick));
      },
      covers: (project, ui) => {
        const { round } = useReplayPlayer.getState();
        const { notes, sketch, drawing, viewerId } = store.getState();
        const at = playhead();
        if (drawing) return [];
        return notes
          .filter((n) => n.drawing && inFilm(n.author.id, viewerId) && n.roundNumber === round?.number && n.id !== sketch?.noteId && noteAlpha(n.tick, at) > 0)
          .flatMap((n) => shapeCovers(noteShapes(n), project, ui));
      },
    }),
    [store]
  );

  useStageLayer("notes", layer);
  useEffect(() => store.subscribe(stage.invalidate), [store, stage]);
}
