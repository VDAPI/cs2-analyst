"use client";

import { useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { Bomb, Minus, Scissors, Skull, Timer, type LucideIcon } from "lucide-react";
import { Panel } from "@/components/studio";
import { InfoPopover } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { axisMark, type RoundEnd, type RoundView, type Segment } from "@/lib/match/overview";
import type { RoundMapView } from "@/lib/match/round-map";
import { runningScores, sideSpans, type MatchFact } from "@/lib/match/story";
import { cn } from "@/lib/utils/cn";
import { otherSide, type Side } from "@/lib/utils/sideSplit";
import { RoundPanel, buyLabel, type RoundExtras } from "./round-panel";

const END_ICON: Record<NonNullable<RoundEnd>, LucideIcon> = { elimination: Skull, bomb: Bomb, defuse: Scissors, time: Timer };
const PANEL_ID = "round-panel";

const sideFill = (side: Side) => (side === "CT" ? "bg-[var(--ct-blue)]" : "bg-[var(--t-gold)]");
const signed = (n: number) => (n > 0 ? `+${n}` : String(Math.abs(n)));

/** The whole match on one line from this frame width; below it every half has a line of 12. */
const LAYOUT = {
  regular: {
    line: "@[45rem]/studio:flex-row @[45rem]/studio:gap-x-3.5",
    segment: "@[45rem]/studio:min-w-[104px] @[45rem]/studio:[flex:var(--n)_1_0%]",
    grid: "@[45rem]/studio:grid-cols-[repeat(var(--n),minmax(0,1fr))]",
  },
  /** More than one overtime needs the room. */
  long: {
    line: "@[60rem]/studio:flex-row @[60rem]/studio:gap-x-3.5",
    segment: "@[60rem]/studio:min-w-[104px] @[60rem]/studio:[flex:var(--n)_1_0%]",
    grid: "@[60rem]/studio:grid-cols-[repeat(var(--n),minmax(0,1fr))]",
  },
} as const;

/** Rows of one column: win of the left team, number, win of the right one, lead, buys, plays. */
const ROWS = "grid-rows-[24px_16px_24px_6px_32px_6px_20px_16px] md:grid-rows-[24px_16px_24px_4px_42px_4px_20px_16px]";
/** Units of the lead line's own drawing; it stretches to the row. */
const LEAD_H = 44;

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
  /** The story of the match: its rounds stand out on the lead line. */
  fact: MatchFact | null;
  /** Where the kills of each round happened. */
  maps: Record<number, RoundMapView>;
  radarImage: string | null;
  /** Where the lower floor's name goes, on maps that have one. */
  floorLabel: { x: number; y: number } | null;
  extras: Promise<RoundExtras>;
}

