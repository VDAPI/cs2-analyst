import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getServerSession } from "next-auth";
import { ArrowLeft, ArrowRightLeft, Play, UserRoundSearch, UserX, Users } from "lucide-react";
import { authOptions } from "@/lib/auth";
import { RadarComparisonChart, RecentFormChart } from "@/components/charts/lazy-charts";
import { Panel, PanelGroup, Studio } from "@/components/studio";
import { EmptyState, InfoPopover, LinkTabs, buttonVariants } from "@/components/ui";
import type { Locale } from "@/lib/i18n/config";
import { getT } from "@/lib/i18n/server";
import { pluralForm, type TFunction } from "@/lib/i18n/translate";
import { compareStats, summarizeShared, type CompareRow, type SharedSummary, type Side } from "@/lib/match/compare";
import { bestRound, summarizeDuo, type DuoSummary } from "@/lib/match/duo";
import { cn } from "@/lib/utils/cn";
import { formatShortDate } from "@/lib/utils/formatters";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { normalizeStat } from "@/lib/utils/normalize-stat";
import { weaponLabel } from "@/lib/utils/weapons";
import { fmtNumber, matchesLabel } from "../../../compare-ui";
import { loadCompareMatches, loadCrowd, loadPair, loadShared, type PlayerRow, type SharedMatchView } from "../../../load";
import { PLAYER_COLORS } from "../../../player-colors";
import { averages } from "./averages";
import { DuoRounds, type DuoMatch } from "./duo-rounds";
import { MapBreakdown } from "./map-breakdown";
import { MarkButton, MarkProvider } from "./mark";
import type { RadarDataPoint } from "./radar-chart";
import { PairStats } from "./pair-stats";

const TABS = { stats: "tabStats", maps: "tabMaps", form: "tabForm", radar: "tabRadar" } as const;
type Tab = keyof typeof TABS;
/** Latest matches on the form chart. */
const FORM_MATCHES = 5;
/** A trend or an average shape of one or two matches says nothing. */
const TREND_MATCHES = 3;

/** Stats that measure the same thing: how much a player gets done. */
const OUTPUT: ReadonlySet<CompareRow["key"]> = new Set(["kills", "adr"]);

