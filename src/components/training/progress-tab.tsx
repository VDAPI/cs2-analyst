import { Suspense } from "react";
import Link from "next/link";
import { ArrowRight, UserRound } from "lucide-react";
import { MapThumb, ResultBadge } from "@/components/match";
import { InfoPopover } from "@/components/ui";
import { upsertWeeklyPlan } from "@/lib/coach/persist";
import { PLAN_WINDOW, weeklyTarget, type PlanFocus } from "@/lib/coach/plan";
import { prisma } from "@/lib/db/prisma";
import { MIN_METRIC_SAMPLES } from "@/lib/findings/report";
import { enoughTries } from "@/lib/friends/ranking";
import { pluralForm } from "@/lib/i18n/translate";
import { getNormTable } from "@/lib/norms/persist";
import {
  COMPARE_FROM_MATCHES,
  GOAL_VERDICTS,
  MIN_COMPARE_MATCHES,
  TRACK_NEAR,
  TRACK_TARGET,
  changeKey,
  compareCounts,
  compareForm,
  compareWeek,
  goalVerdict,
  lastFiveSpan,
  weekSpan,
  trackScale,
  type FormChange,
} from "@/lib/progress/compare";
import { formatProgressValue } from "@/lib/progress/format";
import { GOAL_WINDOW, MAX_GOALS, evaluateGoal, goalStep, onTarget, practiceDay, suggestGoals } from "@/lib/progress/goals";
import { metricLabel } from "@/lib/progress/labels";
import { loadProgress } from "@/lib/progress/load";
import {
  PROGRESS_METRICS,
  aggregateWindow,
  buildHistory,
  progressMetric,
  type MatchInput,
  type MatchPoint,
  type ProgressMetricDef,
} from "@/lib/progress/metrics";
import { longTermGoal, proMedians } from "@/lib/progress/targets";
import { profilePath } from "@/lib/sharing/share";
import { planDayOf, weekGoals } from "@/lib/training/routine";
import { cn } from "@/lib/utils/cn";
import { formatDate } from "@/lib/utils/formatters";
import { mapDisplayName } from "@/lib/utils/mapNames";
import type { TrainingContext } from "./context";
import { ProgressBadges } from "./progress-badges";
import { CHANGE, ChangeIcon } from "./progress-change";
import type { ChartMatch, ChartMetric } from "./progress-chart";
import { ProgressGoals, type GoalTrack } from "./progress-goals";
import { MetricsSummary, ProgressMetrics, type MetricRow } from "./progress-metrics";
import { ShutPanel } from "./progress-panel";

/** How many matches the metric and match lists cover; the first needs no extra query. */
const WINDOWS = [PLAN_WINDOW, 20, 30];

/** What a goal's track is drawn from: a metric, or mistakes per match. */
interface GoalSource {
  metric: ChartMetric;
  form: FormChange;
  /** Offered when the player changes the goal; null = not a metric. */
  next: (target: number, met: boolean) => number | null;
}

/** Mistakes of these types per match, in the order of `matches`; null = never analysed. */
async function countPerMatch(focuses: PlanFocus[], matches: MatchInput[], steamId: string): Promise<Map<string, Array<number | null>>> {
  const types = focuses.filter((f) => !f.metric).map((f) => f.type);
  if (types.length === 0) return new Map();
  const rows = await prisma.finding.groupBy({
    by: ["matchId", "type"],
    where: { matchId: { in: matches.map((m) => m.matchId) }, steamId, type: { in: types } },
    _count: { _all: true },
  });
  return new Map(
    types.map((type) => [
      type,
      matches.map((m) => (m.findings ? rows.find((r) => r.matchId === m.matchId && r.type === type)?._count._all ?? 0 : null)),
    ])
  );
}

/**
 * Is it working: goals as tracks (before → last 5 → goal), everything else
 * folded below. "Before" is the plan's own start for a goal of the week, as in
 * "Dziś" and "Porady", and the 5 matches before the last 5 for the rest.
 */
