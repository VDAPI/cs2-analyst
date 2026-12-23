import Link from "next/link";
import { notFound } from "next/navigation";
import { getServerSession } from "next-auth";
import { ArrowLeft, ClipboardCheck, Crosshair } from "lucide-react";
import { Card, EmptyState, buttonVariants } from "@/components/ui";
import { MapThumb, resultColor, resultFor } from "@/components/match";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import type { WeaponMechanics } from "@/lib/analysis/movement";
import { getAimStats } from "@/lib/analysis/persist-aim";
import { getMechanicsStats } from "@/lib/analysis/persist-mechanics";
import { buildMechanicsView, mechanicsMoments } from "@/lib/findings/mechanics-view";
import { getFindings } from "@/lib/findings/persist";
import { loadSituationMatch } from "@/lib/findings/player-report";
import { buildSituations, costlyCounts } from "@/lib/findings/situations";
import { toFindingView } from "@/lib/findings/view";
import { getT } from "@/lib/i18n/server";
import { proNorm } from "@/lib/norms/norms";
import { getNormTable } from "@/lib/norms/persist";
import { cn } from "@/lib/utils/cn";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { Fold } from "./fold";
import { MetricTable } from "./metric-table";
import { PlayerPicker } from "./player-picker";
import { MomentsCard, PeeksDetails, WeaponsCard, type PeekData } from "./sections";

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
      _count: { select: { rounds: true } },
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
    getNormTable(prisma, { pools: ["pro"], map: match.map }),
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
  const team = match.players.filter((p) => p.team === selected.team);
  const view = buildMechanicsView(
    team.map((p) => ({ steamId: p.steamId, mech: mechOf.get(p.steamId) ?? null, aim: aimOf.get(p.steamId) ?? null })),
    selected.steamId,
    { rounds: match._count.rounds, normOf: (key) => proNorm(norms, key, { map: match.map }), costly: situations.costly }
  );

  const mine = mechOf.get(selected.steamId);
  const myAim = aimOf.get(selected.steamId) ?? null;
  const nameOf = new Map(match.players.map((p) => [p.steamId, p.name]));
  const table = { matchId, steamId: selected.steamId, nameOf, t, locale };

  // The viewer's team first, whoever is picked.
  const home = match.players.find((p) => p.steamId === mySteamId)?.team ?? selected.team;
  const pickerOf = (p: (typeof match.players)[number]) => ({
    steamId: p.steamId,
    name: p.name,
    costly: counts.get(p.steamId) ?? 0,
    me: p.steamId === mySteamId,
  });
  const [own, enemy] = selected.team === "CT" ? [match.scoreCT, match.scoreT] : [match.scoreT, match.scoreCT];
  const note = view.allSmall ? t("raport.mechanika.allSmall") : view.farthest == null ? t("raport.mechanika.allInRange") : null;

  return (
    <div className="min-w-0 space-y-4">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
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
          <Card className="p-0 md:p-0">
            {note && <p className="border-b border-[var(--border)] px-4 py-2.5 text-sm text-[var(--text-secondary)] md:px-5">{note}</p>}
            <MetricTable rows={view.main} farthest={view.farthest} {...table} />
          </Card>

          <div className={cn("grid items-start gap-4", moments.length > 0 && "lg:grid-cols-2")}>
            <WeaponsCard weapons={mine.weapons as unknown as WeaponMechanics[]} t={t} />
            {moments.length > 0 && <MomentsCard moments={moments} allCostly={situations.costly.length} matchId={matchId} steamId={selected.steamId} t={t} />}
          </div>

          <Card className="p-0 md:p-0">
            {view.other.length > 0 && (
              <Fold label={t("raport.mechanika.other")} count={view.other.length} className="border-b border-[var(--border)]">
                <div className="border-t border-[var(--border)]">
                  <MetricTable rows={view.other} {...table} />
                </div>
              </Fold>
            )}
            <Fold label={t("raport.mechanika.peeks")}>
              <PeeksDetails aim={myAim} mech={mine} t={t} />
            </Fold>
          </Card>
        </>
      )}
    </div>
  );
}
