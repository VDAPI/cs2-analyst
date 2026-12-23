"use client";

import type { ReactNode } from "react";
import type { ReplayViewer } from "@/lib/replay/types";

export interface NotesProviderProps {
  matchId: string;
  viewer: ReplayViewer;
  children: ReactNode;
}

/** Loads the match's notes and holds the sketch being drawn. Wraps the whole player, inside the stage context. */
export function NotesProvider({ children }: NotesProviderProps) {
  return <>{children}</>;
}

/** Number shown on the "Notatki" tab; unseen team moments when there are any. */
export function useNotesCount(): { total: number; unseen: number } {
  return { total: 0, unseen: 0 };
}

/** The pencil in the bottom bar. */
export function DrawButton() {
  return null;
}

/** Tools and the note field floating over the map while drawing; registers its stage layer. */
export function DrawOverlay() {
  return null;
}

/** The "Notatki" tab: every moment of the match, one per row. */
export function NotesList() {
  return null;
}
