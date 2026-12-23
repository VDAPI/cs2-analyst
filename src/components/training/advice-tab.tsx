import Link from "next/link";
import { cookies } from "next/headers";
import { CircleCheck, FileSearch } from "lucide-react";
import { EmptyState, buttonVariants } from "@/components/ui";
import { coachAiEnabled } from "@/lib/coach/ai";
import { AI_DAILY_LIMIT, loadRatings, planCoachText, upsertWeeklyPlan } from "@/lib/coach/persist";
import { findingCopy } from "@/lib/coach/copy";
import { DRILLS, drillText } from "@/lib/coach/drills";
import { FREEZE_MIN_MATCHES, planContext, type PlanFocus, type TrainingPlanContent } from "@/lib/coach/plan";
import { shortAdvice, shortWhy } from "@/lib/coach/short-advice";
import { prisma } from "@/lib/db/prisma";
import { fmtRoundTime, toFindingView, type FindingView } from "@/lib/findings/view";
import { reportClipContext } from "@/lib/findings/player-report";
import { proNorm, type NormTable } from "@/lib/norms/norms";
import { getNormTable } from "@/lib/norms/persist";
import type { Locale } from "@/lib/i18n/config";
import type { MessageKey, TFunction } from "@/lib/i18n/translate";
import { GOAL_WINDOW } from "@/lib/progress/goals";
import { buildHistory, meets, type Direction, type MatchInput } from "@/lib/progress/metrics";
import { decodeRoundTicks, type ReplayPlayer } from "@/lib/replay/round-ticks";
import { PANELS_COOKIE, parsePanels } from "@/lib/studio/panels";
import { drillHref, goalKeyOf, goalNameOf, nextDrill, planDayOf, routineMoments, weekGoals } from "@/lib/training/routine";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { AdviceBoard, type AdviceDrill, type AdviceItem, type AdviceMoment, type AsideItem } from "./advice-board";
import { comparesPictures, momentPicture, orderMoments, type MomentPicture } from "./advice-moment";
import { drillPanel, furtherGoal, usefulPro, worthBars } from "./advice-numbers";
import type { TrainingContext } from "./context";

const BARS = 10;

