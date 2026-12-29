"use client";

import { Fragment, useEffect, useMemo, useRef } from "react";
import { useNotes } from "@/components/replay/notes/notes-store";
import { useT } from "@/lib/i18n/client";
import type { ReplayRoundInfo } from "@/lib/replay/types";
import { cn } from "@/lib/utils/cn";
import { halfIndex } from "@/lib/utils/sideSplit";
import { useReplayPlayer } from "@/stores/replay-player";
import { useReplayScreen } from "./replay-context";
import { REASONS, reasonOf } from "./round-reason";
import { focusRing, sideFill, sideText } from "./styles";

/** Rounds with something for us to see: a teammate's note not watched yet, a serious mistake of our players (of the selected one, like the list and the timeline). */
function useMarks(): { notes: Set<number>; mistakes: Set<number> } {
  const { viewer } = useReplayScreen();
  const all = useNotes((s) => s.notes);
  const findings = useReplayPlayer((s) => s.findings);
  const selected = useReplayPlayer((s) => s.selected);
  const notes = useMemo(() => new Set(all.filter((n) => !n.seen).map((n) => n.roundNumber)), [all]);
  const mistakes = useMemo(
    () => new Set(findings.filter((f) => f.severity === "high" && viewer.ownSteamIds.includes(f.steamId) && (!selected || f.steamId === selected)).map((f) => f.roundNumber)),
    [findings, viewer.ownSteamIds, selected]
  );
  return { notes, mistakes };
}

type Marks = ReturnType<typeof useMarks>;

function useRoundLabel({ notes, mistakes }: Marks) {
  const t = useT();
  const { ownWon } = useReplayScreen();
  return (r: ReplayRoundInfo) => {
    const won = ownWon(r);
    const key = won === null ? "roundLabel" : won ? "roundWon" : "roundLost";
    return [
      t(`replay2d.player.${key}`, { n: r.number, side: r.winner, reason: t(reasonOf(r.winReason).label) }),
      ...(notes.has(r.number) ? [t("replay2d.player.roundNote")] : []),
      ...(mistakes.has(r.number) ? [t("replay2d.player.roundMistake")] : []),
    ].join(", ");
  };
}

/** Side by side in the corner. The mistake's keeps its place when the note is watched and its dot goes. */
function Dots({ round, marks, className }: { round: number; marks: Marks; className: string }) {
  return (
    <span aria-hidden className={cn("absolute flex gap-0.5 *:rounded-full", className)}>
      {marks.notes.has(round) && <span className="bg-[var(--accent-2)]" />}
      {marks.mistakes.has(round) && <span className="bg-[var(--mistake)]" />}
    </span>
  );
}

/** A round we lost steps back; every round of a foreign match looks the same. */
function tone(won: boolean | null, on: boolean) {
  const text =
    won === null ? (on ? "font-bold text-[var(--text-primary)]" : "text-[var(--text-secondary)]")
    : won ? "font-bold text-[var(--text-primary)]"
    : on ? "text-[var(--text-secondary)]"
    : "text-[var(--text-tertiary)]";
  if (on) return cn(text, "bg-[var(--surface-4)] shadow-[inset_0_0_0_2px_var(--text-primary)] focus-visible:shadow-[inset_0_0_0_2px_var(--text-primary),0_0_0_3px_var(--accent-glow)]");
  return cn(text, won === null ? "bg-[var(--surface-2)]" : won ? "bg-[var(--surface-3)]" : "bg-[var(--surface-1)]");
}

const startsHalf = (rounds: ReplayRoundInfo[], i: number) => i > 0 && halfIndex(rounds[i].number) !== halfIndex(rounds[i - 1].number);

