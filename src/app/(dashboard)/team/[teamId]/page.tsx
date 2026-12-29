import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { Upload } from "lucide-react";
import { authOptions } from "@/lib/auth";
import { loadTeamAccess } from "@/lib/billing/team-access";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";
import { findTeamMatches, getTeamContext, listUserTeams, type TeamContext } from "@/lib/team/load";
import { TRADE_S } from "@/lib/team/loss-reason";
import { MIN_TRIES, OVERVIEW_MATCHES, buildTopics, leakLeads, loadOverviewMatches, opponentOf, rivalToPrepare, sideLeak, splitTopics } from "@/lib/team/overview";
import { loadRivalList } from "@/lib/team/rival-list";
import { canManageRivals, minTogether } from "@/lib/team/roster";
import { buildTeamDashboard } from "@/lib/team/stats";
import { cn } from "@/lib/utils/cn";
import { Panel, StudioColumns } from "@/components/studio";
import { SIDE_VAR } from "@/components/studio/tones";
import { InfoPopover, buttonVariants } from "@/components/ui";
import { Cost, leakTitle } from "@/components/team/overview/cost";
import { FirstSteps } from "@/components/team/overview/first-steps";
import { Form, matchRecord } from "@/components/team/overview/form";
import { LeakReason } from "@/components/team/overview/leak-reason";
import { MapPool, OnlyMap } from "@/components/team/overview/map-pool";
import { MatchList } from "@/components/team/overview/match-list";
import { Mistakes, TopMistake, loadMistakes } from "@/components/team/overview/mistakes";
import { NextRival } from "@/components/team/overview/next-rival";
import { RivalInsight } from "@/components/team/overview/rival-insight";
import { MarkLegend, shareText } from "@/components/team/overview/share";
import { TeamSwitch } from "@/components/team/overview/team-switch";
import { UpgradeHint } from "@/components/billing/upgrade-hint";
import { TeamLiveStrip } from "@/components/replay/live/live-strip";
import { TeamFrame } from "@/components/team/team-frame";

interface Props {
  params: Promise<{ teamId: string }>;
}

/** Matches listed; with more of them the bars above show them all and the list is shorter. */
const RECENT_ROWS = 5;
const ROWS_UNDER_BARS = 3;

/** The members' demos while no match of the team has been found: still running, or played by others. */
async function lonelyUploads(ctx: TeamContext) {
  const rows = await prisma.demoUpload.groupBy({
    by: ["status"],
    where: { userId: { in: ctx.memberUserIds }, kind: "PLAYER", deletedAt: null, status: { not: "FAILED" } },
    _count: true,
  });
  const n = (done: boolean) => rows.filter((r) => (r.status === "COMPLETED") === done).reduce((sum, r) => sum + r._count, 0);
  return { running: n(false), notOurs: n(true) };
}

