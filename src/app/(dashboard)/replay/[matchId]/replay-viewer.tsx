"use client";

import { useEffect } from "react";
import { ChevronLeft, ChevronRight, Loader2, RotateCcw } from "lucide-react";
import { ClipEditor, useClipOpen } from "@/components/replay/clip/clip-editor";
import { LiveBanner, LiveControl, LiveProvider, useLiveRow } from "@/components/replay/live/live";
import { DrawOverlay } from "@/components/replay/notes/draw-overlay";
import { NotesProvider } from "@/components/replay/notes/notes-provider";
import { MAP_MARGIN } from "@/components/replay/stage/camera";
import { ReplayStage, StageProvider } from "@/components/replay/stage/replay-stage";
import { Button } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { TICK_RATE } from "@/lib/replay/types";
import { cn } from "@/lib/utils/cn";
import { useReplayPlayer } from "@/stores/replay-player";
import { BottomBar } from "./bottom-bar";
import { KillsSection } from "./kill-list";
import { PhoneLists, SideLists } from "./lists";
import { fetchOnDemandParts } from "./on-demand";
import { PlaylistBar } from "./playlist-bar";
import { LEAD_S, ReplayScreenProvider, useReplayScreen, type ReplayMatch } from "./replay-context";
import { Roster } from "./roster";
import { focusRing } from "./styles";
import { TopBar } from "./top-bar";
import { usePanel, usePhoneLists, useSideways, useWide } from "./use-panels";
import { useReplayKeys } from "./use-replay-keys";

export interface ReplayStart {
  round: number;
  /** Moment to open at (playback stands a little before it). */
  tick: number | null;
  player: string | null;
  findingId: string | null;
}

/** The 2D replay: one full-window screen (map, rosters, lists, controls). */
export function ReplayViewer({ match, start }: { match: ReplayMatch; start: ReplayStart }) {
  const { matchId, viewer } = match;

  useEffect(() => {
    const s = useReplayPlayer.getState();
    s.setSelected(start.player);
    s.setActiveFinding(start.findingId);
    void s.loadFindings(matchId);
    void s.loadRound(matchId, start.round, { at: start.tick == null ? undefined : start.tick - LEAD_S * TICK_RATE });
    return s.reset;
    // The address only says where to start.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId]);

  const ready = useReplayPlayer((s) => s.status === "ready");
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(fetchOnDemandParts, 1000);
    return () => clearTimeout(timer);
  }, [ready]);

  return (
    <StageProvider>
      <LiveProvider matchId={matchId} viewer={viewer}>
        <NotesProvider matchId={matchId} viewer={viewer}>
          <ReplayScreenProvider match={match}>
            <Screen />
          </ReplayScreenProvider>
        </NotesProvider>
      </LiveProvider>
    </StageProvider>
  );
}

/** Height of the top and bottom bars on a wide screen. */
const BARS = 167;

function Screen() {
  const { stepRound, mapConfig } = useReplayScreen();
  const wide = useWide();
  const liveRow = useLiveRow() === "row";
  const [left] = usePanel("left");
  const clip = useClipOpen();
  // The clip panel stands in their place, folded or not.
  const right = usePanel("right")[0] || clip;
  const lists = usePhoneLists().open || clip;
  const sideways = useSideways();
  useReplayKeys(stepRound);

  // The side panels take the width a map of this shape leaves, so neither side of it stays empty.
  const { w, h } = mapConfig?.content ?? { w: 1, h: 1 };
  const ratio = (w / h).toFixed(3);
  const side = `clamp(236px, (100vw - (100dvh - ${BARS + 2 * MAP_MARGIN.wide}px) * ${ratio} - ${2 * MAP_MARGIN.wide}px) / 2, 380px)`;
  const columns = `${left ? side : "0px"} minmax(0,1fr) ${clip ? `max(${side}, clamp(320px, 26vw, 380px))` : right ? side : "0px"}`;
  // Phone: as tall as this map is at full width (8 px less leaves the roster whole on a 360 × 780 screen).
  const mapHeight = `min(46dvh, (100vw - ${2 * MAP_MARGIN.phone}px) / ${ratio} + ${2 * MAP_MARGIN.phone - 8}px)`;
  return (
    <div
      // Clicks don't take the focus, so Space keeps playing instead of pressing the last button.
      onMouseDown={(e) => {
        if ((e.target as Element).closest("button, a")) e.preventDefault();
      }}
      className={cn(
        "grid h-full overflow-hidden bg-[var(--canvas)] text-[var(--text-primary)] max-lg:pl-[env(safe-area-inset-left)] max-lg:pr-[env(safe-area-inset-right)]",
        "grid-cols-[minmax(0,1fr)] grid-rows-[auto_var(--replay-map)_minmax(0,1fr)_auto] [grid-template-areas:'top'_'map'_'side'_'bottom']",
        !lists && "max-lg:grid-rows-[auto_minmax(0,1fr)_auto_auto]",
        // Phone on its side: the bar and the lists stand next to the map, which gets the whole height.
        "max-lg:[@media(min-width:560px)_and_(max-height:520px)]:grid-cols-[minmax(0,1fr)_clamp(368px,100vw-320px,460px)] max-lg:[@media(min-width:560px)_and_(max-height:520px)]:grid-rows-[auto_minmax(0,1fr)_auto] max-lg:[@media(min-width:560px)_and_(max-height:520px)]:[grid-template-areas:'map_top'_'map_side'_'bottom_bottom']",
        "lg:grid-cols-[var(--replay-columns)] lg:grid-rows-[auto_minmax(0,1fr)_auto] lg:[grid-template-areas:'top_top_top'_'left_map_side'_'bottom_bottom_bottom']"
      )}
      style={{ ["--replay-columns" as string]: columns, ["--replay-map" as string]: mapHeight }}
    >
      <div inert={clip && sideways} className="relative [grid-area:top]">
        {wide !== null && <TopBar wide={wide} />}
        {wide === false && liveRow && (
          <div className="flex justify-center pb-1.5">
            <LiveControl />
          </div>
        )}
      </div>
      {wide && left && (
        <aside className="flex min-h-0 flex-col gap-3 pb-2 pl-2 [grid-area:left]">
          <Roster side="CT" />
          <KillsSection />
        </aside>
      )}
      <MapArea wide={wide} />
      {wide && right && (
        <aside inert={clip} className="flex min-h-0 flex-col gap-3 pb-2 pr-2 [grid-area:side]">
          <Roster side="T" />
          <SideLists />
        </aside>
      )}
      {wide === false && (
        <div inert={clip} className="flex min-h-0 flex-col [grid-area:side]">
          <PhoneLists />
        </div>
      )}
      <ClipSlot />
      <div className="relative z-20 [grid-area:bottom]">{wide !== null && <BottomBar wide={wide} />}</div>
    </div>
  );
}

