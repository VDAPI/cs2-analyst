import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { Play } from "lucide-react";
import { authOptions } from "@/lib/auth";
import { siteCallouts } from "@/lib/team/play-map";
import { getMapPlaces } from "@/lib/analysis/persist-utility";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";
import { pluralForm } from "@/lib/i18n/translate";
import { playlistHref } from "@/lib/replay/playlist";
import type { AntiStratReport } from "@/lib/team/antistrat";
import { reportLanes } from "@/lib/team/breakdown-text";
import { checkMonthlyDemoLimit } from "@/lib/limits";
import { loadRivalDemos } from "@/lib/team/rival-demos";
import { getTeamContext } from "@/lib/team/load";
import { rivalCandidates } from "@/lib/team/rival-list";
import { getRivalMapReport } from "@/lib/team/map-report";
import { parsePlan } from "@/lib/team/plan";
import { nadeSpots, playKey, playOf } from "@/lib/team/plays";
import { buildPrep, buildWatch, typicalRounds } from "@/lib/team/prep";
import { canManageRivals } from "@/lib/team/roster";
import { cn } from "@/lib/utils/cn";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { Panel, PanelGroup, StudioColumns } from "@/components/studio";
import { SIDE_VAR } from "@/components/studio/tones";
import { MapPicker } from "@/components/team/map-picker";
import { RivalAdd } from "@/components/team/rivals/rival-add";
import { RivalDrop } from "@/components/team/rivals/rival-drop";
import { TeamFrame } from "@/components/team/team-frame";
import { cellView } from "@/components/team/rival/cell-view";
import { RivalDemoList, RivalPlayers } from "@/components/team/rival/details";
import { RivalMenu } from "@/components/team/rival/menu";
import { RivalNotes } from "@/components/team/rival/notes";
import { PlanBoard, PlanCount, PlanProvider } from "@/components/team/rival/plan";
import { PrepGrid, type SheetContext } from "@/components/team/rival/prep-grid";
import { RareSection } from "@/components/team/rival/rare-section";
import { SheetPrint } from "@/components/team/rival/sheet-print";
import { WatchList } from "@/components/team/rival/watch-list";
import { buttonVariants } from "@/components/ui";

interface Props {
  params: Promise<{ teamId: string; rivalId: string }>;
  searchParams: Promise<{ map?: string }>;
}

/** How much there is behind each door of the full analysis. */
function analysisCounts(report: AntiStratReport, lanes: string) {
  const ct = report.rounds.filter((r) => r.setup);
  const hits = report.rounds.filter((r) => r.site);
  return {
    setups: new Set(ct.map((r) => `${r.setup!.A}|${r.setup!.mid}|${r.setup!.B}`)).size,
    plays: new Set(hits.map((r) => playKey(playOf(lanes, r)))).size,
    utility: nadeSpots(lanes, report.rounds).filter((n) => n.n >= 2).length,
    duels: report.rounds.reduce((n, r) => n + r.duels.length, 0),
    rounds: report.rounds.length,
  };
}

