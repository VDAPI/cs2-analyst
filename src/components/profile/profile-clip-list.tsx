"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ExternalLink, LoaderCircle, Play } from "lucide-react";
import type { PlayableClip } from "@/components/clips/use-clip-scene";
import { Panel } from "@/components/studio";
import type { ClipSource } from "@/lib/progress/public-profile";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";

export interface ProfileClipItem {
  key: string;
  title: string;
  length: string;
  href: string;
  /** Where to ask for the match and the player, only when the clip is played. */
  source: string;
  player: Omit<PlayableClip, keyof ClipSource>;
}

/** The player and its export code load with the first clip played. */
const ClipPlayer = dynamic(() => import("@/components/clips/clip-player").then((m) => m.ClipPlayer), { ssr: false });

/**
 * One clip and, beside it (below on a phone), the list. Until the first click
 * there is only a still map: no replay code, no replay data, no player ids.
 */
export function ProfileClipList({ clips }: { clips: ProfileClipItem[] }) {
  const t = useT();
  const [chosen, setChosen] = useState(clips[0].key);
  const [sources, setSources] = useState<Record<string, ClipSource | "loading" | "failed">>({});
  const current = clips.find((c) => c.key === chosen) ?? clips[0];
  const state = sources[current.key];
  const playable = useMemo(() => (typeof state === "object" ? { ...current.player, ...state } : null), [current.player, state]);
  const play = async (clip: ProfileClipItem) => {
    setChosen(clip.key);
    const known = sources[clip.key];
    if (known && known !== "failed") return;
    const set = (s: ClipSource | "loading" | "failed") => setSources((all) => ({ ...all, [clip.key]: s }));
    set("loading");
    try {
      const res = await fetch(clip.source);
      set(res.ok ? ((await res.json()) as ClipSource) : "failed");
    } catch {
      set("failed");
    }
  };
  const radar = current.player.mapConfig?.radarImage;
  return (
    <Panel
      id="profile.clips"
      title={t("profile.clips")}
      summary={clips.length}
      actions={
        <Link
          href={current.href}
          aria-label={t("profile.openClip", { title: current.title })}
          title={t("profile.openClip", { title: current.title })}
          className="-mr-3 ml-auto grid h-11 w-11 place-items-center rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none"
        >
          <ExternalLink className="h-4 w-4" aria-hidden />
        </Link>
      }
      bodyClassName="@container"
    >
      <div className="grid grow content-start @[32rem]:grid-cols-[320px_minmax(0,1fr)]">
        {/* Square clip + 49 px of controls, reserved from the start so nothing moves on play. */}
        <div className="grid min-h-[calc(100cqw+49px)] min-w-0 bg-[var(--canvas)] @[32rem]:min-h-[369px] @[32rem]:border-r @[32rem]:border-[var(--border)]">
          {playable ? (
            <ClipPlayer key={current.key} clip={playable} flat />
          ) : (
            <button
              type="button"
              onClick={() => play(current)}
              aria-busy={state === "loading"}
              aria-label={t("profile.playClip", { title: current.title })}
              className="group/play relative grid place-items-center overflow-hidden focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none"
            >
              {radar && (
                // eslint-disable-next-line @next/next/no-img-element -- a small WebP, the radar the clip is drawn on
                <img src={radar} alt="" className="absolute inset-0 h-full w-full object-contain opacity-70" />
              )}
              <span className="relative grid justify-items-center gap-2.5">
                <span className="grid h-14 w-14 place-items-center rounded-full bg-[var(--accent)] text-[var(--on-accent)] group-hover/play:bg-[var(--accent-hover)]">
                  {state === "loading" ? <LoaderCircle className="h-6 w-6 animate-spin" aria-hidden /> : <Play className="ml-0.5 h-6 w-6 fill-current" aria-hidden />}
                </span>
                {state === "failed" ? (
                  <span role="alert" className="rounded-md bg-[var(--surface-1)] px-2 py-1 text-sm text-[var(--text-primary)]">
                    {t("profile.clipFailed")}
                  </span>
                ) : (
                  <span className="font-mono text-sm font-semibold tabular-nums text-[var(--text-primary)]">{current.length}</span>
                )}
              </span>
            </button>
          )}
        </div>
        <ul className="flex min-w-0 flex-col @max-[32rem]:border-t @max-[32rem]:border-[var(--border)]">
          {clips.map((c) => {
            const on = c.key === current.key;
            return (
              <li key={c.key} className="flex min-h-14 border-b border-[var(--border)] last:border-b-0 @[32rem]:max-h-24 @[32rem]:flex-1 @[32rem]:last:border-b">
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => play(c)}
                  className={cn(
                    "flex w-full min-w-0 items-center gap-3 border-l-2 px-3 py-2 text-left focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:px-4",
                    on ? "border-[var(--accent)] bg-[var(--accent-muted)]" : "border-transparent hover:bg-[var(--surface-2)]"
                  )}
                >
                  <Play aria-hidden className={cn("h-4 w-4 shrink-0", on ? "fill-current text-[var(--accent-hover)]" : "text-[var(--text-tertiary)]")} />
                  <span className="min-w-0">
                    <span className="block truncate font-display text-[15px] font-semibold text-[var(--text-primary)]">{c.title}</span>
                    <span className="block truncate text-xs text-[var(--text-secondary)]">
                      {c.player.mapName} <span className="font-mono">{c.length}</span>
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </Panel>
  );
}
