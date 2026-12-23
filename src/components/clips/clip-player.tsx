"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { ChevronDown, Download, Link2, Loader2, Pause, Play, RotateCcw, Send, SquarePlay, X } from "lucide-react";
import { useToast } from "@/components/ui";
import { createShareLink, shareOrCopy } from "@/components/share/share-button";
import { useLocale, useT } from "@/lib/i18n/client";
import { tickAtTime } from "@/lib/clips/clip";
import { cn } from "@/lib/utils/cn";
import { ClipTrack, clipSeconds, type ClipTrackHandle } from "./clip-track";
import { useClipFile } from "./use-clip-file";
import { useClipPlayback, useReducedMotion } from "./use-clip-playback";
import { useClipScene, type PlayableClip } from "./use-clip-scene";

/** Sharpness cap of the canvas: more costs frames and shows nothing. */
const MAX_DPR = 2;

const TOOL =
  "flex items-center justify-center gap-2 text-sm font-semibold text-[var(--text-primary)] transition-colors focus-visible:outline-none focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] disabled:pointer-events-none disabled:opacity-40";
/** Bordered button on a computer; one cell of the column beside the picture on a phone. */
const SIDE_TOOL = cn(
  TOOL,
  "max-md:flex-col max-md:gap-1 max-md:text-xs max-md:text-[var(--text-secondary)] md:mb-2.5 md:h-10 md:rounded-lg md:border md:border-[var(--border-hover)] md:bg-[var(--surface-2)] md:px-3.5 md:hover:bg-[var(--surface-3)]"
);
const MINI_TOOL = "max-md:border-0 max-md:[&_.label]:sr-only";
const LIME = "bg-[var(--accent-2)] text-[var(--on-accent)] hover:bg-[var(--accent-2-hover)]";
const MENU_ITEM =
  "flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-3 text-sm text-[var(--text-primary)] outline-none data-[highlighted]:bg-[var(--surface-4)]";

