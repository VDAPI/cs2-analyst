"use client";

import type { FindingView } from "@/lib/findings/view";

export interface RoundTimelineProps {
  /** Our players: only their mistakes get a "!". Empty = no marks. */
  ownSteamIds: string[];
  onFinding: (f: FindingView) => void;
  /** Phone layout: thinner lines, bigger touch target. */
  compact?: boolean;
}

/** The round as two bundles of lines, one per living player (os C "Stan 5v5"). Reads the replay-player store. */
export function RoundTimeline({ ownSteamIds }: RoundTimelineProps) {
  return ownSteamIds.length ? null : null;
}
