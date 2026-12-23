"use client";

import { useEffect, useRef } from "react";
import { ChevronDown, Check, Download, Link2, Loader2, Map as MapIcon, X } from "lucide-react";
import { DownloadButton, FormatMenu, SendButton, TOOL, useClipLink } from "@/components/clips/clip-actions";
import { clipSeconds } from "@/components/clips/clip-track";
import { useClipFile, type ClipFile } from "@/components/clips/use-clip-file";
import { useReducedMotion } from "@/components/clips/use-clip-playback";
import type { RadarConfig } from "@/lib/canvas/radar";
import { MAX_CLIP_SECONDS } from "@/lib/clips/clip";
import type { ClipRange } from "@/lib/clips/range";
import { useLocale, useT } from "@/lib/i18n/client";
import { clockAt } from "@/lib/replay/clock";
import { TICK_RATE } from "@/lib/replay/types";
import { cn } from "@/lib/utils/cn";
import { useReplayPlayer, type LoadedRound } from "@/stores/replay-player";
import { useLive } from "../live/live-provider";
import { useClipCrop } from "./clip-crop";
import { useClipStore } from "./clip-store";
import { FilmPreview } from "./film-preview";
import { useReplayClip, type ClipHero } from "./use-replay-clip";

const OUTLINE = "rounded-lg border border-[var(--border-hover)] bg-[var(--surface-2)] hover:bg-[var(--surface-3)]";

/** While a file is recorded nothing changes and the loop rests, so the encoder gets the processor. */
function useRecording(file: ClipFile, freeze: () => void, thaw: () => void): ClipFile {
  const run = async (work: () => Promise<void>) => {
    const p = useReplayPlayer.getState();
    const { setRecording } = useClipStore.getState();
    const { playing } = p;
    if (playing) p.pause();
    setRecording(true);
    freeze();
    try {
      await work();
    } finally {
      thaw();
      // Closed or left in the meantime: playback isn't the clip's any more.
      if (useClipStore.getState().range) {
        setRecording(false);
        if (playing) useReplayPlayer.getState().play();
      }
    }
  };
  return { ...file, download: (format) => run(() => file.download(format)), send: () => run(file.send) };
}

export function ClipPanel({
  match,
  round,
  range,
  canShare,
}: {
  match: { matchId: string; mapName: string; mapConfig: RadarConfig | null };
  round: LoadedRound;
  range: ClipRange;
  canShare: boolean;
}) {
  const t = useT();
  const locale = useLocale();
  const reducedMotion = useReducedMotion();
  const leading = useLive()?.view.role === "leading";
  const { clip, film, preview, hero, follows, freeze, thaw } = useReplayClip(match, round, range);
  const file = useRecording(useClipFile(clip, film.makeRender), freeze, thaw);
  const { linking, copyLink } = useClipLink(clip);
  useClipCrop(film, follows);

  const seconds = (range.to - range.from) / TICK_RATE;
  const recording = file.progress != null;
  const LinkIcon = linking ? Loader2 : Link2;

  return (
    <section
      aria-label={t("replay2d.clips.title")}
      className="@container flex h-full min-h-0 flex-col gap-3 overflow-y-auto p-3 animate-fade-in max-lg:pt-1 lg:border-l lg:border-[var(--border)] lg:bg-[var(--surface-1)]"
    >
      <div className="hidden overflow-hidden rounded-lg border border-[var(--border)] lg:block [@media(max-height:660px)]:hidden">
        <FilmPreview render={preview} range={range} label={`${t("replay2d.clips.preview")}: ${clip.title}, ${clip.subtitle}`} pulse={!reducedMotion} />
      </div>

      <div className="flex items-center gap-2.5">
        <span className="font-mono text-xl font-semibold tabular-nums" aria-label={`${t("replay2d.clips.length")}: ${clipSeconds(seconds, locale)} s`}>
          {clipSeconds(seconds, locale)} s
        </span>
        <span className="whitespace-nowrap font-mono text-[13px] tabular-nums text-[var(--text-secondary)]">
          {seconds >= MAX_CLIP_SECONDS ? (
            <span className="text-[var(--warning)]">{t("replay2d.clips.limit", { n: MAX_CLIP_SECONDS })}</span>
          ) : (
            `${clockAt(round, range.from)} – ${clockAt(round, range.to)}`
          )}
        </span>
        <button
          type="button"
          onClick={() => useClipStore.getState().close()}
          disabled={recording}
          aria-label={t("replay2d.clips.close")}
          title={`${t("replay2d.clips.close")} (Esc)`}
          className={cn(TOOL, "-my-1 -mr-1.5 ml-auto h-10 w-10 shrink-0 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)]")}
        >
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>

      {hero && <CameraChoice hero={hero} follows={follows} disabled={recording} />}

      <div className="flex gap-2">
        <DownloadButton file={file} ready className="min-w-0 flex-1 max-lg:hidden" />
        <SendButton file={file} ready className="min-w-0 flex-1 lg:hidden" />
        <FormatMenu formats={["mp4", "gif"]} onPick={(f) => void file.download(f)}>
          <button type="button" disabled={recording} aria-label={t("replay2d.moments.download")} className={cn(TOOL, OUTLINE, "h-11 w-14 shrink-0 gap-1 lg:hidden")}>
            <Download className="h-5 w-5" aria-hidden />
            <ChevronDown className="-mr-1 h-3 w-3" aria-hidden />
          </button>
        </FormatMenu>
        {canShare && (
          <button
            type="button"
            onClick={() => void copyLink()}
            disabled={linking || recording}
            aria-label={t("replay2d.moments.linkLabel")}
            title={t("replay2d.moments.linkLabel")}
            className={cn(TOOL, OUTLINE, "h-11 w-11 shrink-0 lg:h-10 @min-[300px]:lg:w-auto @min-[300px]:lg:px-3")}
          >
            <LinkIcon className={cn("h-5 w-5 lg:h-[18px] lg:w-[18px]", linking && "animate-spin")} aria-hidden />
            <span className="hidden @min-[300px]:lg:inline">{t("replay2d.moments.link")}</span>
          </button>
        )}
      </div>

      {(file.done || leading) && (
        <p role="status" className="flex flex-wrap items-center gap-x-3 text-[13px] text-[var(--text-secondary)]">
          {file.done && (
            <span className="flex items-center gap-1.5 font-mono tabular-nums">
              <Check className="h-4 w-4 text-[var(--good)]" aria-hidden />
              {file.done}
            </span>
          )}
          {leading && <span>{t("replay2d.clips.held")}</span>}
        </p>
      )}
    </section>
  );
}

