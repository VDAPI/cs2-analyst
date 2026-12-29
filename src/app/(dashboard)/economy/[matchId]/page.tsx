import { ArrowLeft, DollarSign } from "lucide-react";
import Link from "next/link";
import { getServerSession } from "next-auth";
import { notFound } from "next/navigation";
import { Studio } from "@/components/studio";
import { EmptyState, LinkTabs } from "@/components/ui";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";
import { buildEconomy, economyTotals, recordedBeforeBuyEnd, WEAPON_PRICE } from "@/lib/match/economy";
import { economyBreaks } from "@/lib/match/economy-story";
import { lineupName, loadViewerSide } from "@/lib/team/viewer-side";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { otherSide, type Side } from "@/lib/utils/sideSplit";
import { EconomyView } from "./economy-view";

interface Props {
  params: Promise<{ matchId: string }>;
  searchParams: Promise<{ player?: string }>;
}

export default async function EconomyPage({ params, searchParams }: Props) {
  const [{ matchId }, { player }, session, { t }] = await Promise.all([
    params,
    searchParams,
    getServerSession(authOptions),
    getT(),
  ]);
  if (!session?.user?.id) notFound();

  const [match, sideOf, shots] = await Promise.all([
    prisma.match.findFirst({
      where: { id: matchId, upload: { userId: session.user.id } },
      select: {
        map: true,
        scoreCT: true,
        scoreT: true,
        players: { select: { steamId: true, name: true, team: true, kills: true }, orderBy: { kills: "desc" } },
        rounds: {
          select: {
            id: true,
            number: true,
            winner: true,
            ctScore: true,
            tScore: true,
            ctEquipVal: true,
            tEquipVal: true,
            ctMoney: true,
            tMoney: true,
            buyType_CT: true,
            players: { select: { steamId: true, equipValue: true, money: true } },
            kills: { select: { victimSteamId: true, tick: true } },
          },
          orderBy: { number: "asc" },
        },
      },
    }),
    loadViewerSide(prisma, session.user.id),
    // Only to tell an old record (read before buying ended) from a final one.
    prisma.shotEvent.groupBy({
      by: ["roundId", "steamId", "weapon"],
      where: {
        round: { matchId, match: { upload: { userId: session.user.id } } },
        weapon: { in: Object.keys(WEAPON_PRICE) },
      },
      _min: { tick: true },
    }),
  ]);
  if (!match) notFound();

  const players = match.players.map((p) => ({ ...p, team: p.team === "T" ? ("T" as const) : ("CT" as const) }));
  const ours = sideOf(players);
  // Nobody picked and nobody of ours: the match screen's first team.
  const team: Side = players.find((p) => p.steamId === player)?.team ?? ours ?? "CT";
  const nameOf = (side: Side) =>
    ours ? t(side === ours ? "raport.ekonomia.we" : "raport.ekonomia.they") : lineupName(players.filter((p) => p.team === side));

  const numberOf = new Map(match.rounds.map((r) => [r.id, r.number]));
  const early = recordedBeforeBuyEnd(
    shots.map((s) => ({ round: numberOf.get(s.roundId) ?? 0, steamId: s.steamId, weapon: s.weapon, tick: s._min.tick ?? 0 })),
    match.rounds.map((r) => ({
      number: r.number,
      firstDeathTick: r.kills.length ? Math.min(...r.kills.map((k) => k.tick)) : null,
      players: r.players,
    }))
  );
  const economy = buildEconomy({
    rounds: match.rounds.map((r) => ({ ...r, died: r.kills.map((k) => k.victimSteamId) })),
    roster: players,
    team,
    early,
  });
  const score = team === "CT" ? [match.scoreCT, match.scoreT] : [match.scoreT, match.scoreCT];

  return (
    <Studio>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-[var(--border)] px-3 py-2 sm:px-5">
        <Link
          href={`/matches/${matchId}`}
          aria-label={t("raport.ekonomia.back")}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--border-hover)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] max-md:h-11 max-md:w-11"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden />
        </Link>
        <h1 className="font-display text-2xl font-bold text-[var(--text-primary)] md:text-[26px]">{t("raport.ekonomia.title")}</h1>
        <p className="font-display text-lg font-semibold text-[var(--text-secondary)]">
          {mapDisplayName(match.map)} <span className="font-mono tabular-nums">{score.join(":")}</span>
        </p>
        {players.length > 0 && (
          <LinkTabs
            label={t("raport.ekonomia.teamPick")}
            className="max-md:mx-0 max-md:basis-full max-md:px-0 md:ml-auto"
            items={[ours ?? "CT", otherSide(ours ?? "CT")].flatMap((side) => {
              const p = players.find((x) => x.team === side);
              return p ? [{ href: `/economy/${matchId}?player=${p.steamId}`, label: nameOf(side), active: side === team }] : [];
            })}
          />
        )}
      </header>
      {economy.rounds.some((r) => r.us) ? (
        <EconomyView
          matchId={matchId}
          economy={economy}
          breaks={economyBreaks(economy.rounds, new Map(match.rounds.map((r) => [r.number, r.kills.map((k) => k.victimSteamId)])), early)}
          totals={economyTotals(economy.rounds)}
          early={early}
          me={session.user.steamId ?? null}
          names={[nameOf(team), nameOf(otherSide(team))]}
        />
      ) : (
        <EmptyState icon={DollarSign} title={t("raport.ekonomia.noData")} description={t("raport.ekonomia.noDataText")} />
      )}
    </Studio>
  );
}
