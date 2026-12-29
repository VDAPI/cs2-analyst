import { CheckCircle2 } from "lucide-react";
import { MatchCoach } from "@/components/coach/match-coach";
import { MatchNumbers, metricText, nameOfMetric, normText, NumberLines, numbersSummary } from "@/components/match/match-numbers";
import { AxisLegend } from "@/components/match/number-axis";
import { SideNumbers } from "@/components/match/side-numbers";
import { SituationBoard } from "@/components/match/situation-board";
import { insightNumber, localNumbers } from "@/components/match/situation-metric";
import { bestClips, calmTracks, plainestAlone, toBigRoundView, toDeathViews, toSituationView, type InsightView } from "@/components/match/situation-view";
import { RoleCard } from "@/components/roles/role-card";
import { EmptyState, FindingTag, InfoPopover, LazyDetails } from "@/components/ui";
import { coachAiEnabled } from "@/lib/coach/ai";
import { matchCoachInput } from "@/lib/coach/match";
import { loadFeedbackWeights, loadRatings, matchCoachText } from "@/lib/coach/persist";
import { prisma } from "@/lib/db/prisma";
import { causeAdvice, causeName, causeOf } from "@/lib/findings/causes";
import { deathPatternsBySide, playerDeaths } from "@/lib/findings/deaths";
import { loadPlaceNames } from "@/lib/findings/place-names";
import type { Point } from "@/lib/findings/player-history";
import { loadOthersInMatch, loadSideNumbers } from "@/lib/findings/match-numbers";
import { measuredNorm, MIN_NUMBER_SAMPLES, numberRow, numbersInMatch, type NumberRow } from "@/lib/findings/numbers";
import { type ReportIssue, type ReportMetric } from "@/lib/findings/report";
import { withClips } from "@/lib/findings/round-line";
import { metricsBySide } from "@/lib/findings/side-numbers";
import { TOP_INSIGHTS, shownSituations } from "@/lib/findings/situations";
import type { FindingView } from "@/lib/findings/view";
import type { getT } from "@/lib/i18n/server";
import { pluralForm } from "@/lib/i18n/translate";
import { proNorm } from "@/lib/norms/norms";
import { getNormTable } from "@/lib/norms/persist";
import { loadReportNorms, type ReportNorms } from "@/lib/norms/report-norms";
import { proText } from "@/lib/norms/view";
import { loadReportRole } from "@/lib/roles/report-role";
import { ROLE_METRICS } from "@/lib/roles/view";
import { radarCrop } from "@/lib/studio/radar-crop";
import { cn } from "@/lib/utils/cn";
import { FindingCard, type ClipContext } from "./finding-card";
import type { LoadedReport } from "./report-data";

export interface TabProps {
  report: LoadedReport;
  ctx: ClipContext;
  i18n: Awaited<ReturnType<typeof getT>>;
}

const loadNorms = ({ report: r, i18n }: TabProps) =>
  loadReportNorms(prisma, { matchId: r.match.id, steamId: r.player.steamId, map: r.match.map, metrics: r.metrics, rounds: r.rounds, t: i18n.t });

/** The other nine players of the match, for the axes. */
const loadOthers = ({ report: r }: TabProps) =>
  loadOthersInMatch(prisma, { matchId: r.match.id, steamId: r.player.steamId, players: r.match.players });

/** Situations open in this report's clip window; a public view has no such address of its own. */
const sourceOf = ({ report: r, ctx }: TabProps) => (ctx.readOnly ? null : { matchId: r.match.id, steamId: r.player.steamId });

// ─── Do poprawy ──────────────────────────────────────────