/** Stats above "The rest"; more of them when there are no shared rounds above. */
const STATS_SHOWN = 6;
/** With nothing certain the rows only show how close they are. */
const STATS_SHOWN_EVEN = 2;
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
  const tabs = (Object.keys(TABS) as Tab[]).filter((key) => key === "stats" || key === "maps" || Math.min(a.length, b.length) >= TREND_MATCHES);
  const tab = tabs.find((key) => key === query.tab) ?? "stats";
  const [shared, statsA, statsB, crowd] = await Promise.all([
    loadShared(a, b),
    loadCompareMatches(a),
    loadCompareMatches(b),
    tab === "stats" ? loadCrowd(a, b) : null,
  ]);
  const base = `/compare/${steamId1}/vs/${steamId2}`;
  const rows = compareStats(statsA, statsB);
  const certain = rows.filter((r) => r.group === "a" || r.group === "b");
  const played = shared.flatMap((m) => (m.detail ? [{ id: m.id, map: m.map, date: m.date, opponents: m.opponents, halves: m.detail.halves }] : []));
  const duo = summarizeDuo(played);
  // The same matches as the facts below, not every one they shared.
  const recent = shared.filter((m) => m.detail);
  const summary = summarizeShared(recent);
  const lineOf = (side: Side): HeadLine | null => headLine(side, { certain, t, locale });
  const lines = { a: lineOf("a"), b: lineOf("b") };
  const killsOnTop = recent.length > 0 && !duo.headline;
  // The header speaks about those matches too; without any, about all of a player's own.
  const counted = new Set(recent.map((m) => m.id));
  const inScope = (rows: PlayerRow[]) => (counted.size > 0 ? rows.filter((r) => counted.has(r.match.id)) : rows);
  const scope = counted.size > 0 ? sharedLabel(t, locale, counted.size) : null;
  const sameMap = new Set(played.map((m) => m.map)).size < played.length;

  const best = (side: Side): BestLink | null => {
    const round = bestRound(played, side);
    if (!round) return null;
    const { id, map, date } = played[round.match];
    return {
      href: `/replay/${id}?round=${round.nr}&player=${side === "a" ? steamId1 : steamId2}`,
      where: played.length > 1 ? `${sameMap ? formatShortDate(date, locale) : mapDisplayName(map)} R${round.nr}` : `R${round.nr}`,
      kills: round.kills,
    };
  };

  return (
    <Studio>
      <TopBar t={t} swapHref={`/compare/${steamId2}/vs/${steamId1}${tab === "stats" ? "" : `?tab=${tab}`}`} />

      <MarkProvider initial={duo.headline && { key: duo.headline.key }}>
        <div className="grid grid-cols-2 gap-x-4 border-b border-[var(--border)] px-3 pb-2 pt-1 sm:px-5 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:pb-3 md:pt-2">
          <PlayerHead rows={inScope(a)} scope={scope} side="a" kills={!killsOnTop} changeHref={`/compare?p2=${steamId2}`} line={lines.a} best={best("a")} t={t} locale={locale} />
          <Versus shared={recent} partial={recent.length < shared.length} duo={duo} winner={summary} names={names} t={t} />
          <PlayerHead rows={inScope(b)} scope={scope} side="b" kills={!killsOnTop} changeHref={`/compare?p1=${steamId1}`} line={lines.b} best={best("b")} t={t} locale={locale} />
        </div>

        <PanelGroup panels={shared.length > 0 ? [SHARED, STATS] : [STATS]}>
          {shared.length > 0 && (
            <DuoRounds
              id={SHARED}
              matches={shared.map((m) => duoMatch(m, locale))}
              a={{ steamId: steamId1, name: names[0] }}
              b={{ steamId: steamId2, name: names[1] }}
              facts={duo.rest}
              explained={[...(duo.headline ? [duo.headline] : []), ...duo.rest].map((f) => f.key)}
            />
          )}
        <Panel id={STATS} title={t("raport.porownanie.sections")} summary={`${t("raport.porownanie.certainCount")} ${t("raport.porownanie.of", { n: certain.length, of: rows.length })}`}>
          <LinkTabs
            label={t("raport.porownanie.tabs")}
            className="mx-0 px-1 sm:px-3"
            items={tabs.map((key) => ({
              href: key === "stats" ? base : `${base}?tab=${key}`,
              label: t(`raport.porownanie.${TABS[key]}`),
              active: key === tab,
            }))}
          />
          {tab === "stats" && <PairStats rows={rows} crowd={crowd ?? []} names={names} matches={a.length === counted.size && b.length === counted.size ? null : [matchesLabel(t, locale, a.length), matchesLabel(t, locale, b.length)]} shown={shared.length === 0 ? STATS_SHOWN_ALONE : certain.length > 0 ? STATS_SHOWN : STATS_SHOWN_EVEN} t={t} locale={locale} />}
          {tab !== "stats" && (
            <div className="p-3 sm:px-5">
              {tab === "maps" && <MapBreakdown a={a} b={b} names={names} t={t} locale={locale} />}
              {tab === "form" && (
                <>
                  <p className="mb-3 text-xs text-[var(--text-tertiary)]">{t("raport.porownanie.formHint", { matches: matchesLabel(t, locale, Math.min(FORM_MATCHES, Math.max(a.length, b.length))) })}</p>
                  <RecentFormChart player1Name={names[0]} player2Name={names[1]} player1Form={form(a, locale)} player2Form={form(b, locale)} />
                </>
              )}
              {tab === "radar" && <RadarComparisonChart player1Name={names[0]} player2Name={names[1]} data={radar(a, b, t, locale)} />}
            </div>
          )}
        </Panel>
        </PanelGroup>
      </MarkProvider>
    </Studio>
  );
}

