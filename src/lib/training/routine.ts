/**
 * Daily routine (S22): one day of the weekly plan (S15) turned into a list a
 * player can follow with the game open — the concrete Workshop map or server,
 * the minutes, and a number to hit — plus the lineups to practise that day.
 * The plan decides the drills and the targets; this module only picks the
 * day and spells it out. Pure, covered by `npm run test:training`.
 */
import { DRILLS, drillText, workshopUrl, type DrillId } from "@/lib/coach/drills";
import { findingCopy } from "@/lib/coach/copy";
import type { PlanDay, PlanFocus, TrainingPlanContent } from "@/lib/coach/plan";
import type { FindingCategory } from "@/lib/findings/catalog";
import { replayHref } from "@/lib/findings/view";
import type { Locale } from "@/lib/i18n/config";
import type { TFunction } from "@/lib/i18n/translate";
import { formatProgressValue } from "@/lib/progress/format";
import { MIN_COMPARE_MATCHES, heldTarget } from "@/lib/progress/compare";
import { metricLabel } from "@/lib/progress/labels";
import { meets } from "@/lib/progress/metrics";
import { APP_TIME_ZONE } from "@/lib/utils/formatters";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { hasLineupPractice } from "./lineup-trainer";

/** One of the player's own mistakes as a row names it: "Mirage R3", "Mirage · 12 gru R3". */
export interface RoutineMoment {
  id: string;
  matchId: string;
  steamId: string;
  roundNumber: number;
  tick: number;
  map: string;
  /** Day of the match, only when the list holds another match on the same map. */
  date: string | null;
}

/** Where a step is done; "game" has nothing to open. */
export type RoutinePlace = "workshop" | "game" | "lineups" | "replay" | "clips" | "heatmap" | "economy" | "progress" | "upload";

export interface RoutineItem {
  kind: "drill" | "match" | "review";
  drill: DrillId | null;
  /** Warm-up drills open every day and train no focus. */
  warmup: boolean;
  name: string;
  /** What the step is for: the week's goal it serves, "Rozgrzewka", or "Sprawdzian" for a match. */
  purpose: string;
  /** `WeekGoal.key` of that goal. */
  goalKey: string | null;
  category: FindingCategory | null;
  how: string;
  /** How to count the goal, without repeating its number. */
  check: string | null;
  /** The number to hit, in words (drill measure, or the focus' target for a match); printed by the .cfg. */
  target: string;
  /** The same number alone, for the row: "≤ 5 pudeł"; a match names its goal: "Refragi ≥ 8%". */
  goal: string;
  minutes: number;
  place: RoutinePlace;
  /** Workshop map name. */
  workshop: string | null;
  /** Opens the step: the Workshop search, or the exact map, match or moment in the app. Null when it's only in the game. */
  href: string | null;
  focus: string | null;
  /** The player's own moments behind the focus. */
  moments: RoutineMoment[];
}

export interface Routine {
  day: number;
  minutes: number;
  /** Category of the day's focus; null when the day trains none. */
  topic: FindingCategory | "review" | null;
  /** `WeekGoal.key` of the day's goal. */
  goalKey: string | null;
  items: RoutineItem[];
  /** Grenade types the day trains, for picking today's lineups. */
  lineupTypes: Array<"SMOKE" | "FLASH" | "MOLOTOV" | "HE">;
}

/** Drills that mean throwing grenades on a private server: the day gets lineups. */
const NADE_DRILLS: Partial<Record<DrillId, Routine["lineupTypes"]>> = {
  lineups: ["SMOKE", "MOLOTOV"],
  nade_practice: ["MOLOTOV", "HE", "SMOKE"],
  flash_practice: ["FLASH"],
};

export const isNadeDrill = (id: DrillId | null): boolean => id != null && id in NADE_DRILLS;

const REVIEW_PLACE: Partial<Record<DrillId, RoutinePlace>> = {
  trade_review: "replay",
  position_review: "heatmap",
  economy_review: "economy",
};

/** Weekday in Europe/Warsaw, 0 = Monday (the plan's day index). */
export function planDayOf(date: Date): number {
  const wd = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Warsaw", weekday: "short" }).format(date);
  return Math.max(0, ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(wd));
}

/** "Poniedziałek" for plan day 0. */
export function weekdayName(day: number, locale: Locale): string {
  // 1 Jan 2024 was a Monday.
  const name = new Intl.DateTimeFormat(locale, { timeZone: "UTC", weekday: "long" }).format(Date.UTC(2024, 0, 1 + day));
  return name.charAt(0).toLocaleUpperCase(locale) + name.slice(1);
}

const sign = (d: "lower" | "higher") => (d === "lower" ? "≤" : "≥");

const dayFormat = new Map<Locale, Intl.DateTimeFormat>();

/** "12 gru", in Polish time. */
function shortDate(iso: string, locale: Locale): string {
  let f = dayFormat.get(locale);
  if (!f) dayFormat.set(locale, (f = new Intl.DateTimeFormat(locale === "en" ? "en-GB" : locale, { timeZone: APP_TIME_ZONE, day: "numeric", month: "short" })));
  return f.format(new Date(iso));
}

