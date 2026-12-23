"use client";

import { useEffect } from "react";
import { MAX_SHAPES, type NoteShape } from "@/lib/replay/notes";
import { useNotesApi, type NotesState } from "../notes/notes-store";
import type { LiveController } from "./controller";

const NONE: NoteShape[] = [];
const onMap = ({ drawing, sketch, stroke }: NotesState): NoteShape[] =>
  !drawing || !sketch ? NONE : stroke && sketch.shapes.length < MAX_SHAPES ? [...sketch.shapes, stroke] : sketch.shapes;

/** The leader's sketch goes out to the team; a note anybody saves comes in. */
export function NotesBridge({ controller }: { controller: LiveController }) {
  const notes = useNotesApi();
  useEffect(() => {
    controller.setSketch(onMap(notes.getState()));
    const stops = [
      notes.subscribe((s) => controller.setSketch(onMap(s))),
      controller.onNotes(() => void notes.getState().reloadNotes()),
    ];
    return () => stops.forEach((stop) => stop());
  }, [notes, controller]);
  return null;
}
