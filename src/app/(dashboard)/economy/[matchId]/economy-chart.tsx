"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale, useT } from "@/lib/i18n/client";
import type { EconomyRound, EconomyTeam, GearGroup } from "@/lib/match/economy";
import { cn } from "@/lib/utils/cn";
import { shortMoney } from "./money";

/** Height of the longest bar; both teams share one scale. */
const BAR_PX = 46;
/** One team's half of the axis: a phone shows bars only (the amounts are in the round below), so 12 rounds fit without scrolling. */
const TEAM_H = "h-[54px] md:h-[86px]";
const LABEL =
  "sticky left-0 z-10 flex w-[80px] shrink-0 flex-col bg-[var(--surface-1)] pl-3 pr-1 text-xs font-semibold text-[var(--text-primary)] md:w-[104px] md:pl-5 md:text-sm";
const SIDE = {
  CT: { bar: "bg-[var(--ct-blue)]", chip: "text-[var(--ct-blue)]" },
  T: { bar: "bg-[var(--t-gold)]", chip: "text-[var(--t-gold)]" },
} as const;

/** Both teams' gear in every round on one axis: ours up, theirs down. A click picks the round. */
export function EconomyChart({
  rounds,
  names,
  selected,
  onSelect,
  group,
  target,
}: {
  rounds: EconomyRound[];
  names: [string, string];
  selected: number;
  onSelect: (round: number) => void;
  /** Dims every round outside this group. */
  group: GearGroup | null;
  /** Scrolls the chart (never the page) to a round picked elsewhere. */
  target: { round: number; seq: number } | null;
}) {
  const t = useT();
  const locale = useLocale();
  const box = useRef<HTMLDivElement>(null);
  // Rounds hidden to the right: the edge fades so the axis reads as scrollable.
  const [more, setMore] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const update = () => setMore(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
    update();
    el.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => {
      el.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, []);
  const max = Math.max(1, ...rounds.flatMap((r) => [r.us?.gear ?? 0, r.them?.gear ?? 0]));
  const halves = [...new Set(rounds.map((r) => r.half))].map((half) => rounds.filter((r) => r.half === half));

  // On a phone every half has its own row (both overtime halves share one); from md up it is one line.
  const rows = halves.reduce<EconomyRound[][][]>((out, half) => {
    const n = half[0].half;
    if (n >= 2 && n % 2 === 1 && out.length > 0) out[out.length - 1].push(half);
    else out.push([half]);
    return out;
  }, []);

  useEffect(() => {
    const scroller = box.current;
    const col = target && scroller?.querySelector<HTMLElement>(`[data-round="${target.round}"]`);
    if (!scroller || !col) return;
    const label = scroller.querySelector<HTMLElement>("[data-label]")?.offsetWidth ?? 0;
    const from = col.offsetLeft - label;
    if (from < scroller.scrollLeft || col.offsetLeft + col.offsetWidth > scroller.scrollLeft + scroller.clientWidth) {
      scroller.scrollTo({ left: from - col.offsetWidth, behavior: "smooth" });
    }
  }, [target]);

  const describe = (team: EconomyTeam | null) =>
    team ? `${shortMoney(team.gear, locale)}, ${t(`raport.ekonomia.buy.${team.buy}`)}` : t("raport.ekonomia.none");
  const small = rounds.length > 13 ? "text-xs" : "text-[13px]";

  return (
    <div ref={box} role="group" aria-label={t("raport.ekonomia.chart")} className={cn("relative overflow-x-auto overscroll-x-contain p-3 pl-0 md:flex", more && "[mask-image:linear-gradient(to_right,black_calc(100%-40px),transparent)]")}>
      {rows.map((row, i) => (
        <div key={i} className="flex max-md:w-full max-md:pt-1 md:contents">
          <div data-label className={cn(LABEL, i > 0 && "md:hidden")}>
            <span className="flex h-[42px] items-end gap-1.5 text-xs font-normal leading-[22px] text-[var(--text-tertiary)] md:h-[46px]">
              {i === 0 && (
                <>
                  <span className="mb-1.5 h-2.5 w-2.5 shrink-0 rounded-sm bg-[var(--accent-2-muted)] shadow-[inset_0_0_0_1px_var(--accent-2)]" />
                  {t("raport.ekonomia.won")}
                </>
              )}
            </span>
            <span className="h-1" />
            {names.map((name, j) => (
              <span key={j} className={cn("flex flex-col py-1.5", TEAM_H, j === 0 && "justify-end")}>
                <span className="truncate" title={name}>{name}</span>
              </span>
            ))}
          </div>
          {row.map((half) => {
            const won = half.filter((r) => r.won).length;
            return (
              <div
                key={half[0].half}
                style={{ flexGrow: half.length }}
                className={cn("max-md:min-w-0 max-md:basis-0", half !== halves[0] && "border-dashed border-[var(--border-hover)] md:border-l", half !== row[0] && "max-md:border-l")}
              >
                <p className="h-5 whitespace-nowrap pl-1.5 text-[13px] leading-5 text-[var(--text-secondary)]">
                  {half[0].half >= 2 && half[0].half % 2 === 0 && <span className="mr-1.5">{t("raport.ekonomia.overtime")}</span>}
                  <span className={cn("font-mono font-bold", SIDE[half[0].side].chip)}>{half[0].side}</span>{" "}
                  <span className="font-mono tabular-nums">
                    {won}:{half.length - won}
                  </span>
                </p>
                <div className="flex">
                  {half.map((r) => {
                    const { us, them } = r;
                    return (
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
                          ours: describe(us),
                          they: names[1],
                          theirs: describe(them),
                        })}
                        onClick={() => onSelect(r.number)}
                        className={cn(
                          "group relative flex min-w-0 flex-1 flex-col items-center rounded-lg pt-1 text-[var(--text-secondary)] transition-[opacity,background-color] duration-150 hover:bg-[var(--surface-2)] focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)] aria-pressed:bg-[var(--accent-muted)] aria-pressed:text-[var(--text-primary)] aria-pressed:shadow-[inset_0_0_0_1px_var(--border-active)]",
                          rounds.length > 13 ? "md:min-w-[34px]" : "md:min-w-[44px]",
                          group && r.group !== group && "opacity-25"
                        )}
                      >
                        <span
                          className={cn(
                            "relative grid h-[22px] w-[calc(100%-2px)] max-w-[26px] place-items-center rounded font-mono text-xs font-semibold leading-none tabular-nums md:min-w-[26px] md:text-[13px]",
                            r.won ? "bg-[var(--accent-2-muted)] text-[var(--accent-2)]" : "bg-[var(--surface-3)] text-[var(--text-secondary)] group-aria-pressed:bg-[var(--surface-4)] group-aria-pressed:text-[var(--text-primary)]"
                          )}
                        >
                          {r.number}
                          {r.advice && <span className="absolute -right-0.5 -top-1 h-2 w-2 rounded-full bg-[var(--warning)] md:-right-1" />}
                        </span>
                        {us && them ? (
                          <>
                            <Bar team={us} max={max} small={small} label={t(`raport.ekonomia.buy.${us.buy}`)} value={shortMoney(us.gear, locale)} up />
                            <Bar team={them} max={max} small={small} label={t(`raport.ekonomia.buy.${them.buy}`)} value={shortMoney(them.gear, locale)} />
                          </>
                        ) : (
                          <span className="my-1 flex h-[100px] w-full max-w-8 items-center justify-center rounded-lg border border-dashed border-[var(--border-hover)] px-0.5 text-xs text-[var(--text-tertiary)] [writing-mode:vertical-rl] md:my-2 md:h-[156px] md:text-[13px]">
                            <span className="rotate-180">{t("raport.ekonomia.none")}</span>
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function Bar({ team, max, value, label, small, up = false }: { team: EconomyTeam; max: number; value: string; label: string; small: string; up?: boolean }) {
  return (
    <span
      className={cn(
        "flex w-full items-center",
        TEAM_H,
        up ? "flex-col justify-end border-b border-[var(--text-tertiary)]" : "flex-col-reverse justify-end"
      )}
    >
      <span className={cn("flex items-center leading-4 max-md:hidden", up ? "flex-col" : "flex-col-reverse", small)}>
        <span className="text-[var(--text-tertiary)]">{label}</span>
        <span className="font-mono font-medium tabular-nums tracking-tight">{value}</span>
      </span>
      <span
        style={{ height: Math.max(2, Math.round((team.gear / max) * BAR_PX)) }}
        className={cn("w-3/5 max-w-8 shrink-0", up ? "rounded-t" : "rounded-b", SIDE[team.side].bar)}
      />
    </span>
  );
}
