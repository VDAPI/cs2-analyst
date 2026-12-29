"use client";

import Link from "next/link";
import { Play } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { useT } from "@/lib/i18n/client";
import type { RoundViewData } from "@/lib/team/match-view";
import { replayHref } from "@/components/studio";
import { PlayMap, type PlayMapCallout } from "../play-map";
import { mapWidth, ROW, Step } from "../round-view";

/**
 * Every round lost for one reason on one map: the death that decided each,
 * from where, by round number (short, so the labels fit on a phone), and the same moments as a list to watch one
 * after another. Where and who repeats is seen at once.
 */
export function TurnsView({
  map,
  title,
  advice,
  rounds,
  callouts,
  onRound,
}: {
  map: string;
  title: string;
  /** On a phone the list with the advice is scrolled away by now, so it stands above the map again. */
  advice?: string;
  /** Lost rounds with a `turn`. */
  rounds: RoundViewData[];
  callouts?: PlayMapCallout[];
  onRound: (round: number) => void;
}) {
  const t = useT();
  const turns = rounds.flatMap((r) => (r.turn ? [{ r, turn: r.turn }] : []));
  return (
    <>
      {/* On a wide screen the title is in the panel's header. */}
      <div className="border-b border-[var(--border)] px-3 py-2 sm:hidden">
        <p className="font-display text-base font-semibold leading-tight">{title}</p>
        {advice && <p className="mt-0.5 text-sm leading-snug">{advice}</p>}
      </div>
      <div className="grid justify-items-center bg-[var(--canvas)]">
        <div className="w-full" style={mapWidth(map)}>
          <PlayMap
            map={map}
            label={t("teamMatch.turnsLabel", { name: title, rounds: turns.map(({ r }) => r.round).join(", ") })}
            players={turns.flatMap(({ r, turn }) => [
              { x: turn.from[0], y: turn.from[1], side: r.side === "CT" ? ("T" as const) : ("CT" as const) },
              { x: turn.at[0], y: turn.at[1], side: r.side, state: "dead" as const, name: String(r.round) },
            ])}
            lines={turns.map(({ turn }) => ({ from: turn.from, to: turn.at, tone: "mistake" as const }))}
            callouts={callouts}
          />
        </div>
      </div>
      <ol className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
        {turns.map(({ r, turn }) => (
          <li key={r.round} className="flex">
            <button
              type="button"
              onClick={() => onRound(r.round)}
              aria-label={t("studio.roundLost", { nr: r.round })}
              className="min-h-9 w-12 shrink-0 border-r border-[var(--border)] font-mono text-sm font-semibold tabular-nums hover:bg-[var(--surface-2)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none pointer-coarse:min-h-11 sm:w-14"
            >
              R{r.round}
            </button>
            <Link
              href={replayHref({ matchId: r.matchId, round: r.round, tick: turn.tick })}
              aria-label={t("teamMatch.openStep", { clock: turn.clock, text: turn.text })}
              className={cn(ROW, "group/step min-w-0 flex-1 grid-cols-[64px_minmax(0,1fr)_auto_14px] !px-3 hover:bg-[var(--surface-2)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:!pr-5")}
            >
              <Step step={turn} />
              <Play aria-hidden className="h-3.5 w-3.5 fill-current text-[var(--accent)] group-hover/step:text-[var(--accent-hover)]" />
            </Link>
          </li>
        ))}
      </ol>
    </>
  );
}
