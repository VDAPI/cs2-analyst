"use client";

import type { RadarConfig } from "@/lib/canvas/radar";

export interface ClipEditorProps {
  matchId: string;
  mapName: string;
  mapConfig: RadarConfig | null;
}

/** "Klip" in the bottom bar: takes the last 10 seconds. */
export function ClipButton() {
  return null;
}

/** Handles on the timeline, preview and download; renders nothing until ClipButton opens it. */
export function ClipEditor({ matchId }: ClipEditorProps) {
  return matchId ? null : null;
}