/** Follow a player or show the whole map. */
function CameraChoice({ hero, follows, disabled }: { hero: ClipHero; follows: boolean; disabled: boolean }) {
  const t = useT();
  const group = useRef<HTMLDivElement>(null);
  const pick = (follow: boolean) => {
    if (follow) useReplayPlayer.getState().setSelected(hero.steamId);
    useClipStore.getState().setWholeMap(!follow);
  };
  const option = (on: boolean) =>
    cn(
      TOOL,
      "h-10 min-w-0 flex-1 rounded-md px-2 font-medium lg:h-9",
      on ? "bg-[var(--surface-4)]" : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
    );
  return (
    <div
      ref={group}
      role="radiogroup"
      aria-label={t("replay2d.clips.camera")}
      className="flex rounded-lg bg-[var(--surface-2)] p-0.5"
      onKeyDown={(e) => {
        if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key) || disabled) return;
        e.preventDefault();
        e.stopPropagation();
        pick(!follows);
        group.current?.querySelector<HTMLElement>(`[data-follow="${!follows}"]`)?.focus();
      }}
    >
      <button type="button" role="radio" aria-checked={follows} data-follow="true" tabIndex={follows ? 0 : -1} disabled={disabled} onClick={() => pick(true)} className={option(follows)}>
        <span aria-hidden className={cn("h-2.5 w-2.5 shrink-0 rounded-full", hero.side === "CT" ? "bg-[var(--ct-blue)]" : "bg-[var(--t-gold)]")} />
        <span className="truncate">{hero.name}</span>
      </button>
      <button type="button" role="radio" aria-checked={!follows} data-follow="false" tabIndex={follows ? -1 : 0} disabled={disabled} onClick={() => pick(false)} className={option(!follows)}>
        <MapIcon className="h-4 w-4 shrink-0" aria-hidden />
        <span className="truncate">{t("replay2d.clips.map")}</span>
      </button>
    </div>
  );
}

/** Tapping a player while the clip shows the whole map means "follow this one". */
export function useFollowPicked() {
  useEffect(
    () =>
      useReplayPlayer.subscribe((s, prev) => {
        if (s.selected && s.selected !== prev.selected) useClipStore.getState().setWholeMap(false);
      }),
    []
  );
}
