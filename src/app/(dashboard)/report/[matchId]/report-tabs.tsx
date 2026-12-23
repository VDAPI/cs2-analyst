import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { MatchCoach } from "@/components/coach/match-coach";
import { SituationBoard } from "@/components/match/situation-board";
import type { InsightView } from "@/components/match/situation-card";
import { insightNumber, localNumbers } from "@/components/match/situation-metric";
import { toDeathViews, toSituationView } from "@/components/match/situation-view";
import { RoleCard } from "@/components/roles/role-card";
import { EmptyState, FindingTag, InfoPopover, LazyDetails } from "@/components/ui";
import { coachAiEnabled } from "@/lib/coach/ai";
import { matchCoachInput } from "@/lib/coach/match";
import { loadFeedbackWeights, loadRatings, matchCoachText } from "@/lib/coach/persist";
import { prisma } from "@/lib/db/prisma";
import { causeAdvice, causeName, causeOf } from "@/lib/findings/causes";
import { mainKiller } from "@/lib/findings/deaths";
import { numbersVsPro, type NumberRow } from "@/lib/findings/numbers";
import { formatMetric, type ReportIssue, type ReportMetric } from "@/lib/findings/report";
import { shownSituations } from "@/lib/findings/situations";
import type { FindingView } from "@/lib/findings/view";
import type { getT } from "@/lib/i18n/server";
import type { MessageKey } from "@/lib/i18n/format";
import { pluralForm } from "@/lib/i18n/translate";
import { proNorm } from "@/lib/norms/norms";
import { getNormTable } from "@/lib/norms/persist";
import { loadReportNorms, type ReportNorms } from "@/lib/norms/report-norms";
import { formatNormValue, proText } from "@/lib/norms/view";
import { loadReportRole } from "@/lib/roles/report-role";
import { radarCrop } from "@/lib/studio/radar-crop";
import { cn } from "@/lib/utils/cn";
import { FindingCard, type ClipContext } from "./finding-card";
import type { LoadedReport } from "./report-data";

export interface TabProps {
  report: LoadedReport;
  ctx: ClipContext;
  i18n: Awaited<ReturnType<typeof getT>>;
}

/** Numbers as the reader writes them. */
const metricText = (m: ReportMetric, { locale }: TabProps["i18n"]) => localNumbers(formatMetric(m), locale);
const normText = (v: number, unit: string, { locale }: TabProps["i18n"]) => localNumbers(formatNormValue(v, unit), locale);

const loadNorms = ({ report: r, i18n }: TabProps) =>
  loadReportNorms(prisma, { matchId: r.match.id, steamId: r.player.steamId, map: r.match.map, metrics: r.metrics, rounds: r.rounds, t: i18n.t });

// ─── Do poprawy ──────────────────────────────────────────

export async function FixTab({ report: r, ctx, i18n, situation }: TabProps & { situation: string | null }) {
  const { t, locale } = i18n;
  const { situations, match, player } = r;
  const n = situations.costly.length;
  const deaths = situations.costly.filter((s) => s.death).length;

  // The only norms this tab reads: pro medians (a cached table).
  const table = await getNormTable(prisma, { pools: ["pro"], map: match.map }).catch(() => null);
  const shown = shownSituations(situations.insights);
  const mine = r.report.issues.flatMap((i) => i.findings);
  const insights = situations.insights.map(({ cause, situations: list }, i): InsightView => {
    const same = mine.filter((f) => causeOf(f.type) === cause);
    return {
      cause,
      name: t(causeName(cause)),
      advice: t(causeAdvice(cause)),
      keys: list.map((s) => s.key),
      shown: shown[i],
      number: insightNumber(t, locale, cause, {
        metrics: r.metrics,
        times: same.length,
        costly: same.filter((f) => f.costly).length,
        proOf: (metric) => proNorm(table, metric, { map: match.map }),
      }),
    };
  });
  const context = { t, locale, matchId: match.id, match: r.situationMatch, nameOf: r.nameOf, hits: r.hits };
  const views = situations.all.map((s) => toSituationView(s, context));
  const dead = toDeathViews(r.deaths, views, player.steamId, r.startOf, context);
  const { near, far } = numbersVsPro(r.metrics, (key) => proNorm(table, key, { map: match.map }));

  return (
    <SituationBoard
      key={player.steamId}
      situations={[...views, ...dead.clips]}
      insights={insights}
      title={t(`raport.gora.costly.${pluralForm(locale, n)}`)}
      deaths={{ n: deaths, label: t(`raport.gora.deaths.${pluralForm(locale, deaths)}`) }}
      deathList={{ items: dead.list, traded: r.deaths.filter((d) => d.tradedAfter != null).length, mainKiller: mainKiller(r.deaths) }}
      crop={radarCrop(match.map)}
      numbers={{
        content: <Numbers near={near} far={far} i18n={i18n} />,
        summary: far[0] && `${nameOfMetric(far[0].metric, i18n)} ${metricText(far[0].metric, i18n)}`,
      }}
      source={{ matchId: ctx.matchId, steamId: player.steamId, mapName: ctx.mapName, mapConfig: ctx.mapConfig, share: ctx.share, readOnly: ctx.readOnly }}
      initialKey={situation}
    />
  );
}

