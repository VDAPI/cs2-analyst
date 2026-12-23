"use client";

import { Layers } from "lucide-react";
import { ClipButton } from "@/components/replay/clip/clip-editor";
import { DrawButton, NoteMarks } from "@/components/replay/notes/notes";
import { RoundTimeline } from "@/components/replay/timeline/round-timeline";
import { WinProbStrip } from "@/components/winprob/winprob-strip";
import { useT } from "@/lib/i18n/client";
import { LayerItems } from "./layer-items";
import { Menu } from "./menu";
import { useReplayScreen } from "./replay-context";
import { RoundClock, SpeedControl, Transport } from "./transport";

/** Always on screen: transport, clock, timeline, speed and the tools. */
export function BottomBar({ wide }: { wide: boolean }) {
  const t = useT();
  const { matchId, viewer, goToFinding, locked, chance } = useReplayScreen();
  const timeline = (
    <RoundTimeline ownSteamIds={viewer.ownSteamIds} onFinding={goToFinding} compact={!wide}>
      <NoteMarks />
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
      <div className={shell}>
        {strip}
        <div className="flex flex-col gap-1 px-2 pb-2 pt-1.5">
          <div inert={locked} className="min-w-0 px-1">
            {timeline}
          </div>
          <div className="flex items-center justify-between gap-1">
            <RoundClock />
            <div inert={locked} className="flex items-center gap-1">
              <Transport />
              <SpeedControl single />
            </div>
            <div className="flex items-center">
              <DrawButton />
              <ClipButton />
            </div>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className={shell}>
      {strip}
      <div className="flex min-h-16 items-center gap-3 px-3 py-2">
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
