import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getServerSession } from "next-auth";
import { ArrowLeft, ArrowRightLeft, Play, Repeat2, UserX, Users } from "lucide-react";
import { authOptions } from "@/lib/auth";
import { RadarComparisonChart, RecentFormChart } from "@/components/charts/lazy-charts";
import { Panel, PanelGroup, Studio } from "@/components/studio";
import { EmptyState, InfoPopover, LinkTabs, buttonVariants } from "@/components/ui";
import type { Locale } from "@/lib/i18n/config";
import { getT } from "@/lib/i18n/server";
import type { TFunction } from "@/lib/i18n/translate";
import { compareStats, summarizeShared, type CompareRow, type Side } from "@/lib/match/compare";
import { bestRound, duoFacts, duoTraits, openingFact, type DuoTrait } from "@/lib/match/duo";
import { cn } from "@/lib/utils/cn";
import { formatDate, formatShortDate } from "@/lib/utils/formatters";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { normalizeStat } from "@/lib/utils/normalize-stat";
import { weaponLabel } from "@/lib/utils/weapons";
import { fmtNumber, matchesLabel } from "../../../compare-ui";
import { loadCompareMatches, loadCrowd, loadPair, loadShared, type PlayerRow, type SharedMatchView } from "../../../load";
import { PLAYER_COLORS } from "../../../player-colors";
import { averages } from "./averages";
import { DuoRounds, type DuoMatch } from "./duo-rounds";
import { MapBreakdown } from "./map-breakdown";
import type { RadarDataPoint } from "./radar-chart";
import { PairStats } from "./pair-stats";

const TABS = { stats: "tabStats", maps: "tabMaps", form: "tabForm", radar: "tabRadar" } as const;
type Tab = keyof typeof TABS;
/** Latest matches on the form chart. */
const FORM_MATCHES = 5;

/** Proven advantages named in the header. */
const TRAIT_STATS = 2;

/** Stats above "The rest"; more of them when there are no shared rounds above. */
const STATS_SHOWN = 6;
const STATS_SHOWN_ALONE = 10;

/** Panel ids. */
const SHARED = "porownanie.mecze";
const STATS = "porownanie.liczby";

interface Props {
  params: Promise<{ steamId1: string; steamId2: string }>;
  searchParams: Promise<{ tab?: string }>;
}

