"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Check, Dumbbell } from "lucide-react";
import { Panel, StudioColumns } from "@/components/studio";
import { InfoPopover } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n/translate";
import type { Routine, WeekGoal } from "@/lib/training/routine";
import { cn } from "@/lib/utils/cn";
import { trainingHref } from "./context";
import { TodayCfg } from "./today-cfg";
import { TodayDone } from "./today-done";
import { TodayGoals } from "./today-goals";
import { CATEGORY_ICON } from "./today-icons";
import { TodayStep } from "./today-step";

const STEPS = "trening.kroki";
const GOALS = "trening.cele";

export interface TodayDay extends Routine {
  /** "Poniedziałek". */
  name: string;
  /** Topic in words: "Celowanie". */
  label: string;
  cfgHint: string;
  /** The day's lineups, streamed from the server; null on days without grenades. */
  lineups: React.ReactNode;
}

interface TodayWeekProps {
  planId: string;
  steamId: string;
  /** Set when picked by hand, to stay on them in links. */
  player?: string;
  /** Someone else's training: ticks are kept in the viewer's own plan, so there is nothing to tick off here. */
  other: boolean;
  days: TodayDay[];
  today: number;
  doneDays: number[];
  goals: WeekGoal[];
  played: boolean;
  /** Too few matches to freeze the plan yet. */
  few: { n: number; min: number } | null;
  /** Every goal of the week was turned down. */
  hidden: boolean;
  cfgFile: string;
}

/** The week strip, the picked day's steps and the week's targets. */
export function TodayWeek({ planId, steamId, player, other, days, today, doneDays, goals, played, few, hidden, cfgFile }: TodayWeekProps) {
  const t = useT();
  const asked = useSearchParams().get("day") ?? "";
  const picked = days.find((d) => String(d.day) === asked) ?? days.find((d) => d.day === today) ?? days[0];
  const [ticked, setTicked] = useState(other ? [] : doneDays);
  const done = ticked.includes(picked.day);
  const mainStep = picked.items.findIndex((i) => i.goalKey);
  // The day's lineups belong to its grenade drill, or else to the step they serve.
  const nadeDrill = picked.items.findIndex((i) => i.place === "lineups");
  const lineupStep = nadeDrill >= 0 ? nadeDrill : mainStep;
  const doneMark = done && (
    <span className="flex items-center text-[var(--good)]">
      <Check className="h-5 w-5" strokeWidth={3} aria-label={t("trening.dzis.done")} />
    </span>
  );

  return (
    <>
      <nav aria-label={t("trening.dzis.week")} className="grid grid-cols-7 divide-x divide-[var(--border)] border-b border-[var(--border)]">
        {days.map((d) => (
          <DayTile
            key={d.day}
            day={d}
            href={trainingHref("dzis", { player, day: d.day === today ? undefined : String(d.day) })}
            isToday={d.day === today}
            picked={d.day === picked.day}
            done={ticked.includes(d.day)}
            missed={!other && d.day < today && !ticked.includes(d.day)}
          />
        ))}
      </nav>
      <StudioColumns
        className="@[60rem]/studio:has-[>[data-strip=false]+[data-strip=false]]:grid-cols-[minmax(0,1fr)_340px]"
        left={{
          panels: [STEPS],
          content: (
            <Panel
              id={STEPS}
              title={[picked.day === today ? t("trening.dzis.today") : picked.name, picked.label, t("trening.dzis.min", { n: picked.minutes })].join(" · ")}
              summary={doneMark}
              actions={doneMark}
              // The longest titles take two lines on a phone.
              className="[&>header]:flex-nowrap [&_h2]:min-w-0 [&_h2_button]:whitespace-normal [&_h2_button]:text-left"
            >
              <ol data-done={done} className="group/day divide-y divide-[var(--border)]">
                {picked.items.map((item, i) => (
                  <li key={`${picked.day}-${i}`} className="min-w-0">
                    <TodayStep
                      item={item}
                      href={item.kind === "review" ? trainingHref("postep", { player }) : item.href}
                      momentsLabel={i === mainStep ? t(other ? "trening.dzis.momentsOther" : "trening.dzis.moments") : null}
                    >
                      {i === 0 && !picked.lineups && (
                        <TodayCfg day={picked.day} steamId={steamId} file={cfgFile}>
                          <InfoPopover label={t("trening.dzis.cfgInfo")}>{picked.cfgHint}</InfoPopover>
                        </TodayCfg>
                      )}
                    </TodayStep>
                    {i === lineupStep && picked.lineups}
                  </li>
                ))}
              </ol>
              {!other && (done || picked.day <= today) && (
                <div className="mt-auto flex border-t border-[var(--border)] p-3 sm:px-5">
                  <TodayDone
                    key={picked.day}
                    planId={planId}
                    day={picked.day}
                    done={done}
                    onChange={(next) => setTicked((all) => (next ? [...all, picked.day] : all.filter((d) => d !== picked.day)))}
                  />
                </div>
              )}
            </Panel>
          ),
        }}
        right={{
          panels: [GOALS],
          content: (
            <Panel
              id={GOALS}
              title={t("trening.dzis.goals")}
              summary={goals.length > 0 ? `${goals.filter((g) => g.met).length}/${goals.length}` : undefined}
              actions={
                goals.length > 0 ? (
                  <InfoPopover className="ml-auto" label={t("trening.dzis.goalsInfo")}>
                    {t("trening.dzis.goalsHint")}
                  </InfoPopover>
                ) : undefined
              }
            >
              {few && (
                <p className="flex flex-wrap items-center justify-between gap-x-3 border-b border-[var(--border)] px-3 py-1.5 text-[13px] text-[var(--text-secondary)] sm:px-5">
                  {t("trening.dzis.fewMatches", few)}
                  <Link href="/upload" className="inline-flex min-h-8 items-center font-semibold text-[var(--accent-hover)] hover:underline pointer-coarse:min-h-11">
                    {t("trening.dzis.addMatch")}
                  </Link>
                </p>
              )}
              <TodayGoals
                goals={goals}
                dayGoal={picked.goalKey}
                day={t(`trening.dzis.on.${picked.day === today ? "today" : `d${picked.day}`}` as MessageKey)}
                other={other}
                played={played}
                player={player}
                hidden={hidden}
              />
            </Panel>
          ),
        }}
      />
    </>
  );
}

