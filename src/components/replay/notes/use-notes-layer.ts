"use client";

import { useEffect, useMemo } from "react";
import { noteShapes } from "@/lib/replay/notes";
import { noteAlpha } from "@/lib/replay/sketch";
import { playhead, useReplayPlayer } from "@/stores/replay-player";
import { useClipStore } from "../clip/clip-store";
import { useStage, useStageLayer, type StageLayer } from "../stage/stage-context";
import { drawNoteShapes, shapeCovers } from "./draw-shapes";
import { focusNow, useNotesApi } from "./notes-store";

/** Drawings step back behind the one whose sentence is shown, or behind a sketch. */
const OTHERS_ALPHA = 0.2;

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
        const state = store.getState();
        const { notes, sketch, drafts, drawing, leader, viewerId } = state;
        const { noteId, sketching, hidden } = focusNow(state, tick);
        // On the film every one of them is at full strength.
        const cutting = useClipStore.getState().range !== null;
        const others = !cutting && (sketching || noteId) ? OTHERS_ALPHA : 1;
        for (const n of notes) {
          if (n.roundNumber !== round?.number || n.id === hidden || !inFilm(n.author.id, viewerId)) continue;
          drawNoteShapes(ctx, noteShapes(n), project, ui, noteAlpha(n.tick, tick) * (n.id === noteId ? 1 : others));
        }
        // The leader's sketch is on the map of a viewer, not the viewer's own.
        if (drawing || playing || leader) return;
        const waiting = noteId ? others : 1;
        for (const s of drafts) if (!s.noteId && s.round === round?.number) drawNoteShapes(ctx, s.shapes, project, ui, noteAlpha(s.tick, tick) * waiting);
        if (sketch && !sketch.noteId && sketch.round === round?.number) drawNoteShapes(ctx, sketch.shapes, project, ui, noteAlpha(sketch.tick, tick) * waiting);
      },
      covers: (project, ui) => {
        const { round } = useReplayPlayer.getState();
        const state = store.getState();
        const { notes, sketch, drawing, viewerId } = state;
        const at = playhead();
        const { sketching } = focusNow(state, at);
        // The sketch has the map to itself. The tools and the live session bring its own spots.
        if (sketching) return !drawing && !state.leader && sketch ? shapeCovers(sketch.shapes, project, ui) : [];
        return notes
          .filter((n) => n.drawing && inFilm(n.author.id, viewerId) && n.roundNumber === round?.number && noteAlpha(n.tick, at) > 0)
          .flatMap((n) => shapeCovers(noteShapes(n), project, ui));
      },
    }),
    [store]
  );

  useStageLayer("notes", layer);
  useEffect(() => store.subscribe(stage.invalidate), [store, stage]);
}