/** What sets a player apart. */
interface HeadLine {
  label: string;
  value: ReactNode;
}

/** Proven advantages: what the facts below don't say. */
function headLine(side: Side, { certain, t, locale }: { certain: CompareRow[]; t: TFunction; locale: Locale }): HeadLine | null {
  const all = certain.filter((r) => r.group === side);
  // Kills and damage say nearly the same thing: the second one named is of another kind when there is one.
  const second = all.slice(1).find((r) => !(OUTPUT.has(r.key) && OUTPUT.has(all[0].key))) ?? all[1];
  const wins = second ? [all[0], second] : all;
  if (wins.length > 0) {
    const [first, ...more] = wins.map((r, i) => inList(t(`raport.porownanie.stat.${r.key}`), i));
    return {
      label: t("raport.porownanie.surely"),
      value: (
        <>
          {first}
          <span className="max-md:hidden">{more.map((name) => `, ${name}`)}</span>
          {all.length > 1 && <Rest n={all.length - 1} className="md:hidden" t={t} locale={locale} />}
          {all.length > 2 && <Rest n={all.length - 2} className="max-md:hidden" t={t} locale={locale} />}
        </>
      ),
    };
  }
  return null;
}

/** "i 2 inne": advantages the line has no room for. */
const Rest = ({ n, className, t, locale }: { n: number; className: string; t: TFunction; locale: Locale }) => (
  <span className={cn("whitespace-nowrap font-sans text-[13px] font-normal text-[var(--text-secondary)]", className)}> {t(`raport.porownanie.andOther.${pluralForm(locale, n)}`, { n })}</span>
);

/** "ADR, zabójstwa na rundę": the next names in lower case, but not "HP" or "ADR". */
const inList = (name: string, i: number) => (i > 0 && /^\p{Lu}\p{Ll}/u.test(name) ? name[0].toLowerCase() + name.slice(1) : name);

const betterIn = (s: SharedSummary, side: Side, t: TFunction) =>
  s.matches === 1 ? t("raport.porownanie.inThisMatch") : t("raport.porownanie.inMatches", { n: s.better[side], of: s.matches });

/** Way into the replay of a player's biggest round. */
interface BestLink {
  href: string;
  /** "Nuke R1", "R1" when they shared one match, "22 gru R1" when a map repeats. */
  where: string;
  kills: number;
}

const duoMatch = (m: SharedMatchView, locale: Locale): DuoMatch => ({
  id: m.id,
  map: m.map,
  mapName: mapDisplayName(m.map),
  date: formatShortDate(m.date, locale),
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
        <Link href={swapHref} aria-label={t("raport.porownanie.swap")} title={t("raport.porownanie.swap")} className={cn(icon, "ml-auto max-sm:-mr-3 sm:w-auto sm:gap-2 sm:rounded-md sm:px-2 sm:-mr-2")}>
          <ArrowRightLeft className="h-[18px] w-[18px]" aria-hidden />
          <span aria-hidden className="text-[13px] max-sm:hidden">{t("raport.porownanie.swap")}</span>
        </Link>
      )}
    </header>
  );
}

const FOCUS = "focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)]";

