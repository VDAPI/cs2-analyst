import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { ChevronRight, Upload } from "lucide-react";
import { authOptions } from "@/lib/auth";
import { TRADE_WINDOW_S } from "@/lib/analysis/tactics";
import { loadTeamAccess } from "@/lib/billing/team-access";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";
import { findTeamMatches, getTeamContext, listUserTeams, type TeamContext } from "@/lib/team/load";
import { MIN_TRIES, OVERVIEW_MATCHES, bestPlayer, buildTopics, loadOverviewMatches, opponentOf, rivalToPrepare, splitTopics } from "@/lib/team/overview";
import { loadRivalList } from "@/lib/team/rival-list";
import { canManageRivals, minTogether } from "@/lib/team/roster";
import { buildTeamDashboard } from "@/lib/team/stats";
import { cn } from "@/lib/utils/cn";
import { Panel, StudioColumns } from "@/components/studio";
import { InfoPopover, buttonVariants } from "@/components/ui";
import { FirstSteps } from "@/components/team/overview/first-steps";
import { FormBand } from "@/components/team/overview/form-band";
import { MapPool } from "@/components/team/overview/map-pool";
import { MatchList } from "@/components/team/overview/match-list";
import { Mistakes, TopMistake, loadMistakes } from "@/components/team/overview/mistakes";
import { NextRival } from "@/components/team/overview/next-rival";
import { MarkLegend, shareText } from "@/components/team/overview/share";
import { TeamSwitch } from "@/components/team/overview/team-switch";
import { Training } from "@/components/team/overview/training";
import { RareSection } from "@/components/team/rival/rare-section";
import { UpgradeHint } from "@/components/billing/upgrade-hint";
import { TeamLiveStrip } from "@/components/replay/live/live-strip";
import { TeamFrame } from "@/components/team/team-frame";

interface Props {
  params: Promise<{ teamId: string }>;
}

const RECENT_ROWS = 5;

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
    prisma.teamRival.findMany({ where: { teamId }, select: { name: true, steamIds: true } }),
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
  const { train, rest } = splitTopics(buildTopics(matches.map((m) => m.played)));
  const opponents = new Map(matches.map((m) => [m.input.matchId, opponentOf(m.others, rivals)]));
  const best = bestPlayer(d.players);
  // Not awaited here: outdated matches are analysed again first, the rest of the screen doesn't wait.
  const mistakes = loadMistakes(inputs, ctx.roster);
  // Under the shorter column, or across both when they end together. In rows of 40 px: a training is three, a map just under two.
  const gap = train.length * 3 + rest.length - d.maps.length * 1.75;
  const recentAt = gap < -2 ? "left" : gap > 2 ? "right" : "below";
  const recent = (
    <Panel
      id="druzyna.mecze"
      className={recentAt === "below" ? "border-b-0 border-t" : undefined}
      title={t("teamOverview.recentMatches")}
      summary={d.recent.slice(0, 3).map((m) => `${m.own}:${m.opp}`).join(" · ")}
      actions={
        <Link
          href={`/team/${teamId}/matches`}
          className="ml-auto inline-flex min-h-9 items-center rounded text-sm font-semibold text-[var(--accent-hover)] hover:underline focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:min-h-11"
        >
          {t("teamOverview.allMatches", { n: heads.length })}
        </Link>
      }
    >
      <MatchList t={t} matches={d.recent.slice(0, RECENT_ROWS).map((m) => ({ ...m, opponent: opponents.get(m.matchId)! }))} />
    </Panel>
  );

  return frame(
    <>
      <NextRival t={t} teamId={teamId} found={rivalToPrepare(rivalList.rows)} canManage={canManageRivals(ctx.role)} />
      <FormBand t={t} d={d} opponents={new Map([...opponents].map(([id, o]) => [id, o.name]))} />
      <StudioColumns
        left={{
          panels: ["druzyna.trening", ...(recentAt === "left" ? ["druzyna.mecze"] : [])],
          content: (
            <>
              <Panel
                id="druzyna.trening"
                className="grow-0"
                title={t("teamOverview.training")}
                summary={train.map((x) => (
                  <span key={x.key} className="text-[var(--mistake)]">
                    {shareText(x.us)}
                  </span>
                ))}
                actions={
                  <span className="ml-auto flex items-center gap-3">
                    {train.length > 0 && <MarkLegend>{t("teamOverview.rivals")}</MarkLegend>}
                    <InfoPopover label={t("teamOverview.howLabel")}>
                      <p>{t("teamOverview.how", { n: MIN_TRIES })}</p>
                      <dl className="mt-2 space-y-1">
                        {[...train, ...rest].map((x) => (
                          <div key={x.key}>
                            <dt className="inline font-semibold">{t(`teamOverview.topic.${x.key}`)}: </dt>
                            <dd className="inline text-[var(--text-secondary)]">{t(`teamOverview.rule.${x.key}`, { s: TRADE_WINDOW_S })}</dd>
                          </div>
                        ))}
                      </dl>
                    </InfoPopover>
                  </span>
                }
              >
                <Training t={t} locale={locale} train={train} rest={rest} />
              </Panel>
              {recentAt === "left" && recent}
            </>
          ),
        }}
        right={{
          panels: ["druzyna.mapy", ...(recentAt === "right" ? ["druzyna.mecze"] : [])],
          content: (
            <>
              <Panel
                id="druzyna.mapy"
                className="grow-0"
                title={t("teamOverview.maps")}
                summary={d.maps.length}
                actions={
                  d.maps.length > 1 && (
                    <span className="ml-auto flex">
                      <MarkLegend>{t("teamOverview.average")}</MarkLegend>
                    </span>
                  )
                }
              >
                <MapPool t={t} teamId={teamId} d={d} />
              </Panel>
              {recentAt === "right" && recent}
            </>
          ),
        }}
      />
      {recentAt === "below" && recent}
      {all.length > heads.length && (
        <div className="border-t border-[var(--border)] p-3 sm:px-5">
          <UpgradeHint text={t("teamOverview.freeMatches", { n: heads.length, all: all.length })} action={t("teamOverview.plan")} />
        </div>
      )}
      {best && (
        <Link
          href={`/team/${teamId}/settings`}
          className="flex min-h-12 items-center gap-3 border-t border-[var(--border)] px-3 transition-colors hover:bg-[var(--surface-2)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:px-5 lg:min-h-11"
        >
          <h2 className="shrink-0 font-display text-sm font-semibold uppercase tracking-[0.08em]">{t("teamOverview.bestPlayer")}</h2>
          <span className="ml-auto min-w-0 truncate text-sm">
            {best.name} <span className="font-mono font-semibold tabular-nums text-[var(--accent-2)]">{best.rating.toFixed(2)}</span>
          </span>
          <span className="flex shrink-0 items-center gap-1 text-sm font-semibold text-[var(--accent-hover)]">
            {t("teamSquad.title")}
            <ChevronRight className="h-4 w-4" aria-hidden />
          </span>
        </Link>
      )}
      <RareSection
        title={t("teamOverview.mistakes")}
        summary={
          <Suspense fallback={t("teamOverview.loading")}>
            <TopMistake locale={locale} mistakes={mistakes} />
          </Suspense>
        }
      >
        <Suspense fallback={<p className="px-3 py-4 text-sm text-[var(--text-secondary)] sm:px-5">{t("teamOverview.loading")}</p>}>
          <Mistakes t={t} locale={locale} mistakes={mistakes} of={inputs.length} />
        </Suspense>
      </RareSection>
    </>
  );
}
