import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getServerSession } from "next-auth";
import { ArrowLeft, Clapperboard, ClipboardCheck, Crosshair, DollarSign, Flame, Footprints, Play, Users } from "lucide-react";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { ownMatchWhere } from "@/lib/sharing/access";
import { ownScore } from "@/lib/match-score";
import { MapThumb, resultFor, type MatchResult } from "@/components/match";
import { MatchLiveStrip } from "@/components/replay/live/live-strip";
import { Studio } from "@/components/studio";
import { InfoPopover, buttonVariants } from "@/components/ui";
import { getFindings, loadLiveStarts } from "@/lib/findings/persist";
import { causeName } from "@/lib/findings/causes";
import { buildSituations, situationHref } from "@/lib/findings/situations";
import { toFindingView } from "@/lib/findings/view";
import type { TFunction } from "@/lib/i18n/format";
import { getT } from "@/lib/i18n/server";
import { buildMatchOverview, liveStartsOf, oppTeam, type RoundView } from "@/lib/match/overview";
import { cn } from "@/lib/utils/cn";
import { formatDate } from "@/lib/utils/formatters";
import { mapDisplayName } from "@/lib/utils/mapNames";
import type { Side } from "@/lib/utils/sideSplit";
import { RoundTimeline } from "./round-timeline";
import type { RoundExtras } from "./round-panel";
import { SideTag } from "./side-tag";
import { ScoreboardTable, type ScoreboardPlayer } from "./scoreboard-table";

interface Props {
  params: Promise<{ matchId: string }>;
  searchParams: Promise<{ r?: string }>;
}

const RESULT_CLASS: Record<MatchResult, string> = {
  W: "bg-[var(--accent-2-muted)] text-[var(--accent-2)]",
  L: "bg-[var(--surface-4)] text-[var(--text-primary)]",
  D: "bg-[var(--surface-3)] text-[var(--text-secondary)]",
};

