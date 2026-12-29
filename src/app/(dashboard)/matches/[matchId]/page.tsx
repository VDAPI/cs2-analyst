import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getServerSession } from "next-auth";
import { ArrowLeft, Clapperboard, ClipboardCheck, Crosshair, DollarSign, Flame, Footprints, Play, Users, type LucideIcon } from "lucide-react";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { ownMatchWhere } from "@/lib/sharing/access";
import { ownScore } from "@/lib/match-score";
import { MapThumb, resultFor, type MatchResult } from "@/components/match";
import { MatchLiveStrip } from "@/components/replay/live/live-strip";
import { Studio } from "@/components/studio";
import { buttonVariants } from "@/components/ui";
import { getFindings, loadLiveStarts } from "@/lib/findings/persist";
import { causeName } from "@/lib/findings/causes";
import { buildSituations, situationHref } from "@/lib/findings/situations";
import { toFindingView } from "@/lib/findings/view";
import type { TFunction } from "@/lib/i18n/format";
import { getT } from "@/lib/i18n/server";
import { buildMatchOverview, liveStartsOf, oppTeam, type RoundView } from "@/lib/match/overview";
import { roundMap } from "@/lib/match/round-map";
import { featuredRound, matchFact } from "@/lib/match/story";
import { lineupName, loadViewerSide } from "@/lib/team/viewer-side";
import { floorLabelAt } from "@/lib/canvas/radar";
import { cn } from "@/lib/utils/cn";
import { formatDate } from "@/lib/utils/formatters";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { radarConfigFor } from "@/lib/utils/maps";
import { RoundTimeline } from "./round-timeline";
import type { RoundExtras } from "./round-panel";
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