/** /team/[teamId] — what the team does this week: the rival to prepare, what to train, how the maps go. */
export default async function TeamOverviewPage({ params }: Props) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");
  const { teamId } = await params;
  const { t, locale } = await getT();
  const ctx = await getTeamContext(prisma, session.user.id, teamId);
  if (!ctx) notFound();

  const [all, rivalList, rivals, teams, access] = await Promise.all([
    findTeamMatches(prisma, ctx, Infinity),
    loadRivalList(prisma, ctx),
    prisma.teamRival.findMany({ where: { teamId }, select: { id: true, name: true, steamIds: true } }),
    listUserTeams(prisma, session.user.id),
    loadTeamAccess(prisma, teamId),
  ]);
  const heads = access.paid ? all : all.slice(0, access.limits.matches);
  const frame = (children: React.ReactNode) => (
    <TeamFrame
      team={ctx.team}
      active="overview"
      title={ctx.team.name}
      actions={
        <>
          {teams.length > 1 && <TeamSwitch teams={teams.map(({ team }) => ({ id: team.id, name: team.name }))} current={teamId} />}
          {heads.length > 0 && (
            <Link href="/upload" aria-label={t("teamOverview.upload")} className={cn(buttonVariants({ variant: "secondary" }), "h-9 px-3 pointer-coarse:h-11")}>
              <Upload className="h-4 w-4" aria-hidden />
              <span className="max-sm:hidden">{t("teamOverview.upload")}</span>
            </Link>
          )}
        </>
      }
    >
      <div className="border-b border-[var(--border)] p-3 empty:hidden sm:px-5">
        <Suspense>
          <TeamLiveStrip prisma={prisma} teamId={teamId} />
        </Suspense>
      </div>
      {children}
    </TeamFrame>
  );

  if (heads.length === 0) {
    return frame(
      <FirstSteps
        t={t}
        locale={locale}
        teamId={teamId}
        roster={ctx.roster.length}
        unknownMe={ctx.members.some((m) => m.id === ctx.memberId && !m.steamId && !m.user.steamId)}
        // An empty lineup is on its way to a full one.
        together={minTogether(ctx.roster.length || 5)}
        uploads={await lonelyUploads(ctx)}
        rivals={rivalList.rows.length}
      />
    );
  }

  const matches = await loadOverviewMatches(prisma, heads.slice(0, OVERVIEW_MATCHES));
  const inputs = matches.map((m) => m.input);
  const d = buildTeamDashboard(inputs, ctx.roster);
  const played = matches.map((m) => m.played);
  const { train, rest } = splitTopics(buildTopics(played));
  const weakSide = sideLeak(played);
  const leak = leakLeads(weakSide, train) ? weakSide : null;
  // A step the weak side is behind in is not said again among the other numbers.
  const said = (key: string) => leak?.map === null && leak.steps.some((s) => s.worse && s.key === key);
  const numbers = rest.filter((x) => !said(x.key));
  const trainings = train.filter((x) => !said(x.key));
  const opponents = new Map(matches.map((m) => [m.input.matchId, opponentOf(m.others, rivals)]));
  // Not awaited here: outdated matches are analysed again first, the rest of the screen doesn't wait.
  const mistakes = loadMistakes(inputs, played, ctx.roster);
  const rival = rivalToPrepare(rivalList.rows);
  const insight = rival && rival.rival.demos > 0 && (
    <RivalInsight t={t} ctx={ctx} rivalId={rival.rival.id} steamIds={rival.rival.steamIds} maps={rival.rival.maps.map((m) => m.map)} />
  );
  const cost = (
    <Panel
      id="druzyna.trening"
      className="grow-0"
      // Nothing certain costs us anything: only the numbers.
      title={t(leak || trainings.length > 0 ? "teamOverview.cost" : "teamOverview.versus")}
      summary={
        leak ? (
          <span style={{ color: SIDE_VAR[leak.side] }}>
            <span className="font-sans">{leakTitle(t, leak)}</span> {shareText(leak.us)}
          </span>
        ) : (
          trainings.map((x) => (
            <span key={x.key} className="truncate text-[var(--mistake)]">
              <span className="font-sans">{t(`teamOverview.topic.${x.key}`)}</span> {shareText(x.us)}
            </span>
          ))
        )
      }
      stripSummary={leak ? shareText(leak.us) : trainings.map((x) => <span key={x.key}>{shareText(x.us)}</span>)}
      actions={
        <span key="actions" className="ml-auto flex items-center gap-3">
          {(trainings.length > 0 || leak?.steps.some((s) => s.worse)) && <MarkLegend>{t("teamOverview.rivals")}</MarkLegend>}
          <InfoPopover label={t("teamOverview.howLabel")}>
            <p>{t("teamOverview.how", { n: MIN_TRIES })}</p>
            <dl className="mt-2 space-y-1">
              {[...train, ...rest].map((x) => (
                <div key={x.key}>
                  <dt className="inline font-semibold">{t(`teamOverview.topic.${x.key}`)}: </dt>
                  <dd className="inline text-[var(--text-secondary)]">{t(`teamOverview.rule.${x.key}`, { s: TRADE_S })}</dd>
                </div>
              ))}
            </dl>
          </InfoPopover>
        </span>
      }
    >
      <Cost
        t={t}
        locale={locale}
        leak={leak}
        train={trainings}
        rest={numbers}
        why={
          leak && (
            <Suspense fallback={<div aria-hidden className="mt-4 h-[177px] border-t border-[var(--border)] pt-4"><div className="h-full rounded-md bg-[var(--surface-2)]" /></div>}>
              <LeakReason t={t} locale={locale} ctx={ctx} viewerId={session.user.id} leak={leak} matches={played} limit={access.paid ? undefined : access.limits.matches} />
            </Suspense>
          )
        }
      />
    </Panel>
  );
  // Before the results on a phone; with several maps the right column is long already.
  const faults = (
    <Panel
      id="druzyna.bledy"
      className="grow-0"
      title={t("teamOverview.mistakes")}
      summary={
        <Suspense fallback={<span className="font-sans font-normal">{t("teamOverview.loading")}</span>}>
          <TopMistake t={t} locale={locale} mistakes={mistakes} of={inputs.length} />
        </Suspense>
      }
    >
      <Suspense fallback={<p className="px-3 py-4 text-sm text-[var(--text-secondary)] sm:px-5">{t("teamOverview.loading")}</p>}>
        <Mistakes t={t} locale={locale} mistakes={mistakes} of={inputs.length} />
      </Suspense>
    </Panel>
  );
  const bars = d.recent.length > RECENT_ROWS;

  return frame(
    <>
      <NextRival t={t} teamId={teamId} found={rival} canManage={canManageRivals(ctx.role)} insight={insight} />
      <StudioColumns
        left={{
          panels: ["druzyna.trening", ...(d.maps.length > 1 ? ["druzyna.bledy"] : [])],
          content: (
            <>
              {cost}
              {d.maps.length > 1 && faults}
            </>
          ),
        }}
        right={{
          panels: d.maps.length > 1 ? ["druzyna.mecze", "druzyna.mapy"] : ["druzyna.bledy", "druzyna.mecze"],
          content: (
            <>
              {d.maps.length === 1 && faults}
              <Panel
                id="druzyna.mecze"
                className="grow-0"
                title={t("teamOverview.going")}
                summary={matchRecord(d.recent)}
                actions={
                  <Link
                    key="actions"
                    href={`/team/${teamId}/matches`}
                    className="ml-auto inline-flex min-h-9 items-center rounded text-sm font-semibold text-[var(--accent-hover)] hover:underline focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:min-h-11"
                  >
                    {t("teamOverview.allMatches", { n: heads.length })}
                  </Link>
                }
              >
                <Form t={t} d={d} opponents={new Map([...opponents].map(([id, o]) => [id, o.name]))} sides={!leak || leak.map !== null} bars={bars} />
                <MatchList t={t} matches={d.recent.slice(0, bars ? ROWS_UNDER_BARS : RECENT_ROWS).map((m) => ({ ...m, opponent: opponents.get(m.matchId)! }))} />
                {d.maps.length === 1 && <OnlyMap t={t} teamId={teamId} map={d.maps[0].map} />}
              </Panel>
              {d.maps.length > 1 && (
                <Panel
                  id="druzyna.mapy"
                  className="grow-0"
                  title={t("teamOverview.maps")}
                  summary={d.maps.length}
                  actions={
                    <span key="actions" className="ml-auto flex">
                      <MarkLegend>{t("teamOverview.average")}</MarkLegend>
                    </span>
                  }
                >
                  <MapPool t={t} teamId={teamId} d={d} />
                </Panel>
              )}
            </>
          ),
        }}
      />
      {all.length > heads.length && (
        <div className="border-t border-[var(--border)] p-3 sm:px-5">
          <UpgradeHint text={t("teamOverview.freeMatches", { n: heads.length, all: all.length })} action={t("teamOverview.plan")} />
        </div>
      )}
    </>
  );
}
