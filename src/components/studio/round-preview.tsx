"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import type { Insight, Side } from "@/lib/studio/rounds";
import { KeyBadge } from "./key-badge";
import { Panel } from "./panel";
import { ReplayLink, type ReplayTarget } from "./replay-link";
import { SIDE_VAR } from "./tones";

interface PreviewTeam {
  name: string;
  side: Side;
  alive: number;
}

interface RoundPreviewProps {
  /** Panel id, "<screen>.preview". */
  id: string;
  round: number;
  /** Every round number of the match, for the arrows. */
  rounds: number[];
  /** Round clock of the shown moment, "0:43"; none when the round has no stored positions. */
  time?: string;
  us?: PreviewTeam;
  them?: PreviewTeam;
  insight?: Pick<Insight, "nr" | "tone">;
  /** Leave out where the viewer may not open the replay (example analysis, shared links). */
  replay?: ReplayTarget;
  onRound: (round: number) => void;
  /** Usually a `MomentMap`; nothing shows the "no preview" line. */
  children?: React.ReactNode;
}

/** Panel with one frozen moment of the selected round and the way into the 2D replay. */
export function RoundPreview({ id, round, rounds, time, us, them, insight, replay, onRound, children }: RoundPreviewProps) {
  const t = useT();
  const index = rounds.indexOf(round);
  const badge = insight && <KeyBadge nr={insight.nr} tone={insight.tone} />;
  const step = (by: -1 | 1, label: string, Icon: typeof ChevronLeft) => (
    <button
      type="button"
      disabled={index < 0 || rounds[index + by] === undefined}
      onClick={() => onRound(rounds[index + by])}
      aria-label={label}
      className="grid h-11 w-9 place-items-center rounded text-[var(--text-secondary)] hover:bg-[var(--surface-3)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:opacity-30 sm:h-8 sm:w-7 pointer-coarse:h-11 pointer-coarse:w-11"
    >
      <Icon aria-hidden className="h-4 w-4" />
    </button>
  );
  const replayIcon = replay && <ReplayLink target={replay} time={time} size="icon" />;

  return (
    <Panel
      id={id}
      title={t("studio.preview")}
      summary={
        <>
          <span>
            R{round} {time}
          </span>
          {replayIcon}
        </>
      }
      stripSummary={
        <>
          <span>R{round}</span>
          {time && <span>{time}</span>}
          {replayIcon}
        </>
      }
      actions={
        <>
          <div className="flex items-center font-mono text-sm font-semibold tabular-nums max-sm:ml-auto sm:text-[15px]">
            {step(-1, t("studio.prevRound"), ChevronLeft)}
            <span aria-hidden className="@[72rem]/studio:hidden">
              R{round}
            </span>
            <span className="sr-only whitespace-nowrap @[72rem]/studio:not-sr-only">{t("studio.round", { nr: round })}</span>
            {step(1, t("studio.nextRound"), ChevronRight)}
          </div>
          {badge}
          <span className="font-mono text-[15px] tabular-nums text-[var(--text-secondary)] max-sm:hidden">{time}</span>
          {us && them && (
            <div className="flex items-center gap-1.5 whitespace-nowrap font-mono text-[15px] font-semibold tabular-nums">
              <TeamCount team={us} />
              <span aria-hidden className="font-normal text-[var(--text-tertiary)]">
                v
              </span>
              <TeamCount team={them} reverse />
            </div>
          )}
          {replay && <ReplayLink target={replay} time={time} className="ml-auto max-sm:hidden" />}
        </>
      }
    >
      {replay && (
        <div className="bg-[var(--canvas)] px-3 pt-2 sm:hidden">
          <ReplayLink target={replay} time={time} size="block" />
        </div>
      )}
      {children ?? (
        <p className="grid min-h-40 grow place-items-center bg-[var(--canvas)] p-6 text-center text-sm text-[var(--text-secondary)]">
          {t("studio.noPreview")}
        </p>
      )}
    </Panel>
  );
}

function TeamCount({ team, reverse }: { team: PreviewTeam; reverse?: boolean }) {
  return (
    <span className={`flex items-center gap-1.5 ${reverse ? "flex-row-reverse" : ""}`} style={{ color: SIDE_VAR[team.side] }}>
      <span className="hidden max-w-24 truncate font-sans text-sm font-medium @[80rem]/studio:inline">{team.name}</span>
      <i aria-hidden className="hidden h-2 w-2 rounded-full bg-current @[80rem]/studio:inline-block" />
      <span className="sr-only">{team.name}</span>
      {team.alive}
    </span>
  );
}
