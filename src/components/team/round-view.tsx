"use client";

import Link from "next/link";
import { Play } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { useT } from "@/lib/i18n/client";
import { radarCrop } from "@/lib/studio/radar-crop";
import type { RoundStep, RoundViewData } from "@/lib/team/match-view";
import { InfoPopover } from "@/components/ui";
import { replayHref } from "@/components/studio";
import { SIDE_VAR, TONE_VAR } from "@/components/studio/tones";
import { PlayMap, type PlayMapCallout } from "./play-map";

/**
 * One round of a team (`roundView` in src/lib/team/match-view.ts): what was
 * played, the still map with the duel that decided it, and the round's few
 * turning points. Goes inside `RoundPreview`, which has the arrows, the state
 * at the key moment and the way into the replay.
 */
export function RoundView({
  map,
  round,
  callouts,
  replay = true,
}: {
  map: string;
  round: RoundViewData;
  callouts?: PlayMapCallout[];
  /** False where the viewer may not open the replay: the steps are plain rows. */
  replay?: boolean;
}) {
  const t = useT();
  const { players, routes, nades, lines, bomb } = round.map;
  const drawn = players.length + routes.length + nades.length > 0;
  return (
    <>
      <div className="flex min-h-11 flex-wrap items-center gap-x-2.5 gap-y-0.5 border-b border-[var(--border)] px-3 py-1.5 sm:px-5">
        {/* The match score belongs to the round's number: next to "lost retake" it reads as the retake's result. */}
        <span className="mr-1.5 whitespace-nowrap font-mono text-sm tabular-nums text-[var(--text-secondary)]">
          R{round.round} · <b className="font-semibold text-[var(--text-primary)]">{round.score.join(":")}</b>
        </span>
        <span className="flex min-w-0 items-center gap-2.5 max-sm:order-last max-sm:w-full">
          <b className="font-mono text-sm" style={{ color: SIDE_VAR[round.side] }}>
            {round.side}
          </b>
          {round.name && <span className="font-display text-base font-semibold leading-tight">{round.name}</span>}
          {round.who.length > 0 && (
            <InfoPopover label={t("teamMatch.who")}>
              <ul className="space-y-0.5">
                {round.who.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </InfoPopover>
          )}
        </span>
        <span className={cn("ml-auto text-sm", round.won ? "text-[var(--accent-2)]" : "text-[var(--text-secondary)]")}>{round.won ? t("studio.won") : round.why}</span>
      </div>
      {drawn ? (
        <div className="grid justify-items-center bg-[var(--canvas)]">
          <div className="w-full" style={mapWidth(map)}>
            <PlayMap
              map={map}
              label={t("teamMatch.mapLabel", { nr: round.round, name: round.name })}
              players={players}
              routes={routes}
              nades={nades}
              lines={lines}
              bomb={bomb}
              callouts={callouts}
            />
          </div>
        </div>
      ) : (
        <p className="grid min-h-40 place-items-center bg-[var(--canvas)] p-6 text-center text-sm text-[var(--text-secondary)]">{t("teamMatch.noMap")}</p>
      )}
      <ol className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
        {round.steps.map((s, i) => (
          <li key={i}>
            {replay ? (
              <Link
                href={replayHref({ matchId: round.matchId, round: round.round, tick: s.tick })}
                aria-label={t("teamMatch.openStep", { clock: s.clock, text: s.text })}
                className={cn(ROW, "group/step grid-cols-[64px_minmax(0,1fr)_auto_14px] hover:bg-[var(--surface-2)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none")}
              >
                <Step step={s} />
                <Play aria-hidden className="h-3.5 w-3.5 fill-current text-[var(--accent)] group-hover/step:text-[var(--accent-hover)]" />
              </Link>
            ) : (
              <div className={ROW}>
                <Step step={s} />
              </div>
            )}
          </li>
        ))}
      </ol>
    </>
  );
}

/** As wide as the map can be while the screen still shows what is under it. */
export function mapWidth(map: string): React.CSSProperties {
  const crop = radarCrop(map);
  return { maxWidth: `calc((100dvh - 360px) * ${(crop.w / crop.h).toFixed(3)})`, minWidth: "min(100%, 480px)" };
}

/** Line of a timeline or a list of moments: when, what, players left. */
export const ROW = "grid min-h-9 grid-cols-[64px_minmax(0,1fr)_auto] items-center gap-x-3 px-3 py-1.5 text-sm pointer-coarse:min-h-11 sm:px-5";

export function Step({ step }: { step: RoundStep }) {
  return (
    <>
      <span className="whitespace-nowrap font-mono text-[13px] tabular-nums text-[var(--text-secondary)]">{step.clock}</span>
      <span className="min-w-0">
        <b className="mr-2 font-semibold" style={step.tone ? { color: TONE_VAR[step.tone] } : undefined}>
          {step.text}
        </b>
        {step.deaths ? (
          step.deaths.map((d, i) => (
            <span key={i}>
              {i > 0 && ", "}
              <span style={{ color: SIDE_VAR[d.side] }}>{d.name}</span>
            </span>
          ))
        ) : (
          <span className="text-[var(--text-secondary)]">{step.detail}</span>
        )}
      </span>
      <span
        className={cn(
          "font-mono text-[13px] font-semibold tabular-nums",
          step.us < step.them ? "text-[var(--mistake)]" : step.us > step.them ? "text-[var(--good)]" : "text-[var(--text-secondary)]"
        )}
      >
        {step.us}v{step.them}
      </span>
    </>
  );
}