/** The department's short name of a metric; the catalog's where there is none. */
const nameOfMetric = (m: ReportMetric, { t }: TabProps["i18n"]) => {
  const key = `raport.gora.metric.${m.key}`;
  const name = t(key as MessageKey);
  return name === key ? m.label : name;
};

/** "5/8" for a rate over a handful of tries, "z 40" otherwise. */
const sampleText = (m: ReportMetric, { t }: TabProps["i18n"]) =>
  m.unit === "%" && m.samples <= 30 ? `${Math.round(((m.value ?? 0) * m.samples) / 100)}/${m.samples}` : t("raport.gora.numbers.sample", { n: m.samples });

/** The rates farthest from the pro median and the ones at its level, with the tries behind each. */
function Numbers({ near, far, i18n }: { near: NumberRow[]; far: NumberRow[]; i18n: TabProps["i18n"] }) {
  const { t } = i18n;
  if (near.length + far.length === 0) {
    return <p className="px-3 py-4 text-sm text-[var(--text-secondary)] sm:px-5">{t("raport.gora.numbers.few")}</p>;
  }
  const column = (title: string, rows: NumberRow[], info?: string) => (
    <div className="min-w-0 px-3 pb-2 pt-3 sm:px-5">
      <h3 className="flex items-center gap-2 pb-1 text-[13px] font-semibold text-[var(--text-secondary)]">
        {title}
        {info && <InfoPopover label={title}>{info}</InfoPopover>}
      </h3>
      <dl className="divide-y divide-[var(--border)]">
        {rows.map(({ metric: m, pro }) => (
          <div key={m.key} className="flex min-h-11 items-center gap-3 py-1.5">
            <dt className="min-w-0 flex-1 text-sm leading-snug">{nameOfMetric(m, i18n)}</dt>
            <dd className="shrink-0 text-right font-mono tabular-nums">
              <span className="block text-base font-semibold leading-tight">
                {metricText(m, i18n)} <span className="text-xs font-normal text-[var(--text-tertiary)]">{sampleText(m, i18n)}</span>
              </span>
              <span className="block text-xs text-[var(--text-tertiary)]">
                pro {pro.source === "reference" && "≈"}
                {normText(pro.p50, m.unit, i18n)}
              </span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
  return (
    <div className="grid grid-cols-1 divide-y divide-[var(--border)] sm:grid-cols-2 sm:divide-x sm:divide-y-0">
      {far.length > 0 && column(t("raport.gora.numbers.far"), far, t("raport.gora.numbers.info"))}
      {near.length > 0 && column(t("raport.gora.numbers.near"), near, far.length === 0 ? t("raport.gora.numbers.info") : undefined)}
    </div>
  );
}

// ─── Rola, Trener AI ─────────────────────────────────────

export async function RoleTab({ report: r, ctx, i18n, own }: TabProps & { own: boolean }) {
  const { match, player } = r;
  const role = await loadReportRole(prisma, { matchId: match.id, steamId: player.steamId, map: match.map });
  if (!role) return <EmptyState title={i18n.t("raport.gora.noRole")} />;
  return (
    <RoleCard
      data={role}
      mapName={ctx.mapName}
      compareHref={own ? `/play-like-pro?map=${match.map}${role.sides.T ? "&side=T" : ""}` : null}
      correction={own ? { matchId: match.id, steamId: player.steamId } : null}
      t={i18n.t}
    />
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

/** Every number of the match next to the pro and rank medians; judged only against norms measured on pros. */
export async function ProTab(props: TabProps & { own: boolean }) {
  const { i18n } = props;
  const { t } = i18n;
  const norms = await loadNorms(props);
  if (!norms || norms.metrics.length === 0) return <EmptyState title={t("raport.gora.noData.title")} />;
  return (
    <section className="space-y-3">
      <div className="flex min-h-11 items-center gap-3">
        <h2 className="font-display text-lg font-semibold sm:text-[22px]">{t("raport.gora.tabs.pro")}</h2>
        <InfoPopover label={t("raport.wspolne.info")}>{t("raport.gora.pro.info")}</InfoPopover>
        {props.own && (
          <Link
            href={`/pro?map=${props.report.match.map}`}
            className="ml-auto flex min-h-11 items-center text-sm text-[var(--accent-hover)] underline-offset-4 hover:underline"
          >
            {t("raport.gora.pro.all")}
          </Link>
        )}
      </div>
      <div className="table-scroll rounded-xl border border-[var(--border)]">
        <table className="data-table">
          <thead>
            <tr>
              <th>{t("norms.colMetric")}</th>
              <th className="!text-right">{t("norms.colYou")}</th>
              <th className="!text-right">{t("norms.colPro")}</th>
              <th className="!text-right">{norms.rankName}</th>
              {norms.anyMeasured && <th className="!text-right">{t("norms.colStanding")}</th>}
            </tr>
          </thead>
          <tbody>
            {norms.metrics.map((m) => {
              const cmp = norms.cmpOf.get(m.key);
              const verdict = cmp?.pro?.source === "pro" ? cmp.verdict : null;
              return (
                <tr key={m.key}>
                  <td className="min-w-[120px] max-w-[150px] !whitespace-normal sm:max-w-[260px]">{m.label}</td>
                  <td className={cn("!text-right font-semibold", verdict ? VERDICT_TONE[verdict] : "!text-[var(--text-primary)]")}>{metricText(m, i18n)}</td>
                  <td className="!text-right">
                    {cmp?.pro ? `${cmp.pro.source === "reference" ? "≈" : ""}${normText(cmp.pro.p50, m.unit, i18n)}` : ""}
                  </td>
                  <td className="!text-right">{cmp?.rank ? normText(cmp.rank.p50, m.unit, i18n) : ""}</td>
                  {norms.anyMeasured && (
                    <td className={cn("!text-right !font-sans text-xs", verdict && VERDICT_TONE[verdict])}>
                      {!verdict
                        ? ""
                        : cmp?.betterThanPro != null
                          ? t("norms.betterThan", { pct: cmp.betterThanPro })
                          : t(verdict === "better" ? "norms.verdictBetter" : verdict === "within" ? "norms.verdictWithin" : "norms.verdictWorse")}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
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
        const pro = proText(norms?.cmpOf.get(m.key)?.pro ?? null, m.unit);
        return (
          <li key={m.key} className="flex items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-3">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-[var(--good)]" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{m.label}</p>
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
          {metric && <span>{t("raport.gora.all.threshold", { threshold: metric.threshold })}</span>}
          {metric && <span>{t("raport.gora.all.samples", { n: metric.samples })}</span>}
          <span className="text-[var(--text-secondary)]">{localNumbers((metric && proText(cmp?.pro ?? null, metric.unit)) || def.pro, locale)}</span>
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