/** A lineup is named after a nick, and a nick can be 32 characters long. */
const NICK_MAX = 11;
const shortNick = (name: string) => (name.length > NICK_MAX ? `${name.slice(0, NICK_MAX - 1).trimEnd()}…` : name);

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

  const [match, sideOf] = await Promise.all([
    prisma.match.findFirst({
      where,
      include: {
        upload: { select: { fileUrl: true, demoDeletedAt: true } },
        players: { orderBy: { hltvRating: "desc" } },
        rounds: {
          orderBy: { number: "asc" },
          include: {
            kills: {
              orderBy: { tick: "asc" },
              select: {
                id: true,
                tick: true,
                attackerSteamId: true,
                attackerName: true,
                victimSteamId: true,
                victimName: true,
                weapon: true,
                headshot: true,
                wallbang: true,
                throughSmoke: true,
                noScope: true,
                attackerPosX: true,
                attackerPosY: true,
                attackerPosZ: true,
                victimPosX: true,
                victimPosY: true,
                victimPosZ: true,
              },
            },
            bombs: {
              orderBy: { tick: "asc" },
              select: { tick: true, type: true, playerSteamId: true, site: true, posX: true, posY: true, posZ: true },
            },
            ticks: { select: { id: true } },
          },
        },
      },
    }),
    session?.user?.id ? loadViewerSide(prisma, session.user.id) : null,
  ]);
  if (!match) notFound();

  const me = match.players.find((p) => p.steamId === session?.user?.steamId) ?? null;
  // The viewer's team, also when they coach it; the same rule as on the map screens.
  const ours = sideOf?.(match.players.map((p) => ({ steamId: p.steamId, team: p.team === "T" ? "T" : "CT" }))) ?? null;
  const overview = buildMatchOverview({ ...match, viewerId: me?.steamId ?? null, ourTeam: ours });
  const mine = overview.viewer;
  const views = overview.segments.flatMap((s) => s.rounds);
  const fact = matchFact(views);

  // Rounds analysed before replay data was stored still open while the .dem is on disk.
  const demoOnDisk = !!match.upload?.fileUrl && match.upload.demoDeletedAt == null;
  const replayRounds = match.rounds.filter((x) => demoOnDisk || x.ticks).map((x) => x.number);

  const [own, opp] = ownScore(overview.ownTeam, match.scoreCT, match.scoreT);
  const result = mine ? resultFor(overview.ownTeam, match.scoreCT, match.scoreT) : null;
  // "bobr +4", and just "bobr" where a number stands next to it.
  const lineup = (team: string) => match.players.filter((p) => p.team === team).map((p) => ({ name: shortNick(p.name), kills: p.kills }));
  const sides = [overview.ownTeam, oppTeam(overview)].map(lineup);
  const us: [string, string] = [t("raport.mecz.us"), t("raport.mecz.them")];
  const names: [string, string] = mine ? us : [lineupName(sides[0]), lineupName(sides[1])];
  const shortNames = names.map((n) => n.replace(/ \+\d+$/, "")) as [string, string];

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

  const canReplay = replayRounds.length > 0 || match.rounds.length === 0;
  const tools: { href: string; label: string; icon: LucideIcon; only?: "md" }[] = [
    // A button of its own on a phone.
    ...(canReplay ? [{ href: `/replay/${matchId}`, label: t("raport.mecz.replay"), icon: Play, only: "md" as const }] : []),
    { href: `/matches/${matchId}/team`, label: t("raport.mecz.team"), icon: Users },
    { href: `/economy/${matchId}`, label: t("raport.mecz.economy"), icon: DollarSign },
    { href: `/mechanics/${matchId}`, label: t("raport.mecz.mechanics"), icon: Footprints },
    { href: `/grenades/${matchId}`, label: t("raport.mecz.grenades"), icon: Crosshair },
    { href: `/heatmaps/${matchId}`, label: t("raport.mecz.heatmap"), icon: Flame },
    { href: `/clips?match=${matchId}`, label: t("raport.mecz.clips"), icon: Clapperboard },
  ];

  const requested = Number(r);
  const initialRound = views.some((v) => v.number === requested) ? requested : featuredRound(views, fact);

  const roster = new Set(match.players.map((p) => p.steamId));
  const maps = Object.fromEntries(
    match.rounds.flatMap((x) => {
      const drawn = roundMap(match.map, x, roster);
      return drawn ? [[x.number, drawn]] : [];
    })
  );
  const radar = radarConfigFor(match.map);

  const reportHref = `/report/${matchId}`;
  const extras = loadRoundExtras(matchId, match.tickRate, views, me?.steamId ?? null, t);

  return (
    <>
    {session?.user?.id && (
      <Suspense>
        <MatchLiveStrip prisma={prisma} userId={session.user.id} matchId={matchId} />
      </Suspense>
    )}
    <Studio>
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 border-b border-[var(--border)] px-3 py-2 sm:px-5 @[60rem]/studio:grid-cols-[minmax(max-content,1fr)_minmax(0,auto)_minmax(max-content,1fr)]">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href="/matches"
            aria-label={t("raport.mecz.back")}
            className={buttonVariants({ variant: "secondary", size: "icon", className: "shrink-0 px-0" })}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
          </Link>
          <MapThumb map={match.map} size="lg" className="max-md:hidden" />
          <div className="min-w-0">
            <h1 className="truncate font-display text-xl font-semibold leading-tight">{mapDisplayName(match.map)}</h1>
            <div
              title={match.server ? t("raport.mecz.server", { name: match.server }) : undefined}
              className="flex items-center gap-1.5 whitespace-nowrap text-[13px] text-[var(--text-secondary)]"
            >
              {formatDate(match.date)}
              {match.duration > 0 && (
                <span className="font-mono">· {t("raport.mecz.minutes", { n: Math.round(match.duration / 60) })}</span>
              )}
            </div>
          </div>
        </div>

        <div className="order-first col-span-2 text-center @[60rem]/studio:order-none @[60rem]/studio:col-span-1" data-testid="match-score">
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-sm font-semibold leading-tight md:gap-4">
            {/* Where there is no room a long name takes two lines. */}
            <span className="text-right">{names[0]}</span>
            <span className="font-mono text-[44px] font-bold leading-none tracking-tight tabular-nums">
              {/* Nobody's match: the losing score steps back instead of a win / loss label. */}
              <span className={cn(!mine && own < opp && "text-[var(--text-tertiary)]")}>{own}</span>
              <span className="px-1 text-[var(--text-tertiary)]">:</span>
              <span className={cn(!mine && opp < own && "text-[var(--text-tertiary)]")}>{opp}</span>
            </span>
            <span className={cn("text-left", mine && "text-[var(--text-secondary)]")}>{names[1]}</span>
          </div>
          {(result || fact) && (
            <div className="mt-1 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-[13px]">
              {result && (
                <span className={cn("rounded-md px-2 font-display text-sm font-semibold leading-6", RESULT_CLASS[result])}>
                  {t(`raport.mecz.result.${result}`)}
                </span>
              )}
              {fact && (
                <span className="text-[var(--text-secondary)]">
                  {t(`raport.mecz.fact.${fact.kind}`, {
                    team: names[fact.team],
                    n: fact.rounds[1] - fact.rounds[0] + 1,
                    from: fact.from.join(":"),
                    to: fact.to.join(":"),
                  })}
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-4 justify-self-end lg:gap-5">
          {rated && (
            <div className="min-w-0 text-right">
              <p className="flex items-baseline justify-end gap-2 text-xs text-[var(--text-secondary)]">
                {t(me ? "raport.mecz.yourRating" : "raport.mecz.bestRating")}
                <b className="font-mono text-xl font-semibold leading-tight tabular-nums text-[var(--text-primary)]">{rating}</b>
              </p>
              <p className={cn("ml-auto max-w-[84px] truncate text-xs text-[var(--text-tertiary)]", me ? "md:max-w-44" : "md:max-w-36")}>
                {me ? (
                  <>
                    <span className="max-md:hidden">{t("raport.mecz.place", { n: inTeam.indexOf(me) + 1 })}, </span>
                    {t("raport.mecz.placeInMatch", { n: match.players.indexOf(me) + 1 })}
                  </>
                ) : (
                  match.players.filter((p) => p.hltvRating.toFixed(2) === rated.hltvRating.toFixed(2)).map((p) => p.name).join(", ")
                )}
              </p>
            </div>
          )}
          <Link href={reportHref} className={buttonVariants({ variant: "cta", className: "gap-1.5 whitespace-nowrap px-3 max-md:hidden" })}>
            <ClipboardCheck className="h-4 w-4 shrink-0" aria-hidden />
            {t("raport.mecz.report")}
            {me && <Suspense><CostlyCount extras={extras} t={t} /></Suspense>}
          </Link>
        </div>

        <div className="col-span-2 grid grid-cols-2 gap-2 md:hidden">
          <Link href={reportHref} className={buttonVariants({ variant: "cta", className: "gap-1.5 whitespace-nowrap px-2" })}>
            <ClipboardCheck className="h-4 w-4 shrink-0" aria-hidden />
            {t("raport.mecz.report")}
            {me && <Suspense><CostlyCount extras={extras} t={t} /></Suspense>}
          </Link>
          {canReplay ? (
            <Link href={`/replay/${matchId}`} className={buttonVariants({ variant: "secondary", className: "gap-1.5 whitespace-nowrap px-2" })}>
              <Play className="h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden />
              {t("raport.mecz.replay")}
            </Link>
          ) : (
            <span className="inline-flex items-center justify-center text-[13px] text-[var(--text-tertiary)]">{t("raport.mecz.noReplay")}</span>
          )}
        </div>
      </header>

      <nav aria-label={t("raport.mecz.tools")} className="grid grid-cols-3 border-b border-[var(--border)] px-1 sm:px-3 md:flex md:justify-between">
        {tools.map(({ href, label, icon: Icon, only }) => (
          <Link
            key={href}
            href={href}
            className={cn(
              "flex min-h-11 items-center justify-center gap-1.5 rounded-lg text-[13px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none md:min-h-10 md:px-2 lg:px-3 lg:text-sm pointer-coarse:min-h-11",
              only === "md" && "max-md:hidden"
            )}
          >
            <Icon className="h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden />
            {label}
          </Link>
        ))}
        {!canReplay && <span className="inline-flex items-center px-3 text-[13px] text-[var(--text-tertiary)] max-md:hidden">{t("raport.mecz.noReplay")}</span>}
      </nav>

      {views.length > 0 && initialRound != null ? (
        <RoundTimeline
          matchId={matchId}
          segments={overview.segments}
          names={names}
          shortNames={shortNames}
          ours={mine}
          viewerId={me?.steamId ?? null}
          tickRate={match.tickRate}
          replayRounds={replayRounds}
          initialRound={initialRound}
          fact={fact}
          maps={maps}
          radarImage={radar?.radarImage ?? null}
          floorLabel={floorLabelAt(radar)}
          extras={extras}
        />
      ) : (
        <p className="border-b border-[var(--border)] px-3 py-4 text-sm text-[var(--text-secondary)] sm:px-5">{t("raport.mecz.noRounds")}</p>
      )}

      <ScoreboardTable
        matchId={matchId}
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

/** How many costly mistakes wait in the report. Nothing to count, nothing shown. */
async function CostlyCount({ extras, t }: { extras: Promise<RoundExtras>; t: TFunction }) {
  const n = Object.values((await extras).situations).flat().length;
  if (n === 0) return null;
  return (
    <span title={t("raport.mecz.costlyCount", { n })} className="rounded bg-[var(--on-accent)] px-1.5 font-mono text-xs leading-5 text-[var(--accent-2)]">
      {n}
      <span className="sr-only"> {t("raport.mecz.mySituations")}</span>
    </span>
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
