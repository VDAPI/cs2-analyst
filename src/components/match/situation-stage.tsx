"use client";

import { useEffect, useState } from "react";
import { Maximize2, Pause, Play } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import { loopAround } from "@/lib/clips/clip";
import type { Cause } from "@/lib/findings/causes";
import { cn } from "@/lib/utils/cn";
import type { ClipSource } from "./situation-board";
import { DeathMark, Nums } from "./situation-parts";
import { SituationPreview } from "./situation-preview";
import type { SituationView } from "./situation-view";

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
  const loop = loopAround(tick);
  const from = s.good ? s.clip.from : Math.max(s.clip.from, loop.from);
  const to = s.good ? s.clip.to : loop.to;
  const name = row?.name ?? s.good?.name ?? t("raport.gora.dead.name");
  const facts = [row?.fact, s.good?.text, s.place, ...(row ? [] : s.facts)].filter(Boolean).join(" · ");

  return (
    <div data-tour="clip" className="group/stage relative flex min-w-0 flex-col @[60rem]/studio:h-full">
      <div className="relative h-[210px] sm:h-[340px] @[60rem]/studio:h-auto @[60rem]/studio:min-h-0 @[60rem]/studio:flex-1">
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
          mate={row?.still.mate ?? null}
          playing={playing && !held}
          className="absolute inset-0"
        />
      </div>
      {/* Two lines on a phone: who and when, under them what and where. */}
      <div className="relative flex min-h-12 flex-wrap items-center gap-x-2.5 bg-[var(--surface-2)] py-2 pl-3 pr-10 text-sm text-[var(--text-secondary)] sm:flex-nowrap sm:py-0 sm:pl-4 sm:pr-11">
        <span className="shrink-0 font-mono text-base font-bold text-[var(--text-primary)]">
          R{s.round} <span className="font-medium">{s.time}</span>
        </span>
        {s.death && (
          <span className="flex min-w-0 flex-1 items-center sm:max-w-[45%] sm:flex-none sm:shrink-0 gap-1.5">
            <DeathMark label={t("raport.gora.death")} neutral={!s.costly} />
            <span className="truncate">
              <span className="text-[var(--text-primary)]">{s.death.name}</span> {s.death.weapon}
            </span>
          </span>
        )}
        {facts && (
          <span className={cn("sm:min-w-0 sm:basis-auto sm:truncate", s.death ? "basis-full" : "min-w-0")}>
            <Nums>{facts}</Nums>
          </span>
        )}
        <Maximize2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)] transition-colors duration-150 group-hover/stage:text-[var(--text-primary)]" aria-hidden />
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
