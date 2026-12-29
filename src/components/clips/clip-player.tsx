"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Download, Link2, Loader2, Pause, Play, RotateCcw, SquarePlay } from "lucide-react";
import { useLocale, useT } from "@/lib/i18n/client";
import { tickAtTime } from "@/lib/clips/clip";
import { cn } from "@/lib/utils/cn";
import { DownloadButton, FormatMenu, SendButton, TOOL, useClipLink } from "./clip-actions";
import { ClipTrack, clipSeconds, type ClipTrackHandle } from "./clip-track";
import { useClipFile } from "./use-clip-file";
import { useClipPlayback, useReducedMotion } from "./use-clip-playback";
import { useClipScene, type PlayableClip } from "./use-clip-scene";

/** Sharpness cap of the canvas: more costs frames and shows nothing. */
const MAX_DPR = 2;

/** On a picture this small the burned-in words are too small to read, all but the clock; the file still has them. */
const BARE_PX = 320;

/** Bordered button on a computer; one cell of the column beside the picture on a phone. */
const SIDE_TOOL = cn(
  TOOL,
  "max-md:flex-col max-md:gap-1 max-md:text-xs max-md:text-[var(--text-secondary)] md:mb-2.5 md:h-10 md:rounded-lg md:border md:border-[var(--border-hover)] md:bg-[var(--surface-2)] md:px-3.5 md:hover:bg-[var(--surface-3)]"
);
const SHARED_TOOL = "h-11 rounded-lg border border-[var(--border-hover)] bg-[var(--surface-2)] px-3.5 hover:bg-[var(--surface-3)]";
const MINI_TOOL = "max-md:border-0 max-md:[&_.label]:sr-only";

/**
 * Behind a public link there is little to do, so the picture takes the whole
 * width. From 600 px the file waits beside the timeline; a narrower clip gives
 * the timeline a row of its own. Somebody who may open the match has the way
 * to its replay there too.
 */
const SHARED_GRID = {
  guest:
    "grid-cols-[minmax(0,1fr)_auto] [grid-template-areas:'scr_scr'_'ctl_ctl'_'snd_dl'] @[600px]:md:[grid-template-areas:'scr_scr'_'ctl_dl']",
  /** One button and no more than one cut: there is room for both from here. */
  guestShort:
    "grid-cols-[minmax(0,1fr)_auto] [grid-template-areas:'scr_scr'_'ctl_ctl'_'snd_dl'] @[400px]:md:[grid-template-areas:'scr_scr'_'ctl_dl']",
  replay:
    "grid-cols-[minmax(0,1fr)_auto_auto] [grid-template-areas:'scr_scr_scr'_'ctl_ctl_ctl'_'snd_rp_dl'] @[600px]:md:[grid-template-areas:'scr_scr_scr'_'ctl_rp_dl']",
};
/** A tool standing beside the timeline. */
const BESIDE = "@[600px]:md:mb-0 @[600px]:md:items-center @[600px]:md:border-t @[600px]:md:border-[var(--border)]";
const BESIDE_SHORT = "@[400px]:md:mb-0 @[400px]:md:items-center @[400px]:md:border-t @[400px]:md:border-[var(--border)]";
const OWN_GRID =
  "md:w-auto md:grid-cols-[auto_1fr_auto_auto] md:grid-rows-none md:gap-x-2 md:[grid-template-areas:'scr_scr_scr_scr'_'ctl_ctl_ctl_ctl'_'rp_._dl_ln']";

/**
 * The 2D clip with everything one does with it: play, scrub, download (MP4,
 * GIF under the arrow), send it from a phone, copy a public link, open the
 * moment in the replay. `mini` (phones) is the strip under the top bar while
 * the list is scrolled. Behind a public link (`clip.share`) there is no link
 * to make, and a replay only for who may open the match. `flat`: a part of a studio screen, no frame of
 * its own; the list beside it already says the title. While a file is recorded
 * the preview stands still, and `onRecording` lets the screen hold the rest.
 */