/** The match round by round: who won and how, the lead, what both teams bought, 3K+ and won 1vX. A round opens below. */
export function RoundTimeline({ segments, names, viewerId, initialRound, fact, maps, ...rest }: Props) {
  const t = useT();
  const rounds = segments.flatMap((s) => s.rounds);
  const scores = runningScores(rounds);
  const leads = scores.map(([a, b]) => a - b);
  const [selected, setSelected] = useState<number | null>(initialRound);
  // The round that takes Tab; stays put while the panel is collapsed.
  const [current, setCurrent] = useState(initialRound);
  const root = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const maxEquip = Math.max(1, ...rounds.flatMap((r) => [r.own.equip, r.opp.equip]));
  const [low, high] = [Math.min(0, ...leads), Math.max(0, ...leads)];
  // A close match keeps small steps instead of being blown up to the full height.
  const range = { low: Math.min(low, -2), high: Math.max(high, 2) };
  const layout = LAYOUT[rounds.length > 30 ? "long" : "regular"];
  const manyOvertimes = segments.filter((s) => s.kind === "overtime").length > 1;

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
    // On a phone the panel sits below the whole axis: bring it into view, and leave folding to its own button.
    const phone = window.matchMedia("(max-width: 767px)").matches;
    open(selected === n && !phone ? null : n);
    if (!phone) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    requestAnimationFrame(() => panel.current?.scrollIntoView({ block: "start", behavior: still ? "auto" : "smooth" }));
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

  const at = rounds.findIndex((r) => r.number === selected);
  const legend = (Object.keys(END_ICON) as NonNullable<RoundEnd>[]).filter((end) => rounds.some((r) => r.end === end));

  return (
    <Panel
      id="mecz.rundy"
      title={t("raport.mecz.rounds")}
      summary={segments.map((s) => s.score.join(":")).join(" · ")}
      actions={
        <>
          <InfoPopover label={t("raport.wspolne.info")}>{t("raport.mecz.axisInfo", { team: names[0] })}</InfoPopover>
          <ul className="ml-auto flex flex-wrap gap-x-3 text-xs text-[var(--text-secondary)] max-md:hidden">
            {legend.map((end) => {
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
          <span aria-hidden className="ml-auto truncate text-xs text-[var(--text-secondary)] md:hidden">
            ↑ {names[0]} · ↓ {names[1]}
          </span>
        </>
      }
    >
      <div
        ref={root}
        role="group"
        aria-label={t("raport.mecz.rounds")}
        onKeyDown={onKeyDown}
        className={cn("flex flex-col gap-y-3 px-3 pb-2.5 pt-2 sm:px-5", layout.line)}
      >
        <div aria-hidden className="hidden w-[84px] shrink-0 pt-9 text-xs text-[var(--text-tertiary)] @[60rem]/studio:block">
          <p className="truncate text-[13px] font-medium leading-6 text-[var(--text-primary)]">{names[0]}</p>
          <p className="mt-4 truncate text-[13px] leading-6 text-[var(--text-secondary)]">{names[1]}</p>
          <div className="relative mt-1 h-[42px] leading-3">
            <p className="absolute left-0 top-1/2 -translate-y-1/2">{t("raport.mecz.lead")}</p>
            {high > 0 && <p className="absolute right-0 top-0 font-mono tabular-nums">{signed(high)}</p>}
            {low < 0 && <p className="absolute bottom-0 right-0 font-mono tabular-nums">{signed(-low)}</p>}
          </div>
          <p className="mt-1 leading-5">{t("raport.mecz.equipment")}</p>
          <p className="leading-4">{t("raport.mecz.marks")}</p>
        </div>
        {segments.map((s) => {
          const offset = rounds.indexOf(s.rounds[0]);
          return (
            <div key={`${s.kind}${s.index}`} className={cn("min-w-0", layout.segment)} style={{ "--n": s.rounds.length } as CSSProperties}>
              <p className="flex h-5 items-baseline gap-2 whitespace-nowrap text-[13px] leading-5 text-[var(--text-secondary)]">
                {s.kind === "half"
                  ? t("raport.mecz.half", { n: s.index })
                  : manyOvertimes
                    ? t("raport.mecz.overtimeN", { n: s.index })
                    : t("raport.mecz.overtime")}
                <b className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">{s.score.join(":")}</b>
              </p>
              <div className={cn("grid grid-cols-12 gap-x-[3px]", layout.grid)}>
                {sideSpans(s.rounds).map((x, i) => (
                  <span
                    key={i}
                    style={{ gridColumn: `span ${x.n}` }}
                    className={cn(
                      "flex h-4 min-w-0 items-center gap-1.5 font-mono text-xs font-semibold leading-none after:h-0.5 after:min-w-0 after:grow after:rounded-full after:bg-current after:opacity-45",
                      x.side === "CT" ? "text-[var(--ct-blue)]" : "text-[var(--t-gold)]"
                    )}
                  >
                    {x.side}
                  </span>
                ))}
              </div>
              <div className={cn("grid grid-cols-12 gap-x-[3px]", layout.grid)}>
                {s.rounds.map((r, i) => (
                  <RoundColumn
                    key={r.number}
                    round={r}
                    score={scores[offset + i]}
                    lead={[leads[offset + i - 1] ?? 0, leads[offset + i]]}
                    range={range}
                    joined={i < s.rounds.length - 1}
                    told={fact != null && r.number >= fact.rounds[0] && r.number <= fact.rounds[1]}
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
          );
        })}
      </div>

      <div ref={panel} id={PANEL_ID} className="scroll-mt-16">
        {at >= 0 && (
          <RoundPanel
            {...rest}
            round={rounds[at]}
            score={scores[at]}
            map={maps[rounds[at].number] ?? null}
            names={names}
            viewerId={viewerId}
            prev={step(rounds[at].number, -1)}
            next={step(rounds[at].number, 1)}
            onOpen={open}
          />
        )}
      </div>
    </Panel>
  );
}

function RoundColumn({
  round: r,
  score,
  lead,
  range,
  joined,
  told,
  names,
  neutral,
  maxEquip,
  selected,
  tabbable,
  onClick,
}: {
  round: RoundView;
  score: [number, number];
  /** Lead of the left team before and after the round. */
  lead: [number, number];
  range: { low: number; high: number };
  /** The next column continues the line. */
  joined: boolean;
  /** Part of the fact in the header. */
  told: boolean;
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
    score.join(":"),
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
      className={cn(
        "group relative grid min-w-0 rounded-md text-center focus-visible:shadow-[0_0_0_2px_var(--accent)] focus-visible:outline-none",
        // The picked round is a band through every row, so its lead and buys are found at once.
        "hover:bg-[var(--surface-2)] aria-pressed:bg-[var(--surface-3)]",
        ROWS
      )}
    >
      <span
        className={cn(
          "grid place-items-center rounded-[5px] border border-transparent group-aria-pressed:shadow-[0_0_0_2px_var(--text-primary)]",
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
        <Icon className="h-3.5 w-3.5" aria-hidden />
      </span>
      <span className="row-start-2 font-mono text-xs leading-4 tabular-nums text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] group-aria-pressed:font-bold group-aria-pressed:text-[var(--text-primary)]">
        {r.number}
      </span>
      <LeadStep lead={lead} range={range} joined={joined} told={told} neutral={neutral} />
      <span className="row-start-7 flex items-end justify-center gap-px border-b border-[var(--border-hover)]">
        {[
          { side: r.side, equip: r.own.equip },
          { side: otherSide(r.side), equip: r.opp.equip },
        ].map(({ side, equip }) => (
          <span
            key={side}
            className={cn("w-[34%] max-w-2.5 rounded-t-[2px]", sideFill(side))}
            style={{ height: `${(equip / maxEquip) * 100}%` }}
          />
        ))}
      </span>
      {mark && (
        <span
          className={cn(
            "row-start-8 justify-self-center whitespace-nowrap font-mono text-xs font-semibold leading-4",
            mark.me ? "text-[var(--accent-hover)]" : mark.own || neutral ? "text-[var(--text-primary)]" : "text-[var(--text-tertiary)]"
          )}
        >
          {mark.label}
        </span>
      )}
    </button>
  );
}

/**
 * One round's piece of the lead line: up when the left team is ahead, down when
 * the right one is. Pieces join into one line across a half.
 */
function LeadStep({
  lead: [before, after],
  range,
  joined,
  told,
  neutral,
}: {
  lead: [number, number];
  range: { low: number; high: number };
  joined: boolean;
  told: boolean;
  neutral: boolean;
}) {
  const y = (v: number) => 1.5 + ((range.high - v) / (range.high - range.low)) * (LEAD_H - 3);
  const ours = !neutral && after > 0;
  return (
    <span className={cn("pointer-events-none relative row-start-5", joined && "-mr-1")} aria-hidden>
      <svg viewBox={`0 0 1 ${LEAD_H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
        <rect
          x={0}
          width={1}
          y={Math.min(y(0), y(after))}
          height={Math.abs(y(after) - y(0))}
          // Solid, so that pieces that touch show no seam.
          fill={`color-mix(in srgb, ${ours ? "var(--accent-2)" : "var(--text-primary)"} ${told ? 26 : 11}%, var(--surface-1))`}
        />
        <path d={`M0 ${y(0)}H1`} stroke="var(--border-hover)" vectorEffect="non-scaling-stroke" />
        <path
          d={`M0 ${y(before)}V${y(after)}H1`}
          fill="none"
          stroke={ours ? "var(--accent-2)" : told ? "var(--text-primary)" : "var(--text-secondary)"}
          strokeWidth={told ? 2.5 : 1.5}
          strokeLinecap="square"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </span>
  );
}
