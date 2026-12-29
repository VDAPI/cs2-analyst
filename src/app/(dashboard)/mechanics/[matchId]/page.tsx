import Link from "next/link";
import { notFound } from "next/navigation";
import { getServerSession } from "next-auth";
import { ArrowLeft, ClipboardCheck, Crosshair } from "lucide-react";
import { Panel, Studio, StudioColumns } from "@/components/studio";
import { EmptyState, buttonVariants } from "@/components/ui";
import { MapThumb, resultColor, resultFor } from "@/components/match";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import type { WeaponMechanics } from "@/lib/analysis/movement";
import { getAimStats } from "@/lib/analysis/persist-aim";
import { getMechanicsStats } from "@/lib/analysis/persist-mechanics";
import { loopAround } from "@/lib/clips/clip";
import { causeName, causeOf, type Cause } from "@/lib/findings/causes";
import { buildMechanicsView, mechanicsMoments, weaponRows, weaponSplit, type MechanicsRow } from "@/lib/findings/mechanics-view";
import { getFindings } from "@/lib/findings/persist";
import { loadSituationMatch } from "@/lib/findings/player-report";
import { bigRounds, buildRoundLine } from "@/lib/findings/round-line";
import { buildSituations, costlyCounts, situationClip, situationHref, type Situation } from "@/lib/findings/situations";
import { fmtRoundTime, toFindingView } from "@/lib/findings/view";
import { getT } from "@/lib/i18n/server";
import { pluralForm } from "@/lib/i18n/translate";
import { canJudge, proNorm } from "@/lib/norms/norms";
import { getNormTable } from "@/lib/norms/persist";
import { cn } from "@/lib/utils/cn";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { radarConfigFor } from "@/lib/utils/maps";
import { cellText, copyOf } from "./copy";
import { HeroClip } from "./hero-clip";
import { LeadProvider, LeadTop } from "./lead";
import { MetricTable } from "./metric-table";
import { PlayerPicker } from "./player-picker";
import { Facts, MomentsPanel, PeeksPanel, WeaponsPanel, type PeekData } from "./sections";
import { EvenSpotlight, Spotlight } from "./spotlight";

interface Props {
  params: Promise<{ matchId: string }>;
  searchParams: Promise<{ player?: string }>;
}

