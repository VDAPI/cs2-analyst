"use client";

import { useEffect, useRef } from "react";
import { Layers } from "lucide-react";
import { ClipButton, ClipRange, useClipOpen } from "@/components/replay/clip/clip-editor";
import { DrawButton } from "@/components/replay/notes/draw-button";
import { NoteMarks } from "@/components/replay/notes/note-marks";
import { SURVIVORS_WIDTH } from "@/components/replay/timeline/layout";
import { RoundTimeline } from "@/components/replay/timeline/round-timeline";
import { useT } from "@/lib/i18n/client";
import { LayerItems } from "./layer-items";
import { Menu } from "./menu";
import { WinProbStrip } from "./on-demand";
import { useReplayScreen } from "./replay-context";
import { usePhoneLists } from "./use-panels";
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
  const { matchId, viewer, goToFinding, chance, setPhoneTab } = useReplayScreen();
  const { open: listsShown } = usePhoneLists();
  const cutting = useClipOpen();
  const bar = useToastsAbove();
  const timeline = (
    <RoundTimeline
      ownSteamIds={viewer.ownSteamIds}
      onFinding={(f) => {
        goToFinding(f);
        // A finger has no hover: the list opens on what the mark was. Folded or under the clip, a bubble says it.
        if (!wide) setPhoneTab("mistakes");
      }}
      compact={!wide}
      survivors={wide}
      explain={!wide && (!listsShown || cutting)}
    >
      <NoteMarks />
      <ClipRange />
    </RoundTimeline>
  );
  // Right above the timeline, on the same scale: one moment stands under the other.
  const strip = chance && (
    <div className="pb-1 pt-0.5 empty:hidden">
      <WinProbStrip matchId={matchId} />
    </div>
  );
  /** On phones it would cost a tenth of the timeline, so only here. */
  const beside = { marginRight: SURVIVORS_WIDTH };
  const shell = "border-t border-[var(--border)] bg-[var(--surface-1)] pb-[env(safe-area-inset-bottom)]";

  if (!wide) {
    return (
      <div ref={bar} className={shell}>
        {/* Portrait phone: timeline on top. Wider: everything in one row. */}
        <div className="flex flex-wrap items-center justify-between gap-1 px-2 pb-1 pt-1 sm:flex-nowrap sm:gap-3 sm:pb-1">
          <div className="w-full min-w-0 px-1 sm:order-3 sm:w-auto sm:flex-1">
            {strip}
            {timeline}
          </div>
          <RoundClock className="sm:order-2" />
          <div className="flex items-center gap-1 sm:order-1">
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
      <div className="grid min-h-16 grid-cols-[auto_auto_minmax(0,1fr)_auto_auto] items-center gap-x-3 px-3 py-[3px] *:row-start-2">
        <div className="col-start-3 !row-start-1 min-w-0" style={beside}>{strip}</div>
        <Transport />
        <RoundClock />
        <div className="min-w-0" style={beside}>{timeline}</div>
        <SpeedControl />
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
