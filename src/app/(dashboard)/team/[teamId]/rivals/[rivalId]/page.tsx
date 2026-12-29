import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { Play } from "lucide-react";
import { authOptions } from "@/lib/auth";
import { siteCallouts } from "@/lib/team/play-map";
import { getMapPlaces } from "@/lib/analysis/persist-utility";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";
import { pluralForm, type TFunction } from "@/lib/i18n/translate";
import { playlistHref } from "@/lib/replay/playlist";
import type { AntiStratReport } from "@/lib/team/antistrat";
import { reportLanes } from "@/lib/team/breakdown-text";
import { checkMonthlyDemoLimit } from "@/lib/limits";
import { loadRivalDemos } from "@/lib/team/rival-demos";
import { getTeamContext } from "@/lib/team/load";
import { rivalCandidates } from "@/lib/team/rival-list";
import { getRivalMapReport } from "@/lib/team/map-report";
import { buildHabits, type BuyHabit } from "@/lib/team/habits";
import { PLAN_ANY, parsePlan } from "@/lib/team/plan";
import { nadeSpots, playKey, playOf } from "@/lib/team/plays";
import { buildPrep, typicalRounds, type PrepCell } from "@/lib/team/prep";
import { setupTitle } from "@/lib/team/map-view";
import { canManageRivals } from "@/lib/team/roster";
import { cn } from "@/lib/utils/cn";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { Panel, PanelGroup, ReplayLink, StudioColumns } from "@/components/studio";
import { SIDE_VAR } from "@/components/studio/tones";
import { MapPicker } from "@/components/team/map-picker";
import { RivalAdd } from "@/components/team/rivals/rival-add";
import { RivalDrop } from "@/components/team/rivals/rival-drop";
import { TeamFrame } from "@/components/team/team-frame";
import { cellView } from "@/components/team/rival/cell-view";
import { habitColor, habitView } from "@/components/team/rival/habit-view";
import { HabitCards, HabitList } from "@/components/team/rival/habit-list";
import { RivalDemoList, RivalPlayers } from "@/components/team/rival/details";
import { RivalMenu } from "@/components/team/rival/menu";
import { RivalNotes } from "@/components/team/rival/notes";
import { PlanBoard, PlanCount, PlanJump, PlanProvider, PlanTools } from "@/components/team/rival/plan";
import { PrepGrid, type SheetContext } from "@/components/team/rival/prep-grid";
import { RareSection } from "@/components/team/rival/rare-section";
import { SheetPrint } from "@/components/team/rival/sheet-print";
import { buttonVariants } from "@/components/ui";

/** Maps read for what they do everywhere: the most played ones. */
const MAX_MAPS = 7;

interface Props {
  params: Promise<{ teamId: string; rivalId: string }>;
  searchParams: Promise<{ map?: string }>;
}