function DayTile({ day: d, href, isToday, picked, done, missed }: { day: TodayDay; href: string; isToday: boolean; picked: boolean; done: boolean; missed: boolean }) {
  const t = useT();
  const Icon = (d.topic && CATEGORY_ICON[d.topic]) || Dumbbell;
  return (
    <Link
      href={href}
      scroll={false}
      prefetch={false}
      onClick={(e) => {
        // The whole week is already here: change the address without asking the server again.
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        if (!picked) window.history.pushState(null, "", href);
      }}
      aria-current={picked ? "true" : undefined}
      aria-label={[d.name, isToday && t("trening.dzis.today"), d.label, t("trening.dzis.min", { n: d.minutes }), done && t("trening.dzis.done")]
        .filter(Boolean)
        .join(", ")}
      className={cn(
        "relative flex min-h-[72px] min-w-0 flex-col items-center justify-center gap-1 px-0.5 py-2 transition-colors focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none @[45rem]/studio:min-h-16 @[45rem]/studio:items-stretch @[45rem]/studio:px-3",
        picked
          ? "bg-[var(--accent-muted)] text-[var(--text-primary)] shadow-[inset_0_-2px_0_var(--accent)]"
          : cn("hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)]", missed ? "text-[var(--text-tertiary)]" : "text-[var(--text-secondary)]")
      )}
    >
      <span className="flex flex-col items-center justify-between gap-x-2 gap-y-1 @[45rem]/studio:flex-row">
        <span className={cn("font-display text-sm font-semibold", isToday && "text-[var(--text-primary)]")}>
          {isToday ? t("trening.dzis.today") : t(`trening.dzis.d${d.day}` as MessageKey)}
        </span>
        <span className="whitespace-nowrap font-mono text-xs">
          <span className="@[45rem]/studio:hidden">{d.minutes}</span>
          <span className="hidden @[45rem]/studio:inline">{t("trening.dzis.min", { n: d.minutes })}</span>
        </span>
      </span>
      <span className="flex min-w-0 items-center gap-1.5 text-[13px]">
        <Icon className={cn("h-4 w-4 shrink-0", done && "hidden @[45rem]/studio:block")} aria-hidden />
        <span className="hidden min-w-0 truncate @[45rem]/studio:block">{d.label}</span>
        {done && <Check className="h-4 w-4 shrink-0 text-[var(--good)] @[45rem]/studio:ml-auto" strokeWidth={3} aria-hidden />}
      </span>
    </Link>
  );
}