export default async function ComparisonPage({ params, searchParams }: Props) {
  const [{ steamId1, steamId2 }, query, { t, locale }, session] = await Promise.all([
    params,
    searchParams,
    getT(),
    getServerSession(authOptions),
  ]);
  const userId = session?.user?.id;
  if (!userId) notFound();
  const tab: Tab = query.tab && query.tab in TABS ? (query.tab as Tab) : "stats";

  const { a, b } = await loadPair(userId, steamId1, steamId2);
  const same = steamId1 === steamId2;
  if (same || a.length === 0 || b.length === 0) {
    const known = a[0] ?? b[0];
    return (
      <div className="space-y-4">
        <TopBar t={t} />
        <EmptyState
          icon={same && known ? Users : UserX}
          title={t(same && known ? "raport.porownanie.samePlayer" : "raport.porownanie.noPlayer")}
          description={
            same && known
              ? t("raport.porownanie.samePlayerText", { name: known.name })
              : t("raport.porownanie.noPlayerText")
          }
          action={
            <Link href={known ? `/compare?p1=${known.steamId}` : "/compare"} className={buttonVariants({ variant: "primary" })}>
              {t("raport.porownanie.pickOther")}
            </Link>
          }
        />
      </div>
    );
  }

  const names: [string, string] = [a[0].name, b[0].name];
  const [shared, statsA, statsB, crowd] = await Promise.all([
    loadShared(a, b),
    loadCompareMatches(a),
    loadCompareMatches(b),
    tab === "stats" ? loadCrowd(a, b) : null,
  ]);
  const base = `/compare/${steamId1}/vs/${steamId2}`;
  const rows = compareStats(statsA, statsB);
  const certain = rows.filter((r) => r.group === "a" || r.group === "b");
  const played = shared.flatMap((m) => (m.detail ? [{ id: m.id, map: m.map, opponents: m.opponents, halves: m.detail.halves }] : []));
  const facts = duoFacts(played);
  const traits = duoTraits(facts);

  const best = (side: Side): BestLink | null => {
    const round = bestRound(played, side);
    if (!round) return null;
    const { id, map } = played[round.match];
    return {
      href: `/replay/${id}?round=${round.nr}&player=${side === "a" ? steamId1 : steamId2}`,
      where: played.length > 1 ? `${mapDisplayName(map)} R${round.nr}` : `R${round.nr}`,
      kills: round.kills,
    };
  };

  return (
    <Studio>
      <TopBar t={t} swapHref={`/compare/${steamId2}/vs/${steamId1}${tab === "stats" ? "" : `?tab=${tab}`}`} />

      <div className="grid grid-cols-2 items-start gap-x-4 gap-y-3 border-b border-[var(--border)] px-3 pb-4 pt-2 sm:px-5 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <PlayerHead rows={a} side="a" changeHref={`/compare?p2=${steamId2}`} line={traitLine("a", certain, traits, t)} best={best("a")} t={t} locale={locale} />
        <Versus shared={shared} names={names} t={t} />
        <PlayerHead rows={b} side="b" changeHref={`/compare?p1=${steamId1}`} line={traitLine("b", certain, traits, t)} best={best("b")} t={t} locale={locale} />
      </div>

      <PanelGroup panels={shared.length > 0 ? [SHARED, STATS] : [STATS]}>
        {shared.length > 0 && (
          <DuoRounds
            id={SHARED}
            matches={shared.map((m) => duoMatch(m, locale))}
            a={{ steamId: steamId1, name: names[0] }}
            b={{ steamId: steamId2, name: names[1] }}
            facts={facts}
            initial={openingFact(facts)}
          />
        )}
        <Panel id={STATS} title={t("raport.porownanie.sections")} summary={t("raport.porownanie.certainCount", { n: certain.length })}>
          <LinkTabs
            label={t("raport.porownanie.tabs")}
            className="mx-0 px-1 sm:px-3"
            items={(Object.keys(TABS) as Tab[]).map((key) => ({
              href: key === "stats" ? base : `${base}?tab=${key}`,
              label: t(`raport.porownanie.${TABS[key]}`),
              active: key === tab,
            }))}
          />
          {tab === "stats" && <PairStats rows={rows} crowd={crowd ?? []} names={names} shown={shared.length > 0 ? STATS_SHOWN : STATS_SHOWN_ALONE} t={t} locale={locale} />}
          {tab !== "stats" && (
            <div className="p-3 sm:px-5">
              {tab === "maps" && <MapBreakdown a={a} b={b} names={names} t={t} locale={locale} />}
              {tab === "form" && (
                <>
                  <p className="mb-3 text-xs text-[var(--text-tertiary)]">{t("raport.porownanie.formHint", { n: FORM_MATCHES })}</p>
                  <RecentFormChart player1Name={names[0]} player2Name={names[1]} player1Form={form(a)} player2Form={form(b)} />
                </>
              )}
              {tab === "radar" && <RadarComparisonChart player1Name={names[0]} player2Name={names[1]} data={radar(a, b, t, locale)} />}
            </div>
          )}
        </Panel>
      </PanelGroup>
    </Studio>
  );
}

/** What sets a player apart in one line: proven advantages first, else what he did more often in the shared rounds. */
function traitLine(side: Side, certain: CompareRow[], traits: Record<Side, DuoTrait | null>, t: TFunction): ReactNode {
  const wins = certain.filter((r) => r.group === side).slice(0, TRAIT_STATS);
  if (wins.length > 0) return t("raport.porownanie.surely", { list: wins.map((r) => t(`raport.porownanie.stat.${r.key}`)).join(", ") });
  const trait = traits[side];
  if (!trait) return null;
  return (
    <>
      {t(`raport.porownanie.trait.${trait.key}`)}{" "}
      <span className="whitespace-nowrap font-mono text-[0.92em] tabular-nums text-[var(--text-secondary)]">
        <span style={{ color: PLAYER_COLORS.p1 }}>{trait.a}</span>:<span style={{ color: PLAYER_COLORS.p2 }}>{trait.b}</span>
      </span>
    </>
  );
}

/** Way into the replay of a player's biggest round. */
interface BestLink {
  href: string;
  /** "Nuke R1", or "R1" when they shared one match. */
  where: string;
  kills: number;
}