/** The week's three pieces of advice: the moment, the one thing to do, and whether it works. */
export async function AdviceTab({ ctx }: { ctx: TrainingContext }) {
  const { userId, data, t, locale } = ctx;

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
  const context = planContext(content.weekStart, data.steamId);
  const ratings = await loadRatings(prisma, userId, context);
  // Turned down this week, with its way back until Sunday.
  const aside = new Map(
    content.aside.filter((f) => data.own && ratings[f.type] === false).map((f): [string, AsideItem] => [f.type, { type: f.type, label: goalNameOf(f, locale, t), aside: true }])
  );
  const nothing = content.focuses.length === 0 && (
    <div className="p-3 sm:p-5">
      <EmptyState
        className="border-0 shadow-none"
        icon={CircleCheck}
        title={t(aside.size > 0 ? "trening.porady.allHidden" : "trening.porady.none")}
        action={
          <Link href={ctx.href("postep")} className={buttonVariants({ variant: "cta" })}>
            {t("trening.porady.toProgress")}
          </Link>
        }
      />
    </div>
  );
  if (nothing && aside.size === 0) return nothing;

  // The second moment is drawn for an opened drill only; opening one asks for it.
  const opened = parsePanels((await cookies()).get(PANELS_COOKIE)?.value);
  const [initial, moments, perMatch, norms, goals] = await Promise.all([
    planCoachText(prisma, { userId, row, content, locale, cacheOnly: true }),
    loadMoments(
      content.focuses,
      (f, i) => i === 0 || comparesPictures(f.type) || opened.includes(drillPanel(content.focuses.indexOf(f) + 1)),
      data.own ? t("trening.porady.you") : content.player ?? "",
      locale
    ),
    countPerMatch(content.focuses, data.matches, data.steamId),
    getNormTable(prisma, { pools: ["pro"] }).catch((): NormTable | null => null),
    data.own ? prisma.goal.findMany({ where: { userId }, select: { metric: true } }) : [],
  ]);

  const history = buildHistory(data.matches).slice(-BARS);
  const weekly = new Map(weekGoals(content.focuses, locale, t, content.played).map((g) => [g.key, g]));
  const today = planDayOf(new Date());
  const items: AdviceItem[] = content.focuses.map((f) => {
    const m = f.metric;
    const bar = (value: number | null, judged: boolean, direction: Direction, target: number) => ({
      value,
      met: value != null && judged ? meets(direction, value, target) : null,
    });
    const shown = orderMoments(f.type, f.examples.flatMap((e) => moments.get(e.id) ?? []));
    return {
      type: f.type,
      label: goalNameOf(f, locale, t),
      title: findingCopy(f.type, locale).title,
      advice: shortAdvice(f.type, locale),
      why: shortWhy(f.type, locale),
      metric: m
        ? {
            key: m.metric,
            unit: m.unit,
            decimals: m.decimals,
            direction: m.direction,
            target: m.target,
            goal: furtherGoal(m.direction, m.goal, m.target),
            pro: usefulPro(m, proNorm(norms, m.metric)),
            bars: worthBars(
              history.map((p) => {
                const v = p.values[m.metric];
                return bar(v?.value ?? null, v?.status !== "none", m.direction, m.target);
              }),
              m.current != null
            ),
          }
        : {
            key: null,
            unit: "",
            decimals: 1,
            direction: "lower",
            target: f.moments.target,
            goal: null,
            pro: null,
            bars: worthBars(
              history.map((p) => bar(perMatch.get(`${p.matchId}:${f.type}`) ?? null, true, "lower", f.moments.target)),
              f.moments.matches > 0
            ),
          },
      goal: weekly.get(goalKeyOf(f))!,
      total: f.moments.total,
      matches: f.moments.matches,
      drill: adviceDrill(content, { ...f, examples: shown.flatMap((m) => f.examples.find((e) => e.id === m.id) ?? []) }, today, locale, t),
      canFollow: data.own && m != null && !goals.some((g) => g.metric === m.metric),
      moments: shown,
    };
  });

  return (
    <>
      {data.matches.length < FREEZE_MIN_MATCHES && (
        <p className="border-b border-[var(--border)] px-3 py-2 text-[13px] text-[var(--text-secondary)] sm:px-5">
          {t("trening.porady.few", { n: data.matches.length, min: FREEZE_MIN_MATCHES })}
        </p>
      )}
      {nothing}
      <AdviceBoard
        // Another week or player starts with its own text and ratings.
        key={row.id}
        planId={row.id}
        context={context}
        items={content.picked.flatMap((type) => [items.find((i) => i.type === type) ?? aside.get(type) ?? []].flat())}
        played={content.played > 0}
        window={data.matches.length >= GOAL_WINDOW ? GOAL_WINDOW : null}
        initial={initial}
        ratings={ratings}
        aiEnabled={coachAiEnabled()}
        aiLimit={AI_DAILY_LIMIT}
        own={data.own}
      />
    </>
  );
}

const PRIVATE_SERVER: ReadonlySet<string> = new Set(["nade_practice", "flash_practice"]);

/** The drill "Dziś" gives for this advice on its nearest day, with the same texts and the same way out. */
function adviceDrill(plan: TrainingPlanContent, focus: PlanFocus, today: number, locale: Locale, t: TFunction): AdviceDrill | null {
  const next = nextDrill(plan, focus.type, today);
  if (!next || !(next.drill in DRILLS)) return null;
  const { minutes, where } = DRILLS[next.drill];
  const { name, how, check, goal, workshop } = drillText(next.drill, locale, plan.map && mapDisplayName(plan.map), focus.type);
  const href = drillHref(next.drill, plan.map, focus, workshop ?? null);
  return {
    name,
    minutes,
    // A day already gone isn't named: next week has its own plan.
    day: next.day < today ? null : t(`trening.porady.day.${next.day === today ? "today" : `d${next.day}`}` as MessageKey),
    how,
    check,
    goal,
    server: where === "server" ? (PRIVATE_SERVER.has(next.drill) ? "private" : "community") : null,
    replay: href?.startsWith("/replay/") ?? false,
    href,
  };
}

type Example = PlanFocus["examples"][number];