function MapArea({ wide }: { wide: boolean | null }) {
  const t = useT();
  const { mapName, mapConfig, playlist } = useReplayScreen();
  const round = useReplayPlayer((s) => s.roundNumber);
  return (
    <main className="relative min-h-0 min-w-0 [grid-area:map]">
      <ReplayStage mapName={mapName} mapConfig={mapConfig} label={t("replay2d.player.mapLabel", { map: mapName, round })}>
        {playlist && <PlaylistBar playlist={playlist} className="absolute left-2 top-2" />}
        <LiveBanner />
        <LoadState />
        <DrawOverlay />
      </ReplayStage>
      {wide && (
        <>
          <FoldHandle panel="left" />
          <FoldHandle panel="right" />
        </>
      )}
    </main>
  );
}

/** Tab on the map's edge that folds the panel next to it. */
function FoldHandle({ panel }: { panel: "left" | "right" }) {
  const t = useT();
  const [open, toggle] = usePanel(panel);
  const Icon = (panel === "left") === open ? ChevronLeft : ChevronRight;
  const label = t(open ? "replay2d.player.foldPanel" : "replay2d.player.unfoldPanel");
  return (
    <button
      type="button"
      onClick={toggle}
      aria-expanded={open}
      aria-label={label}
      title={label}
      className={cn(
        "absolute top-1/2 flex h-16 w-5 -translate-y-1/2 items-center justify-center border border-[var(--border)] bg-[var(--glass-bg)] text-[var(--text-tertiary)] before:absolute before:-inset-x-2.5 before:inset-y-0 hover:text-[var(--text-primary)]",
        panel === "left" ? "left-0 rounded-r-lg border-l-0" : "right-0 rounded-l-lg border-r-0",
        focusRing
      )}
    >
      <Icon className="h-4 w-4" aria-hidden />
    </button>
  );
}

function LoadState() {
  const t = useT();
  const { matchId } = useReplayScreen();
  const status = useReplayPlayer((s) => s.status);
  const empty = useReplayPlayer((s) => s.status === "ready" && s.round?.frames.length === 0);
  if (status === "error" || empty) {
    return (
      <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[var(--overlay)] p-4 text-center text-sm">
        {t(empty ? "replay2d.player.noFrames" : "replay2d.player.loadFailed")}
        {!empty && (
          <Button
            variant="secondary"
            onClick={() => {
              const s = useReplayPlayer.getState();
              void s.loadRound(matchId, s.roundNumber);
            }}
          >
            <RotateCcw className="h-4 w-4" aria-hidden />
            {t("replay2d.player.retry")}
          </Button>
        )}
      </div>
    );
  }
  if (status === "ready") return null;
  return (
    <div role="status" className="pointer-events-none absolute inset-0 flex items-center justify-center">
      {/* Local rounds load in 0.2 s: no flash of a spinner. */}
      <Loader2 className="h-8 w-8 animate-spin text-[var(--accent-hover)]" aria-hidden />
      <span className="sr-only">{t("replay2d.player.loading")}</span>
    </div>
  );
}

/** The clip editor lies over the lists while it's open; on a phone on its side over the bar too, it needs the height. */
function ClipSlot() {
  const { matchId, mapName, mapConfig, viewer } = useReplayScreen();
  return (
    <div className="z-10 min-h-0 bg-[var(--canvas)] [grid-area:side] empty:hidden max-lg:[@media(min-width:560px)_and_(max-height:520px)]:row-start-1">
      <ClipEditor matchId={matchId} mapName={mapName} mapConfig={mapConfig} canShare={viewer.isUploader || viewer.team !== null} />
    </div>
  );
}
