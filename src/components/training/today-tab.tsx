import { Suspense } from "react";
import Link from "next/link";
import { FileSearch } from "lucide-react";
import { EmptyState, InfoPopover, buttonVariants } from "@/components/ui";
import type { Lineup } from "@/lib/analysis/lineups";
import { categoryLabel } from "@/lib/coach/copy";
import { FREEZE_MIN_MATCHES } from "@/lib/coach/plan";
import { upsertWeeklyPlan } from "@/lib/coach/persist";
import { prisma } from "@/lib/db/prisma";
import { loadLineupBase } from "@/lib/lineups/base";
import { lineupPlaces } from "@/lib/lineups/names";
import { loadMastered } from "@/lib/lineups/persist";
import { cfgFileName, execName, routineShortcuts } from "@/lib/training/cfg";
import { routineLineups } from "@/lib/training/lineup-trainer";
import { buildRoutine, planDayOf, weekGoals, weekdayName, type Routine } from "@/lib/training/routine";
import { cn } from "@/lib/utils/cn";
import { MAP_CONFIGS } from "@/lib/utils/maps";
import { mapDisplayName } from "@/lib/utils/mapNames";
import type { TrainingContext } from "./context";
import { TodayCfg } from "./today-cfg";
import { TodayLineups } from "./today-lineups";
import { TodayWeek, type TodayDay } from "./today-week";

const CFG = cfgFileName("routine");

/** Everything the lineups of any day need, read once. */
type LineupBase = { all: Lineup[]; mastered: Set<string> } | null;

/**
 * What to do today, or on another day of the week, and the week's targets. The
 * whole week is computed once and days switch in the browser; the lineup base,
 * the one slow read, streams in after the screen.
 */
export async function TodayTab({ ctx, other }: { ctx: TrainingContext; other: boolean }) {
  const { t, locale, data, userId } = ctx;

  // Same rule and text as in the advice: without analysed mistakes there is nothing to plan from.
  if (data.matches.every((m) => !m.findings)) {
    return (
      <div className="p-3 sm:p-5">
        <EmptyState
          className="border-0 shadow-none"
          icon={FileSearch}
          title={t("trening.porady.noData")}
          action={
            <Link href="/matches" className={buttonVariants({ variant: "cta" })}>
              {t("trening.porady.toMatches")}
            </Link>
          }
        />
      </div>
    );
  }

  const { row, content } = await upsertWeeklyPlan(prisma, { userId, steamId: data.steamId, matches: data.matches, own: data.own });
  const { map } = content;
  const mapName = map ? mapDisplayName(map) : null;
  const routines = content.days.map((d) => buildRoutine(content, d.day, locale, mapName, t));
  const cfgHint = (r: Routine, lineups: number) =>
    t("trening.dzis.cfgHint", { exec: execName(CFG), shortcuts: routineShortcuts(r, lineups).join(", ") });

  const base: Promise<LineupBase> | null =
    map && MAP_CONFIGS[map] && routines.some((r) => r.lineupTypes.length > 0)
      ? Promise.all([lineupPlaces(prisma, userId, map).then((placeOf) => loadLineupBase(prisma, map, placeOf, userId)), loadMastered(prisma, userId, map)]).then(
          ([all, mastered]) => ({ all, mastered }),
          (error) => {
            console.error(`[training] lineups failed map=${map}`, error);
            return null;
          }
        )
      : null;

  const days: TodayDay[] = routines.map((r) => ({
    ...r,
    name: weekdayName(r.day, locale),
    label: r.topic === "review" ? t("trening.dzis.topicReview") : r.topic ? categoryLabel(r.topic, locale) : t("trening.dzis.topicFree"),
    cfgHint: cfgHint(r, 0),
    lineups:
      base && map && r.lineupTypes.length > 0 ? (
        <Suspense key="lineups" fallback={<LineupsLoading label={t("common.loading")} />}>
          <DayLineups base={base} map={map} routine={r} ctx={ctx} hint={cfgHint} />
        </Suspense>
      ) : null,
  }));

  return (
    <TodayWeek
      // Another week or player starts with its own ticks.
      key={row.id}
      planId={row.id}
      steamId={data.steamId}
      player={data.how === "requested" && !data.own ? data.steamId : undefined}
      other={other}
      days={days}
      today={planDayOf(new Date())}
      doneDays={row.doneDays}
      goals={weekGoals(content.focuses, locale, t, content.played)}
      played={content.played > 0}
      few={content.matches < FREEZE_MIN_MATCHES ? { n: content.matches, min: FREEZE_MIN_MATCHES } : null}
      hidden={content.focuses.length === 0 && content.aside.length > 0}
      cfgFile={CFG}
    />
  );
}

async function DayLineups({
  base,
  map,
  routine,
  ctx: { t, data },
  hint,
}: {
  base: Promise<LineupBase>;
  map: string;
  routine: Routine;
  ctx: TrainingContext;
  hint: (r: Routine, lineups: number) => string;
}) {
  const loaded = await base;
  if (!loaded) return <p className="pb-4 pl-[60px] pr-4 text-sm text-[var(--text-secondary)] sm:pl-[68px]">{t("common.error")}</p>;
  const lineups = routineLineups(loaded.all, loaded.mastered, { types: routine.lineupTypes });
  return (
    <>
      <TodayLineups lineups={lineups} map={map} t={t} />
      <div className={cn("px-3 pb-4 pt-3 sm:pl-[68px]", lineups.length === 0 && "pl-[60px]")}>
        <TodayCfg day={routine.day} steamId={data.steamId} file={CFG}>
          <InfoPopover label={t("trening.dzis.cfgInfo")}>{hint(routine, lineups.length)}</InfoPopover>
        </TodayCfg>
      </div>
    </>
  );
}

function LineupsLoading({ label }: { label: string }) {
  return (
    <div role="status" className="grid gap-3 px-3 pb-4 pt-1 @[45rem]/studio:grid-cols-3 @[45rem]/studio:pl-[68px] @[45rem]/studio:pr-5">
      <span className="sr-only">{label}</span>
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-[106px] animate-pulse rounded-md bg-[var(--surface-2)] @[45rem]/studio:h-[210px]" />
      ))}
    </div>
  );
}
