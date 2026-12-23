"use client";

import { cn } from "@/lib/utils/cn";
import { useT } from "@/lib/i18n/client";
import { insightsOfRound, splitHalves, type AxisRound, type BuyType, type Insight } from "@/lib/studio/rounds";
import { KeyBadge } from "./key-badge";
import { SIDE_VAR, toneStyle } from "./tones";

interface RoundAxisProps {
  rounds: AxisRound[];
  insights?: Insight[];
  /** Badge number of the open insight: its rounds stand out, the rest dims. */
  openNr?: number | null;
  currentRound?: number;
  onRound: (round: number) => void;
}

/** Every round of the match: won (lime) or lost, buy type, insight badges. One row per half and overtime. */
export function RoundAxis({ rounds, insights = [], openNr = null, currentRound, onRound }: RoundAxisProps) {
  const t = useT();
  const open = insights.find((i) => i.nr === openNr);
  const buyName: Record<BuyType, string> = {
    P: t("studio.buyPistol"),
    E: t("studio.buyEco"),
    S: t("studio.buyForce"),
    F: t("studio.buyFull"),
  };

  return (
    <div className="grid grow auto-rows-fr divide-y divide-[var(--border)]">
      {splitHalves(rounds).map((half) => (
        <div
          key={half.key}
          className="grid grid-cols-[repeat(12,minmax(0,1fr))] items-center gap-[3px] px-3 py-2.5 sm:grid-cols-[52px_repeat(12,minmax(0,1fr))] sm:gap-[5px] sm:px-5 sm:py-3"
        >
          <div className="col-span-full mb-1 flex items-baseline gap-2 font-mono font-semibold leading-none tabular-nums sm:col-span-1 sm:mb-0 sm:flex-col sm:items-start sm:justify-center sm:gap-2">
            <b className="text-sm" style={half.side ? { color: SIDE_VAR[half.side] } : undefined}>
              {half.side ?? half.key.toUpperCase()}
            </b>
            <span className="text-base tracking-[-0.04em] sm:text-[22px]">
              {half.won}:{half.lost}
            </span>
          </div>
          {half.rounds.map((round) => {
            const own = insightsOfRound(insights, round.nr);
            const hit = open?.rounds.includes(round.nr) ?? false;
            const tone = hit && open ? open.tone : own[0]?.tone;
            const current = round.nr === currentRound;
            return (
              <button
                key={round.nr}
                type="button"
                onClick={() => onRound(round.nr)}
                aria-label={[
                  t(round.won ? "studio.roundWon" : "studio.roundLost", { nr: round.nr }),
                  round.buy && buyName[round.buy],
                  own.length > 0 && t("studio.roundInsights", { list: own.map((i) => i.nr).join(", ") }),
                ]
                  .filter(Boolean)
                  .join(", ")}
                aria-current={current || undefined}
                style={tone ? toneStyle(tone) : undefined}
                className="group/rd grid max-h-[156px] min-w-0 grid-rows-[20px_minmax(44px,1fr)_16px] gap-1 self-stretch focus-visible:outline-none sm:gap-[5px]"
              >
                <span className="flex min-w-0 justify-center gap-0.5">
                  {own.map((i) => (
                    <KeyBadge
                      key={i.nr}
                      nr={i.nr}
                      tone={i.tone}
                      dim={open ? i.nr !== open.nr : false}
                      className={own.length > 1 ? "w-auto min-w-0 max-w-4 flex-1 text-xs" : undefined}
                    />
                  ))}
                </span>
                <span
                  className={cn(
                    "grid place-items-center rounded font-mono text-[13px] tabular-nums group-focus-visible/rd:ring-2 group-focus-visible/rd:ring-[var(--accent)] sm:text-[15px]",
                    round.won
                      ? open && !hit
                        ? "bg-[color-mix(in_srgb,var(--accent-2)_26%,var(--surface-1))] font-medium text-[var(--text-primary)]"
                        : "bg-[var(--accent-2)] font-semibold text-[var(--on-accent)]"
                      : open && !hit
                        ? "bg-[var(--surface-2)] text-[var(--text-tertiary)]"
                        : "bg-[var(--surface-3)] text-[var(--text-secondary)] ring-1 ring-inset ring-[var(--border-hover)]",
                    hit && "font-bold outline outline-2 outline-offset-1 outline-[var(--c)]",
                    hit && !round.won && "text-[var(--text-primary)] ring-0",
                    current
                      ? "outline outline-2 outline-offset-1 outline-[var(--text-primary)]"
                      : "group-hover/rd:shadow-[0_0_0_2px_var(--text-secondary)]"
                  )}
                >
                  {round.nr}
                </span>
                <span aria-hidden className={cn("text-center font-mono text-xs leading-4 text-[var(--text-tertiary)]", hit && "text-[var(--text-primary)]")}>
                  {round.buy}
                </span>
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/** Key to the axis: the lime square and the buy letters. */
export function RoundAxisLegend({ className }: { className?: string }) {
  const t = useT();
  const buys = [
    ["P", t("studio.buyPistol")],
    ["E", t("studio.buyEco")],
    ["S", t("studio.buyForce")],
    ["F", t("studio.buyFull")],
  ];
  return (
    <div className={cn("flex items-center gap-2.5 whitespace-nowrap text-xs text-[var(--text-secondary)] max-sm:w-full max-sm:pb-2 sm:ml-auto", className)}>
      <span className="flex items-center gap-1.5">
        <i aria-hidden className="h-2.5 w-2.5 rounded-sm bg-[var(--accent-2)]" />
        {t("studio.won")}
      </span>
      {buys.map(([letter, label]) => (
        <span key={letter}>
          <b className="mr-1 font-mono font-semibold text-[var(--text-primary)]">{letter}</b>
          {label}
        </span>
      ))}
    </div>
  );
}

/** What a shut rounds panel shows: the whole match as thin bars, or the half scores in a strip. */
export function RoundSummary({ rounds, stacked }: { rounds: AxisRound[]; stacked?: boolean }) {
  const halves = splitHalves(rounds);
  if (stacked) {
    return halves.map((h) => (
      <span key={h.key} style={h.side ? { color: SIDE_VAR[h.side] } : undefined}>
        {h.won}:{h.lost}
      </span>
    ));
  }
  return (
    <span className="flex gap-1.5">
      <span className="sr-only">{halves.map((h) => `${h.won}:${h.lost}`).join(", ")}</span>
      {halves.map((h) => (
        <span key={h.key} aria-hidden className="flex gap-px sm:gap-0.5">
          {h.rounds.map((r) => (
            <i
              key={r.nr}
              className={cn(
                "h-3.5 w-1.5 rounded-sm sm:h-4 sm:w-[7px]",
                r.won ? "bg-[var(--accent-2)]" : "bg-[var(--surface-3)] ring-1 ring-inset ring-[var(--border-hover)]"
              )}
            />
          ))}
        </span>
      ))}
    </span>
  );
}