export async function FixTab({ situation, userId, ...props }: TabProps & { situation: string | null; userId: string | null }) {
  const { report: r, ctx, i18n } = props;
  const { t, locale } = i18n;
  const { situations, match, player } = r;
  const n = situations.costly.length;

  // The only norms this tab reads: pro medians (a cached table), and only measured ones.
  const [table, placeOf, others] = await Promise.all([
    getNormTable(prisma, { pools: ["pro"], map: match.map }).catch(() => null),
    loadPlaceNames(userId, [match.map]).catch(() => null),
    loadOthers(props),
  ]);
  const proOf = (metric: string) => measuredNorm(proNorm(table, metric, { map: match.map }));
  const numbers = numbersInMatch(r.metrics, others, { proOf, situations: situations.all });
  const rows = [...numbers.worst, ...numbers.best, ...numbers.rest];
  const rowOf = (metric: string) => rows.find((x) => x.metric.key === metric) ?? null;
  const teamOf = new Map(match.players.map((p) => [p.steamId, p.team]));
  const plain = shownSituations(situations.insights);
  const won = new Map(r.halves.flatMap((h) => h.rounds).map((x) => [x.nr, x.won]));
  const lost = situations.costly.filter((s) => won.get(s.round) === false).length;
  const shown = situations.insights.map((x, i) =>
    x.cause === "alone" ? plainestAlone(x, plain[i], plain, r.situationMatch, (id) => teamOf.get(id) === player.team, (round) => won.get(round) === true) : plain[i]
  );
  const mine = r.report.issues.flatMap((i) => i.findings);
  const insights = situations.insights.map(({ cause, situations: list }, i): InsightView => {
    const same = mine.filter((f) => causeOf(f.type) === cause);
    return {
      id: cause,
      cause,
      tone: "mistake",
      count: String(list.length),
      of: n > list.length ? n : null,
      name: t(causeName(cause)),
      advice: t(causeAdvice(cause)),
      keys: list.map((s) => s.key),
      shown: shown[i],
      number: insightNumber(t, locale, cause, {
        rowOf,
        times: same.length,
        costly: same.filter((f) => f.costly).length,
      }),
    };
  });
  const context = { t, locale, matchId: match.id, match: r.situationMatch, nameOf: r.nameOf, hits: r.hits, teamOf, placeOf: placeOf ? (p: Point) => placeOf(match.map, p) : undefined };
  const views = situations.all.map((s) => toSituationView(s, context));
  const dead = toDeathViews(r.deaths, views, player.steamId, r.startOf, context);
  // Nothing was costly: the best round and what the deaths have in common take the place of the causes.
  // One or two causes leave room for them next to it.
  const big = r.big.map((round) => ({ round, view: toBigRoundView(round, player.steamId, r.startOf, context) }));
  const otherDeaths = match.players.filter((p) => p.steamId !== player.steamId).map((p) => playerDeaths(r.situationMatch, p.steamId, teamOf, []));
  const labels = new Map(dead.list.map((d) => [d.key, d]));
  const patterns = deathPatternsBySide(r.deaths, (key) => labels.get(key) ?? { place: null, mistake: null }, otherDeaths);
  // Next to a cause: only what it doesn't say already.
  const said = new Set(n > 0 ? ["only", ...(situations.insights.some((i) => i.cause === "alone") ? ["untraded"] : [])] : []);
  const calm = calmTracks(big, r.deaths, context).filter((x) => !said.has(x.id));

  return (
    <SituationBoard
      key={player.steamId}
      halves={withClips(r.halves, big.map((b) => ({ round: b.round.round, key: b.view.key })))}
      situations={[...views, ...dead.clips, ...big.map((b) => b.view)]}
      insights={[...insights, ...calm].slice(0, TOP_INSIGHTS)}
      best={bestClips(big)}
      title={t(`raport.gora.costly.${pluralForm(locale, n)}`)}
      cost={n > 1 && lost > 0 ? t("raport.gora.inLost", { n: lost, of: n }) : null}
      deathList={{ items: dead.list, patterns }}
      crop={radarCrop(match.map)}
      numbers={{
        content: <MatchNumbers numbers={numbers} name={player.name} source={{ matchId: match.id, steamId: player.steamId }} i18n={i18n} />,
        summary: numbersSummary(numbers, i18n),
      }}
      source={{ matchId: ctx.matchId, steamId: player.steamId, mapName: ctx.mapName, mapConfig: ctx.mapConfig, share: ctx.share, readOnly: ctx.readOnly }}
      initialKey={situation}
    />
  );
}

// ─── Rola, Trener AI ─────────────────────────────────────

export async function RoleTab({ own, ...props }: TabProps & { own: boolean }) {
  const { report: r, ctx, i18n } = props;
  const { match, player } = r;
  const [role, others] = await Promise.all([
    loadReportRole(prisma, { matchId: match.id, steamId: player.steamId, map: match.map }),
    loadOthers(props),
  ]);
  if (!role) return <EmptyState title={i18n.t("raport.gora.noRole")} />;
  // Only what was measured on pro demos; without it the role's numbers stand next to this match.
  const measured = role.comparisons.filter((c) => c.norm?.source === "pro");
  const rows = role.role
    ? ROLE_METRICS[role.role].flatMap(({ metric }) => {
        const m = r.metrics.find((x) => x.key === metric);
        return (m && numberRow(m, others, { situations: r.situations.all })) ?? [];
      })
    : [];
  return (
    <div className="space-y-3">
      <RoleCard
        data={{ ...role, comparisons: measured }}
        mapName={ctx.mapName}
        compareHref={own ? `/play-like-pro?map=${match.map}${role.sides.T ? "&side=T" : ""}` : null}
        correction={own ? { matchId: match.id, steamId: player.steamId } : null}
        t={i18n.t}
      />
      {rows.length > 0 && (
        <InMatch
          title={i18n.t("raport.mechanika.numbers.roleInMatch")}
          state={measured.length === 0 ? i18n.t("raport.mechanika.numbers.noPro") : null}
          rows={rows}
          props={props}
        />
      )}
    </div>
  );
}