/** The focus' moments, each named so that two of them can't be taken for one match. */
export function routineMoments(examples: PlanFocus["examples"], locale: Locale): RoutineMoment[] {
  return examples.map(({ map, date, ...e }) => ({
    ...e,
    map: mapDisplayName(map),
    date: examples.some((o) => o.map === map && o.matchId !== e.matchId) ? shortDate(date, locale) : null,
  }));
}

/** What the focus is judged by; focuses sharing a metric share one goal. */
export const goalKeyOf = (f: PlanFocus): string => f.metric?.metric ?? f.type;

/** The goal's name on every tab: its metric, or the mistake when no metric judges it. */
export const goalNameOf = (f: PlanFocus, locale: Locale, t: TFunction): string =>
  f.metric ? metricLabel(t, f.metric.metric) : findingCopy(f.type, locale).label;

const PER_MATCH = { unit: "", decimals: 1 };

/** The focus' target alone: "≤ 12%", "≤ 1.4 / mecz". */
function focusGoal(f: PlanFocus, t: TFunction): string {
  if (!f.metric) return `≤ ${t("trening.dzis.perMatch", { n: formatProgressValue(PER_MATCH, f.moments.target) })}`;
  return `${sign(f.metric.direction)} ${formatProgressValue(f.metric, f.metric.target)}`;
}

export interface WeekGoal {
  /** Metric key, or the finding type when no metric judges the focus. */
  key: string;
  category: FindingCategory;
  name: string;
  /** Formatted value before the week; null when there were too few matches or tries to tell. */
  start: string | null;
  /** Formatted value of the latest matches; null with too little data, and before the week's first match when it would only repeat the start. */
  current: string | null;
  /** "≤ 54.2°", "≤ 1.4 / mecz". */
  target: string;
  /** Counted mistakes: every number is per match. */
  perMatch: boolean;
  /** Of the last GOAL_WINDOW matches that have a value, how many are on target on their own. */
  onTarget: number;
  matches: number;
  /** The average is on target. */
  average: boolean;
  /** Too few matches or tries to say if it moved or is reached, as on "Postęp". */
  few: boolean;
  /** Reached: the average is on target and so are most of the matches, so one lucky match isn't enough. */
  met: boolean;
  /** Way made from the start to the target, 0–100; null when it can't be told. */
  progress: number | null;
}

/**
 * The week's targets in the plan's order, one per metric however many focuses
 * it judges. Pass the plan's `played`: at 0 nothing is judged yet, "now" is
 * given only when there was no start.
 */
export function weekGoals(focuses: PlanFocus[], locale: Locale, t: TFunction, played = 1): WeekGoal[] {
  const out = new Map<string, WeekGoal>();
  for (const f of focuses) {
    const key = goalKeyOf(f);
    if (out.has(key)) continue;
    const m = f.metric;
    const { start, target } = m ?? f.moments;
    const enough = m ? m.status !== "none" : f.moments.matches > 0;
    const current = enough && (played > 0 || start == null) ? (m ? m.current : f.moments.perMatch) : null;
    const { onTarget, matches, unclear } = m ?? f.moments;
    const average = played > 0 && meets(m?.direction ?? "lower", current, target);
    const met = average && heldTarget(onTarget, matches);
    // The same words as `goalVerdict` on "Postęp": with no start there is nothing to compare, but the number now stands.
    const few = played > 0 && current != null && (average ? matches < MIN_COMPARE_MATCHES : unclear && start != null);
    const known = played > 0 && start != null && current != null && target !== start;
    const show = (v: number | null) => (v == null ? null : formatProgressValue(m ?? PER_MATCH, v));
    out.set(key, {
      key,
      category: f.category,
      name: goalNameOf(f, locale, t),
      start: show(start),
      current: show(current),
      target: focusGoal(f, t),
      perMatch: !m,
      onTarget,
      matches,
      average,
      met,
      few,
      // The average alone is not the goal yet, so the bar stops short of full.
      progress: few ? null : average ? (met ? 100 : 90) : known ? Math.round(Math.min(1, Math.max(0, (current - start) / (target - start))) * 100) : null,
    });
  }
  return [...out.values()];
}

/**
 * The drill "Dziś" gives for a focus, and its day: today first, then forward,
 * then the days already gone. Null = no day of the plan trains it.
 */
export function nextDrill(plan: Pick<TrainingPlanContent, "days">, type: string, today: number): { drill: DrillId; day: number } | null {
  const ahead = (d: PlanDay) => (d.day - today + 7) % 7;
  for (const d of [...plan.days].sort((a, b) => ahead(a) - ahead(b))) {
    for (const item of d.items) if (item.kind === "drill" && item.focus === type) return { drill: item.drill, day: d.day };
  }
  return null;
}

