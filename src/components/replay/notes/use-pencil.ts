"use client";

import { useCallback } from "react";
import { useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { useReplayPlayer } from "@/stores/replay-player";

type Tools = typeof import("./draw-tools");
let tools: Promise<Tools> | null = null;
/** The drawing tools: downloaded by the first pencil, a little ahead when the mouse comes near it. */
export const loadDrawTools = () =>
  (tools ??= import("./draw-tools").catch((err: unknown) => {
    tools = null; // the next click may work
    throw err;
  }));
export const preloadDrawTools = () => void loadDrawTools().catch(() => {});

/** Stops the playback at once and calls `start` when the tools are here. */
export function usePencil(): (start: () => void) => void {
  const t = useT();
  const toast = useToast();
  return useCallback(
    (start) => {
      useReplayPlayer.getState().pause();
      loadDrawTools().then(start, () => toast({ title: t("replay2d.draw.failed"), variant: "error" }));
    },
    [t, toast]
  );
}
