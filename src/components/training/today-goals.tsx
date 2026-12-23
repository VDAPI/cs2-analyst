"use client";

import Link from "next/link";
import { Dumbbell } from "lucide-react";
import { buttonVariants } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n/translate";
import type { WeekGoal } from "@/lib/training/routine";
import { cn } from "@/lib/utils/cn";
import { trainingHref } from "./context";
import { CATEGORY_ICON } from "./today-icons";
import { GoalNumbers } from "./today-numbers";

/** What a day does for its goal, for yourself and for someone else. */
const DAY_LABEL = {
  open: ["trening.dzis.practise", "trening.dzis.practiseOther"],
  met: ["trening.dzis.keep", "trening.dzis.keepOther"],
} as const satisfies Record<string, readonly MessageKey[]>;

/** The week's targets, always in the same order; the one the picked day trains is lit. */
export function TodayGoals({
  goals,
  dayGoal,
  day,
  other,
  played,
  player,
  hidden,
}: {
  goals: WeekGoal[];
  dayGoal: string | null;
  /** The picked day as "dziś", "w piątek". */
  day: string;
  /** Someone else's training. */
  other: boolean;
  played: boolean;
  player?: string;
  /** No goal only because the player turned the advice down: the way back is in the advice. */
  hidden: boolean;
}) {
  const t = useT();
  if (goals.length === 0) {
    return (
      <div className="flex flex-col items-start gap-3 px-3 py-6 sm:px-5">
        <p className="text-sm text-[var(--text-secondary)]">{t(hidden ? "trening.porady.allHidden" : "trening.dzis.noGoals")}</p>
        <Link href={trainingHref(hidden ? "porady" : "postep", { player })} className={buttonVariants({ variant: "secondary" })}>
          {t(hidden ? "trening.dzis.seeAdvice" : "trening.dzis.seeProgress")}
        </Link>
      </div>
    );
  }
  return (
    <ul className="divide-y divide-[var(--border)]">
      {goals.map((g) => {
        const Icon = CATEGORY_ICON[g.category] ?? Dumbbell;
        const ofDay = g.key === dayGoal;
        return (
          <li key={g.key} className={cn("space-y-1.5 px-3 py-2.5 sm:px-5", ofDay && "bg-[var(--surface-2)]")}>
            {/* As tall with the label as without it, so picking another day moves nothing. */}
            <div className="flex min-h-10 items-center gap-2.5">
              <Icon className={cn("h-[18px] w-[18px] shrink-0", ofDay ? "text-[var(--text-primary)]" : "text-[var(--text-secondary)]")} aria-hidden />
              <div className="min-w-0 flex-1">
                {ofDay && <p className="text-xs leading-4 text-[var(--text-secondary)]">{t(DAY_LABEL[g.met ? "met" : "open"][other ? 1 : 0], { day })}</p>}
                <Link
                  href={trainingHref("porady", { player })}
                  className="relative flex min-h-6 w-fit items-center font-semibold leading-snug after:absolute after:-inset-y-2.5 after:inset-x-0 after:content-[''] hover:underline"
                >
                  {g.name}
                </Link>
              </div>
            </div>
            <GoalNumbers goal={g} played={played} />
            {/* An empty track = nothing made yet, or further from the target than at the start. */}
            {g.progress != null && (
              <div className="pt-0.5" aria-hidden>
                <div className="h-1 overflow-hidden rounded-full bg-[var(--surface-4)]">
                  <div className={cn("h-full rounded-full", g.met ? "bg-[var(--good)]" : "bg-[var(--text-secondary)]")} style={{ width: `${g.progress}%` }} />
                </div>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
