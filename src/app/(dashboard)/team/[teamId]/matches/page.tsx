import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { Upload } from "lucide-react";
import { authOptions } from "@/lib/auth";
import { loadTeamAccess } from "@/lib/billing/team-access";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";
import { findTeamMatches, getTeamContext } from "@/lib/team/load";
import { mapCounts } from "@/lib/team/map-report";
import { listTotals, loadMatchLines } from "@/lib/team/match-list";
import { opponentOf } from "@/lib/team/overview";
import { cn } from "@/lib/utils/cn";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { Pager, buttonVariants, pageSlice } from "@/components/ui";
import { MapPicker } from "@/components/team/map-picker";
import { MatchRows, MatchTotals } from "@/components/team/match/match-rows";
import { UpgradeHint } from "@/components/billing/upgrade-hint";
import { TeamFrame } from "@/components/team/team-frame";

interface Props {
  params: Promise<{ teamId: string }>;
  searchParams: Promise<{ map?: string; page?: string }>;
}

const PER_PAGE = 20;

/** /team/[teamId]/matches — every match the team played together, by map. */
export default async function TeamMatchesPage({ params, searchParams }: Props) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");
  const [{ teamId }, query, { t }] = await Promise.all([params, searchParams, getT()]);
  const ctx = await getTeamContext(prisma, session.user.id, teamId);
  if (!ctx) notFound();

  const [all, access] = await Promise.all([findTeamMatches(prisma, ctx, Infinity), loadTeamAccess(prisma, teamId)]);
  const heads = access.paid ? all : all.slice(0, access.limits.matches);
  const maps = mapCounts(heads);
  const map = maps.find((m) => m.map === query.map)?.map;
  /** The map the analysis button opens on; with several and none picked it is the most played one, so the button names none. */
  const analysed = map ?? (maps.length === 1 ? maps[0].map : undefined);
  const listed = map ? heads.filter((h) => h.map === map) : heads;
  const { items, page, pages } = pageSlice(listed, Number(query.page), PER_PAGE);
  const [details, lines, rivals] = await Promise.all([
    prisma.match.findMany({
      where: { id: { in: items.map((h) => h.id) } },
      select: { id: true, players: { select: { steamId: true, name: true, team: true } }, upload: { select: { user: { select: { id: true, name: true } } } } },
    }),
    // Every listed match, not just this page: the totals on top add them up.
    loadMatchLines(prisma, t, listed),
    prisma.teamRival.findMany({ where: { teamId }, select: { name: true, steamIds: true } }),
  ]);
  const detail = new Map(details.map((m) => [m.id, m]));
  const scoreOf = (h: (typeof heads)[number]): [number, number] => (h.teamSide === "CT" ? [h.scoreCT, h.scoreT] : [h.scoreT, h.scoreCT]);
  const base = `/team/${teamId}/matches`;
  const href = (to: { map?: string; page?: number }) => {
    const q = new URLSearchParams({ ...(to.map ? { map: to.map } : {}), ...(to.page && to.page > 1 ? { page: String(to.page) } : {}) });
    return q.size > 0 ? `${base}?${q}` : base;
  };

  return (
    <TeamFrame
      team={ctx.team}
      active="matches"
      title={t("teamOverview.matches")}
      actions={
        <>
          {heads.length > 0 && (
            <Link href={`/team/${teamId}/map${map ? `?map=${map}` : ""}`} aria-label={analysed && t("teamMatch.ourGame", { map: mapDisplayName(analysed) })} className={cn(buttonVariants({ variant: "secondary" }), "h-9 px-3 pointer-coarse:h-11")}>
              {/* On a phone short enough to stay on the title's line. */}
              <span className="sm:hidden">{analysed ? mapDisplayName(analysed) : t("teamMatch.ourGameShort")}</span>
              <span className="max-sm:hidden">{analysed ? t("teamMatch.ourGame", { map: mapDisplayName(analysed) }) : t("teamOverview.mapAnalysis")}</span>
            </Link>
          )}
          <Link href="/upload" aria-label={t("teamOverview.upload")} className={cn(buttonVariants({ variant: heads.length > 0 ? "secondary" : "cta" }), "h-9 px-3 pointer-coarse:h-11")}>
            <Upload className="h-4 w-4" aria-hidden />
            <span className="max-sm:hidden">{t("teamOverview.upload")}</span>
          </Link>
        </>
      }
    >
      {heads.length === 0 ? (
        <p className="px-3 py-8 text-sm text-[var(--text-secondary)] sm:px-5">{t("teamOverview.noMatches")}</p>
      ) : (
        <>
          {maps.length > 1 && (
            <div className="flex min-h-14 items-center gap-2 overflow-x-auto border-b border-[var(--border)] px-3 py-2 [scrollbar-width:none] sm:px-5">
              <Link
                href={href({})}
                scroll={false}
                aria-current={map ? undefined : "page"}
                className={cn(
                  "flex h-9 shrink-0 items-center gap-2 rounded-md border px-3 text-sm font-medium transition-colors focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11",
                  map ? "border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--border-hover)] hover:text-[var(--text-primary)]" : "border-[var(--accent)] bg-[var(--accent-muted)]"
                )}
              >
                {t("teamOverview.allMaps")}
                <span className="font-mono tabular-nums text-[var(--text-tertiary)]">{heads.length}</span>
              </Link>
              <MapPicker
                unit="matches"
                className="max-w-none overflow-visible"
                label={t("teamOverview.mapFilter")}
                items={maps.map((m) => ({ ...m, href: href({ map: m.map }), active: m.map === map }))}
              />
            </div>
          )}
          {listed.length > 1 && <MatchTotals t={t} totals={listTotals([...lines.values()], listed.map(scoreOf))} />}
          <MatchRows
            t={t}
            matches={items.map((h) => {
              const m = detail.get(h.id);
              const [own, opp] = scoreOf(h);
              const by = m?.upload?.user;
              return {
                matchId: h.id,
                map: h.map,
                date: h.date.toISOString(),
                own,
                opp,
                opponent: opponentOf((m?.players ?? []).filter((p) => p.team !== h.teamSide), rivals),
                line: lines.get(h.id) ?? null,
                uploader: (by && by.id !== session.user.id && by.name) || undefined,
              };
            })}
          />
          {all.length > heads.length && (
            <div className="border-t border-[var(--border)] p-3 sm:px-5">
              <UpgradeHint text={t("teamOverview.freeMatches", { n: heads.length, all: all.length })} action={t("teamOverview.plan")} />
            </div>
          )}
          {pages > 1 && (
            <div className="border-t border-[var(--border)] py-3">
              <Pager page={page} pages={pages} href={(n) => href({ map, page: n })} />
            </div>
          )}
        </>
      )}
    </TeamFrame>
  );
}
