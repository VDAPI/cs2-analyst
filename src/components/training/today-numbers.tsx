"use client";

import { ArrowRight, Check } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import type { WeekGoal } from "@/lib/training/routine";
import { cn } from "@/lib/utils/cn";

/**
 * A goal's numbers, the same in "Dziś" and "Porady": the way made on the left
 * (start → now), the target with its sign on the right. Without a change to
 * show there is one named number, or "za mało danych". Green with a tick only
 * when the goal is held; an average on target from too few matches says so.
 */
export function GoalNumbers({ goal: g, played, large = false }: { goal: WeekGoal; played: boolean; large?: boolean }) {
  const t = useT();
  const big = large && "text-[22px] leading-7";
  const moved = played && g.start != null && g.current != null && g.start !== g.current;
  // Before the week's first match there is only the start; without one, the number we have.
  const now = g.current ?? (played ? null : g.start);
  // "/ mecz", from the same text the target is made of.
  const unit = g.perMatch ? t("trening.dzis.perMatch", { n: "" }).trim() : null;
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 font-mono text-[15px] font-semibold tabular-nums">
      {now == null ? (
        <span className={cn("font-sans text-[13px] font-normal text-[var(--text-secondary)]", large && "leading-7")}>{t("trening.dzis.noData")}</span>
      ) : (
        <span className="flex items-baseline gap-2">
          {moved ? (
            <>
              <span className="text-[var(--text-secondary)]">
                <span className="sr-only">{t("trening.dzis.start")} </span>
                {g.start}
              </span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 self-center text-[var(--text-secondary)]" aria-hidden />
              <span className="sr-only">{t("trening.dzis.now")} </span>
            </>
          ) : (
            <Label>{t(g.current == null ? "trening.dzis.start" : "trening.dzis.now")}</Label>
          )}
          <span className={cn("flex items-baseline gap-1.5 whitespace-nowrap", big, g.met && "text-[var(--good)]")}>
            {now}
            {unit && <span className="text-[15px]">{unit}</span>}
            {g.met && <Check className={cn("self-center", large ? "h-5 w-5" : "h-4 w-4")} strokeWidth={3} aria-label={t("trening.dzis.met")} />}
          </span>
        </span>
      )}
      <span className="flex items-baseline gap-1.5 whitespace-nowrap">
        <Label>{t("trening.dzis.goal")}</Label>
        {g.target}
      </span>
      {(g.few || (g.average && !g.met)) && (
        <span className="basis-full font-sans text-[13px] font-normal text-[var(--text-secondary)]">
          {g.few ? t("trening.dzis.noData") : t("trening.dzis.onTarget", { hits: g.onTarget, n: g.matches })}
        </span>
      )}
    </div>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return <span className="font-sans text-[13px] font-normal text-[var(--text-secondary)]">{children}</span>;
}
