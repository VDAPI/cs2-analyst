"use client";

import { Suspense, use, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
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

/**
 * Rows of one column: win of the left team, number, win of the right one, lead,
 * buys, plays. Without the column of names on the left the lead and the buys
 * have a caption above them, once: in the first half, or across the whole line.
 */
const ROWS = {
  first: "grid-rows-[24px_16px_24px_20px_32px_16px_20px_19px]",
  next: "grid-rows-[24px_16px_24px_20px_32px_6px_20px_19px] @[45rem]/studio:grid-rows-[24px_16px_24px_20px_32px_16px_20px_19px]",
  wide: "@[60rem]/studio:grid-rows-[24px_16px_24px_8px_42px_6px_20px_19px]",
};
/** Units of the lead line's own drawing; it stretches to the row. */
const LEAD_H = 44;
interface Range {
  low: number;
  high: number;
}
const leadY = (range: Range, v: number) => 1.5 + ((range.high - v) / (range.high - range.low)) * (LEAD_H - 3);
/** The same place for a label next to the line. */
const leadTop = (range: Range, v: number) => ({ top: `${((leadY(range, v) / LEAD_H) * 100).toFixed(1)}%` });

interface Props {
  matchId: string;
  segments: Segment[];
  /** Left and right team of the score. */
  names: [string, string];
  /** The same without "+4", for a place next to a number. */
  shortNames: [string, string];
  /** The left team is the viewer's; else no wins or losses, only sides. */
  ours: boolean;
  /** The viewer's own player, when they played. */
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
export function RoundTimeline({ segments, names, shortNames, ours, viewerId, initialRound, fact, maps, ...rest }: Props) {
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
  const range: Range = { low: Math.min(low, -2), high: Math.max(high, 2) };
  /** The biggest lead of each team that ever had one. */
  const peaks = [high, -low].flatMap((n, i) => (n > 0 ? [{ name: shortNames[i], n, at: i === 0 ? n : -n, arrow: i === 0 ? "↑" : "↓" }] : []));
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
  const legend = [...(Object.keys(END_ICON) as NonNullable<RoundEnd>[]), null]
    .filter((end) => rounds.some((r) => r.end === end))
    .map((end) => {
      const Icon = end ? END_ICON[end] : Minus;
      return (
        <li key={end ?? "none"} className="flex items-center gap-1.5">
          <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
          {t(end ? `raport.mecz.end.${end}` : "raport.mecz.noRound")}
        </li>
      );
    });

  const key = (
    <>
      {legend}
      {viewerId && (
        <Suspense>
          <CostlyKey extras={rest.extras} />
        </Suspense>
      )}
    </>
  );

  return (
    <Panel
      id="mecz.rundy"
      title={t("raport.mecz.rounds")}
      summary={segments.map((s) => s.score.join(":")).join(" · ")}
      actions={
        <>
          <InfoPopover label={t("raport.wspolne.info")}>
            {t("raport.mecz.axisInfo", { team: names[0] })}
            {viewerId && ` ${t("raport.mecz.axisMine")}`}
            <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 border-t border-[var(--border)] pt-2 md:hidden">{key}</ul>
          </InfoPopover>
          <ul className="ml-auto flex flex-wrap gap-x-3 text-xs text-[var(--text-secondary)] max-md:hidden">{key}</ul>
          <span aria-hidden className="ml-auto truncate text-xs text-[var(--text-secondary)] md:hidden">
            ↑ {shortNames[0]} · ↓ {shortNames[1]}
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
        <div aria-hidden className="hidden w-[104px] shrink-0 pt-9 text-xs text-[var(--text-tertiary)] @[60rem]/studio:block">
          <p className="truncate text-[13px] font-medium leading-6 text-[var(--text-primary)]">{names[0]}</p>
          <p className="mt-4 truncate text-[13px] leading-6 text-[var(--text-secondary)]">{names[1]}</p>
          <div className="relative mt-2 h-[42px] leading-3">
            <p className="absolute left-0 top-1/2 -translate-y-1/2">{t("raport.mecz.lead")}</p>
            {peaks.map((p) => (
              <p key={p.arrow} style={leadTop(range, p.at)} className="absolute inset-x-0 flex -translate-y-1/2 justify-end gap-1 pr-3">
                <span className="truncate">
                  {p.arrow} {p.name}
                </span>
                <b className="font-mono font-semibold tabular-nums text-[var(--text-secondary)]">{p.n}</b>
              </p>
            ))}
            <p style={leadTop(range, 0)} className="absolute right-0 -translate-y-1/2 font-mono">0</p>
          </div>
          <p className="mt-1.5 leading-5">{t("raport.mecz.equipment")}</p>
          <p className="leading-[19px]">{t("raport.mecz.marks")}</p>
        </div>
        {segments.map((s, si) => {
          const offset = rounds.indexOf(s.rounds[0]);
          // Below one line for the whole match the biggest leads stand over the part they happened in.
          const own = leads.slice(offset, offset + s.rounds.length);
          const [up, down] = [Math.max(0, ...own), Math.max(0, ...own.map((v) => -v))];
          const reached = [up, down].flatMap((n, i) => (n > 0 ? [{ name: shortNames[i], n, arrow: i === 0 ? "↑" : "↓" }] : []));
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
              <div className={cn("relative grid grid-cols-12 gap-x-[3px]", layout.grid)}>
                  <div aria-hidden className="pointer-events-none absolute inset-x-0 top-[68px] z-10 text-xs leading-4 text-[var(--text-secondary)] @[60rem]/studio:hidden">
                    <p className="flex justify-between gap-2">
                      <span className={cn(si > 0 && "invisible")}>{t("raport.mecz.lead")}</span>
                      <span className="flex min-w-0 gap-3">
                        {reached.map((p) => (
                          <span key={p.arrow} className="truncate">
                            {p.arrow} {p.name} <b className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">{p.n}</b>
                          </span>
                        ))}
                      </span>
                    </p>
                    {si === 0 && <p className="mt-8">{t("raport.mecz.equipment")}</p>}
                  </div>
                {s.rounds.map((r, i) => (
                  <RoundColumn
                    key={r.number}
                    round={r}
                    score={scores[offset + i]}
                    lead={[leads[offset + i - 1] ?? 0, leads[offset + i]]}
                    range={range}
                    captioned={si === 0}
                    opens={i === 0}
                    joined={i < s.rounds.length - 1}
                    told={fact != null && r.number >= fact.rounds[0] && r.number <= fact.rounds[1]}
                    names={names}
                    neutral={!ours}
                    maxEquip={maxEquip}
                    selected={selected === r.number}
                    tabbable={current === r.number}
                    extras={viewerId ? rest.extras : null}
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
            ours={ours}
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
  captioned,
  opens,
  joined,
  told,
  names,
  neutral,
  maxEquip,
  selected,
  tabbable,
  extras,
  onClick,
}: {
  round: RoundView;
  score: [number, number];
  /** Lead of the left team before and after the round. */
  lead: [number, number];
  range: Range;
  /** The captions of the rows sit above it. */
  captioned: boolean;
  /** First of its half: the zero of the lead stands before it. */
  opens: boolean;
  /** The next column continues the line. */
  joined: boolean;
  /** Part of the fact in the header. */
  told: boolean;
  names: [string, string];
  neutral: boolean;
  maxEquip: number;
  selected: boolean;
  tabbable: boolean;
  /** Where the viewer's costly rounds come from; null when they didn't play. */
  extras: Promise<RoundExtras> | null;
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
        captioned ? ROWS.first : ROWS.next,
        ROWS.wide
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
      {extras && (
        <Suspense>
          <CostlyDot extras={extras} round={r.number} won={r.won} />
        </Suspense>
      )}
      <LeadStep lead={lead} range={range} opens={opens} joined={joined} told={told} neutral={neutral} />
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
            "row-start-8 flex flex-col justify-self-center whitespace-nowrap pt-px font-mono text-xs leading-[15px]",
            // Three kills happen every other round: they step back behind the rare plays.
            mark.label === "3K" ? "text-[var(--text-tertiary)]" : "font-bold text-[var(--text-primary)]",
            mark.me && "text-[var(--accent-hover)]"
          )}
        >
          {mark.label}
          <span className={cn("h-0.5 rounded-full", sideFill(mark.own ? r.side : otherSide(r.side)), mark.label === "3K" && "opacity-50")} />
        </span>
      )}
    </button>
  );
}

/** My costly mistake in this round, in the cell the result leaves empty, next to the number. */
function CostlyDot({ extras, round, won }: { extras: Promise<RoundExtras>; round: number; won: boolean }) {
  const t = useT();
  if (!use(extras).situations[round]) return null;
  return (
    <span className={cn("col-start-1 h-1.5 w-1.5 justify-self-center rounded-full bg-[var(--mistake)]", won ? "row-start-3 mt-1 self-start" : "row-start-1 mb-1 self-end")}>
      <span className="sr-only">{t("raport.mecz.mySituations")}</span>
    </span>
  );
}

/** What the red dot is, only in a match that has one. */
function CostlyKey({ extras }: { extras: Promise<RoundExtras> }) {
  const t = useT();
  if (Object.keys(use(extras).situations).length === 0) return null;
  return (
    <li className="flex items-center gap-1.5">
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--mistake)]" aria-hidden />
      {t("raport.mecz.mySituations")}
    </li>
  );
}

/**
 * One round's piece of the lead line: up when the left team is ahead, down when
 * the right one is. Pieces join into one line across a half.
 */
function LeadStep({
  lead: [before, after],
  range,
  opens,
  joined,
  told,
  neutral,
}: {
  lead: [number, number];
  range: Range;
  opens: boolean;
  joined: boolean;
  told: boolean;
  neutral: boolean;
}) {
  const y = (v: number) => leadY(range, v);
  const ours = !neutral && after > 0;
  return (
    <span className={cn("pointer-events-none relative row-start-5", joined && "-mr-1")} aria-hidden>
      {opens && (
        <span style={leadTop(range, 0)} className="absolute right-full mr-px -translate-y-1/2 font-mono text-xs leading-none text-[var(--text-tertiary)] @[60rem]/studio:hidden">
          0
        </span>
      )}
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
