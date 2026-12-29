"use client";

import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import type { ReplayViewer } from "@/lib/replay/types";
import { useStage } from "../stage/stage-context";
import { LiveController, type LiveView } from "./controller";

interface LiveContextValue {
  matchId: string;
  viewer: ReplayViewer;
  /** Null for a match without a team. */
  controller: LiveController | null;
}

const LiveContext = createContext<LiveContextValue | null>(null);

export interface LiveProviderProps {
  matchId: string;
  viewer: ReplayViewer;
  children: ReactNode;
}

/** Connects to the team's live session of this match when there is one. Nothing for matches without a team. */
export function LiveProvider({ matchId, viewer, children }: LiveProviderProps) {
  const stage = useStage();
  const toast = useToast();
  const t = useT();
  const [controller, setController] = useState<LiveController | null>(null);
  const teamId = viewer.team?.id;
  const { userId } = viewer;

  useEffect(() => {
    if (!teamId) return;
    const c = new LiveController({
      matchId,
      userId,
      stage,
      autoJoin: new URLSearchParams(window.location.search).get("live") === "1",
      onNotice: (notice, name = "") => toast({ title: t(`replay2d.live.${notice}`, { name }), variant: notice === "failed" ? "error" : "info" }),
    });
    setController(c);
    const unmount = c.mount();
    return () => {
      unmount();
      setController(null);
    };
  }, [matchId, teamId, userId, stage, toast, t]);

  return <LiveContext.Provider value={{ matchId, viewer, controller }}>{children}</LiveContext.Provider>;
}

const noSubscription = () => () => {};

/** The session as this tab sees it; null while there is nothing to show. */
export function useLive(): (LiveContextValue & { controller: LiveController; view: LiveView }) | null {
  const context = useContext(LiveContext);
  const controller = context?.controller ?? null;
  const view = useSyncExternalStore(
    controller?.subscribe ?? noSubscription,
    () => controller?.getView() ?? null,
    () => null
  );
  return context && controller && view ? { ...context, controller, view } : null;
}

/** The leader has the controls now: ours are there to look around alone, not the main thing to press. */
export function useFollowingLive(): boolean {
  return useLive()?.view.role === "following";
}