export async function ProgressTab({ ctx }: { ctx: TrainingContext }) {
  const { t, locale, userId, data } = ctx;
  const { steamId, own } = data;
  const windows = WINDOWS.filter((_, i) => i === 0 || data.playerMatches > WINDOWS[i - 1]);
  const asked = Number(ctx.query.n) || WINDOWS[0];
  const n = windows.filter((w) => w <= asked).at(-1) ?? WINDOWS[0];
  const recent = data.matches;

  const [{ content }, goalRows, user, norms, listed] = await Promise.all([
    upsertWeeklyPlan(prisma, { userId, steamId, matches: recent, own }),
    // Goals belong to the account: a teammate's screen neither shows nor ticks them off.
    own ? prisma.goal.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }) : [],
    own ? prisma.user.findUnique({ where: { id: userId }, select: { publicProfile: true, publicSlug: true } }) : null,
    getNormTable(prisma, { pools: ["pro"] }),
    n > PLAN_WINDOW ? loadProgress(prisma, { userId, requested: steamId, limit: n }).then((d) => d.matches) : recent,
  ]);
  const counted = await countPerMatch(content.focuses, recent, steamId);
  const pros = proMedians(norms);
  const today = planDayOf(new Date());

  const listedPoints = buildHistory(listed);
  const recentPoints = listedPoints.slice(-PLAN_WINDOW);
  const form = compareForm(recent, recentPoints);
  const lastFive = aggregateWindow(recent.slice(-GOAL_WINDOW));

  const chartMatches: ChartMatch[] = listedPoints.map((p) => ({
    matchId: p.matchId,
    href: `/report/${p.matchId}?player=${steamId}`,
    map: p.map,
    date: p.date,
    own: p.own,
    opp: p.opp,
    result: p.result,
  }));

  const chartMetric = (def: ProgressMetricDef, matches: MatchInput[], points: MatchPoint[]): ChartMetric => ({
    key: def.key,
    label: metricLabel(t, def.key),
    direction: def.direction,
    unit: def.unit,
    decimals: def.decimals,
    values: points.map((p, i) => {
      const value = p.values[def.key];
      return { v: value.value, few: !enoughTries(def, value, [matches[i]]) };
    }),
  });
  const metricSource = (def: ProgressMetricDef): GoalSource => ({
    metric: chartMetric(def, recent, recentPoints),
    form: form.get(def.key)!,
    next: (target, met) => (met ? weeklyTarget(def, form.get(def.key)!.now.value, null, pros) : target),
  });
  /** A goal of the week no metric judges: fewer mistakes of one type per match. */
  const countSource = (type: string, label: string): GoalSource => {
    const values = counted.get(type) ?? [];
    return {
      metric: { key: type, label, direction: "lower", unit: "", decimals: 1, values: values.map((v) => ({ v, few: false })) },
      form: compareCounts(values),
      next: () => null,
    };
  };

  const track = ({ metric, form: recentForm, next }: GoalSource, target: number, mine: GoalTrack["own"], start: number | null = null, unclear = false): GoalTrack => {
    const values = metric.values.map((p) => p.v);
    const f = mine ? recentForm : compareWeek(metric, start, recentForm.now, values, content.played, unclear);
    const at = trackScale(metric.direction, target, [f.before.enough ? f.before.value : null, f.now.value]);
    const before = f.before.enough && f.before.value != null ? at(f.before.value) : null;
    const now = f.now.value != null ? at(f.now.value) : null;
    const held = onTarget(metric.direction, target, metric.values.map((p) => (p.few ? null : p.v)));
    const verdict = mine || content.played > 0 ? goalVerdict(metric.direction, target, f, held) : null;
    const day = practiceDay(content, metric.key, today);
    return {
      metric,
      target,
      verdict,
      change: f.change,
      before: f.before,
      now: f.now,
      span: mine ? lastFiveSpan(values.length) : weekSpan(values.length, content.played),
      at: { before, now, target: TRACK_TARGET, near: before != null && now != null && Math.abs(before - now) < TRACK_NEAR },
      practiseHref: day == null ? null : ctx.href("dzis", { day: day === today ? undefined : String(day) }),
      next: next(target, verdict === "met"),
      ...held,
      own: mine,
    };
  };

  const ownTracks = goalRows.flatMap((g) => {
    const def = progressMetric(g.metric);
    const status = evaluateGoal(
      { id: g.id, metric: g.metric, target: g.target, achievedAt: g.achievedAt?.toISOString() ?? null, createdAt: g.createdAt.toISOString() },
      recent,
      recentPoints
    );
    if (!def || !status) return [];
    return [{ status, track: track(metricSource(def), g.target, { goalId: g.id, achievedAt: status.achievedAt }) }];
  });
  // A first hit is stored, but only one the screen itself calls reached.
  const fresh = ownTracks.filter((g) => g.status.newlyAchieved && g.track.verdict === "met");
  if (fresh.length > 0) {
    const now = new Date();
    await prisma.goal.updateMany({ where: { id: { in: fresh.map((g) => g.status.id) }, userId, achievedAt: null }, data: { achievedAt: now } });
    for (const g of fresh) g.track.own!.achievedAt = now.toISOString();
  }

  // The same goals, names and order as in "Dziś"; a metric can also have the player's own goal, with its own target.
  const week = weekGoals(content.focuses, locale, t, content.played);
  const weekTracks = week.flatMap(({ key, name }) => {
    const focus = content.focuses.find((f) => (f.metric ? f.metric.metric : f.type) === key);
    const def = focus?.metric ? progressMetric(key) : undefined;
    if (!focus || (focus.metric && !def)) return [];
    if (def) {
      const row = track(metricSource(def), focus.metric!.target, null, focus.metric!.start, focus.metric!.unclear);
      // Already set: changed on the player's own list.
      return [ownTracks.some((g) => g.track.metric.key === key) ? { ...row, next: null } : row];
    }
    return [track(countSource(key, t("trening.postep.perMatch", { name })), focus.moments.target, null, focus.moments.start)];
  });
  const goals = [...weekTracks, ...ownTracks.map((g) => g.track)];

  // Goals of the week wait for the week's first match to be judged.
  // Below 8 matches the player's own goals have nothing to compare with, and the header says so once.
  const tooFew = recent.length < COMPARE_FROM_MATCHES;
  const met = goals.filter((g) => g.verdict === "met").length;
  const waiting = goals.length > 0 && goals.every((g) => g.verdict == null);
  const unjudged = waiting ? 0 : goals.filter((g) => g.verdict == null).length;
  const others = GOAL_VERDICTS.filter((v) => v !== "met" && !(tooFew && v === "alone"))
    .map((verdict) => ({ verdict, n: goals.filter((g) => g.verdict === verdict).length }))
    .filter((c) => c.n > 0);

  const goalOf = (def: ProgressMetricDef) => (ownTracks.find((g) => g.track.metric.key === def.key)?.track ?? weekTracks.find((g) => g.metric.key === def.key))?.target ?? longTermGoal(def, null, pros);
  const change = (def: ProgressMetricDef) => changeKey(def.direction, goalOf(def), form.get(def.key)!);
  const average = aggregateWindow(listed);
  const metricRows: MetricRow[] = PROGRESS_METRICS.flatMap((def) => {
    const metric = chartMetric(def, listed, listedPoints);
    if (metric.values.every((p) => p.v == null)) return [];
    const total = average[def.key];
    return [{ metric, value: total.value, enough: enoughTries(def, total, listed), form: form.get(def.key)!, change: change(def), target: goalOf(def) }];
  });

  // What the player is offered when setting a goal: a step from the last matches.
  const now = (def: ProgressMetricDef) => {
    const side = form.get(def.key)!.now;
    return side.enough ? side.value : null;
  };
  const step = (def: ProgressMetricDef) => goalStep(def, now(def), pros) ?? weeklyTarget(def, now(def), null, pros);

  const wins = (points: MatchPoint[]) => `${points.filter((p) => p.result === "W").length}/${points.length}`;
  const latest = recentPoints.slice(-GOAL_WINDOW);
  const earlier = recentPoints.slice(-2 * GOAL_WINDOW, -GOAL_WINDOW);
  const compared = earlier.length >= MIN_COMPARE_MATCHES;
  const facts = ["rating", "serious"].flatMap((key) => {
    const def = progressMetric(key);
    return def ? [{ def, form: form.get(def.key)!, change: change(def) }] : [];
  });
  const results = (["W", "L", "D"] as const).map((r) => ({ r, n: listedPoints.filter((p) => p.result === r).length })).filter((x) => x.n > 0);

  const windowPicker =
    windows.length > 1 ? (
      <nav aria-label={t("trening.postep.window")} className="flex">
        {windows.map((w) => (
          <Link
            key={w}
            href={ctx.href("postep", { n: w === WINDOWS[0] ? undefined : String(w) })}
            scroll={false}
            aria-current={w === n ? "true" : undefined}
            className={cn(
              "flex min-h-11 min-w-11 items-center justify-center border-b-2 font-mono text-sm tabular-nums focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:min-w-9",
              w === n ? "border-[var(--accent)] text-[var(--text-primary)]" : "border-transparent text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
            )}
          >
            {w}
          </Link>
        ))}
      </nav>
    ) : null;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 border-b border-[var(--border)] px-3 py-3 sm:px-5">
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 whitespace-nowrap text-sm text-[var(--text-secondary)] sm:gap-x-5">
          <p className="flex items-baseline gap-2 font-display text-lg font-semibold text-[var(--text-primary)] sm:text-xl">
            <b className="font-mono text-3xl leading-none tabular-nums sm:text-4xl" style={{ color: met > 0 ? CHANGE.met.tone : undefined }}>
              {waiting || goals.length === 0 ? goals.length : `${met}/${goals.length}`}
            </b>
            {t(`trening.postep.${waiting ? "goals" : "goalsOf"}.${pluralForm(locale, goals.length)}`)}
          </p>
          <InfoPopover label={t("trening.postep.howLabel")} className="-ml-2">
            <ul className="space-y-1.5">
              <li>{t("trening.postep.how.met", { held: Math.floor(GOAL_WINDOW / 2) + 1, n: GOAL_WINDOW })}</li>
              <li>{t("trening.postep.how.compare", { n: GOAL_WINDOW })}</li>
              <li>{t("trening.postep.how.swing")}</li>
              <li>{t("trening.postep.how.chart", { tries: MIN_METRIC_SAMPLES })}</li>
            </ul>
          </InfoPopover>
          {others.map((c) => (
            <span key={c.verdict} className="flex items-center gap-1.5">
              <b className="font-mono text-base leading-none tabular-nums" style={{ color: CHANGE[c.verdict].tone }}>
                {c.n}
              </b>
              {t(`trening.postep.${c.verdict}`)}
            </span>
          ))}
          {unjudged > 0 && (
            <span className="flex items-center gap-1.5">
              <b className="font-mono text-base leading-none tabular-nums">{unjudged}</b>
              {t("trening.postep.unjudged")}
            </span>
          )}
          {waiting && <span className="text-[13px]">{t("trening.postep.waiting")}</span>}
          {tooFew && <span className="text-[13px]">{t("trening.postep.needMore", { need: COMPARE_FROM_MATCHES, n: recent.length })}</span>}
        </div>
        <div className="w-full sm:w-auto">
          <dl className="flex items-end justify-between gap-x-3 sm:gap-x-8">
            {facts.map((f) => (
              <Fact key={f.def.key} label={metricLabel(t, f.def.key)} before={f.form.before.enough ? formatProgressValue(f.def, f.form.before.value) : null}>
                <span className={cn(!f.form.now.enough && "text-[var(--text-secondary)]")}>{formatProgressValue(f.def, f.form.now.value)}</span>
                {f.form.change && <ChangeIcon change={f.change} label={t(`trening.postep.${f.change}`)} />}
              </Fact>
            ))}
            <Fact label={t("trening.postep.wins")} before={compared ? wins(earlier) : null}>
              {wins(latest)}
            </Fact>
          </dl>
          <p className="mt-1 text-xs text-[var(--text-tertiary)] sm:text-right">
            {compared
              ? t(earlier.length < GOAL_WINDOW ? "trening.postep.againstFew" : "trening.postep.against", { now: latest.length, before: earlier.length })
              : t("trening.postep.latest", { n: latest.length })}
          </p>
        </div>
      </div>

      <ProgressGoals
        week={weekTracks}
        own={own ? ownTracks.map((g) => g.track) : null}
        matches={chartMatches.slice(-PLAN_WINDOW)}
        options={PROGRESS_METRICS.map((d) => ({ key: d.key, unit: d.unit, decimals: d.decimals, direction: d.direction, now: now(d), goal: step(d) }))}
        suggestions={own ? suggestGoals(lastFive, goals.map((g) => g.metric.key), pros) : []}
        maxGoals={MAX_GOALS}
      />

      <div>
        <ShutPanel
          id="training.metrics"
          title={t("trening.postep.metrics")}
          summary={<MetricsSummary rows={metricRows} />}
          actions={
            <span key="actions" className="ml-auto flex items-center gap-2">
              {windowPicker}
              <InfoPopover label={t("trening.postep.metricsHowLabel")}>
                {t("trening.postep.metricsHow", { n: listed.length, recent: GOAL_WINDOW })}
              </InfoPopover>
            </span>
          }
        >
          <ProgressMetrics rows={metricRows} matches={chartMatches} span={lastFiveSpan(chartMatches.length)} />
        </ShutPanel>
        <Suspense fallback={<ShutPanel id="training.badges" title={t("trening.postep.badges")}>{null}</ShutPanel>}>
          <ProgressBadges ctx={ctx} goals={ownTracks.flatMap((g) => g.track.own?.achievedAt ?? [])} />
        </Suspense>
        <ShutPanel
          id="training.matches"
          title={t("trening.postep.matches")}
          summary={results.map(({ r, n }) => `${n} ${t(`trening.postep.result${r}`)}`).join(" ")}
          actions={<span key="actions" className="ml-auto">{windowPicker}</span>}
        >
          <MatchList matches={chartMatches} points={listedPoints} t={t} />
        </ShutPanel>
        {own && (
          <Link
            href={user?.publicProfile && user.publicSlug ? profilePath(user.publicSlug) : "/settings#profil-publiczny"}
            className="flex min-h-11 w-fit items-center gap-2 px-3 text-[13px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:px-5"
          >
            <UserRound className="h-4 w-4" aria-hidden />
            {t(user?.publicProfile && user.publicSlug ? "trening.postep.profileOpen" : "trening.postep.profileOff")}
          </Link>
        )}
      </div>
    </>
  );
}