export function ClipPlayer({
  clip: c,
  replayHref,
  mini = false,
  flat = false,
  onRecording,
}: {
  clip: PlayableClip;
  replayHref?: string;
  mini?: boolean;
  flat?: boolean;
  onRecording?: (on: boolean) => void;
}) {
  const t = useT();
  const locale = useLocale();
  const canvas = useRef<HTMLCanvasElement>(null);
  const track = useRef<ClipTrackHandle>(null);
  const [width, setWidth] = useState(0);
  const { linking, copyLink } = useClipLink(c);
  const { status, makeRender, marks, retry } = useClipScene(c);
  const render = useMemo(() => makeRender?.() ?? null, [makeRender]);
  const file = useClipFile(c, makeRender);
  const reducedMotion = useReducedMotion();
  const { segments } = c.clip;
  const shared = !!c.share;
  const short = shared && !replayHref && segments.length <= 2;

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const size = Math.round(width * Math.min(MAX_DPR, typeof window === "undefined" ? 1 : window.devicePixelRatio || 1));
  const show = useCallback(
    (seconds: number) => {
      track.current?.show(seconds);
      const el = canvas.current;
      const ctx = el?.getContext("2d");
      if (!el || !ctx || !render || size === 0) return;
      if (el.width !== size) el.width = el.height = size;
      render(ctx, size, tickAtTime(segments, seconds), { bare: mini || (flat && width < BARE_PX) ? width : undefined, pulse: !reducedMotion, pins: true });
    },
    [render, segments, size, width, mini, flat, reducedMotion]
  );
  const ready = status === "ready";
  const recording = file.progress != null;
  const { duration, playing, toggle, seek } = useClipPlayback(segments, { ready, autoPlay: !reducedMotion, hold: recording }, show);
  useEffect(() => onRecording?.(recording), [recording, onRecording]);

  /** A round without stored positions has no replay either. */
  const noReplay = recording || status === "missing";
  const LinkIcon = linking ? Loader2 : Link2;

  return (
    <div className="@container grid min-w-0">
      <section
        aria-label={c.title}
        className={cn(
          "grid overflow-hidden border-[var(--border)] bg-[var(--surface-1)]",
          !flat && "md:rounded-xl md:border",
          shared ? SHARED_GRID[replayHref ? "replay" : short ? "guestShort" : "guest"] : OWN_GRID,
          shared
            ? null
            : mini
              ? "max-md:grid-cols-[128px_minmax(0,1fr)_44px_44px] max-md:grid-rows-[1fr_auto_auto] max-md:border-b max-md:shadow-[var(--shadow-lg)] max-md:[grid-template-areas:'scr_ttl_ttl_ttl'_'scr_snd_dl_ln'_'ctl_ctl_ctl_rp']"
              : "max-md:grid-cols-[var(--side)_minmax(0,1fr)] max-md:grid-rows-[1fr_1fr_1fr_auto_auto] max-md:[--side:clamp(200px,calc(100svh-512px),260px)] max-md:[grid-template-areas:'scr_rp'_'scr_dl'_'scr_ln'_'ctl_ctl'_'snd_snd']",
          !flat && !mini && "max-md:rounded-xl max-md:border"
        )}
      >
        <div className="relative aspect-square bg-[var(--canvas)] [grid-area:scr]">
          <canvas
            ref={canvas}
            role="img"
            aria-label={t("replay2d.moments.aria", { title: c.title, subtitle: c.subtitle })}
            className={cn("block h-full w-full", !ready && "invisible")}
          />
          {status === "loading" && (
            <Loader2 className="absolute left-1/2 top-1/2 h-7 w-7 -translate-x-1/2 -translate-y-1/2 animate-spin text-[var(--accent)]" role="status" aria-label={t("common.loading")} />
          )}
          {status === "missing" && (
            <p className="absolute inset-0 flex items-center justify-center p-4 text-center text-sm text-[var(--text-secondary)]">{t("replay2d.moments.missing")}</p>
          )}
          {status === "error" && (
            <button type="button" onClick={retry} className={cn(TOOL, "absolute inset-0 flex-col p-3 text-center")}>
              <RotateCcw className="h-6 w-6 text-[var(--accent)]" aria-hidden />
              {!mini && t("replay2d.moments.noData")}
              <span className={cn("text-xs text-[var(--text-tertiary)]", mini && "sr-only")}>{t("replay2d.moments.retry")}</span>
            </button>
          )}
        </div>

        {mini && (
          <div className="min-w-0 px-3 py-2.5 [grid-area:ttl] md:hidden">
            <p className="truncate font-display text-lg font-bold leading-tight text-[var(--text-primary)]">{c.title}</p>
            <p className="truncate text-[13px] text-[var(--text-secondary)]">{c.subtitle}</p>
          </div>
        )}

        <div
          className={cn(
            "flex items-center gap-2 border-t border-[var(--border)] px-2.5 py-1.5 [grid-area:ctl] md:py-2",
            (!ready || recording) && "pointer-events-none opacity-40"
          )}
        >
          <button
            type="button"
            onClick={toggle}
            disabled={!ready || recording}
            aria-label={t(playing ? "replay2d.moments.pause" : "replay2d.moments.play")}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--on-accent)] hover:bg-[var(--accent-hover)] focus-visible:outline-none focus-visible:shadow-[0_0_0_3px_var(--accent-glow)]"
          >
            {playing ? <Pause className="h-[18px] w-[18px] fill-current" /> : <Play className="ml-0.5 h-[18px] w-[18px] fill-current" />}
          </button>
          <ClipTrack ref={track} clip={c.clip} marks={marks} moment={!!c.pins} onSeek={seek} />
          <span className="whitespace-nowrap font-mono text-[13px] tabular-nums text-[var(--text-secondary)]">{clipSeconds(duration, locale)} s</span>
        </div>

        {replayHref &&
          (shared ? (
            <div className={cn("mb-2.5 flex pr-2 [grid-area:rp]", BESIDE)}>
              <Link href={replayHref} inert={noReplay} aria-label={t("replay2d.moments.replay")} className={cn(TOOL, SHARED_TOOL, "md:h-10", noReplay && "opacity-40")}>
                <SquarePlay className="h-5 w-5 md:h-[18px] md:w-[18px]" aria-hidden />
                <span className="max-md:hidden">{t("replay2d.moments.replay")}</span>
              </Link>
            </div>
          ) : (
            <Link
              href={replayHref}
              inert={noReplay}
              className={cn(SIDE_TOOL, "[grid-area:rp] md:ml-2.5", noReplay && "opacity-40", mini && cn(MINI_TOOL, "max-md:border-t max-md:border-[var(--border)]"))}
            >
              <SquarePlay className="h-5 w-5 md:h-[18px] md:w-[18px]" aria-hidden />
              <span className="label">{t("replay2d.moments.replay")}</span>
            </Link>
          ))}

        {/* Computer: save the file. */}
        <DownloadButton file={file} ready={ready} beside={short} className={cn("[grid-area:dl] max-md:hidden", shared ? cn("mb-2.5 pr-2.5", short ? BESIDE_SHORT : BESIDE) : "mb-2.5")} />

        {/* Phone: send it; saving is the second choice. */}
        <FormatMenu save formats={["mp4", "gif"]} onPick={(f) => void file.download(f)}>
          <button
            type="button"
            disabled={!ready || recording}
            aria-label={mini ? t("replay2d.moments.download") : undefined}
            className={
              shared
                ? cn(TOOL, SHARED_TOOL, "mb-2.5 mr-2.5 [grid-area:dl] md:hidden")
                : cn(SIDE_TOOL, "[grid-area:dl] md:hidden", replayHref && "border-t border-[var(--border)]", mini && MINI_TOOL)
            }
          >
            <Download className="h-5 w-5" aria-hidden />
            <span className="label flex items-center gap-0.5">
              {t("replay2d.moments.download")}
              <ChevronDown className="-mr-1 h-3 w-3" aria-hidden />
            </span>
          </button>
        </FormatMenu>
        <SendButton file={file} ready={ready} short={mini} className={cn("[grid-area:snd] md:hidden", mini ? "mb-2.5 ml-3 mr-1 min-w-0 px-2" : shared ? "mb-2.5 ml-2.5 mr-2" : "mx-2.5 mb-2.5")} />

        {!shared && (
          <button
            type="button"
            onClick={() => void copyLink()}
            disabled={linking || recording || status === "missing"}
            aria-label={t("replay2d.moments.linkLabel")}
            className={cn(SIDE_TOOL, "[grid-area:ln] max-md:border-t max-md:border-[var(--border)] md:mr-2.5", mini && MINI_TOOL)}
          >
            <LinkIcon className={cn("h-5 w-5 md:h-[18px] md:w-[18px]", linking && "animate-spin")} aria-hidden />
            <span className="label">{t("replay2d.moments.link")}</span>
          </button>
        )}
      </section>
    </div>
  );
}