function FormatMenu({ children, formats, onPick }: { children: ReactNode; formats: Array<"mp4" | "gif">; onPick: (f: "mp4" | "gif") => void }) {
  const t = useT();
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger asChild>{children}</Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align="end"
          sideOffset={6}
          className="z-50 min-w-40 rounded-xl border border-[var(--border-hover)] bg-[var(--surface-2)] p-1 shadow-[var(--shadow-md)]"
        >
          {formats.map((f) => (
            <Menu.Item key={f} onSelect={() => onPick(f)} className={MENU_ITEM}>
              <Download className="h-4 w-4 text-[var(--text-tertiary)]" aria-hidden />
              {t(f === "mp4" ? "replay2d.moments.mp4" : "replay2d.moments.gif")}
            </Menu.Item>
          ))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

/**
 * The 2D clip with everything one does with it: play, scrub, download (MP4,
 * GIF under the arrow), send it from a phone, copy a public link, open the
 * moment in the replay. `mini` (phones) is the strip under the top bar while
 * the list is scrolled. Behind a public link (`clip.share`) there is no link
 * to make and no replay to open.
 */
export function ClipPlayer({ clip: c, replayHref, mini = false }: { clip: PlayableClip; replayHref?: string; mini?: boolean }) {
  const t = useT();
  const locale = useLocale();
  const toast = useToast();
  const canvas = useRef<HTMLCanvasElement>(null);
  const track = useRef<ClipTrackHandle>(null);
  const [width, setWidth] = useState(0);
  const [linking, setLinking] = useState(false);
  const { status, makeRender, side, retry } = useClipScene(c);
  const render = useMemo(() => makeRender?.() ?? null, [makeRender]);
  const file = useClipFile(c, makeRender);
  const reducedMotion = useReducedMotion();
  const { segments } = c.clip;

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
      render(ctx, size, tickAtTime(segments, seconds), { layout: width, bare: mini, pulse: !reducedMotion });
    },
    [render, segments, size, width, mini, reducedMotion]
  );
  const { duration, playing, toggle, seek } = useClipPlayback(segments, { ready: status === "ready", autoPlay: !reducedMotion }, show);

  async function copyLink() {
    setLinking(true);
    try {
      const url = await createShareLink({ kind: "clip", matchId: c.matchId, steamId: c.steamId, round: c.round, clip: c.clip });
      const ok = await shareOrCopy(url, c.title);
      toast(
        ok
          ? { title: t("replay2d.moments.linkCopied"), description: t("replay2d.moments.linkBody"), variant: "success" }
          : { title: url, variant: "info", duration: 15000 }
      );
    } catch {
      toast({ title: t("replay2d.moments.linkFailed"), variant: "error" });
    } finally {
      setLinking(false);
    }
  }

  const ready = status === "ready";
  const recording = file.progress != null;
  const LinkIcon = linking ? Loader2 : Link2;
  const stop = (
    <>
      <X className="h-4 w-4 shrink-0" aria-hidden />
      {!mini && t("replay2d.moments.recording")}
      <span className="font-mono tabular-nums">{file.progress}%</span>
    </>
  );

  return (
    <section
      aria-label={c.title}
      className={cn(
        "grid overflow-hidden border-[var(--border)] bg-[var(--surface-1)] md:rounded-xl md:border",
        "md:w-auto md:grid-cols-[auto_1fr_auto_auto] md:grid-rows-none md:gap-x-2 md:[grid-template-areas:'scr_scr_scr_scr'_'ctl_ctl_ctl_ctl'_'rp_._dl_ln']",
        mini
          ? "max-md:grid-cols-[128px_minmax(0,1fr)_44px_44px] max-md:grid-rows-[1fr_auto_auto] max-md:border-b max-md:shadow-[var(--shadow-lg)] max-md:[grid-template-areas:'scr_ttl_ttl_ttl'_'scr_snd_dl_ln'_'ctl_ctl_ctl_rp']"
          : "max-md:grid-cols-[var(--side)_minmax(0,1fr)] max-md:grid-rows-[1fr_1fr_1fr_auto_auto] max-md:rounded-xl max-md:border max-md:[--side:clamp(200px,calc(100svh-512px),260px)] max-md:[grid-template-areas:'scr_rp'_'scr_dl'_'scr_ln'_'ctl_ctl'_'snd_snd']"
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
          !ready && "pointer-events-none opacity-40"
        )}
      >
        <button
          type="button"
          onClick={toggle}
          disabled={!ready}
          aria-label={t(playing ? "replay2d.moments.pause" : "replay2d.moments.play")}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--on-accent)] hover:bg-[var(--accent-hover)] focus-visible:outline-none focus-visible:shadow-[0_0_0_3px_var(--accent-glow)]"
        >
          {playing ? <Pause className="h-[18px] w-[18px] fill-current" /> : <Play className="ml-0.5 h-[18px] w-[18px] fill-current" />}
        </button>
        <ClipTrack ref={track} clip={c.clip} side={side} onSeek={seek} />
        <span className="whitespace-nowrap font-mono text-[13px] tabular-nums text-[var(--text-secondary)]">{clipSeconds(duration, locale)} s</span>
      </div>

      {replayHref && (
        <Link
          href={replayHref}
          className={cn(SIDE_TOOL, "[grid-area:rp] md:ml-2.5", mini && cn(MINI_TOOL, "max-md:border-t max-md:border-[var(--border)]"))}
        >
          <SquarePlay className="h-5 w-5 md:h-[18px] md:w-[18px]" aria-hidden />
          <span className="label">{t("replay2d.moments.replay")}</span>
        </Link>
      )}

      {/* Computer: save the file. */}
      <div className={cn("mb-2.5 flex [grid-area:dl] max-md:hidden", !!c.share && "mr-2.5")}>
        {recording ? (
          <button type="button" onClick={file.cancel} aria-label={t("replay2d.moments.cancel")} className={cn(TOOL, "h-10 rounded-lg bg-[var(--surface-3)] px-4")}>
            {stop}
          </button>
        ) : (
          <>
            <button type="button" disabled={!ready} onClick={() => void file.download("mp4")} className={cn(TOOL, LIME, "h-10 rounded-l-lg px-4 text-[var(--on-accent)]")}>
              <Download className="h-[18px] w-[18px]" aria-hidden />
              {t("replay2d.moments.mp4")}
            </button>
            <FormatMenu formats={["gif"]} onPick={(f) => void file.download(f)}>
              <button
                type="button"
                disabled={!ready}
                aria-label={t("replay2d.moments.more")}
                className={cn(TOOL, LIME, "h-10 w-10 rounded-r-lg border-l border-[var(--on-accent)] text-[var(--on-accent)]")}
              >
                <ChevronDown className="h-[18px] w-[18px]" aria-hidden />
              </button>
            </FormatMenu>
          </>
        )}
      </div>

      {/* Phone: send it; saving is the second choice. */}
      <FormatMenu formats={["mp4", "gif"]} onPick={(f) => void file.download(f)}>
        <button
          type="button"
          disabled={!ready || recording}
          aria-label={mini ? t("replay2d.moments.download") : undefined}
          className={cn(SIDE_TOOL, "[grid-area:dl] md:hidden", replayHref && "border-t border-[var(--border)]", mini && MINI_TOOL)}
        >
          <Download className="h-5 w-5" aria-hidden />
          <span className="label flex items-center gap-0.5">
            {t("replay2d.moments.download")}
            <ChevronDown className="-mr-1 h-3 w-3" aria-hidden />
          </span>
        </button>
      </FormatMenu>
      <button
        type="button"
        disabled={!ready}
        onClick={recording ? file.cancel : () => void file.send()}
        aria-label={recording ? t("replay2d.moments.cancel") : undefined}
        className={cn(
          TOOL,
          "h-11 rounded-lg [grid-area:snd] md:hidden",
          recording ? "bg-[var(--surface-3)]" : cn(LIME, "text-[var(--on-accent)]"),
          mini ? "mb-2.5 ml-3 mr-1 min-w-0 px-2" : "mx-2.5 mb-2.5"
        )}
      >
        {recording ? (
          stop
        ) : (
          <>
            {!mini && <Send className="h-[18px] w-[18px]" aria-hidden />}
            <span className="truncate">{t(file.ready ? "replay2d.moments.sendReady" : "replay2d.moments.send")}</span>
          </>
        )}
      </button>

      {!c.share && (
        <button
          type="button"
          onClick={() => void copyLink()}
          disabled={linking}
          aria-label={t("replay2d.moments.linkLabel")}
          className={cn(SIDE_TOOL, "[grid-area:ln] max-md:border-t max-md:border-[var(--border)] md:mr-2.5", mini && MINI_TOOL)}
        >
          <LinkIcon className={cn("h-5 w-5 md:h-[18px] md:w-[18px]", linking && "animate-spin")} aria-hidden />
          <span className="label">{t("replay2d.moments.link")}</span>
        </button>
      )}
    </section>
  );
}
