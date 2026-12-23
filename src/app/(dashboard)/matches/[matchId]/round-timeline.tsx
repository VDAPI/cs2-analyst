"use client";

import { useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { Bomb, Minus, Scissors, Skull, Timer, type LucideIcon } from "lucide-react";
import { Panel } from "@/components/studio";
import { InfoPopover } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { axisMark, type RoundEnd, type RoundView, type Segment } from "@/lib/match/overview";
import { cn } from "@/lib/utils/cn";
import { otherSide, type Side } from "@/lib/utils/sideSplit";
import { RoundPanel, buyLabel, type RoundExtras } from "./round-panel";
import { SideTag } from "./side-tag";

const END_ICON: Record<NonNullable<RoundEnd>, LucideIcon> = { elimination: Skull, bomb: Bomb, defuse: Scissors, time: Timer };
const PANEL_ID = "round-panel";

const sideFill = (side: Side) => (side === "CT" ? "bg-[var(--ct-blue)]" : "bg-[var(--t-gold)]");

interface Props {
  matchId: string;
  segments: Segment[];
  /** Left and right team of the score. */
  names: [string, string];
  /** Null when the viewer didn't play: no wins or losses, only sides. */
  viewerId: string | null;
  tickRate: number;
  /** Rounds the 2D replay can show. */
  replayRounds: number[];
  initialRound: number;
  extras: Promise<RoundExtras>;
}

/** The match round by round: who won and how, what both teams bought, 3K+ and won 1vX. A round opens below. */
export function RoundTimeline({ segments, names, viewerId, initialRound, ...rest }: Props) {
  const t = useT();
  const rounds = segments.flatMap((s) => s.rounds);
  const [selected, setSelected] = useState<number | null>(initialRound);
  // The round that takes Tab; stays put while the panel is collapsed.
  const [current, setCurrent] = useState(initialRound);
  const root = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const maxEquip = Math.max(1, ...rounds.flatMap((r) => [r.own.equip, r.opp.equip]));

  const open = (n: number | null) => {
    setSelected(n);
    if (n != null) setCurrent(n);
    const url = new URL(window.location.href);
    if (n == null) url.searchParams.delete("r");
    else url.searchParams.set("r", String(n));
    window.history.replaceState(null, "", url);
  };
  const focusRound = (n: number) => root.current?.querySelector<HTMLElement>(`[data-round="${n}"]`)?.focus({ preventScroll: true });

  const click = (n: number) => {
    // On a phone the panel sits below 20+ rounds: bring it into view, and leave folding to its own button.
    const phone = window.matchMedia("(max-width: 767px)").matches;
    open(selected === n && !phone ? null : n);
    if (phone) requestAnimationFrame(() => panel.current?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));
  };

  const step = (from: number, by: number) => rounds[rounds.findIndex((r) => r.number === from) + by]?.number ?? null;
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const target =
      e.key === "ArrowLeft"
        ? step(current, -1)
        : e.key === "ArrowRight"
          ? step(current, 1)
          : e.key === "Home"
            ? rounds[0].number
            : e.key === "End"
              ? rounds[rounds.length - 1].number
              : null;
    if (target == null) return;
    e.preventDefault();
    open(target);
    focusRound(target);
  };

  const selectedRound = rounds.find((r) => r.number === selected) ?? null;
  // Regulation on one line, overtimes below it at the same scale.
  const lines = [segments.filter((s) => s.kind === "half"), segments.filter((s) => s.kind === "overtime")].filter((l) => l.length > 0);

  return (
    <Panel
      id="mecz.rundy"
      title={t("raport.mecz.rounds")}
      summary={segments.map((s) => s.score.join(":")).join(" · ")}
      bodyClassName="px-3 pb-3 sm:px-5"
      actions={
        <>
          <InfoPopover label={t("raport.wspolne.info")}>{t("raport.mecz.axisInfo")}</InfoPopover>
          <ul className="ml-auto flex flex-wrap gap-x-3 text-xs text-[var(--text-secondary)] max-md:ml-0 max-md:w-full max-md:pb-2">
          {(Object.keys(END_ICON) as NonNullable<RoundEnd>[])
            .filter((end) => rounds.some((r) => r.end === end))
            .map((end) => {
              const Icon = END_ICON[end];
              return (
                <li key={end} className="flex items-center gap-1.5">
                  <Icon className="h-3.5 w-3.5" aria-hidden />
                  {t(`raport.mecz.end.${end}`)}
                </li>
              );
            })}
          {rounds.some((r) => r.end == null) && (
            <li className="flex items-center gap-1.5">
              <Minus className="h-3.5 w-3.5" aria-hidden />
              {t("raport.mecz.noRound")}
            </li>
          )}
          </ul>
        </>
      }
    >
      <div ref={root} role="group" aria-label={t("raport.mecz.rounds")} onKeyDown={onKeyDown} className="mt-2 space-y-3">
        {lines.map((line, i) => (
          <div key={i} className="flex gap-4 max-lg:flex-col max-lg:gap-3">
            <div aria-hidden className="w-24 shrink-0 pt-6 text-[13px] max-lg:hidden">
              <p className="truncate leading-7 font-medium">{names[0]}</p>
              <p className="mt-[18px] truncate leading-7 text-[var(--text-secondary)]">{names[1]}</p>
              <p className="mt-1 leading-7 text-xs text-[var(--text-tertiary)]">{t("raport.mecz.equipment")}</p>
              <p className="text-xs leading-4 text-[var(--text-tertiary)]">{t("raport.mecz.marks")}</p>
            </div>
            {line.map((s) => (
              <div
                key={s.index}
                // An overtime is six rounds wide even when it ended sooner, so its columns match regulation.
                className={cn("min-w-0", s.kind === "half" ? "[flex:var(--n)_1_0%]" : "lg:w-[calc((100%-128px)/4)]")}
                style={{ "--n": s.kind === "half" ? s.rounds.length : 6 } as CSSProperties}
              >
                <div className="flex h-6 items-center gap-2 text-[13px] text-[var(--text-secondary)]">
                  {s.kind === "half"
                    ? t("raport.mecz.half", { n: s.index })
                    : t("raport.mecz.overtimeN", { n: s.index })}
                  {s.side && <SideTag side={s.side} />}
                  {i === 0 && s.index === 1 && (
                    <span aria-hidden className="ml-auto truncate text-xs text-[var(--text-tertiary)] lg:hidden">
                      ↑ {names[0]} · ↓ {names[1]}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-6 gap-x-1 gap-y-2 md:grid-cols-12 lg:grid-cols-[repeat(var(--n),minmax(0,1fr))]">
                  {s.rounds.map((r) => (
                    <RoundColumn
                      key={r.number}
                      round={r}
                      names={names}
                      neutral={viewerId == null}
                      maxEquip={maxEquip}
                      selected={selected === r.number}
                      tabbable={current === r.number}
                      onClick={() => click(r.number)}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>

      <div ref={panel} id={PANEL_ID} className="scroll-mb-24">
        {selectedRound && (
          <RoundPanel
            {...rest}
            round={selectedRound}
            names={names}
            viewerId={viewerId}
            prev={step(selectedRound.number, -1)}
            next={step(selectedRound.number, 1)}
            onOpen={open}
          />
        )}
      </div>
    </Panel>
  );
}

function RoundColumn({
  round: r,
  names,
  neutral,
  maxEquip,
  selected,
  tabbable,
  onClick,
}: {
  round: RoundView;
  names: [string, string];
  neutral: boolean;
  maxEquip: number;
  selected: boolean;
  tabbable: boolean;
  onClick: () => void;
}) {
  const t = useT();
  const mark = axisMark(r);
  const Icon = r.end ? END_ICON[r.end] : Minus;
  const winnerSide = r.won ? r.side : otherSide(r.side);
  const label = [
    t("raport.mecz.round", { n: r.number }),
    neutral ? t("raport.mecz.wonBy", { team: names[r.won ? 0 : 1] }) : t(`raport.mecz.result.${r.won ? "W" : "L"}`),
    t(`raport.mecz.end.${r.end ?? "none"}`),
    ...([r.own, r.opp] as const).map((x, i) => t("raport.mecz.buyLine", { team: names[i], buy: buyLabel(x.buy) })),
    ...r.marks.filter((m) => m.won !== false).map((m) => `${m.label} ${m.name}`),
  ].join(", ");

  return (
    <button
      type="button"
      data-round={r.number}
      aria-pressed={selected}
      aria-controls={PANEL_ID}
      aria-label={label}
      title={label}
      tabIndex={tabbable ? 0 : -1}
      onClick={onClick}
      className="group grid min-w-0 grid-rows-[28px_18px_28px_4px_28px_16px] rounded-lg text-center focus-visible:outline-none"
    >
      <span
        className={cn(
          "grid place-items-center rounded-md border border-transparent transition-shadow group-hover:shadow-[0_0_0_1px_var(--accent)] group-focus-visible:shadow-[0_0_0_2px_var(--accent)] group-aria-pressed:shadow-[0_0_0_2px_var(--text-primary)]",
          r.won ? "row-start-1" : "row-start-3",
          r.end == null
            ? "border-[var(--border-hover)] bg-[var(--surface-2)] text-[var(--text-tertiary)]"
            : neutral
              ? cn("text-[var(--on-accent)]", sideFill(winnerSide))
              : r.won
                ? "bg-[var(--accent-2)] text-[var(--on-accent)]"
                : "border-[var(--border-hover)] bg-[var(--surface-4)] text-[var(--text-secondary)]"
        )}
      >
        <Icon className="h-4 w-4" aria-hidden />
      </span>
      <span className="row-start-2 font-mono text-xs leading-[18px] tabular-nums text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] group-aria-pressed:font-bold group-aria-pressed:text-[var(--text-primary)]">
        {r.number}
      </span>
      <span className="row-start-5 flex items-end justify-center gap-0.5 border-b border-[var(--border-hover)]">
        {[
          { side: r.side, equip: r.own.equip },
          { side: otherSide(r.side), equip: r.opp.equip },
        ].map(({ side, equip }) => (
          <span
            key={side}
            className={cn("w-2 rounded-t-sm lg:w-[34%] lg:max-w-3", sideFill(side))}
            style={{ height: `${(equip / maxEquip) * 100}%` }}
          />
        ))}
      </span>
      {mark && (
        <span
          className={cn(
            "row-start-6 whitespace-nowrap font-mono text-xs font-semibold leading-4",
            mark.me ? "text-[var(--accent-hover)]" : mark.own || neutral ? "text-[var(--text-primary)]" : "text-[var(--text-tertiary)]"
          )}
        >
          {mark.label}
        </span>
      )}
    </button>
  );
}