export default async function MechanicsPage({ params, searchParams }: Props) {
  const { matchId } = await params;
  const { player } = await searchParams;
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) notFound();

  const match = await prisma.match.findFirst({
    where: { id: matchId, upload: { userId: session.user.id } },
    select: {
      map: true,
      scoreCT: true,
      scoreT: true,
      rounds: { select: { number: true, winner: true } },
      players: { select: { steamId: true, name: true, team: true }, orderBy: { name: "asc" } },
    },
  });
  if (!match) notFound();
  const { t, locale } = await getT();

  // Stale findings rebuild the stats too, so they go first and nothing is computed twice.
  const findings = (await getFindings(prisma, matchId)).map(toFindingView);
  const [mech, aim, situationMatch, norms] = await Promise.all([
    getMechanicsStats(prisma, matchId),
    getAimStats(prisma, matchId),
    loadSituationMatch(prisma, matchId),
    getNormTable(prisma, { pools: ["pro", "all"], map: match.map }),
  ]);
  const mechOf = new Map(mech.map((m) => [m.steamId, m]));
  const aimOf = new Map(aim.map((a) => [a.steamId, a as unknown as PeekData]));

  const mySteamId = session.user.steamId;
  const selected =
    match.players.find((p) => p.steamId === player) ??
    match.players.find((p) => p.steamId === mySteamId) ??
    [...match.players].sort((a, b) => (mechOf.get(b.steamId)?.shots ?? 0) - (mechOf.get(a.steamId)?.shots ?? 0))[0];

  const back = (
    <Link
      href={`/matches/${matchId}`}
      aria-label={t("raport.mechanika.back")}
      title={t("raport.mechanika.back")}
      className="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] max-md:-mr-2"
    >
      <ArrowLeft className="h-5 w-5" aria-hidden />
    </Link>
  );
  const title = <h1 className="font-display text-xl font-bold text-[var(--text-primary)] md:text-[26px]">{t("raport.mechanika.title")}</h1>;

  if (!selected || mech.length === 0) {
    return (
      <div className="min-w-0 space-y-4">
        <header className="flex items-center gap-3">
          {back}
          {title}
        </header>
        <EmptyState
          icon={Crosshair}
          title={t("raport.mechanika.emptyTitle")}
          description={t("raport.mechanika.emptyText")}
          action={
            <Link href="/upload" className={buttonVariants({ variant: "cta" })}>
              {t("raport.mechanika.upload")}
            </Link>
          }
        />
      </div>
    );
  }

  const counts = costlyCounts(findings, situationMatch, match.players.map((p) => p.steamId));
  const situations = buildSituations(findings, situationMatch, selected.steamId);
  const moments = mechanicsMoments(situations.all);
  const view = buildMechanicsView(
    match.players.map((p) => ({
      steamId: p.steamId,
      name: p.name,
      mate: p.team === selected.team,
      mech: mechOf.get(p.steamId) ?? null,
      aim: aimOf.get(p.steamId) ?? null,
    })),
    selected.steamId,
    {
      normOf: (key) => proNorm(norms, key, { map: match.map }),
      judged: (key) => canJudge(norms, key, { map: match.map }),
      situations: situations.all,
    }
  );
  const lead = view.spotlight;

  const mine = mechOf.get(selected.steamId);
  const myAim = aimOf.get(selected.steamId) ?? null;
  const nameOf = new Map(match.players.map((p) => [p.steamId, p.name]));
  const weaponsOf = (m: (typeof mech)[number]) => m.weapons as unknown as WeaponMechanics[];
  const weapons = mine ? weaponRows(weaponsOf(mine), mech.filter((m) => m !== mine).map(weaponsOf)) : [];

  // With no number standing out, the mechanical mistake that cost the most takes the headline.
  const costlyMoments = moments.filter((m) => m.situation.costly);
  const mistake = lead
    ? null
    : ([...new Set(costlyMoments.flatMap((m) => m.causes))]
        .map((cause) => ({ cause, situations: costlyMoments.filter((m) => m.causes.includes(cause)).map((m) => m.situation) }))
        .sort((a, b) => b.situations.length - a.situations.length)[0] ?? null);

  // The viewer's team first, whoever is picked.
  const home = match.players.find((p) => p.steamId === mySteamId)?.team ?? selected.team;
  const pickerOf = (p: (typeof match.players)[number]) => ({
    steamId: p.steamId,
    name: p.name,
    costly: counts.get(p.steamId) ?? 0,
    me: p.steamId === mySteamId,
  });
  const [own, enemy] = selected.team === "CT" ? [match.scoreCT, match.scoreT] : [match.scoreT, match.scoreCT];
  const clipBase = { matchId, mapName: mapDisplayName(match.map), mapConfig: radarConfigFor(match.map), steamId: selected.steamId };
  /** The 2D frame of a situation at its first mistake of this cause; `other` = not the one the number beside it is about. */
  const clipOf = (s: Situation, cause: Cause, other = false) => {
    const same = s.findings.filter((f) => causeOf(f.type) === cause);
    const f = same.find((x) => x.costly) ?? same[0] ?? s.findings[0];
    return (
      <HeroClip
        {...clipBase}
        href={situationHref(matchId, selected.steamId, s.key)}
        label={t(causeName(cause))}
        caption={fmtRoundTime(s.roundTime, s.plantTime)}
        note={t(other ? "raport.mechanika.otherMoment" : s.costly ? "raport.mechanika.costlyNote" : "raport.mechanika.uncostly")}
        costly={s.costly && !other}
        round={s.round}
        tick={f.tick}
        {...loopAround(f.tick)}
        mistake
        target={f.targetSteamId ?? s.death?.attackerSteamId ?? null}
        severity={f.severity}
      />
    );
  };
  /** With nothing costly, the same round the report opens with: the player's best one. */
  const bestRoundClip = () => {
    const teamOf = new Map(match.players.map((p) => [p.steamId, p.team]));
    const best = bigRounds(buildRoundLine(match.rounds, situationMatch, selected.steamId, teamOf, [], []), situationMatch.kills, selected.steamId, teamOf)[0];
    if (!best) return null;
    const [first, last] = [best.kills[0], best.kills[best.kills.length - 1]];
    return (
      <HeroClip
        {...clipBase}
        href={situationHref(matchId, selected.steamId, `K${best.round}-${first.tick}`)}
        label={t(`raport.mechanika.bestRound.${pluralForm(locale, best.kills.length)}`, { n: best.kills.length })}
        caption=""
        note={null}
        costly={false}
        round={best.round}
        tick={last.tick}
        {...situationClip({ from: first.tick - 3 * situationMatch.tickRate, to: last.tick }, situationMatch.tickRate)}
        mistake={false}
        target={last.victimSteamId}
        severity="low"
      />
    );
  };
  // Beside a number without moments of its own: a costly mistake of this screen's kind, else the best round, else any moment.
  const plain = mistake?.situations[0] ?? costlyMoments[0]?.situation;
  const usualClip = (other: boolean) =>
    plain
      ? clipOf(plain, mistake?.cause ?? costlyMoments[0]?.causes[0] ?? plain.main, other)
      : (bestRoundClip() ?? (moments[0] ? clipOf(moments[0].situation, moments[0].causes[0], other) : null));
  const shared = { name: selected.name, matchId, steamId: selected.steamId, t, locale };
  const spotlightOf = (row: MechanicsRow) => {
    const moment = situations.all.find((s) => s.key === row.moments.situations[0]);
    return (
      <Spotlight
        row={row}
        weapons={weaponSplit(row.metric.key, weapons)}
        clip={moment && row.cause ? clipOf(moment, row.cause) : usualClip(true)}
        {...shared}
      />
    );
  };
  const leadKeys = (lead ? [lead] : [view.highest, view.lowest]).flatMap((r) => r?.metric.key ?? []);

  return (
    <Studio>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-[var(--border)] px-3 py-2.5 sm:px-5">
        {back}
        <MapThumb map={match.map} className="max-md:hidden" />
        {title}
        <p className="flex items-center gap-2 text-sm text-[var(--text-secondary)] max-md:ml-auto">
          {mapDisplayName(match.map)}
          <span className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">
            <span style={{ color: resultColor(resultFor(selected.team, match.scoreCT, match.scoreT)) }}>{own}</span>:{enemy}
          </span>
        </p>
        <div className="flex min-w-0 items-center gap-2 max-md:w-full max-md:justify-between md:ml-auto">
          <PlayerPicker
            key={selected.steamId}
            base={`/mechanics/${matchId}`}
            selected={pickerOf(selected)}
            groups={[
              { label: t("raport.mechanika.myTeam"), players: match.players.filter((p) => p.team === home).map(pickerOf) },
              { label: t("raport.mechanika.enemies"), players: match.players.filter((p) => p.team !== home).map(pickerOf) },
            ]}
          />
          <Link href={`/report/${matchId}?player=${selected.steamId}`} className={cn(buttonVariants({ variant: "secondary" }), "h-11")}>
            <ClipboardCheck className="h-4 w-4" aria-hidden />
            {t("raport.mechanika.report")}
          </Link>
        </div>
      </header>

      {!mine ? (
        <EmptyState icon={Crosshair} title={t("raport.mechanika.noPlayer")} />
      ) : (
        <>
          <LeadProvider key={selected.steamId} initial={leadKeys}>
            <LeadTop
              initial={
                lead ? (
                  spotlightOf(lead)
                ) : (
                  <EvenSpotlight
                    highest={view.highest}
                    lowest={view.lowest}
                    mistake={mistake && { cause: mistake.cause, keys: mistake.situations.map((s) => s.key) }}
                    costly={costlyMoments.map((m) => m.situation.key)}
                    clip={usualClip(false)}
                    // With no moments the list below, which has this link, is not there.
                    elsewhere={moments.length === 0 ? situations.costly.length : 0}
                    {...shared}
                  />
                )
              }
              views={Object.fromEntries([...view.main, ...view.other].filter((r) => r !== lead).map((r) => [r.metric.key, spotlightOf(r)]))}
            />
            <Panel
              id="mechanika.miary"
              title={t("raport.mechanika.metrics")}
              summary={lead && `${copyOf(lead.metric, t).name} ${cellText(lead.me, lead.metric.unit, locale)}`}
            >
              <MetricTable main={view.main} other={view.other} bare={view.bare} matchId={matchId} steamId={selected.steamId} nameOf={nameOf} t={t} locale={locale} />
            </Panel>
          </LeadProvider>
          {moments.length === 0 ? (
            // Peeks alone would leave a hole beside the taller table.
            <>
              <WeaponsPanel weapons={weapons} t={t} />
              {myAim && <PeeksPanel aim={myAim} t={t} />}
            </>
          ) : (
            <StudioColumns
              className="border-b border-[var(--border)]"
              left={{
                panels: ["mechanika.momenty", ...(myAim ? ["mechanika.peeki"] : [])],
                content: (
                  <>
                    <MomentsPanel moments={moments} allCostly={situations.costly.length} matchId={matchId} steamId={selected.steamId} t={t} locale={locale} />
                    {myAim && <PeeksPanel aim={myAim} t={t} />}
                  </>
                ),
              }}
              right={{ panels: ["mechanika.bronie"], content: <WeaponsPanel weapons={weapons} t={t} /> }}
            />
          )}
          <Facts aim={myAim} mech={mine} t={t} />
        </>
      )}
    </Studio>
  );
}
