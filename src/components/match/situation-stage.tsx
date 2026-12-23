"use client";

import { useEffect, useState } from "react";
import { Maximize2, Pause, Play } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import { CLIP_TICK_RATE } from "@/lib/clips/clip";
import type { Cause } from "@/lib/findings/causes";
import { cn } from "@/lib/utils/cn";
import type { ClipSource } from "./situation-board";
import { DeathMark, Nums } from "./situation-parts";
import { SituationPreview } from "./situation-preview";
import type { SituationView } from "./situation-view";

/** What the loop shows around a mistake, seconds. */
const BEFORE_S = 4;
const AFTER_S = 1.5;

/** The one big clip of the first screen: plays by itself in a loop, opens the clip window. */
export function SituationStage({
  situation: s,
  cause,
  source,
  held,
  onOpen,
}: {
  situation: SituationView;
  /** The cause it stands for: the frame and the fact are about it. */
  cause: Cause | null;
  source: ClipSource;
  /** Stands still while the clip window is open. */
  held: boolean;
  onOpen: () => void;
}) {
  const t = useT();
  // Still until the browser says that motion is fine.
  const [playing, setPlaying] = useState(false);
  useEffect(() => setPlaying(!window.matchMedia("(prefers-reduced-motion: reduce)").matches), []);

  const row = s.rows.find((r) => r.cause === cause) ?? s.rows.at(0);
  const tick = row?.still.tick ?? s.clip.tick;
  const from = s.good ? s.clip.from : Math.max(s.clip.from, tick - BEFORE_S * CLIP_TICK_RATE);
  const to = s.good ? s.clip.to : tick + AFTER_S * CLIP_TICK_RATE;
  const name = row?.name ?? s.good?.name ?? t("raport.gora.dead.name");
  const facts = [row?.fact, s.good?.text, s.place, ...(row ? [] : s.facts)].filter(Boolean).join(" · ");

  return (
    <div data-tour="clip" className="group/stage relative flex h-full min-w-0 flex-col">
      <div className="relative h-[230px] sm:h-[340px] @[60rem]/studio:h-auto @[60rem]/studio:min-h-0 @[60rem]/studio:flex-1">
        <SituationPreview
          matchId={source.matchId}
          mapName={source.mapName}
          mapConfig={source.mapConfig}
          share={source.share}
          steamId={source.steamId}
          round={s.round}
          tick={tick}
          from={from}
          to={to}
          target={row ? row.still.target : s.clip.target}
          severity={s.clip.severity}
          mistake={row != null}
          playing={playing && !held}
          className="absolute inset-0"
        />
      </div>
      <div className="flex min-h-12 items-center gap-2.5 bg-[var(--surface-2)] px-3 text-sm text-[var(--text-secondary)] sm:px-4">
        <span className="shrink-0 font-mono text-base font-bold text-[var(--text-primary)]">
          R{s.round} <span className="font-medium">{s.time}</span>
        </span>
        {s.death && (
          <span className="flex min-w-0 max-w-[45%] shrink-0 items-center gap-1.5">
            <DeathMark label={t("raport.gora.death")} neutral={!s.costly} />
            <span className="truncate">
              <span className="text-[var(--text-primary)]">{s.death.name}</span> {s.death.weapon}
            </span>
          </span>
        )}
        <span className="min-w-0 truncate">
          <Nums>{facts}</Nums>
        </span>
        <Maximize2 className="ml-auto h-4 w-4 shrink-0 text-[var(--text-secondary)] transition-colors duration-150 group-hover/stage:text-[var(--text-primary)]" aria-hidden />
      </div>
      <button
        type="button"
        data-testid="insight-clip"
        onClick={onOpen}
        aria-label={t("raport.gora.openClip", { cause: name, round: s.round, time: s.time })}
        className="absolute inset-0 focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none"
      />
      <button
        type="button"
        onClick={() => setPlaying((p) => !p)}
        aria-label={t(playing ? "raport.gora.stage.pause" : "raport.gora.stage.play")}
        className={cn(
          "absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--overlay)] text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--surface-4)] focus-visible:shadow-[0_0_0_2px_var(--accent)] focus-visible:outline-none pointer-coarse:h-11 pointer-coarse:w-11"
        )}
      >
        {playing ? <Pause className="h-4 w-4 fill-current" aria-hidden /> : <Play className="h-4 w-4 fill-current" aria-hidden />}
      </button>
    </div>
  );
}