const duoMatch = (m: SharedMatchView, locale: Locale): DuoMatch => ({
  id: m.id,
  map: m.map,
  mapName: mapDisplayName(m.map),
  date: formatShortDate(m.date),
  score: m.score,
  opponents: m.opponents,
  rating: { a: fmtNumber(locale, m.a.rating, 2), b: fmtNumber(locale, m.b.rating, 2) },
  halves: m.detail?.halves ?? null,
  duels: (m.detail?.duels ?? []).map((d) => ({ ...d, weapon: weaponLabel(d.weapon) })),
});

function TopBar({ t, swapHref }: { t: TFunction; swapHref?: string }) {
  const icon = "flex h-11 w-11 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)]";
  return (
    <header className={cn("flex items-center gap-1", swapHref && "border-b border-[var(--border)] px-3 sm:px-5")}>
      <Link href="/compare" aria-label={t("raport.porownanie.back")} title={t("raport.porownanie.back")} className={cn(icon, "-ml-3")}>
        <ArrowLeft className="h-5 w-5" aria-hidden />
      </Link>
      <h1 className="font-display text-xl font-bold text-[var(--text-primary)]">{t("raport.porownanie.title")}</h1>
      {swapHref && (
        <Link href={swapHref} aria-label={t("raport.porownanie.swap")} title={t("raport.porownanie.swap")} className={cn(icon, "-mr-3 ml-auto")}>
          <ArrowRightLeft className="h-[18px] w-[18px]" aria-hidden />
        </Link>
      )}
    </header>
  );
}

function PlayerHead({ rows, side, changeHref, line, best, t, locale }: {
  rows: PlayerRow[];
  side: Side;
  changeHref: string;
  /** What sets the player apart. */
  line: ReactNode;
  best: BestLink | null;
  t: TFunction;
  locale: Locale;
}) {
  const { rating, kd } = averages(rows);
  const { steamId, name } = rows[0];
  const right = side === "b";
  const focus = "focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)]";
  return (
    <div className={cn("flex min-w-0 flex-col", right && "items-end text-right md:order-3")}>
      <div className={cn("flex max-w-full items-center", right && "flex-row-reverse")}>
        <Link
          href={`/players/${steamId}`}
          className={cn("flex min-h-11 min-w-0 items-center rounded font-display text-2xl font-bold hover:underline md:text-[34px] md:leading-tight", focus)}
          style={{ color: PLAYER_COLORS[right ? "p2" : "p1"] }}
        >
          <span className="truncate">{name}</span>
        </Link>
        <Link
          href={changeHref}
          aria-label={t("raport.porownanie.change", { name })}
          title={t("raport.porownanie.change", { name })}
          className={cn("flex h-11 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--text-tertiary)] transition-colors hover:text-[var(--text-primary)]", focus)}
        >
          <Repeat2 className="h-4 w-4" aria-hidden />
        </Link>
      </div>
      <p className={cn("-mt-0.5 flex flex-wrap gap-x-3 text-[13px] text-[var(--text-tertiary)]", right && "justify-end")}>
        {([["rating", rating], ["kd", kd]] as const).map(([key, value]) => (
          <span key={key} className="whitespace-nowrap">
            {t(`raport.porownanie.${key}`)} <b className="font-mono font-semibold tabular-nums text-[var(--text-secondary)]">{fmtNumber(locale, value, 2)}</b>
          </span>
        ))}
        <span className="whitespace-nowrap">{matchesLabel(t, locale, rows.length)}</span>
      </p>
      {line && <p className="mt-2 font-display text-[15px] font-semibold leading-snug text-[var(--text-primary)] md:text-lg">{line}</p>}
      {best && (
        <Link
          href={best.href}
          prefetch={false}
          className={cn("group/best mt-1.5 flex min-h-8 items-center gap-2 rounded text-[13px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] pointer-coarse:min-h-11", focus)}
        >
          <span className="max-md:sr-only">{t("raport.porownanie.bestRound")}</span>
          <span className="flex h-7 items-center gap-1.5 rounded-md bg-[var(--accent-muted)] px-2 font-mono text-xs text-[var(--text-secondary)] group-hover/best:bg-[var(--accent)] group-hover/best:text-[var(--on-accent)]">
            <Play className="h-3 w-3 fill-current text-[var(--accent)] group-hover/best:text-[var(--on-accent)]" aria-hidden />
            {best.where} <b className="font-semibold text-[var(--text-primary)] group-hover/best:text-[var(--on-accent)]">{best.kills}K</b>
          </span>
        </Link>
      )}
    </div>
  );
}

