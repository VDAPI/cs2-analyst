"use client";

import { useEffect, useRef } from "react";
import { Layers } from "lucide-react";
import { ClipButton, ClipRange } from "@/components/replay/clip/clip-editor";
import { DrawButton, NoteMarks } from "@/components/replay/notes/notes";
import { RoundTimeline } from "@/components/replay/timeline/round-timeline";
import { WinProbStrip } from "@/components/winprob/winprob-strip";
import { useT } from "@/lib/i18n/client";
import { LayerItems } from "./layer-items";
import { Menu } from "./menu";
import { useReplayScreen } from "./replay-context";
import { RoundClock, SpeedControl, Transport } from "./transport";

/** Toasts stand above the bar, whatever its height. */
function useToastsAbove() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement.style;
    const observer = new ResizeObserver(() => {
      root.setProperty("--toast-bottom", `${el.offsetHeight + 12}px`);
      root.setProperty("--bottom-nav-height", `${el.offsetHeight}px`);
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      root.removeProperty("--toast-bottom");
      root.removeProperty("--bottom-nav-height");
    };
  }, []);
  return ref;
}

/** Always on screen: transport, clock, timeline, speed and the tools. */
export function BottomBar({ wide }: { wide: boolean }) {
  const t = useT();
  const { matchId, viewer, goToFinding, locked, chance } = useReplayScreen();
  const bar = useToastsAbove();
  const timeline = (
    <RoundTimeline ownSteamIds={viewer.ownSteamIds} onFinding={goToFinding} compact={!wide}>
      <NoteMarks />
      <ClipRange />
    </RoundTimeline>
  );
  const strip = chance && (
    <div className="border-b border-[var(--border)] px-3 py-2">
      <WinProbStrip matchId={matchId} />
    </div>
  );
  const shell = "border-t border-[var(--border)] bg-[var(--surface-1)] pb-[env(safe-area-inset-bottom)]";

  if (!wide) {
    return (
      <div ref={bar} className={shell}>
        {strip}
        {/* Portrait phone: timeline on top. Wider: everything in one row. */}
        <div className="flex flex-wrap items-center justify-between gap-1 px-2 pb-2 pt-1.5 sm:flex-nowrap sm:gap-3 sm:pb-1">
          <div inert={locked} className="w-full min-w-0 px-1 sm:order-3 sm:w-auto sm:flex-1">
            {timeline}
          </div>
          <RoundClock className="sm:order-2" />
          <div inert={locked} className="flex items-center gap-1 sm:order-1">
            <Transport />
            <SpeedControl single />
          </div>
          <div className="flex items-center sm:order-4">
            <DrawButton />
            <ClipButton />
          </div>
        </div>
      </div>
    );
  }
  return (
    <div ref={bar} className={shell}>
      {strip}
      <div className="flex min-h-16 items-center gap-3 px-3 py-[3px]">
        <div inert={locked}>
          <Transport />
        </div>
        <RoundClock />
        <div inert={locked} className="min-w-0 flex-1">
          {timeline}
        </div>
        <div inert={locked}>
          <SpeedControl />
        </div>
        <div className="flex items-center gap-1">
          <DrawButton />
          <ClipButton />
          <Menu icon={<Layers className="h-5 w-5" aria-hidden />} label={t("replay2d.player.layers")} up>
            {() => <LayerItems />}
          </Menu>
        </div>
      </div>
    </div>
  );
}