/** How much there is behind each door of the full analysis. */
function analysisCounts(report: AntiStratReport, lanes: string) {
  const ct = report.rounds.filter((r) => r.positions.length > 0 && r.side === "CT");
  const hits = report.rounds.filter((r) => r.site);
  return {
    setups: new Set(ct.map((r) => setupTitle(lanes, r))).size,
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

  const [{ maps, map: shown, report: shownReport }, known] = await Promise.all([
    getRivalMapReport(prisma, ctx, rival, query.map),
    prisma.matchPlayer.findMany({
      where: { steamId: { in: rival.steamIds } },
      orderBy: { match: { date: "desc" } },
      distinct: ["steamId"],
      select: { steamId: true, name: true },
    }),
  ]);
  // A map they have no demo on: only what they do everywhere, never another map's setups under its name.
  const other = query.map != null && query.map !== shown;
  // One after another: a report that is not cached yet holds the positions of all its demos.
  const reports = new Map<string, AntiStratReport>(shown && shownReport ? [[shown, shownReport]] : []);
  for (const m of maps.slice(0, MAX_MAPS)) {
    if (reports.has(m.map)) continue;
    const r = (await getRivalMapReport(prisma, ctx, rival, m.map)).report;
    if (r) reports.set(m.map, r);
  }
  const map = other ? null : shown;
  const report = other ? null : shownReport;
  const all = [...reports.values()];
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
      big={all.length === 0}
      otherWays={candidates && <RivalAdd teamId={teamId} rivalId={rival.id} {...candidates} />}
    />
  );
  const running = queue?.demos.some((d) => d.stage !== "done" || d.wrongTeam) || (queue?.ask.length ?? 0) > 0;
  const notes = (
    <RareSection first={all.length === 0 && canManage && rival.steamIds.length === 0} title={t("teamRival.notesTitle")} summary={rival.notes || "—"}>
      <RivalNotes url={api} initial={rival.notes} />
    </RareSection>
  );

  if (all.length === 0) {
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

  const lanes = report ? reportLanes(report) : "";
  const sites = map ? (await getMapPlaces(prisma, map)).sites : {};
  const cells: PrepCell[] = report ? buildPrep(report, lanes) : [];
  const { top, buy } = buildHabits({ all, open: map && report ? { map, lanes, report } : null });
  const typical = typicalRounds(cells, top);
  const sheet: SheetContext = {
    t,
    map,
    lanes,
    rounds: report?.rounds ?? [],
    maps: all.length,
    names: Object.assign({}, ...all.map((r) => r.names), report?.names),
    callouts: map ? siteCallouts(map, sites) : [],
    teamId,
    rival: { id: rival.id, name: rival.name },
  };
  const matches = report ? report.matches : all.flatMap((r) => r.matches);
  const roundCount = all.reduce((n, r) => n + r.rounds.length, 0);
  const demos = t(`teamRival.demos.${pluralForm(locale, matches.length)}`, { n: matches.length });
  const roundsSeen = report?.rounds.length ?? roundCount;
  const sample = `${demos} · ${t(`teamRival.rounds.${pluralForm(locale, roundsSeen)}`, { n: roundsSeen })}`;
  const pistols = cells.filter((c) => c.moment === "pistol" && c.of > 0);
  const full = cells.filter((c) => c.moment === "full" && c.of > 0);
  const after = cells.filter((c) => (c.moment === "afterLoss" || c.moment === "afterWin") && c.of > 0);
  const inShort = (list: PrepCell[]) =>
    list.map((c) => (
      <span key={c.side} className="truncate" style={{ color: SIDE_VAR[c.side] }}>
        {cellView(t, sheet.names, c).title}
      </span>
    ));
  const planMap = map ?? PLAN_ANY;
  const answers = top.flatMap((h) => {
    const v = habitView(t, sheet.names, h, sheet.maps);
    return v.answer ? [{ map: h.everywhere ? PLAN_ANY : planMap, side: v.ours, text: v.answer }] : [];
  });
  // "The same on two maps" only when each of them says so.
  const everywhere = sheet.maps > 1 && top.every((h) => (h.perMap?.length ?? 0) === sheet.maps && h.perMap!.every((m) => m.n * 2 > m.of));
  const topPanel = (
    <Panel
      id="rival.top"
      title={t(map ? "teamRival.topTitle" : everywhere ? "teamRival.sameOnMaps" : "teamRival.topTitle", { n: sheet.maps })}
      actions={<span className="ml-auto truncate font-mono text-[13px] tabular-nums text-[var(--text-secondary)]">{sample}</span>}
      summary={top.map((h) => (
        <span key={h.kind} style={{ color: habitColor(h) }}>
          {habitView(t, sheet.names, h, sheet.maps).value}
        </span>
      ))}
    >
      {map ? <HabitList ctx={sheet} habits={top} /> : <HabitCards ctx={sheet} habits={top} />}
    </Panel>
  );

  const planPanel = (
    <Panel
      id="rival.plan"
      title={t("teamRival.planTitle")}
      summary={<PlanCount map={planMap} />}
      actions={<PlanTools map={planMap} title={`${rival.name} · ${map ? mapDisplayName(map) : t("teamRival.anyMap")}`} answers={answers} />}
    >
      <PlanBoard map={planMap} />
    </Panel>
  );

  return (
    <PlanProvider url={api} initial={parsePlan(rival.plan)}>
      <TeamFrame
        {...frame}
        actions={
          <>
            <MapPicker
              label={t("teamRival.maps")}
              items={[
                ...maps.map((m) => ({ ...m, href: `${base}?map=${m.map}`, active: m.map === map })),
                { map: t("teamRival.otherMap"), matches: null, href: `${base}?map=${PLAN_ANY}`, active: map === null },
              ]}
            />
            <PlanJump map={planMap} />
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
        {!map && (
          <p className="border-b border-[var(--border)] px-3 py-3 text-[15px] sm:px-5">
            {t("teamRival.noMapDemo", { map: query.map === PLAN_ANY ? t("teamRival.thisMap") : mapDisplayName(query.map ?? "") })}
          </p>
        )}
        {pistols.length > 0 && (
          <StudioColumns
            className="border-b border-[var(--border)] @[60rem]/studio:[&:not(:has(>[data-strip=true]))]:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]"
            left={{ panels: ["rival.top"], content: topPanel }}
            right={{
              panels: ["rival.prep"],
              content: (
                <Panel id="rival.prep" title={t("teamRival.pistols")} summary={inShort(pistols)} stripSummary={<span />}>
                  <PrepGrid ctx={sheet} cells={pistols} look="pistol" />
                  {buy && <BuyLine ctx={sheet} buy={buy} />}
                </Panel>
              ),
            }}
          />
        )}
        <PanelGroup panels={[...(pistols.length > 0 ? [] : ["rival.top"]), ...(full.length > 0 ? ["rival.rest"] : []), "rival.plan"]}>
          {pistols.length === 0 && topPanel}
          {full.length > 0 && (
            <Panel id="rival.rest" title={t("teamRival.rest")} summary={inShort(full)}>
              <PrepGrid ctx={sheet} cells={full} look="full" />
            </Panel>
          )}
          <div id="rival-plan" className="scroll-mt-4 border-b border-[var(--border)]">
            {planPanel}
          </div>
        </PanelGroup>
        {map && report && <Doors base={base} map={map} t={t} counts={analysisCounts(report, lanes)} />}
        {after.length > 0 && (
          <RareSection first title={t("teamRival.afterPistol")} summary={buy ? `${t(`teamRival.buy.${buy.buy}`)} ${buy.n}/${buy.of}` : ""}>
            <PrepGrid ctx={sheet} cells={after} look="rare" />
          </RareSection>
        )}
        {report && (
          <RareSection first={after.length === 0} title={t("teamRival.playersTitle")} summary={report.players.map((p) => p.name).join(" · ")}>
            <RivalPlayers t={t} report={report} />
          </RareSection>
        )}
        <RareSection first={!report} title={t("teamRival.demosTitle")} summary={matches.length}>
          {!running && drop}
          <RivalDemoList t={t} matches={matches} />
        </RareSection>
        {notes}
        <SheetPrint ctx={sheet} cells={cells} habits={top} buy={buy} sample={sample} />
      </TeamFrame>
    </PlanProvider>
  );
}

/** What they buy after a lost pistol: the same decision as the pistol itself, so it stands right under it. */
function BuyLine({ ctx, buy }: { ctx: SheetContext; buy: BuyHabit }) {
  const view = habitView(ctx.t, ctx.names, buy, ctx.maps);
  const r = buy.rounds[0];
  return (
    <div className="flex min-h-12 items-center gap-3 border-t border-[var(--border)] bg-[var(--surface-1)] px-3 py-1.5 sm:px-5">
      <b className="shrink-0 font-mono text-xl font-semibold leading-none tracking-[-0.04em] tabular-nums">{view.value}</b>
      <p className="min-w-0 text-sm leading-snug">
        {view.title} <span className="text-[var(--text-secondary)]">{[...view.facts, ...(view.scope ? [view.scope] : [])].join(" · ")}</span>
      </p>
      <ReplayLink size="icon" target={{ matchId: r.matchId, round: r.round, tick: r.tick }} className="ml-auto" />
    </div>
  );
}

/** The five views of the whole map, one row: a door each, with how much is behind it. */
function Doors({ base, map, t, counts }: { base: string; map: string; t: TFunction; counts: ReturnType<typeof analysisCounts> }) {
  const doors = [
    { view: "setups", label: t("teamRival.viewSetups") },
    { view: "plays", label: t("teamRival.viewPlays") },
    { view: "utility", label: t("teamRival.viewUtility") },
    { view: "duels", label: t("teamRival.viewDuels") },
    { view: "rounds", label: t("teamRival.viewRounds") },
  ] as const;
  return (
    <nav aria-label={t("teamRival.mapTitle")} className="grid grid-cols-2 gap-px border-y border-[var(--border)] bg-[var(--border)] sm:grid-cols-5">
      {doors.map((d) => (
        <Link
          key={d.view}
          href={`${base}/map?map=${map}&view=${d.view}`}
          className="flex min-h-12 items-center justify-between gap-2 bg-[var(--surface-1)] px-3 text-sm font-medium transition-colors last:max-sm:col-span-2 hover:bg-[var(--surface-2)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:px-5"
        >
          {d.label}
          <span className="font-mono text-base font-semibold tabular-nums text-[var(--text-secondary)]">{counts[d.view]}</span>
        </Link>
      ))}
    </nav>
  );
}
