"use client";

import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { LazyDetails } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { placeShare, type SkillLane } from "@/lib/findings/player-portrait";
import { cn } from "@/lib/utils/cn";
import { useMatchFocus } from "./match-focus";

export interface PlaceMatch {
  id: string;
  /** "Inferno 24.12 13:10" */
  title: string;
}

/** Rows in view; one more alone isn't worth a fold. */
const SHOWN = 3;

/**
 * Where the player stood among everyone in the match, skill by skill, the best
 * one on top: a dot per match (one bigger dot with their number for matches that ended on
 * the same place), a bar up to the average, first place on the right. The dots
 * of one match light up together and open its report.
 */
export function PlacesInMatch({ lanes, matches, averages, steamId }: { lanes: SkillLane[]; matches: PlaceMatch[]; averages: string[]; steamId: string }) {
  const t = useT();
  const { match, setMatch } = useMatchFocus();
  const of = lanes[0].of;
  const single = matches.length === 1;
  const row = (i: number) => {
          const lane = lanes[i];
          const share = placeShare({ place: lane.average, of });
          const best = i === 0 && share <= 0.5;
          return (
            <li key={lane.skill} className="grid min-h-8 grid-cols-[92px_minmax(0,1fr)_44px] items-center gap-3 sm:grid-cols-[112px_minmax(0,1fr)_52px]">
              <span className={cn("text-[13px] leading-tight sm:text-sm", best ? "font-semibold text-[var(--text-primary)]" : "text-[var(--text-secondary)]")}>{t(`raport.gracz.skills.${lane.skill}`)}</span>
              <span className="relative h-7">
                <span className="absolute inset-x-0 top-1/2 h-px bg-[var(--border-hover)]" />
                {Array.from({ length: of }, (_, n) => (
                  <span key={n} className="absolute top-1/2 h-1.5 w-px -translate-y-1/2 bg-[var(--border-hover)]" style={{ left: `${(n / (of - 1)) * 100}%` }} />
                ))}
                <span
                  className={cn("absolute left-0 top-1/2 h-3 -translate-y-1/2 rounded-r-full", best ? "bg-[var(--accent-2-muted)]" : "bg-[var(--surface-4)]")}
                  style={{ width: `${(1 - share) * 100}%` }}
                />
                {!single && <span className={cn("absolute top-1/2 h-5 w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full", best ? "bg-[var(--accent-2)]" : "bg-[var(--text-tertiary)]")} style={{ left: `${(1 - share) * 100}%` }} />}
                {[...new Set(lane.places.map(placeShare))].map((at) => {
                  const pile = lane.places.filter((p) => placeShare(p) === at);
                  const last = pile[pile.length - 1];
                  const on = pile.some((p) => p.match === match);
                  return (
                    <Link
                      key={at}
                      href={`/report/${matches[last.match].id}?player=${steamId}`}
                      // The board below lists the same matches for the keyboard.
                      tabIndex={-1}
                      title={`${t("raport.gracz.placeOf", { n: Math.round(last.place), of: last.of })} · ${pile.map((p) => matches[p.match].title).join(", ")}`}
                      aria-hidden
                      onPointerEnter={() => setMatch(last.match)}
                      onPointerLeave={() => setMatch(null)}
                      className={cn(
                        "absolute top-1/2 grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full font-mono text-xs font-bold leading-none text-[var(--on-accent)] shadow-[0_0_0_2px_var(--surface-1)] transition-[transform,opacity] duration-150 after:absolute after:-inset-1.5",
                        pile.length > 1 ? "h-4 w-4 sm:h-[18px] sm:w-[18px]" : single ? "h-3.5 w-3.5" : "h-2 w-2 sm:h-2.5 sm:w-2.5",
                        on ? "z-10 scale-125 bg-[var(--accent)]" : best ? "bg-[var(--accent-2)]" : "bg-[var(--text-primary)]",
                        match != null && !on && "opacity-40"
                      )}
                      style={{ left: `${(1 - at) * 100}%` }}
                    >
                      {pile.length > 1 && pile.length}
                    </Link>
                  );
                })}
              </span>
              <span className={cn("text-right font-mono text-lg font-semibold tabular-nums", best && "text-[var(--accent-2)]")}>{averages[i]}</span>
            </li>
          );
          };
  // The strongest skill and the two weakest; what lies between says the least.
  const all = lanes.map((_, i) => i);
  const shown = lanes.length > SHOWN + 1 ? [0, lanes.length - 2, lanes.length - 1] : all;
  const between = all.filter((i) => !shown.includes(i));
  return (
    <div className="flex grow flex-col justify-between px-3 pb-2 pt-1 sm:px-5">
      <div aria-hidden className="grid h-7 grid-cols-[92px_minmax(0,1fr)_44px] items-center gap-3 text-xs text-[var(--text-tertiary)] sm:grid-cols-[112px_minmax(0,1fr)_52px]">
        <span />
        <span className="flex justify-between font-mono">
          <span>{of}.</span>
          <span>1.</span>
        </span>
        <span className="whitespace-nowrap text-right">{t(single ? "raport.gracz.place" : "raport.gracz.placeAverage")}</span>
      </div>
      <ul className="flex grow flex-col justify-around">
        {shown.map(row)}
      </ul>
      {between.length > 0 && (
        <LazyDetails
          className="group/between"
          summary={
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-[13px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] lg:min-h-9 [&::-webkit-details-marker]:hidden">
              {between.map((i) => t(`raport.gracz.skills.${lanes[i].skill}`)).join(", ")}
              <ChevronDown className="ml-auto h-4 w-4 shrink-0 transition-transform duration-150 group-open/between:rotate-180" aria-hidden />
            </summary>
          }
        >
          <ul>{between.map(row)}</ul>
        </LazyDetails>
      )}
    </div>
  );
}