export default async function MatchDetailPage({ params, searchParams }: Props) {
  const [{ matchId }, { r }, session, { t, locale }] = await Promise.all([
    params,
    searchParams,
    getServerSession(authOptions),
    getT(),
  ]);

  // The uploader's own match (admins may open any; share links use /s/[token]).
  const where = await ownMatchWhere(matchId, { allowAdmin: true });
  if (!where) notFound();

  const match = await prisma.match.findFirst({
    where,
    include: {
      upload: { select: { fileUrl: true, demoDeletedAt: true } },
      players: { orderBy: { hltvRating: "desc" } },
      rounds: {
        orderBy: { number: "asc" },
        include: {
          kills: { orderBy: { tick: "asc" } },
          bombs: { orderBy: { tick: "asc" } },
          ticks: { select: { id: true } },
        },
      },
    },
  });
  if (!match) notFound();

  const me = match.players.find((p) => p.steamId === session?.user?.steamId) ?? null;
  const overview = buildMatchOverview({ ...match, viewerId: me?.steamId ?? null });
  const views = overview.segments.flatMap((s) => s.rounds);

  // Rounds analysed before replay data was stored still open while the .dem is on disk.
  const demoOnDisk = !!match.upload?.fileUrl && match.upload.demoDeletedAt == null;
  const replayRounds = match.rounds.filter((x) => demoOnDisk || x.ticks).map((x) => x.number);

  const [own, opp] = ownScore(overview.ownTeam, match.scoreCT, match.scoreT);
  const result = me ? resultFor(me.team, match.scoreCT, match.scoreT) : null;
  const names: [string, string] = me
    ? [t("raport.mecz.us"), t("raport.mecz.them")]
    : [t("raport.mecz.teamA"), t("raport.mecz.teamB")];

  // Halves, then every overtime as one.
  const overtimes = overview.segments.filter((s) => s.kind === "overtime");
  const scoreParts: { side: Side | null; score: [number, number] }[] = overview.segments.filter((s) => s.kind === "half");
  if (overtimes.length > 0)
    scoreParts.push({ side: null, score: [0, 1].map((i) => overtimes.reduce((n, s) => n + s.score[i], 0)) as [number, number] });

  // Players come ordered by rating, so a place is a position in the list.
  const best = match.players[0];
  const rated = me ?? best;
  const inTeam = match.players.filter((p) => p.team === rated?.team);
  const rating = rated?.hltvRating.toLocaleString(locale === "en" ? "en-US" : "pl-PL", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  const specials = new Map<string, { wallbangs: number; smokeKills: number }>();
  for (const k of match.rounds.flatMap((x) => x.kills)) {
    const s = specials.get(k.attackerSteamId) ?? { wallbangs: 0, smokeKills: 0 };
    if (k.wallbang) s.wallbangs++;
    if (k.throughSmoke) s.smokeKills++;
    specials.set(k.attackerSteamId, s);
  }
  const teamRows = (team: string): ScoreboardPlayer[] =>
    match.players
      .filter((p) => p.team === team)
      .map((p) => ({
        steamId: p.steamId,
        name: p.name,
        kills: p.kills,
        deaths: p.deaths,
        assists: p.assists,
        adr: p.adr,
        rating: p.hltvRating,
        hsPercent: p.hsPercent,
        firstKills: p.firstKills,
        firstDeaths: p.firstDeaths,
        tradedDeaths: overview.tradedDeaths[p.steamId] ?? 0,
        wallbangs: specials.get(p.steamId)?.wallbangs ?? 0,
        smokeKills: specials.get(p.steamId)?.smokeKills ?? 0,
      }));

  const tools = [
    { href: `/matches/${matchId}/team`, label: t("raport.mecz.team"), icon: Users },
    { href: `/economy/${matchId}`, label: t("raport.mecz.economy"), icon: DollarSign },
    { href: `/mechanics/${matchId}`, label: t("raport.mecz.mechanics"), icon: Footprints },
    { href: `/grenades/${matchId}`, label: t("raport.mecz.grenades"), icon: Crosshair },
    { href: `/heatmaps/${matchId}`, label: t("raport.mecz.heatmap"), icon: Flame },
    { href: `/clips?match=${matchId}`, label: t("raport.mecz.clips"), icon: Clapperboard },
  ];

  const requested = Number(r);
  const initialRound = views.some((v) => v.number === requested) ? requested : views[0]?.number ?? null;

  return (
    <>
    {session?.user?.id && (
      <Suspense>
        <MatchLiveStrip prisma={prisma} userId={session.user.id} matchId={matchId} />
      </Suspense>
    )}
    <Studio>
      <header className="grid items-center gap-4 border-b border-[var(--border)] px-3 py-3 sm:px-5 md:grid-cols-[auto_minmax(0,1fr)_auto]">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href="/matches"
            aria-label={t("raport.mecz.back")}
            className={buttonVariants({ variant: "secondary", size: "icon", className: "shrink-0 px-0" })}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
          </Link>
          <MapThumb map={match.map} size="lg" />
          <div className="min-w-0">
            <h1 className="truncate font-display text-xl font-semibold leading-tight">{mapDisplayName(match.map)}</h1>
            <div className="flex items-center gap-1.5 whitespace-nowrap text-[13px] text-[var(--text-secondary)]">
              {formatDate(match.date)}
              {match.duration > 0 && (
                <span className="font-mono">· {t("raport.mecz.minutes", { n: Math.round(match.duration / 60) })}</span>
              )}
              {match.server && (
                <InfoPopover label={t("raport.mecz.aboutMatch")} className="ml-1">
                  {t("raport.mecz.server", { name: match.server })}
                </InfoPopover>
              )}
            </div>
          </div>
        </div>

        <div className="text-center max-md:order-first" data-testid="match-score">
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-sm font-semibold leading-tight md:gap-4">
            <span className="text-right md:whitespace-nowrap">{names[0]}</span>
            <span className="font-mono text-[44px] font-bold leading-none tracking-tight tabular-nums">
              {/* Nobody's match: the losing score steps back instead of a win / loss label. */}
              <span className={cn(!me && own < opp && "text-[var(--text-tertiary)]")}>{own}</span>
              <span className="px-1 text-[var(--text-tertiary)]">:</span>
              <span className={cn(!me && opp < own && "text-[var(--text-tertiary)]")}>{opp}</span>
            </span>
            <span className="text-left text-[var(--text-secondary)]">{names[1]}</span>
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
            {result && (
              <span className={cn("rounded-md px-2.5 py-0.5 font-display text-sm font-semibold", RESULT_CLASS[result])}>
                {t(`raport.mecz.result.${result}`)}
              </span>
            )}
            {scoreParts.length > 1 &&
              scoreParts.map((s) => (
                <span key={s.side ?? "overtime"} className="inline-flex items-center gap-1.5 text-[13px] text-[var(--text-secondary)]">
                  {s.side ? <SideTag side={s.side} /> : t("raport.mecz.overtime")}
                  <b className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">
                    {s.score[0]}:{s.score[1]}
                  </b>
                </span>
              ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 max-md:flex-col max-md:items-stretch md:justify-end lg:gap-6">
          {rated && (
            <div className="max-md:flex max-md:items-baseline max-md:gap-2">
              <p className="text-xs text-[var(--text-secondary)]">
                {t(me ? "raport.mecz.yourRating" : "raport.mecz.bestRating")}
              </p>
              <p className="font-mono text-2xl font-semibold leading-tight tabular-nums">{rating}</p>
              <p className="max-w-40 truncate text-xs text-[var(--text-tertiary)] max-md:ml-auto max-md:max-w-none">
                {me
                  ? t("raport.mecz.place", { team: inTeam.indexOf(me) + 1, match: match.players.indexOf(me) + 1 })
                  : match.players.filter((p) => p.hltvRating.toFixed(2) === rated.hltvRating.toFixed(2)).map((p) => p.name).join(", ")}
              </p>
            </div>
          )}
          <div className="grid shrink-0 grid-cols-2 gap-2 md:w-[164px] md:grid-cols-1">
            <Link href={`/report/${matchId}`} className={buttonVariants({ variant: "cta", className: "gap-1.5 whitespace-nowrap px-2" })}>
              <ClipboardCheck className="h-4 w-4 shrink-0" aria-hidden />
              {t("raport.mecz.report")}
            </Link>
            {replayRounds.length > 0 || match.rounds.length === 0 ? (
              <Link href={`/replay/${matchId}`} className={buttonVariants({ variant: "primary", className: "gap-1.5 whitespace-nowrap px-2" })}>
                <Play className="h-4 w-4 shrink-0" aria-hidden />
                {t("raport.mecz.replay")}
              </Link>
            ) : (
              <span className="inline-flex min-h-10 items-center justify-center text-[13px] text-[var(--text-tertiary)]">
                {t("raport.mecz.noReplay")}
              </span>
            )}
          </div>
        </div>
      </header>

      <nav
        aria-label={t("raport.mecz.tools")}
        className="grid grid-cols-3 border-b border-[var(--border)] px-1 sm:px-3 md:grid-cols-6"
      >
        {tools.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className="flex min-h-11 items-center justify-center gap-1.5 rounded-lg text-[13px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none md:text-sm"
          >
            <Icon className="h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden />
            {label}
          </Link>
        ))}
      </nav>

      {views.length > 0 && initialRound != null ? (
        <RoundTimeline
          matchId={matchId}
          segments={overview.segments}
          names={names}
          viewerId={me?.steamId ?? null}
          tickRate={match.tickRate}
          replayRounds={replayRounds}
          initialRound={initialRound}
          extras={loadRoundExtras(matchId, match.tickRate, views, me?.steamId ?? null, t)}
        />
      ) : (
        <p className="border-b border-[var(--border)] px-3 py-4 text-sm text-[var(--text-secondary)] sm:px-5">{t("raport.mecz.noRounds")}</p>
      )}

      <ScoreboardTable
        teams={[
          { name: names[0], score: own, players: teamRows(overview.ownTeam) },
          { name: names[1], score: opp, players: teamRows(oppTeam(overview)) },
        ]}
        viewerId={me?.steamId ?? null}
        bestRating={best?.hltvRating.toLocaleString(locale === "en" ? "en-US" : "pl-PL", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) ?? null}
      />
    </Studio>
    </>
  );
}

/**
 * The game clock of every round and the viewer's costly situations. Streamed
 * after the page: an old match may have to rebuild its findings first.
 */
async function loadRoundExtras(
  matchId: string,
  tickRate: number,
  rounds: RoundView[],
  viewerId: string | null,
  t: TFunction
): Promise<RoundExtras> {
  try {
    const findings = (await getFindings(prisma, matchId)).map(toFindingView);
    const starts = liveStartsOf(findings, tickRate);
    const missing = rounds.filter((x) => x.events.length > 0 && !starts.has(x.number)).map((x) => x.number);
    if (missing.length > 0) {
      const { startOf } = await loadLiveStarts(prisma, matchId, missing);
      for (const [n, tick] of startOf) starts.set(n, tick);
    }
    const situations: RoundExtras["situations"] = {};
    if (viewerId) {
      const kills = rounds.flatMap((x) =>
        x.events.flatMap((e) =>
          e.kind === "kill"
            ? {
                ...e,
                roundNumber: x.number,
                victimSteamId: e.victim.steamId,
                attackerSteamId: e.attacker?.steamId ?? "",
                attackerName: e.attacker?.name ?? "",
              }
            : []
        )
      );
      const plants = new Map(rounds.flatMap((x) => (x.plantTick == null ? [] : [[x.number, x.plantTick] as const])));
      for (const s of buildSituations(findings, { tickRate, kills, plants }, viewerId).costly)
        (situations[s.round] ??= []).push({
          key: s.key,
          href: situationHref(matchId, viewerId, s.key),
          name: t(causeName(s.main)),
          tick: s.tick,
        });
    }
    return { liveStarts: Object.fromEntries(starts), situations };
  } catch (err) {
    // The kill feed works without the clock; the rest of the page is already out.
    console.error("[match] round extras failed", err);
    return { liveStarts: {}, situations: {} };
  }
}