/** Every number of a list on the axis of this match, under one title and, without pro matches, one line that says so. */
function InMatch({ title, state, rows, props }: { title: string; state: string | null; rows: NumberRow[]; props: TabProps }) {
  const { report: r, i18n } = props;
  const { t } = i18n;
  return (
    <section aria-label={title} className="rounded-xl border border-[var(--border)] bg-[var(--surface-1)]">
      <div className="flex min-h-12 flex-wrap items-center gap-x-4 gap-y-1 border-b border-[var(--border)] px-3 py-2 sm:px-5">
        <h3 className="flex items-center gap-2 font-display text-base font-semibold">
          {title}
          <InfoPopover label={t("raport.wspolne.info")}>{t("raport.mechanika.numbers.info", { n: MIN_NUMBER_SAMPLES })}</InfoPopover>
        </h3>
        {state && <p className="text-[13px] text-[var(--text-secondary)]">{state}</p>}
        <AxisLegend name={r.player.name} pro={rows.some((x) => x.axis.pro)} t={t} className="max-lg:w-full lg:ml-auto" />
      </div>
      <div className="px-3 py-1 sm:px-5">
        <NumberLines rows={rows} i18n={i18n} source={sourceOf(props)} />
      </div>
    </section>
  );
}

/** Cached notes or the standard text now; the client asks for the AI's notes when they aren't written yet. */
export async function CoachTab({ report: r, i18n, userId }: TabProps & { userId: string }) {
  const { locale } = i18n;
  const { match, player } = r;
  const [weights, ratings, rounds] = await Promise.all([
    loadFeedbackWeights(prisma, userId),
    loadRatings(prisma, userId, `match:${match.id}`),
    prisma.round.count({ where: { matchId: match.id } }),
  ]);
  const facts = matchCoachInput({
    locale,
    report: r.report,
    weights,
    match: { map: match.map, scoreCT: match.scoreCT, scoreT: match.scoreT, rounds },
    player,
  });
  const initial = await matchCoachText(prisma, { userId, matchId: match.id, steamId: player.steamId, locale, facts, cacheOnly: true });
  return <MatchCoach matchId={match.id} steamId={player.steamId} initial={initial} ratings={ratings} aiEnabled={coachAiEnabled()} />;
}

// ─── Ty vs pro ───────────────────────────────────────────

const VERDICT_TONE: Record<string, string> = {
  better: "text-[var(--good)]",
  within: "text-[var(--text-secondary)]",
  worse: "text-[var(--mistake)]",
};

/**
 * Every number of the match on CT and on T, each next to the other players on
 * that side: what the numbers panel of the first tab can't say. The pro table
 * joins it once norms are measured on pro demos; estimates are never shown,
 * and a rank median only when the player's rank is known.
 */
export async function ProTab({ own, ...props }: TabProps & { own: boolean }) {
  const { report: r, i18n } = props;
  const { t } = i18n;
  const who = { matchId: r.match.id, steamId: r.player.steamId, players: r.match.players };
  const [norms, others, bySide] = await Promise.all([loadNorms(props), loadOthers(props), loadSideNumbers(prisma, who)]);
  const rows = metricsBySide(r.metrics, others, bySide, { situations: r.situations.all });
  const measured = norms?.metrics.filter((m) => measuredNorm(norms.cmpOf.get(m.key)?.pro)) ?? [];
  if (rows.length === 0 && measured.length === 0) return <EmptyState title={t("raport.gora.noData.title")} />;
  // "Every player" is no rank, and that pool says nothing about this match.
  const ranked = norms?.rankName === t("norms.rankAll") ? null : norms;
  const noteOf = (m: ReportMetric) => {
    const rank = ranked?.cmpOf.get(m.key)?.rank;
    // Counts are kept per 24 rounds there: not this match's scale.
    return ranked && rank && m.unit !== "" ? `${ranked.rankName}: ${normText(rank.p50, m.unit, i18n)}` : null;
  };
  return (
    <div className="space-y-3">
      <h2 className="sr-only">{t("raport.gora.tabs.pro")}</h2>
      {rows.length > 0 && (
        <SideNumbers
          rows={rows}
          name={r.player.name}
          halves={r.halves}
          deaths={r.deaths}
          source={sourceOf(props)}
          noteOf={noteOf}
          moreHref={own ? `/play-like-pro?tab=normy&map=${r.match.map}` : null}
          i18n={i18n}
        />
      )}
      {norms && measured.length > 0 && <ProTable metrics={measured} norms={norms} ranked={ranked != null} i18n={i18n} />}
    </div>
  );
}

