"use client";

import type { ReactNode } from "react";
import type { ReplayViewer } from "@/lib/replay/types";

export interface LiveProviderProps {
  matchId: string;
  viewer: ReplayViewer;
  children: ReactNode;
}

/** Connects to the team's live session of this match when there is one. Nothing for matches without a team. */
export function LiveProvider({ children }: LiveProviderProps) {
  return <>{children}</>;
}

/** Top bar: start (owner, coach) / join / the session's people. */
export function LiveControl() {
  return null;
}

/** Strip over the map: who leads, "oglądam sam" / "wróć do prowadzącego". */
export function LiveBanner() {
  return null;
}

/** Following a leader: playback controls are theirs. */
export function useLiveFollowing(): boolean {
  return false;
}