/** One player's column; both share the rows of the header, so their lines stand level. */
function PlayerHead({ rows, scope, side, kills, changeHref, line, best, t, locale }: {
  /** The matches its numbers count. */
  rows: PlayerRow[];
  /** What those matches are; null = all of his own. */
  scope: ReactNode;
  /** Kills next to the rating; not when the middle shows them. */
  kills: boolean;
  side: Side;
  changeHref: string;
  line: HeadLine | null;
  best: BestLink | null;
  t: TFunction;
  locale: Locale;
}) {
  const { rating, kd } = averages(rows);
  const total = rows.reduce((sum, r) => sum + r.kills, 0);
  const { steamId, name } = rows[0];
  const right = side === "b";
  const said = line && (
    <>
      <span className="block text-[13px] leading-[18px] text-[var(--text-secondary)] md:inline">{line.label}</span>{" "}
      <span className="font-display text-[15px] font-semibold leading-5 text-[var(--text-primary)] md:text-[17px]">{line.value}</span>
    </>
  );
  return (
    <div className={cn("row-span-4 row-start-1 grid min-w-0 grid-cols-1 grid-rows-subgrid", right ? "col-start-2 justify-items-end text-right md:col-start-3" : "justify-items-start")}>
      <div className={cn("flex max-w-full items-center", right && "flex-row-reverse")}>
        <Link
          href={`/players/${steamId}`}
          className={cn("flex min-h-11 min-w-0 items-center rounded font-display text-2xl font-bold hover:underline md:text-[34px] md:leading-tight", FOCUS)}
          style={{ color: PLAYER_COLORS[right ? "p2" : "p1"] }}
        >
          <span className="truncate">{name}</span>
        </Link>
        <Link
          href={changeHref}
          aria-label={t("raport.porownanie.change", { name })}
          title={t("raport.porownanie.change", { name })}
          className={cn("flex h-11 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--text-tertiary)] transition-colors hover:text-[var(--text-primary)]", FOCUS)}
        >
          <UserRoundSearch className="h-4 w-4" aria-hidden />
        </Link>
      </div>
      <p className={cn("-mt-0.5 flex flex-wrap gap-x-3 text-[13px] leading-[18px] text-[var(--text-tertiary)]", right && "justify-end")}>
        {([["rating", rating], ["kd", kd]] as const).map(([key, value]) => (
          <span key={key} className="whitespace-nowrap">
            {t(`raport.porownanie.${key}`)} <b className="font-mono font-semibold tabular-nums text-[var(--text-secondary)]">{fmtNumber(locale, value, 2)}</b>
          </span>
        ))}
        {kills && (
          <span className="whitespace-nowrap">
            <b className="font-mono font-semibold tabular-nums text-[var(--text-secondary)]">{total}</b> {t(`raport.gora.line.kills.${pluralForm(locale, total)}`)}
          </span>
        )}
        <span className="whitespace-nowrap">{scope ?? matchesLabel(t, locale, rows.length)}</span>
      </p>
      {!said ? (
        <span />
      ) : (
        <div className={cn("mt-1 flex min-h-9 items-center gap-1 self-start py-1 leading-5", right && "flex-row-reverse")}>
          <p>{said}</p>
        </div>
      )}
      {best ? (
        <Link
          href={best.href}
          prefetch={false}
          className={cn("group/best flex min-h-9 items-center gap-2 rounded text-[13px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] pointer-coarse:min-h-11", FOCUS)}
        >
          <span className="max-md:sr-only">{t("raport.porownanie.bestRound")}</span>
          <span className="flex h-7 items-center gap-1.5 rounded-md bg-[var(--accent-muted)] px-2 font-mono text-xs text-[var(--text-secondary)] group-hover/best:bg-[var(--accent)] group-hover/best:text-[var(--on-accent)]">
            <Play className="h-3 w-3 fill-current text-[var(--accent)] group-hover/best:text-[var(--on-accent)]" aria-hidden />
            {best.where} <b className="font-semibold text-[var(--text-primary)] group-hover/best:text-[var(--on-accent)]">{best.kills}K</b>
          </span>
        </Link>
      ) : (
        <span />
      )}
    </div>
  );
}

/** "2 wspólne mecze"; a phone has room for "2 mecze" only. */
const sharedLabel = (t: TFunction, locale: Locale, n: number) => (
  <>
    <span className="max-md:hidden">{t(`raport.porownanie.sharedCount.${pluralForm(locale, n)}`, { n })}</span>
    <span className="md:hidden">{matchesLabel(t, locale, n)}</span>
  </>
);