/** Next to the medians measured on pros; a verdict only once there are enough matches (canJudge). */
function ProTable({ metrics, norms, ranked, i18n }: { metrics: ReportMetric[]; norms: ReportNorms; ranked: boolean; i18n: TabProps["i18n"] }) {
  const { t } = i18n;
  return (
    <div className="table-scroll rounded-xl border border-[var(--border)]">
      <table className="data-table">
        <thead>
          <tr>
            <th>{t("norms.colMetric")}</th>
            <th className="!text-right">{t("norms.colYou")}</th>
            <th className="!text-right">{t("norms.colPro")}</th>
            {ranked && <th className="!text-right">{norms.rankName}</th>}
            <th className="!text-right">{t("norms.colStanding")}</th>
          </tr>
        </thead>
        <tbody>
          {metrics.map((m) => {
            const cmp = norms.cmpOf.get(m.key);
            const verdict = cmp?.verdict ?? null;
            return (
              <tr key={m.key}>
                <td className="min-w-[120px] max-w-[150px] !whitespace-normal sm:max-w-[260px]">{nameOfMetric(m, i18n)}</td>
                <td className={cn("!text-right font-semibold", verdict ? VERDICT_TONE[verdict] : "!text-[var(--text-primary)]")}>{metricText(m, i18n)}</td>
                <td className="!text-right">{cmp?.pro ? normText(cmp.pro.p50, m.unit, i18n) : ""}</td>
                {ranked && <td className="!text-right">{cmp?.rank ? normText(cmp.rank.p50, m.unit, i18n) : ""}</td>}
                <td className={cn("!text-right !font-sans text-xs", verdict && VERDICT_TONE[verdict])}>
                  {!verdict
                    ? ""
                    : cmp?.betterThanPro != null
                      ? t("norms.betterThan", { pct: cmp.betterThanPro })
                      : t(verdict === "better" ? "norms.verdictBetter" : verdict === "within" ? "norms.verdictWithin" : "norms.verdictWorse")}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ─── Co idzie dobrze ─────────────────────────────────────

export async function GoodTab(props: TabProps) {
  const norms = await loadNorms(props);
  // Never "good" here and "worse than pro" next door: a measured pro norm outranks the report's own threshold.
  const metrics = props.report.report.strengths.filter((m) => {
    const cmp = norms?.cmpOf.get(m.key);
    return !(cmp?.pro?.source === "pro" && cmp.verdict === "worse");
  });
  if (metrics.length === 0) return <EmptyState title={props.i18n.t("raport.gora.good.empty")} />;
  return <Strengths metrics={metrics} norms={norms} i18n={props.i18n} />;
}

/** "≥ 25% dobrze, < 12% źle" → "≥ 25%": only the part a good number has to meet. */
const goodPart = (threshold: string) => threshold.split(/\s+dobrze/)[0];

function Strengths({ metrics, norms, i18n }: { metrics: ReportMetric[]; norms: ReportNorms | null; i18n: TabProps["i18n"] }) {
  const { t, locale } = i18n;
  return (
    <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {metrics.map((m) => {
        const pro = proText(measuredNorm(norms?.cmpOf.get(m.key)?.pro), m.unit);
        return (
          <li key={m.key} className="flex items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-3">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-[var(--good)]" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium leading-snug">{nameOfMetric(m, i18n)}</p>
              <p className="font-mono text-xs text-[var(--text-tertiary)]">
                {localNumbers(t("raport.gora.good.target", { target: goodPart(m.threshold) }) + (pro ? ` · ${pro}` : ""), locale)}
              </p>
            </div>
            <span className="font-mono text-lg font-semibold text-[var(--good)]">{metricText(m, i18n)}</span>
          </li>
        );
      })}
    </ul>
  );
}

// ─── Wszystkie błędy ─────────────────────────────────────

/** Every detected mistake: categories, then types that fold open into their moments. */
export async function AllTab(props: TabProps) {
  const { report: r, ctx, i18n } = props;
  const { t } = i18n;
  const norms = await loadNorms(props);
  const withIssues = r.report.byCategory.filter((c) => c.issues.length > 0);
  const clean = r.report.byCategory.filter((c) => c.issues.length === 0 && !c.category.plannedIn);
  return (
    <div className="space-y-5">
      {withIssues.map(({ category, issues }, i) => (
        <section key={category.key} aria-label={category.label} className="space-y-2">
          <div className="flex items-center gap-2">
            <h2 className="font-display text-base font-semibold">{category.label}</h2>
            <InfoPopover label={t("raport.wspolne.info")}>
              {category.description} {i === 0 && t("raport.gora.all.info")}
            </InfoPopover>
          </div>
          {issues.map((issue) => (
            <IssueDetails key={issue.type} issue={issue} ctx={ctx} nameOf={r.nameOf} norms={norms} i18n={i18n} />
          ))}
        </section>
      ))}
      {clean.length > 0 && (
        <p className="flex items-start gap-2 text-sm text-[var(--text-secondary)]">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--good)]" aria-hidden />
          {t("raport.gora.all.clean", { names: clean.map((c) => c.category.label).join(", ") })}
        </p>
      )}
    </div>
  );
}

function IssueDetails({
  issue,
  ctx,
  nameOf,
  norms,
  i18n,
}: {
  issue: ReportIssue<FindingView>;
  ctx: ClipContext;
  nameOf: Map<string, string>;
  norms: ReportNorms | null;
  i18n: TabProps["i18n"];
}) {
  const { t, locale } = i18n;
  const { metric, def } = issue;
  const cmp = metric ? norms?.cmpOf.get(metric.key) : undefined;
  const pro = metric && proText(measuredNorm(cmp?.pro), metric.unit);
  return (
    <LazyDetails
      id={`issue-${issue.type}`}
      className="group scroll-mt-20 rounded-xl border border-[var(--border)] bg-[var(--surface-1)] transition-colors duration-150 open:border-[var(--border-hover)] hover:border-[var(--border-hover)]"
      summary={
        <summary className="flex min-h-12 cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-3 py-2.5 focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:px-4 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 flex-1 text-sm font-semibold">{def.title}</span>
          {metric?.value != null && <span className="font-mono text-sm font-semibold text-[var(--text-secondary)]">{metricText(metric, i18n)}</span>}
          {issue.findings.length > 0 && <span className="font-mono text-xs text-[var(--text-tertiary)]">{issue.findings.length}×</span>}
          {metric?.status === "good" ? (
            <FindingTag severity="good">{t("raport.gora.all.good")}</FindingTag>
          ) : (
            <FindingTag severity={issue.severity} />
          )}
        </summary>
      }
    >
      <div className="space-y-3 border-t border-[var(--border)] px-3 py-3 sm:px-4">
        <div className="flex items-start gap-2">
          <p className="min-w-0 flex-1 text-sm">
            <span className="font-semibold text-[var(--accent-hover)]">{t("raport.gora.all.advice")} </span>
            {def.advice}
          </p>
          <InfoPopover label={t("raport.wspolne.info")} className="mt-0.5">{def.why}</InfoPopover>
        </div>
        <p className="text-xs text-[var(--text-secondary)]">
          <span className="font-semibold">{t("raport.gora.all.drill")} </span>
          {def.drill}
        </p>
        <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-[var(--text-tertiary)]">
          {metric && metric.status !== "none" && <span>{t("raport.gora.all.threshold", { threshold: metric.threshold })}</span>}
          {metric && <span>{t("raport.gora.all.samples", { n: metric.samples })}</span>}
          {pro && <span className="text-[var(--text-secondary)]">{localNumbers(pro, locale)}</span>}
          {metric && cmp?.rank && norms && (
            <span>
              {norms.rankName}: <span className="font-mono">{normText(cmp.rank.p50, metric.unit, i18n)}</span>
            </span>
          )}
        </p>
        {issue.findings.length > 0 && (
          <div className="grid grid-cols-1 items-start gap-2 md:grid-cols-2 xl:grid-cols-3">
            {issue.findings.map((f) => (
              <FindingCard
                key={f.id}
                finding={f}
                ctx={ctx}
                clip={def.clip}
                targetName={f.targetSteamId ? nameOf.get(f.targetSteamId) ?? null : null}
                showAdvice={f.advice !== def.advice}
              />
            ))}
          </div>
        )}
      </div>
    </LazyDetails>
  );
}
