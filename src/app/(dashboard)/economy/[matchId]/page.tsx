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
import { mapDisplayName } from "@/lib/utils/mapNames";
import type { Side } from "@/lib/utils/sideSplit";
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

  const [match, shots] = await Promise.all([
    prisma.match.findFirst({
      where: { id: matchId, upload: { userId: session.user.id } },
      select: {
        map: true,
        scoreCT: true,
        scoreT: true,
        players: { select: { steamId: true, name: true, team: true }, orderBy: { kills: "desc" } },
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

  const me = match.players.find((p) => p.steamId === session.user.steamId);
  const focus = match.players.find((p) => p.steamId === player) ?? me; // nobody: the match screen's first team
  const team: Side = focus?.team === "T" ? "T" : "CT";
  const own = me?.team === team;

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
    roster: match.players,
    team,
    early,
  });
  const score = team === "CT" ? [match.scoreCT, match.scoreT] : [match.scoreT, match.scoreCT];
  const best = (side: Side) => match.players.find((p) => p.team === side);
  // The same names as on the match screen; a player of the team in the tooltip tells which is which.
  const nameOf = (side: Side) => t(side === "CT" ? "raport.mecz.teamA" : "raport.mecz.teamB");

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
        {!me && match.players.length > 0 && (
          <LinkTabs
            label={t("raport.ekonomia.teamPick")}
            className="max-md:mx-0 max-md:basis-full max-md:px-0 md:ml-auto"
            items={(["CT", "T"] as const).flatMap((side) => {
              const p = best(side);
              return p ? [{ href: `/economy/${matchId}?player=${p.steamId}`, label: <span title={p.name}>{nameOf(side)}</span>, active: side === team }] : [];
            })}
          />
        )}
      </header>
      {economy.rounds.some((r) => r.us) ? (
        <EconomyView
          key={team}
          matchId={matchId}
          economy={economy}
          breaks={economyBreaks(economy.rounds, new Map(match.rounds.map((r) => [r.number, r.kills.map((k) => k.victimSteamId)])), early)}
          totals={economyTotals(economy.rounds)}
          early={early}
          me={me?.steamId ?? null}
          names={
            own
              ? [t("raport.ekonomia.we"), t("raport.ekonomia.they")]
              : me
                ? [t("raport.ekonomia.they"), t("raport.ekonomia.we")]
                : [nameOf(team), nameOf(team === "CT" ? "T" : "CT")]
          }
        />
      ) : (
        <EmptyState icon={DollarSign} title={t("raport.ekonomia.noData")} description={t("raport.ekonomia.noDataText")} />
      )}
    </Studio>
  );
}
