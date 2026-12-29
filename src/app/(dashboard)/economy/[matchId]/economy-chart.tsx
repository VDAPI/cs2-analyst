"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { useLocale, useT } from "@/lib/i18n/client";
import { FULL_BUY_GEAR } from "@/lib/analysis/money";
import type { EconomyRound, EconomyTeam } from "@/lib/match/economy";
import { beatFull, isMistake, type EconomyBreak } from "@/lib/match/economy-story";
import { REGULATION_HALF } from "@/lib/studio/rounds";
import { cn } from "@/lib/utils/cn";
import { shortMoney } from "./money";

/** Height of the longest bar; both teams share one scale. */
const BAR_PX = 56;
/** One line for the whole match from here up (30 and more rounds fit), a row per half below. */
const LABEL = "flex w-[76px] shrink-0 flex-col pr-1 @[52rem]/studio:pr-2 text-xs font-semibold text-[var(--text-primary)] @[52rem]/studio:w-[96px] @[52rem]/studio:text-sm";
/** Room for the amounts over and under the bars; on a narrow screen only the gap between a number and its bar. */
const TOP_LANE = "h-2 @[52rem]/studio:h-6";
const LANE = "h-6 @max-[52rem]/studio:hidden";
/** Solid: a full buy. Pale: anything weaker. */
const FILL = {
  CT: { full: "bg-[var(--ct-blue)]", weak: "bg-[color-mix(in_srgb,var(--ct-blue)_38%,var(--surface-1))]", text: "text-[var(--ct-blue)]" },
  T: { full: "bg-[var(--t-gold)]", weak: "bg-[color-mix(in_srgb,var(--t-gold)_38%,var(--surface-1))]", text: "text-[var(--t-gold)]" },
} as const;

