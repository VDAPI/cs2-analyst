"use client";

import { cn } from "@/lib/utils/cn";
import { useT } from "@/lib/i18n/client";
import type { PlayRow, RestRound } from "@/lib/team/match-view";
import { SIDE_VAR } from "@/components/studio/tones";

interface RoundProps {
  /** 0 when no single round is on the map. */
  currentRound: number;
  onRound: (round: number) => void;
}

/** What was played more than once: the play, its usual way in, and the rounds it won and lost. */
export function PlayList({ rows, currentRound, onRound }: RoundProps & { rows: PlayRow[] }) {
  const t = useT();
  return (
    <ol className="divide-y divide-[var(--border)]">
      {rows.map((p) => {
        const won = p.rounds.filter((r) => r.won).length;
        return (
          <li key={`${p.side}${p.title}`} className="grid grid-cols-[24px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-3 py-3 sm:min-h-16 sm:grid-cols-[24px_minmax(0,1fr)_auto_156px] sm:px-5">
            <b className="self-start pt-0.5 font-mono text-[13px] font-semibold" style={{ color: SIDE_VAR[p.side] }}>
              {p.side}
            </b>
            <div className="min-w-0">
              <h3 className="font-display text-base font-semibold leading-tight">{p.title}</h3>
              {p.who && <p className="mt-0.5 line-clamp-2 text-[13px] text-[var(--text-secondary)]">{p.who}</p>}
            </div>
            <p className="text-right font-mono tabular-nums">
              <span className="sr-only">{t("teamMatch.wonOf")}</span>
              <b className="text-xl font-semibold leading-tight">{won}</b>
              <span className="text-[var(--text-secondary)]">/{p.rounds.length}</span>
              {p.full && (
                <span className="block whitespace-nowrap text-xs text-[var(--text-secondary)]">
                  full {p.full.won}/{p.full.of}
                </span>
              )}
            </p>
            <div className="col-span-2 col-start-2 flex flex-wrap gap-1 sm:col-span-1 sm:col-start-4">
              {p.rounds.map((r) => (
                <RoundChip key={r.round} {...r} currentRound={currentRound} onRound={onRound} />
              ))}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** The rounds no row covers, each named by what it was: quiet, but none goes missing. */
export function RestRounds({ title, rounds, currentRound, onRound }: RoundProps & { title: string; rounds: RestRound[] }) {
  const groups = [...new Set(rounds.map((r) => `${r.side} ${r.label}`))].map((key) => rounds.filter((r) => `${r.side} ${r.label}` === key));
  const sides = new Set(rounds.map((r) => r.side)).size > 1;
  return (
    <section aria-label={title} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[var(--border)] px-3 py-3 text-[13px] text-[var(--text-secondary)] sm:px-5">
      <h3 className="text-[var(--text-tertiary)]">{title}</h3>
      {groups.map((g) => (
        <span key={g[0].round} className="flex flex-wrap items-center gap-1.5">
          {sides && (
            <b className="font-mono text-xs font-semibold" style={{ color: SIDE_VAR[g[0].side] }}>
              {g[0].side}
            </b>
          )}
          {g[0].label}
          {g.map((r) => (
            <RoundChip key={r.round} {...r} currentRound={currentRound} onRound={onRound} />
          ))}
        </span>
      ))}
    </section>
  );
}

/** As in the studio's insight rows. */
function RoundChip({ round, won, currentRound, onRound }: RoundProps & { round: number; won: boolean }) {
  const t = useT();
  return (
    <button
      type="button"
      onClick={() => onRound(round)}
      aria-label={t(won ? "studio.roundWon" : "studio.roundLost", { nr: round })}
      aria-current={round === currentRound || undefined}
      className={cn(
        "relative grid h-[26px] w-7 place-items-center rounded font-mono text-[13px] tabular-nums after:absolute after:-inset-y-1.5 after:inset-x-0 after:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] pointer-coarse:h-[34px] pointer-coarse:w-11",
        won ? "bg-[var(--accent-2)] font-semibold text-[var(--on-accent)]" : "bg-[var(--surface-3)] text-[var(--text-secondary)] ring-1 ring-inset ring-[var(--border-hover)]",
        round === currentRound ? "outline outline-2 outline-offset-1 outline-[var(--text-primary)]" : "hover:shadow-[0_0_0_2px_var(--text-secondary)]"
      )}
    >
      {round}
    </button>
  );
}