/** "0.98 → 1.07": the five matches before, then the last five. */
function Fact({ label, before, children }: { label: string; before: string | null; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      {/* Three facts share one row at 360 px, so a long name takes two lines there. */}
      <dt className="max-w-24 text-xs leading-tight text-[var(--text-tertiary)] sm:max-w-none sm:text-[13px] sm:leading-normal">{label}</dt>
      <dd className="flex items-center gap-1 whitespace-nowrap font-mono text-sm font-semibold tabular-nums sm:gap-1.5 sm:text-lg">
        {before && (
          <span className="flex items-center gap-1 sm:gap-1.5 text-[var(--text-tertiary)]">
            {before}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </span>
        )}
        {children}
      </dd>
    </div>
  );
}

function MatchList({ matches, points, t }: { matches: ChartMatch[]; points: MatchPoint[]; t: TrainingContext["t"] }) {
  const defs = ["rating", "serious"].flatMap((k) => progressMetric(k) ?? []);
  return (
    <ul className="-mb-px grid grid-cols-1 @[60rem]/studio:grid-cols-2">
      {matches
        .map((m, i) => ({ m, p: points[i] }))
        .reverse()
        .map(({ m, p }) => (
          <li key={m.matchId} className="min-w-0 border-b border-[var(--border)]">
            <Link
              href={m.href}
              className="flex min-h-14 items-center gap-3 px-3 py-2 hover:bg-[rgba(190,160,255,0.04)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:px-5"
            >
              <MapThumb map={m.map} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 text-sm font-medium">
                  <span className="truncate">{mapDisplayName(m.map)}</span>
                  <ResultBadge result={m.result} />
                  <span className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">
                    {m.own}:{m.opp}
                  </span>
                </span>
                <span className="block font-mono text-xs text-[var(--text-tertiary)]">{formatDate(m.date)}</span>
              </span>
              {defs.map((def) => (
                <span key={def.key} className={cn("text-right", def.key === "rating" && "hidden sm:block")}>
                  <span className="block font-mono text-sm tabular-nums">{formatProgressValue(def, p.values[def.key].value)}</span>
                  <span className="block text-xs text-[var(--text-tertiary)]">{metricLabel(t, def.key)}</span>
                </span>
              ))}
            </Link>
          </li>
        ))}
    </ul>
  );
}