/** Both teams' gear in every round on one axis: ours up, theirs down. Amounts only for the round under the pointer or the chosen one. */
export function EconomyChart({
  rounds,
  names,
  selected,
  onSelect,
  breaks,
  lit,
}: {
  rounds: EconomyRound[];
  names: [string, string];
  selected: number;
  onSelect: (round: number) => void;
  breaks: EconomyBreak[];
  /** Every other round is dimmed. */
  lit: ((r: EconomyRound) => boolean) | null;
}) {
  const t = useT();
  const locale = useLocale();
  const [hovered, setHovered] = useState<number | null>(null);
  const current = hovered ?? selected;
  const max = Math.max(1, ...rounds.flatMap((r) => [r.us?.gear ?? 0, r.them?.gear ?? 0]));
  const px = (gear: number) => Math.max(2, Math.round((gear / max) * BAR_PX));
  const line = (side: "CT" | "T") => px(5 * FULL_BUY_GEAR[side]);
  const halves = [...new Set(rounds.map((r) => r.half))].map((half) => rounds.filter((r) => r.half === half));
  // On a narrow screen every half has its own row, both halves of an overtime share one.
  const rows = halves.reduce<EconomyRound[][][]>((out, half) => {
    const n = half[0].half;
    if (n >= 2 && n % 2 === 1 && out.length > 0) out[out.length - 1].push(half);
    else out.push([half]);
    return out;
  }, []);
  const describe = (team: EconomyTeam | null) =>
    team ? `${t(`raport.ekonomia.buy.${team.buy}`)} ${shortMoney(team.gear, locale)}` : t("raport.ekonomia.none");
  // Also a mistake that didn't make the short list on top; its round says what it was.
  const mistake = (r: EconomyRound) => r.advice !== null || breaks.some((b) => isMistake(b) && b.rounds.includes(r.number));
  const weighty = (r: EconomyRound) => breaks.some((b) => !isMistake(b) && b.rounds.includes(r.number));

  return (
    <div role="group" aria-label={t("raport.ekonomia.chart")} className="px-3 py-2.5 sm:px-5 @[52rem]/studio:flex">
      {rows.map((row, i) => (
        <div key={i} className={cn("flex @[52rem]/studio:contents", i > 0 && "@max-[52rem]/studio:mt-3")}>
          <div className={cn(LABEL, i > 0 && "@[52rem]/studio:hidden")} aria-hidden>
            <span className="h-[46px]" />
            <span className={TOP_LANE} />
            {names.map((name, j) => (
              <span key={j} className="relative flex flex-col py-1" style={{ height: BAR_PX, justifyContent: j === 0 ? "flex-end" : "flex-start" }}>
                <TeamName name={name} />
                <span
                  className="absolute right-2 text-xs font-normal leading-none text-[var(--text-tertiary)] @max-[52rem]/studio:hidden"
                  style={{ [j === 0 ? "bottom" : "top"]: line("CT") - 6 }}
                >
                  {t("raport.ekonomia.fullLine")}
                </span>
              </span>
            ))}
          </div>
          {row.map((half) => {
            const won = half.filter((r) => r.won).length;
            const { side } = half[0];
            const first = half === halves[0];
            return (
              <div
                key={half[0].half}
                style={{ flexGrow: half.length }}
                className={cn("min-w-0 basis-0", !first && "border-[var(--border-hover)] @[52rem]/studio:border-l", half !== row[0] && "border-l")}
              >
                <p className="h-5 whitespace-nowrap pl-1 text-[13px] leading-4 text-[var(--text-secondary)]">
                  {half[0].half >= 2 && half[0].half % 2 === 0 && <span className="mr-1.5">{t("raport.ekonomia.overtime")}</span>}
                  <span className={cn("font-mono font-bold", FILL[side].text)}>{side}</span>{" "}
                  <span className="font-mono tabular-nums">
                    {won}:{half.length - won}
                  </span>
                </p>
                <div className="relative flex" onPointerLeave={() => setHovered(null)}>
                  {half.map((r) => (
                    <button
                      key={r.number}
                      type="button"
                      data-round={r.number}
                      aria-pressed={r.number === selected}
                      aria-label={t("raport.ekonomia.roundLabel", {
                        n: r.number,
                        side: r.side,
                        result: t(r.won ? "raport.ekonomia.won" : "raport.ekonomia.lost"),
                        we: names[0],
                        ours: describe(r.us),
                        they: names[1],
                        theirs: describe(r.them),
                      })}
                      onClick={() => onSelect(r.number)}
                      onPointerEnter={(e) => e.pointerType === "mouse" && setHovered(r.number)}
                      className={cn(
                        "group relative flex min-w-0 flex-1 basis-0 flex-col items-center rounded-md pb-1 transition-[opacity,background-color] duration-150 hover:bg-[var(--surface-2)] focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] aria-pressed:bg-[var(--accent-muted)] aria-pressed:shadow-[inset_0_0_0_1px_var(--border-active)] motion-reduce:transition-none",
                        lit && !lit(r) && "opacity-25"
                      )}
                    >
                      <span className="grid h-[26px] w-full place-items-center px-px pt-0.5">
                        <span
                          className={cn(
                            "relative grid h-[22px] w-full max-w-[28px] place-items-center rounded font-mono text-xs font-semibold leading-none tabular-nums @[52rem]/studio:text-[13px]",
                            r.won ? "bg-[var(--accent-2-muted)] text-[var(--accent-2)]" : "bg-[var(--surface-3)] text-[var(--text-secondary)] group-aria-pressed:text-[var(--text-primary)]"
                          )}
                        >
                          {r.number}
                          {mistake(r) ? (
                            <MistakeMark className="absolute -bottom-[5px] left-1/2 -translate-x-1/2" />
                          ) : weighty(r) ? (
                            <KeyMark className="absolute -bottom-[5px] left-1/2 -translate-x-1/2" />
                          ) : beatFull(r) && <StealMark className="absolute -bottom-[7px] left-1/2 -translate-x-1/2" />}
                        </span>
                      </span>
                      <span className={TOP_LANE} />
                      {r.us && r.them ? (
                        <>
                          <Bar team={r.us} height={px(r.us.gear)} up />
                          <Bar team={r.them} height={px(r.them.gear)} />
                        </>
                      ) : (
                        <span className="flex w-full items-center justify-center text-xs text-[var(--text-tertiary)] [writing-mode:vertical-rl]" style={{ height: BAR_PX * 2 }}>
                          <span className="rotate-180">{t("raport.ekonomia.none")}</span>
                        </span>
                      )}
                      <span className={LANE} />
                    </button>
                  ))}
                  <FullLine style={{ bottom: `calc(var(--below) + ${BAR_PX + line(side)}px)` }} />
                  <FullLine style={{ bottom: `calc(var(--below) + ${BAR_PX - line(side === "CT" ? "T" : "CT")}px)` }} />
                  {half.map((r, k) =>
                    r.number === current && r.us && r.them ? (
                      <Amounts key={r.number} at={(k + 0.5) / half.length} start={first && k < 2} end={half === halves.at(-1) && k > half.length - 3} us={describe(r.us)} them={describe(r.them)} sides={[r.us.side, r.them.side]} />
                    ) : null
                  )}
                </div>
              </div>
            );
          })}
          {/* An unfinished half keeps the width of a round. */}
          {row[0][0].half < 2 && row[0].length < REGULATION_HALF && <span style={{ flexGrow: REGULATION_HALF - row[0].length }} className="basis-0 @[52rem]/studio:hidden" />}
        </div>
      ))}
    </div>
  );
}

/** "nick +4": a long nick is cut, the number stays. */
function TeamName({ name }: { name: string }) {
  const more = /^(.+)( \+\d+)$/.exec(name);
  return (
    <span className="flex min-w-0" title={name}>
      <span className="truncate">{more ? more[1] : name}</span>
      {more && <span className="shrink-0 whitespace-pre">{more[2]}</span>}
    </span>
  );
}

