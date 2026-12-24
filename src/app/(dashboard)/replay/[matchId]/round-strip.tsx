"use client";

import { Fragment, useEffect, useRef } from "react";
import { useT } from "@/lib/i18n/client";
import type { ReplayRoundInfo } from "@/lib/replay/types";
import { cn } from "@/lib/utils/cn";
import { halfIndex } from "@/lib/utils/sideSplit";
import { useReplayPlayer } from "@/stores/replay-player";
import { useReplayScreen } from "./replay-context";
import { REASONS, reasonOf } from "./round-reason";
import { focusRing, sideFill, sideText } from "./styles";

function useRoundLabel() {
  const t = useT();
  const { ownWon } = useReplayScreen();
  return (r: ReplayRoundInfo) => {
    const won = ownWon(r);
    const key = won === null ? "roundLabel" : won ? "roundWon" : "roundLost";
    return t(`replay2d.player.${key}`, { n: r.number, side: r.winner, reason: t(reasonOf(r.winReason).label) });
  };
}

/** A round we lost steps back; every round of a foreign match looks the same. */
function tone(won: boolean | null, on: boolean) {
  const text =
    won === null ? (on ? "font-bold text-[var(--text-primary)]" : "text-[var(--text-secondary)]")
    : won ? "font-bold text-[var(--text-primary)]"
    : on ? "text-[var(--text-secondary)]"
    : "text-[var(--text-tertiary)]";
  if (on) return cn(text, "bg-[var(--surface-4)] shadow-[inset_0_0_0_2px_var(--text-primary)]");
  return cn(text, won === null ? "bg-[var(--surface-2)]" : won ? "bg-[var(--surface-3)]" : "bg-[var(--surface-1)]");
}

const startsHalf = (rounds: ReplayRoundInfo[], i: number) => i > 0 && halfIndex(rounds[i].number) !== halfIndex(rounds[i - 1].number);

/** One row for the top bar: number, how it was won and by which side, a gap at every half. */
export function RoundStrip() {
  const t = useT();
  const { rounds, goToRound, ownWon } = useReplayScreen();
  const label = useRoundLabel();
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
                "relative flex h-11 min-w-6 w-9 shrink flex-col items-center justify-center gap-[3px] overflow-hidden rounded-md pb-[3px] font-mono text-[13px] leading-none transition-colors",
                focusRing,
                tone(ownWon(r), on),
                !on && "hover:bg-[var(--surface-4)]"
              )}
            >
              {r.number}
              <Icon className={cn("h-[13px] w-[13px]", sideText[r.winner])} aria-hidden />
              <span aria-hidden className={cn("absolute inset-x-0 bottom-0 h-[3px]", sideFill[r.winner])} />
            </button>
          </Fragment>
        );
      })}
    </nav>
  );
}

/** Phone: every round as a tile, with what the icons mean. */
export function RoundGrid({ onPick }: { onPick: () => void }) {
  const t = useT();
  const { rounds, goToRound, ownWon } = useReplayScreen();
  const label = useRoundLabel();
  const current = useReplayPlayer((s) => s.roundNumber);
  return (
    <>
      <div className="grid max-h-[50dvh] grid-cols-6 gap-1.5 overflow-y-auto sm:grid-cols-12">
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
              </button>
            </Fragment>
          );
        })}
      </div>
      <p className="mt-3 flex flex-wrap justify-between gap-x-3 gap-y-1 text-xs text-[var(--text-secondary)]">
        {Object.values(REASONS).map(({ Icon, label: l }) => (
          <span key={l} className="flex items-center gap-1">
            <Icon className="h-3.5 w-3.5 text-[var(--text-tertiary)]" aria-hidden />
            {t(l)}
          </span>
        ))}
      </p>
    </>
  );
}