/** /team/[teamId]/rivals/[rivalId]: the prep sheet, everything to know about a rival in the half hour before a match. */
export default async function RivalPage({ params, searchParams }: Props) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");
  const { teamId, rivalId } = await params;
  const query = await searchParams;
  const { t, locale } = await getT();
  const ctx = await getTeamContext(prisma, session.user.id, teamId);
  if (!ctx) notFound();
  // Reading the queue settles who the rival is, and may find out the team already has them.
  const canManage = canManageRivals(ctx.role);
  const queue = canManage ? await loadRivalDemos(prisma, ctx, rivalId, session.user.id) : null;
  if (queue && queue.rivalId !== rivalId) redirect(`/team/${teamId}/rivals/${queue.rivalId}`);
  const rival = await prisma.teamRival.findFirst({
    where: { id: rivalId, teamId },
    select: { id: true, name: true, steamIds: true, notes: true, plan: true },
  });
  if (!rival) notFound();

  const [{ maps, map, report }, known] = await Promise.all([
    getRivalMapReport(prisma, ctx, rival, query.map),
    prisma.matchPlayer.findMany({
      where: { steamId: { in: rival.steamIds } },
      orderBy: { match: { date: "desc" } },
      distinct: ["steamId"],
      select: { steamId: true, name: true },
    }),
  ]);
  const limit = canManage ? await checkMonthlyDemoLimit(session.user.id) : null;
  const left = limit && Number.isFinite(limit.remaining) ? limit.remaining : null;
  const nameOf = new Map(known.map((p) => [p.steamId, p.name]));
  const base = `/team/${teamId}/rivals/${rival.id}`;
  const api = `/api/teams/${teamId}/rivals/${rival.id}`;

  const frame = { team: ctx.team, active: "rivals" as const, title: rival.name, parent: { href: `/team/${teamId}/rivals`, label: t("teamRivals.title") } };
  const menu = (canPrint: boolean) => (
    <RivalMenu
      teamId={teamId}
      rival={{ id: rival.id, name: rival.name, players: rival.steamIds.map((steamId) => ({ steamId, name: nameOf.get(steamId) ?? null })) }}
      canManage={canManage}
      canPrint={canPrint}
    />
  );
  // Nobody in it and no demo on its way: the lineup can also come from a match or SteamIDs.
  const candidates = canManage && rival.steamIds.length === 0 && !queue?.demos.length ? await rivalCandidates(prisma, ctx, session.user.id) : null;
  const drop = canManage && (
    <RivalDrop
      teamId={teamId}
      rivalId={rival.id}
      queue={queue ? [queue] : []}
      left={left}
      big={!report}
      otherWays={candidates && <RivalAdd teamId={teamId} rivalId={rival.id} {...candidates} />}
    />
  );
  const running = queue?.demos.some((d) => d.stage !== "done" || d.wrongTeam) || (queue?.ask.length ?? 0) > 0;
  const notes = (
    <RareSection first={!report && canManage && rival.steamIds.length === 0} title={t("teamRival.notesTitle")} summary={rival.notes || "—"}>
      <RivalNotes url={api} initial={rival.notes} />
    </RareSection>
  );

  if (!report || !map) {
    return (
      <TeamFrame {...frame} actions={menu(false)}>
        {drop || <p className="px-3 py-10 sm:px-5">{t(rival.steamIds.length === 0 ? "teamRival.noPlayers" : "teamRival.noDemos")}</p>}
        {rival.steamIds.length > 0 && (
          <RareSection first={canManage} title={t("teamRival.playersTitle")} summary={rival.steamIds.map((id) => nameOf.get(id) ?? id).join(" · ")}>
            <ul className="divide-y divide-[var(--border)]">
              {rival.steamIds.map((id) => (
                <li key={id} className="flex min-h-11 items-center justify-between gap-3 px-3 text-sm sm:px-5">
                  {nameOf.get(id)}
                  <span className="ml-auto font-mono text-[13px] text-[var(--text-secondary)]">{id}</span>
                </li>
              ))}
            </ul>
          </RareSection>
        )}
        {notes}
      </TeamFrame>
    );
  }

  const lanes = reportLanes(report);
  const { sites } = await getMapPlaces(prisma, map);
  const cells = buildPrep(report, lanes);
  const watch = buildWatch(report, lanes);
  const typical = typicalRounds(cells, watch);
  const sheet: SheetContext = {
    t,
    locale,
    map,
    lanes,
    names: report.names,
    callouts: siteCallouts(map, sites),
    teamId,
    rival: { id: rival.id, name: rival.name },
  };
  const counts = analysisCounts(report, lanes);
  const doors = [
    { view: "setups", label: t("teamRival.viewSetups"), n: counts.setups },
    { view: "plays", label: t("teamRival.viewPlays"), n: counts.plays },
    { view: "utility", label: t("teamRival.viewUtility"), n: counts.utility },
    { view: "duels", label: t("teamRival.viewDuels"), n: counts.duels },
    { view: "rounds", label: t("teamRival.viewRounds"), n: counts.rounds },
  ];
  const demos = t(`teamRival.demos.${pluralForm(locale, report.matches.length)}`, { n: report.matches.length });
  const rounds = t(`teamRival.rounds.${pluralForm(locale, counts.rounds)}`, { n: counts.rounds });
  const pistols = cells.filter((c) => c.moment === "pistol");
  // Most of a match is full buys: they go before the few rounds after a pistol.
  const rest = [...cells.filter((c) => c.moment === "full"), ...cells.filter((c) => c.moment === "afterLoss" || c.moment === "afterWin")];
  const inShort = (list: typeof cells) =>
    list.map((c) => (
      <span key={c.side} className="truncate" style={{ color: SIDE_VAR[c.side] }}>
        {c.side} {cellView(t, locale, lanes, c).value ?? "—"}
      </span>
    ));
  const pistolPanel = (
    <Panel
      id="rival.prep"
      title={t("teamRival.pistols")}
      actions={
        <span className="ml-auto font-mono text-[13px] tabular-nums text-[var(--text-secondary)]">
          {demos} · {rounds}
        </span>
      }
      summary={inShort(pistols)}
      stripSummary={pistols.map((c) => (
        <span key={c.side} style={{ color: SIDE_VAR[c.side] }}>
          {cellView(t, locale, lanes, c).value ?? "—"}
        </span>
      ))}
    >
      <PrepGrid ctx={sheet} cells={pistols} />
    </Panel>
  );

  return (
    <PlanProvider url={api} initial={parsePlan(rival.plan)}>
      <TeamFrame
        {...frame}
        actions={
          <>
            <MapPicker label={t("teamRival.maps")} items={maps.map((m) => ({ ...m, href: `${base}?map=${m.map}`, active: m.map === map }))} />
            {typical.length > 0 && (
              <Link href={playlistHref(typical, 0, true)} className={cn(buttonVariants({ variant: "cta" }), "h-9 whitespace-nowrap px-4")}>
                <Play className="h-3.5 w-3.5 fill-current" aria-hidden />
                {t(`teamRival.watchRounds.${pluralForm(locale, typical.length)}`, { n: typical.length })}
              </Link>
            )}
            {menu(true)}
          </>
        }
      >
        {running && drop}
        {watch.length === 0 ? (
          <PanelGroup panels={["rival.prep"]}>{pistolPanel}</PanelGroup>
        ) : (
          <StudioColumns
            // Two pistols and the list of things to watch: three equal columns, unless one side is shut.
            className="border-b border-[var(--border)] @[60rem]/studio:[&:not(:has(>[data-strip=true]))]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]"
            left={{ panels: ["rival.prep"], content: pistolPanel }}
            right={{
              panels: ["rival.watch"],
              content: (
                <Panel
                  id="rival.watch"
                  title={t("teamRival.watchTitle")}
                  summary={watch.map((w) => (
                    <span key={w.kind} style={{ color: SIDE_VAR[w.side] }}>
                      {w.n}/{w.of}
                    </span>
                  ))}
                >
                  <WatchList ctx={sheet} watch={watch} />
                </Panel>
              ),
            }}
          />
        )}
        <PanelGroup panels={["rival.rest", "rival.plan", "rival.map"]}>
          <Panel id="rival.rest" title={t("teamRival.rest")} summary={inShort(rest.slice(0, 2))}>
            <PrepGrid ctx={sheet} cells={rest} />
          </Panel>
          <Panel id="rival.plan" title={t("teamRival.planTitle")} summary={<PlanCount map={map} />}>
            <PlanBoard map={map} />
          </Panel>
          <Panel id="rival.map" title={t("teamRival.mapTitle")} summary={mapDisplayName(map)}>
            <nav aria-label={t("teamRival.mapTitle")} className="grid grid-cols-2 gap-px bg-[var(--border)] sm:grid-cols-5">
              {doors.map((d) => (
                <Link
                  key={d.view}
                  href={`${base}/map?map=${map}&view=${d.view}`}
                  className="flex min-h-14 items-center justify-between gap-2 bg-[var(--surface-1)] px-3 text-sm font-medium transition-colors last:max-sm:col-span-2 hover:bg-[var(--surface-2)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:px-5"
                >
                  {d.label}
                  <span className="font-mono text-lg font-semibold tabular-nums text-[var(--text-secondary)]">{d.n}</span>
                </Link>
              ))}
            </nav>
          </Panel>
        </PanelGroup>
        <RareSection first title={t("teamRival.playersTitle")} summary={report.players.map((p) => p.name).join(" · ")}>
          <RivalPlayers t={t} report={report} />
        </RareSection>
        <RareSection title={t("teamRival.demosTitle")} summary={report.matches.length}>
          {!running && drop}
          <RivalDemoList t={t} matches={report.matches} />
        </RareSection>
        {notes}
        <SheetPrint ctx={sheet} cells={cells} watch={watch} sample={`${demos} · ${rounds}`} />
      </TeamFrame>
    </PlanProvider>
  );
}