/** A mistake is told by its shape too: the warning colour is close to the T side's yellow. */
export function MistakeMark({ className }: { className?: string }) {
  return <i aria-hidden className={cn("h-2 w-3 shrink-0 bg-[var(--warning)] [clip-path:polygon(50%_0,100%_100%,0_100%)]", className)} />;
}

/** A round that weighed without anyone buying wrong. */
export function KeyMark({ className }: { className?: string }) {
  return <i aria-hidden className={cn("h-2.5 w-2.5 shrink-0 bg-[var(--text-primary)] [clip-path:polygon(50%_0,100%_50%,50%_100%,0_50%)]", className)} />;
}

function Bar({ team, height, up = false }: { team: EconomyTeam; height: number; up?: boolean }) {
  const fill = FILL[team.side];
  return (
    <span className={cn("flex w-full justify-center", up ? "items-end border-b border-[var(--text-tertiary)]" : "items-start")} style={{ height: BAR_PX }}>
      <span style={{ height }} className={cn("w-[62%] max-w-5 @[52rem]/studio:max-w-10", up ? "rounded-t-[3px]" : "rounded-b-[3px]", team.buy === "FULL_BUY" ? fill.full : fill.weak)} />
    </span>
  );
}

/** From this height of the axis a team has a full buy. `--below` is what lies under the bars. */
function FullLine({ style }: { style: React.CSSProperties }) {
  return (
    <span
      aria-hidden
      style={style}
      className="pointer-events-none absolute inset-x-0 border-t border-dashed border-[color-mix(in_srgb,var(--text-primary)_45%,transparent)] [--below:4px] @[52rem]/studio:[--below:28px]"
    />
  );
}

/** Both teams' buy and gear of one round, above and below its bars. */
function Amounts({ at, start, end, us, them, sides }: { at: number; start: boolean; end: boolean; us: string; them: string; sides: ["CT" | "T", "CT" | "T"] }) {
  // Centred on the round, but never past the edges of the chart.
  const x = `${at * 100}%`;
  const place = { left: start ? `max(60px, ${x})` : end ? `min(calc(100% - 60px), ${x})` : x, transform: "translateX(-50%)" };
  const cls = "pointer-events-none absolute z-10 whitespace-nowrap rounded bg-[var(--surface-3)] px-1.5 font-mono text-[13px] font-semibold leading-5 tabular-nums @max-[52rem]/studio:hidden";
  return (
    <>
      <span aria-hidden style={place} className={cn(cls, "top-[30px]", FILL[sides[0]].text)}>{us}</span>
      <span aria-hidden style={place} className={cn(cls, "bottom-1.5", FILL[sides[1]].text)}>{them}</span>
    </>
  );
}

/** A round won against a full buy on weaker gear. */
export function StealMark({ className }: { className?: string }) {
  return <Check aria-hidden strokeWidth={4} className={cn("h-3 w-3 shrink-0 text-[var(--good)]", className)} />;
}

/** What the fills, the dashed line and the marks mean. */
export function EconomyLegend({ fix, weighty, steal }: { fix: boolean; weighty: boolean; steal: boolean }) {
  const t = useT();
  const items = [
    ["bg-[var(--accent-2-muted)] shadow-[inset_0_0_0_1px_var(--accent-2)]", t("raport.ekonomia.won")],
    ["bg-[var(--text-secondary)]", t("raport.ekonomia.legendFull")],
    ["bg-[color-mix(in_srgb,var(--text-secondary)_38%,var(--surface-1))]", t("raport.ekonomia.legendWeak")],
  ];
  return (
    <ul className="ml-auto flex flex-wrap gap-x-3.5 text-xs text-[var(--text-secondary)] max-sm:gap-x-2.5 max-sm:ml-0 max-sm:w-full max-sm:pb-2">
      {items.map(([swatch, label]) => (
        <li key={label} className="flex items-center gap-1.5 max-sm:gap-1">
          <i aria-hidden className={cn("h-2.5 w-2.5 rounded-sm", swatch)} />
          {label}
        </li>
      ))}
      {/* A wide chart names the line itself. */}
      <li className="flex items-center gap-1.5 max-sm:gap-1 @[52rem]/studio:hidden">
        <i aria-hidden className="w-3.5 border-t border-dashed border-[var(--text-secondary)]" />
        {t("raport.ekonomia.fullLine")}
      </li>
      {fix && (
        <li className="flex items-center gap-1.5 max-sm:gap-1">
          <MistakeMark />
          {t("raport.ekonomia.legendFix")}
        </li>
      )}
      {weighty && (
        <li className="flex items-center gap-1.5 max-sm:gap-1">
          <KeyMark />
          {t("raport.ekonomia.legendKey")}
        </li>
      )}
      {steal && (
        <li className="flex items-center gap-1.5 max-sm:gap-1">
          <StealMark />
          {t("raport.ekonomia.legendSteal")}
        </li>
      )}
    </ul>
  );
}