/** The one big number: their duels when they met as opponents, else the kills of both in the matches they shared. */
function Versus({ shared, names, t }: { shared: SharedMatchView[]; names: [string, string]; t: TFunction }) {
  const wrap = (children: ReactNode) => (
    <div className="col-span-2 flex flex-col items-center text-center max-md:order-3 max-md:border-t max-md:border-[var(--border)] max-md:pt-3 md:order-2 md:col-span-1 md:self-center md:px-2">
      {children}
    </div>
  );
  if (shared.length === 0) {
    return wrap(<p className="font-display text-[15px] font-semibold text-[var(--text-secondary)]">{t("raport.porownanie.noShared")}</p>);
  }
  const s = summarizeShared(shared);
  const kills = (side: Side) => shared.reduce((sum, m) => sum + m[side].kills, 0);
  const score = s.opponents ? s.duels : { a: kills("a"), b: kills("b") };
  return wrap(
    <>
      <p className="text-[13px] text-[var(--text-secondary)]">{t(s.opponents ? "raport.porownanie.duels" : "raport.porownanie.kills")}</p>
      <p className="grid grid-cols-[1fr_auto_1fr] gap-3 font-mono text-[46px] font-bold leading-[1.1] tracking-[-0.03em] tabular-nums">
        <span className="text-right" style={{ color: PLAYER_COLORS.p1 }}>{score.a}</span>
        <span className="font-normal text-[var(--text-tertiary)]">:</span>
        <span className="text-left" style={{ color: PLAYER_COLORS.p2 }}>{score.b}</span>
      </p>
      <div className="flex items-center gap-1 text-[13px] text-[var(--text-secondary)]">
        {s.winner ? (
          <span>
            {s.matches === 1 ? t("raport.porownanie.betterOne") : t("raport.porownanie.betterMore", { n: s.better[s.winner], of: s.matches })}{" "}
            <b className="inline-block max-w-[9rem] truncate align-bottom font-semibold text-[var(--text-primary)]">{names[s.winner === "a" ? 0 : 1]}</b>
          </span>
        ) : (
          <span>{t("raport.porownanie.even")}</span>
        )}
        <InfoPopover label={t("raport.porownanie.infoLabel")}>{t("raport.porownanie.betterInfo")}</InfoPopover>
      </div>
    </>
  );
}

const form = (rows: PlayerRow[]) =>
  rows
    .slice(0, FORM_MATCHES)
    .reverse()
    .map((r) => ({ date: formatDate(r.match.date), hltv: r.hltvRating, map: mapDisplayName(r.match.map) }));

function radar(a: PlayerRow[], b: PlayerRow[], t: TFunction, locale: Locale): RadarDataPoint[] {
  const [s1, s2] = [averages(a), averages(b)];
  const point = (stat: string, range: string, v1: number | null, v2: number | null, digits: number, unit = ""): RadarDataPoint => {
    const raw = (v: number | null) => (v == null ? "–" : `${fmtNumber(locale, v, digits)}${unit}`);
    return { stat, player1: normalizeStat(range, v1 ?? 0), player2: normalizeStat(range, v2 ?? 0), raw1: raw(v1), raw2: raw(v2) };
  };
  return [
    point(t("raport.porownanie.kd"), "kd", s1.kd, s2.kd, 2),
    point(t("raport.porownanie.adr"), "adr", s1.adr, s2.adr, 1),
    point(t("raport.porownanie.rating"), "hltv", s1.rating, s2.rating, 2),
    point(t("raport.porownanie.hs"), "hsPercent", s1.hs, s2.hs, 0, "%"),
    point(t("raport.porownanie.clutch"), "clutchWinPercent", s1.clutch, s2.clutch, 0, "%"),
    point(t("raport.porownanie.entry"), "firstKillsPerMatch", s1.firstKills, s2.firstKills, 1),
  ];
}