/** Where a drill opens: the lineups for the player's own bad grenade, their map, the match or the moment behind the focus. */
export function drillHref(id: DrillId, map: string | null, focus: Pick<PlanFocus, "type" | "examples"> | null, workshop: string | null): string | null {
  const def = DRILLS[id];
  const nades = NADE_DRILLS[id];
  const example = focus?.examples[0];
  if (nades) {
    if (example && hasLineupPractice(focus.type)) return `/lineups?finding=${example.id}`;
    return map ? `/lineups?map=${map}&tab=base&show=todo` : "/lineups";
  }
  if (id === "trade_review" && example) return replayHref(example.matchId, example);
  if (id === "position_review" && map) return `/heatmaps/map/${map}`;
  if (id === "economy_review" && example) return `/economy/${example.matchId}`;
  if (def.where === "workshop") return workshop ? workshopUrl(workshop) : null;
  return def.where === "app" ? def.appPath ?? null : null;
}

export function buildRoutine(
  plan: Pick<TrainingPlanContent, "days" | "focuses" | "map" | "played">,
  day: number,
  locale: Locale,
  mapName: string | null,
  t: TFunction
): Routine {
  const d: PlanDay | undefined = plan.days.find((x) => x.day === day);
  const focusOf = new Map(plan.focuses.map((f) => [f.type, f]));
  const items: RoutineItem[] = [];
  const types = new Set<Routine["lineupTypes"][number]>();

  for (const item of d?.items ?? []) {
    const focus = item.focus ? focusOf.get(item.focus) ?? null : null;
    const base = {
      drill: null,
      warmup: false,
      minutes: item.minutes,
      workshop: null,
      check: null,
      focus: item.focus,
      goalKey: focus && goalKeyOf(focus),
      category: focus?.category ?? null,
      purpose: focus ? goalNameOf(focus, locale, t) : t("trening.dzis.topicFree"),
      moments: routineMoments(focus?.examples ?? [], locale),
    };
    if (item.kind === "drill") {
      const tx = drillText(item.drill, locale, mapName, item.focus);
      const nades = NADE_DRILLS[item.drill];
      for (const ty of nades ?? []) types.add(ty);
      const workshop = DRILLS[item.drill].where === "workshop" ? tx.workshop ?? null : null;
      const warmup = !focus && DRILLS[item.drill].warmup === true;
      const href = drillHref(item.drill, plan.map, focus, workshop);
      const place = workshop ? "workshop" : nades ? "lineups" : REVIEW_PLACE[item.drill] ?? "game";
      items.push({
        ...base,
        kind: "drill",
        drill: item.drill,
        warmup,
        name: tx.name,
        purpose: warmup ? t("trening.dzis.warmup") : base.purpose,
        how: tx.how,
        check: tx.check,
        target: tx.measure,
        goal: tx.goal,
        place: place === "replay" && !href?.startsWith("/replay/") ? "clips" : place,
        workshop,
        href,
      });
    } else if (item.kind === "match") {
      items.push({
        ...base,
        kind: "match",
        name: t("trening.dzis.match"),
        // The number says which goal it is, so the line under the name doesn't repeat it.
        purpose: focus ? t("trening.dzis.matchFor") : base.purpose,
        how: focus ? findingCopy(focus.type, locale).advice : t("trening.dzis.matchFreeHow"),
        target: focus ? `${base.purpose} ${focusGoal(focus, t)}` : t("trening.dzis.matchFreeTarget"),
        goal: focus ? `${base.purpose} ${focusGoal(focus, t)}` : t("trening.dzis.matchFreeGoal"),
        // The match itself is in the game; without a focus the only thing left is to upload it.
        place: focus ? "game" : "upload",
        href: focus ? null : "/upload",
      });
    } else {
      const goals = weekGoals(plan.focuses, locale, t, plan.played ?? 0);
      items.push({
        ...base,
        kind: "review",
        name: t("trening.dzis.review"),
        purpose: t("trening.dzis.goals"),
        how: t("trening.dzis.reviewHow"),
        target: t("trening.dzis.reviewTarget"),
        goal: goals.length > 0 ? t("trening.dzis.reviewGoal", { met: goals.filter((g) => g.met).length, total: goals.length }) : "",
        place: "progress",
        href: "/training?tab=postep",
      });
    }
  }
  // Utility focuses always practise lineups, even on a day without a grenade drill; a drill brings its own grenades.
  for (const f of types.size > 0 ? [] : plan.focuses) {
    if (f.category === "utility" && items.some((i) => i.focus === f.type)) {
      types.add("SMOKE");
      types.add("MOLOTOV");
    }
  }
  const focused = items.find((i) => i.goalKey);
  return {
    day,
    minutes: items.reduce((s, i) => s + i.minutes, 0),
    topic: focused ? focused.category : items.some((i) => i.kind === "review") ? "review" : null,
    goalKey: focused?.goalKey ?? null,
    items,
    lineupTypes: (["SMOKE", "MOLOTOV", "FLASH", "HE"] as const).filter((ty) => types.has(ty)),
  };
}