/** One row for the top bar: number, how it was won and by which side, a gap at every half. */
export function RoundStrip() {
  const t = useT();
  const { rounds, goToRound, ownWon } = useReplayScreen();
  const marks = useMarks();
  const label = useRoundLabel(marks);
  const current = useReplayPlayer((s) => s.roundNumber);
  const strip = useRef<HTMLElement>(null);

  // Overtime matches scroll: keep the current round in sight.
  useEffect(() => {
    const el = strip.current;
    const on = el?.querySelector<HTMLElement>("[aria-current]");
    if (el && on) el.scrollLeft = on.offsetLeft - el.clientWidth / 2 + on.offsetWidth / 2;
  }, [current]);

  return (
    <nav ref={strip} aria-label={t("replay2d.player.rounds")} className="relative flex min-w-0 flex-1 gap-[3px] overflow-x-auto py-1.5 [scrollbar-width:none]">
      {rounds.map((r, i) => {
        const { Icon } = reasonOf(r.winReason);
        const on = r.number === current;
        return (
          <Fragment key={r.number}>
            {startsHalf(rounds, i) && <span aria-hidden className="mx-[3px] my-1 w-px shrink-0 bg-[var(--border-hover)]" />}
            <button
              type="button"
              onClick={() => goToRound(r.number)}
              aria-label={label(r)}
              title={label(r)}
              aria-current={on ? "true" : undefined}
              className={cn(
                "relative flex h-11 min-w-6 w-9 shrink flex-col items-center justify-center gap-[3px] overflow-hidden rounded-md pb-[3px] pt-1 font-mono text-[13px] leading-none transition-colors",
                focusRing,
                tone(ownWon(r), on),
                !on && "hover:bg-[var(--surface-4)]"
              )}
            >
              {r.number}
              <Icon className={cn("h-[13px] w-[13px]", sideText[r.winner])} aria-hidden />
              <span aria-hidden className={cn("absolute inset-x-0 bottom-0 h-[3px]", sideFill[r.winner])} />
              <Dots round={r.number} marks={marks} className="right-1 top-1 *:size-[5px]" />
            </button>
          </Fragment>
        );
      })}
    </nav>
  );
}

function DotKey({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span aria-hidden className={cn("size-1.5 rounded-full", color)} />
      {label}
    </span>
  );
}

/** Phone: every round as a tile, with what the icons mean. */
export function RoundGrid({ onPick }: { onPick: () => void }) {
  const t = useT();
  const { rounds, goToRound, ownWon } = useReplayScreen();
  const marks = useMarks();
  const label = useRoundLabel(marks);
  const current = useReplayPlayer((s) => s.roundNumber);
  return (
    <>
      <div className="-m-1 grid max-h-[50dvh] grid-cols-6 gap-1.5 overflow-y-auto p-1 sm:grid-cols-12">
        {rounds.map((r, i) => {
          const { Icon } = reasonOf(r.winReason);
          const on = r.number === current;
          return (
            <Fragment key={r.number}>
              {startsHalf(rounds, i) && <span aria-hidden className="col-span-full my-1 h-px bg-[var(--border-hover)]" />}
              <button
                type="button"
                onClick={() => {
                  goToRound(r.number);
                  onPick();
                }}
                aria-label={label(r)}
                aria-current={on ? "true" : undefined}
                className={cn(
                  "relative flex h-12 items-center justify-center gap-1 overflow-hidden rounded-lg pb-[3px] font-mono text-[15px]",
                  focusRing,
                  tone(ownWon(r), on)
                )}
              >
                {r.number}
                <Icon className={cn("h-3.5 w-3.5", sideText[r.winner])} aria-hidden />
                <span aria-hidden className={cn("absolute inset-x-0 bottom-0 h-[3px]", sideFill[r.winner])} />
                <Dots round={r.number} marks={marks} className="right-1.5 top-1.5 *:size-1.5" />
              </button>
            </Fragment>
          );
        })}
      </div>
      <p className="mt-3 flex flex-wrap justify-between gap-x-3 gap-y-1 sm:justify-start sm:gap-x-4 text-xs text-[var(--text-secondary)]">
        {Object.values(REASONS).map(({ Icon, label: l }) => (
          <span key={l} className="flex items-center gap-1">
            <Icon className="h-3.5 w-3.5 text-[var(--text-tertiary)]" aria-hidden />
            {t(l)}
          </span>
        ))}
        {marks.mistakes.size + marks.notes.size > 0 && (
          <span className="flex w-full gap-x-4 sm:w-auto">
            {marks.mistakes.size > 0 && <DotKey color="bg-[var(--mistake)]" label={t("replay2d.player.roundMistake")} />}
            {marks.notes.size > 0 && <DotKey color="bg-[var(--accent-2)]" label={t("replay2d.player.roundNote")} />}
          </span>
        )}
      </p>
    </>
  );
}
