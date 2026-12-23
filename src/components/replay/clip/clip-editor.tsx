"use client";

import type { RadarConfig } from "@/lib/canvas/radar";
import { useReplayPlayer } from "@/stores/replay-player";
import { ClipPanel, useFollowPicked } from "./clip-panel";
import { useClipStore } from "./clip-store";
import { useClipLoop } from "./use-clip-loop";

export { ClipButton } from "./clip-button";
export { ClipRange } from "./clip-range";
export { useClipOpen } from "./clip-store";

export interface ClipEditorProps {
  matchId: string;
  mapName: string;
  mapConfig: RadarConfig | null;
  /** May make a public link: the uploader and the match's team. */
  canShare: boolean;
}

/** Preview, camera, download and link of the clip; renders nothing until ClipButton opens it. */
export function ClipEditor({ canShare, ...match }: ClipEditorProps) {
  const range = useClipStore((s) => s.range);
  const number = useClipStore((s) => s.round);
  const round = useReplayPlayer((s) => s.round);
  useClipLoop();
  useFollowPicked();
  if (!range || !round || round.number !== number) return null;
  return <ClipPanel match={match} round={round} range={range} canShare={canShare} />;
}