/** The one big number: the fact that sets them apart (their duels when they met), else the kills of both. */
function Versus({ shared, partial, duo, winner, names, t }: {
  /** Matches read round by round. */
  shared: SharedMatchView[];
  /** They shared more than these. */
  partial: boolean;
  duo: DuoSummary;
  /** Who played better. */
  winner: SharedSummary;
  names: [string, string];
  t: TFunction;
}) {
  const wrap = (children: ReactNode) => (
    <div className="col-span-2 row-start-5 flex flex-col items-center border-[var(--border)] text-center max-md:-mx-3 max-md:mt-1 max-md:border-t max-md:pt-1.5 max-sm:-mx-3 md:col-span-1 md:col-start-2 md:row-span-4 md:row-start-1 md:self-center">
      {children}
    </div>
  );
  if (shared.length === 0) {
    return wrap(<p className="py-2 font-display text-[15px] font-semibold text-[var(--text-secondary)]">{t("raport.porownanie.noShared")}</p>);
  }
  const fact = duo.headline;
  const kills = (side: Side) => shared.reduce((sum, m) => sum + m[side].kills, 0);
  const score = fact ?? { a: kills("a"), b: kills("b") };
  const title = t(!fact ? "raport.porownanie.kills" : fact.key === "duel" ? "raport.porownanie.duels" : `raport.porownanie.fact.${fact.key}`);
  const ended = (side: Side) => fact && (
    <b className="font-mono font-semibold tabular-nums" style={{ color: PLAYER_COLORS[side === "a" ? "p1" : "p2"] }}>
      {fact[side] > 0 ? `${fact.won[side]}/${fact[side]}` : "–"}
    </b>
  );
  const big = (
    <>
      <span className="block text-[13px] leading-[18px] text-[var(--text-secondary)]">
        {title}
        {partial && <span className="text-[var(--text-tertiary)]">, {t("raport.porownanie.recent", { n: shared.length })}</span>}
      </span>
      <span className="grid grid-cols-[1fr_auto_1fr] gap-3 font-mono text-[40px] font-bold leading-[1.1] tracking-[-0.03em] tabular-nums md:text-[46px]">
        <span className="text-right" style={{ color: PLAYER_COLORS.p1 }}>{score.a}</span>
        <span className="font-normal text-[var(--text-tertiary)]">:</span>
        <span className="text-left" style={{ color: PLAYER_COLORS.p2 }}>{score.b}</span>
      </span>
      {fact && (
        <span className="grid grid-cols-[1fr_auto_1fr] gap-2 text-[13px] leading-[18px] text-[var(--text-secondary)]">
          <span className="text-right">{ended("a")}</span>
          {t("raport.porownanie.wonRounds")}
          <span className="text-left">{ended("b")}</span>
        </span>
      )}
    </>
  );
  const better = winner.winner;
  return wrap(
    <>
      {fact ? (
        <MarkButton mark={{ key: fact.key }} panel={SHARED} offClassName="bg-[var(--surface-2)]" className="rounded-lg px-4 pb-2 pt-1.5 md:px-5">{big}</MarkButton>
      ) : (
        <div>{big}</div>
      )}
      {(better || !fact) && (
        <div className="flex min-h-7 items-center gap-1 text-[13px] text-[var(--text-secondary)]">
          <span>
            {better ? (
              <>
                {t("raport.porownanie.higher")} {betterIn(winner, better, t)}:{" "}
                <b className="inline-block max-w-[9rem] truncate align-bottom font-semibold text-[var(--text-primary)]">{names[better === "a" ? 0 : 1]}</b>
              </>
            ) : (
              t("raport.porownanie.even")
            )}
          </span>
          {better && <InfoPopover label={t("raport.porownanie.infoLabel")}>{t("raport.porownanie.betterInfo")}</InfoPopover>}
        </div>
      )}
    </>
  );
}

const form = (rows: PlayerRow[], locale: Locale) =>
  rows
    .slice(0, FORM_MATCHES)
    .reverse()
    .map((r) => ({ date: formatShortDate(r.match.date, locale), hltv: r.hltvRating, map: mapDisplayName(r.match.map) }));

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