/** Moments by finding id, with the picture only for the asked ones: a round's stored frames are the slow part. */
async function loadMoments(focuses: PlanFocus[], wanted: (f: PlanFocus, i: number) => boolean, you: string, locale: Locale): Promise<Map<string, AdviceMoment>> {
  const examples = focuses.flatMap((f) => f.examples);
  if (examples.length === 0) return new Map();
  const findings = new Map((await prisma.finding.findMany({ where: { id: { in: examples.map((e) => e.id) } } })).map((f) => [f.id, toFindingView(f)]));
  const known = focuses.map((f) => ({ f, examples: f.examples.filter((e) => findings.has(e.id)) }));

  const pictures = await loadPictures(known.flatMap((k) => k.examples.filter((_, i) => wanted(k.f, i))), findings, you);
  // A first moment that can't be drawn: the next one may.
  const spare = known.flatMap((k) => (k.examples[0] && pictures.get(k.examples[0].id) === null ? k.examples.filter((e) => !pictures.has(e.id)) : []));
  for (const [id, picture] of await loadPictures(spare, findings, you)) pictures.set(id, picture);

  return new Map(
    known.flatMap((k) =>
      routineMoments(k.examples, locale).map((m): [string, AdviceMoment] => [
        m.id,
        {
          id: m.id,
          matchId: m.matchId,
          steamId: m.steamId,
          map: m.map,
          date: m.date,
          round: m.roundNumber,
          tick: m.tick,
          time: fmtRoundTime(findings.get(m.id)!.roundTime),
          picture: pictures.get(m.id) ?? null,
          loaded: pictures.has(m.id),
        },
      ])
    )
  );
}

/** Finding id → its picture from the round's stored frames; null when there is nothing to draw. */
async function loadPictures(examples: Example[], findings: Map<string, FindingView>, you: string): Promise<Map<string, MomentPicture | null>> {
  if (examples.length === 0) return new Map();
  const rounds = await prisma.round.findMany({
    where: { OR: examples.map((e) => ({ matchId: e.matchId, number: e.roundNumber })) },
    select: {
      matchId: true,
      number: true,
      ticks: true,
      kills: { select: { tick: true, attackerSteamId: true, victimSteamId: true } },
      grenades: {
        select: {
          tick: true, throwerSteamId: true, grenadeType: true,
          throwPosX: true, throwPosY: true, throwPosZ: true, landPosX: true, landPosY: true, landPosZ: true,
        },
      },
    },
  });
  const out = new Map<string, MomentPicture | null>();
  for (const e of examples) {
    const finding = findings.get(e.id)!;
    const { mapConfig } = reportClipContext(e.matchId, e.map);
    const round = rounds.find((r) => r.matchId === e.matchId && r.number === e.roundNumber);
    const ticks = round?.ticks;
    let picture: MomentPicture | null = null;
    if (round && ticks && mapConfig) {
      try {
        picture = momentPicture({
          type: finding.type,
          steamId: finding.steamId,
          targetSteamId: finding.targetSteamId,
          tick: finding.tick,
          values: finding.values,
          frames: decodeRoundTicks({ ...ticks, players: ticks.players as unknown as ReplayPlayer[], weapons: ticks.weapons as string[] }),
          kills: round.kills,
          grenades: round.grenades,
          config: mapConfig,
          you,
        });
      } catch (error) {
        console.error(`[training] preview failed findingId=${e.id}`, error);
      }
    }
    out.set(e.id, picture);
  }
  return out;
}

/** Findings per match for the advice no metric judges, "matchId:type" → count; matches without findings stay out. */
async function countPerMatch(focuses: PlanFocus[], matches: MatchInput[], steamId: string): Promise<Map<string, number>> {
  const types = focuses.filter((f) => !f.metric).map((f) => f.type);
  if (types.length === 0) return new Map();
  const judged = matches.filter((m) => m.findings).map((m) => m.matchId);
  const rows = await prisma.finding.groupBy({
    by: ["matchId", "type"],
    where: { matchId: { in: judged }, steamId, type: { in: types } },
    _count: { _all: true },
  });
  const out = new Map<string, number>(judged.flatMap((id) => types.map((type) => [`${id}:${type}`, 0] as const)));
  for (const r of rows) out.set(`${r.matchId}:${r.type}`, r._count._all);
  return out;
}
