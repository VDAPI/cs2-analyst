import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getServerSession } from "next-auth";
import { ArrowLeft, ArrowRightLeft, Repeat2, UserX, Users } from "lucide-react";
import { authOptions } from "@/lib/auth";
import { RadarComparisonChart, RecentFormChart } from "@/components/charts/lazy-charts";
import { Panel, Studio, StudioColumns } from "@/components/studio";
import { EmptyState, InfoPopover, LinkTabs, buttonVariants } from "@/components/ui";
import type { Locale } from "@/lib/i18n/config";
import { getT } from "@/lib/i18n/server";
import type { TFunction } from "@/lib/i18n/translate";
import { compareStats, summarizeShared, type Side } from "@/lib/match/compare";
import { cn } from "@/lib/utils/cn";
import { formatDate } from "@/lib/utils/formatters";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { normalizeStat } from "@/lib/utils/normalize-stat";
import { fmtNumber, matchesLabel } from "../../../compare-ui";
import { loadCompareMatches, loadPair, loadShared, type PlayerRow, type SharedMatchView } from "../../../load";
import { PLAYER_COLORS } from "../../../player-colors";
import { averages } from "./averages";
import { MapBreakdown } from "./map-breakdown";
import type { RadarDataPoint } from "./radar-chart";
import { SharedMatches } from "./shared-matches";
import { StatGroups } from "./stat-groups";

const TABS = { stats: "tabStats", maps: "tabMaps", form: "tabForm", radar: "tabRadar" } as const;
type Tab = keyof typeof TABS;
/** Latest matches on the form chart. */
const FORM_MATCHES = 5;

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
  const [shared, stats] = await Promise.all([
    loadShared(a, b),
    tab === "stats" ? Promise.all([loadCompareMatches(a), loadCompareMatches(b)]) : null,
  ]);
  const base = `/compare/${steamId1}/vs/${steamId2}`;

  const rows = stats && compareStats(stats[0], stats[1]);
  const sections = (
    <Panel id={STATS} title={t("raport.porownanie.sections")} summary={rows && t("raport.porownanie.certainCount", { n: rows.filter((r) => r.group === "a" || r.group === "b").length })}>
      <LinkTabs
        label={t("raport.porownanie.tabs")}
        className="mx-0 px-1 sm:px-3"
        items={(Object.keys(TABS) as Tab[]).map((key) => ({
          href: key === "stats" ? base : `${base}?tab=${key}`,
          label: t(`raport.porownanie.${TABS[key]}`),
          active: key === tab,
        }))}
      />
      {rows ? (
        <StatGroups
          rows={rows}
          names={names}
          matches={Math.min(a.length, b.length)}
          t={t}
          locale={locale}
        />
      ) : (
        <div className="p-4 pt-3 md:px-5">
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
  );

  return (
    <Studio>
      <TopBar t={t} swapHref={`/compare/${steamId2}/vs/${steamId1}${tab === "stats" ? "" : `?tab=${tab}`}`} />

      <div className="grid grid-cols-2 items-center gap-x-4 gap-y-3 border-b border-[var(--border)] px-3 py-3 sm:px-5 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <PlayerHead rows={a} side="a" changeHref={`/compare?p2=${steamId2}`} t={t} locale={locale} />
        <Verdict shared={shared} names={names} t={t} />
        <PlayerHead rows={b} side="b" changeHref={`/compare?p1=${steamId1}`} t={t} locale={locale} />
      </div>

      {shared.length > 0 ? (
        <StudioColumns
          left={{ panels: [SHARED], content: <SharedMatches id={SHARED} shared={shared} steamId={steamId1} t={t} locale={locale} /> }}
          right={{ panels: [STATS], content: sections }}
        />
      ) : (
        sections
      )}
    </Studio>
  );
}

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

function PlayerHead({ rows, side, changeHref, t, locale }: {
  rows: PlayerRow[];
  side: Side;
  changeHref: string;
  t: TFunction;
  locale: Locale;
}) {
  const { rating, kd } = averages(rows);
  const { steamId, name } = rows[0];
  const right = side === "b";
  const color = PLAYER_COLORS[right ? "p2" : "p1"];
  return (
    <div className={cn("flex min-w-0 flex-col gap-2", right && "items-end text-right md:order-3")}>
      <div className="min-w-0 max-w-full">
        <div className={cn("flex items-center", right && "justify-end")}>
          <Link
            href={`/players/${steamId}`}
            className="flex min-h-11 min-w-0 items-center rounded font-display text-xl font-bold hover:underline focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)] md:text-[22px]"
            style={{ color }}
          >
            <span className="truncate">{name}</span>
          </Link>
          <Link
            href={changeHref}
            aria-label={t("raport.porownanie.change", { name })}
            title={t("raport.porownanie.change", { name })}
            className={cn("flex h-11 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--text-tertiary)] transition-colors hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)]", right && "-mr-2.5")}
          >
            <Repeat2 className="h-4 w-4" aria-hidden />
          </Link>
        </div>
        <p className="-mt-1.5 text-xs text-[var(--text-tertiary)]">{matchesLabel(t, locale, rows.length)}</p>
      </div>
      <dl className={cn("flex gap-5", right && "justify-end")}>
        {([["rating", rating], ["kd", kd]] as const).map(([key, value]) => (
          <div key={key} className="flex flex-col-reverse">
            <dt className="text-xs text-[var(--text-tertiary)]">{t(`raport.porownanie.${key}`)}</dt>
            <dd className="font-mono text-[21px] font-semibold tabular-nums md:text-2xl" style={{ color }}>{fmtNumber(locale, value, 2)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/**
 * The middle of the header: duels when they met as opponents; otherwise who
 * played better in the matches they won or lost together.
 */
function Verdict({ shared, names, t }: { shared: SharedMatchView[]; names: [string, string]; t: TFunction }) {
  const wrap = (children: ReactNode) => (
    <div className="col-span-2 max-md:order-3 max-md:border-t max-md:border-[var(--border)] max-md:pt-3 md:order-2 md:col-span-1 md:px-2">
      <div className="flex flex-col items-center text-center">{children}</div>
    </div>
  );
  if (shared.length === 0) {
    return wrap(<p className="font-display text-[15px] font-semibold text-[var(--text-secondary)]">{t("raport.porownanie.noShared")}</p>);
  }
  const s = summarizeShared(shared);
  const [score, caption] = s.opponents
    ? [s.duels, t("raport.porownanie.duels")]
    : s.matches === 1
      ? [{ a: shared[0].a.kills, b: shared[0].b.kills }, t("raport.porownanie.kills")]
      : [s.better, t("raport.porownanie.betterMatches", { of: s.matches })];
  // Lime only when the winner of the match also leads the number under it.
  const lime = (side: Side) => s.winner === side && score[side] > score[side === "a" ? "b" : "a"];
  const digit = (side: Side) => (
    <span className={lime(side) ? "text-[var(--accent-2)]" : "text-[var(--text-secondary)]"}>{score[side]}</span>
  );
  return wrap(
    <>
      <div className="flex items-center gap-2 text-sm text-[var(--text-secondary)]">
        <span>
          {s.winner ? (
            <>
              {s.matches === 1
                ? t("raport.porownanie.betterOne")
                : t("raport.porownanie.betterMore", { n: s.better[s.winner], of: s.matches })}{" "}
              <b className="font-semibold text-[var(--text-primary)]">{names[s.winner === "a" ? 0 : 1]}</b>
            </>
          ) : (
            <b className="font-semibold text-[var(--text-primary)]">{t("raport.porownanie.even")}</b>
          )}
        </span>
        <InfoPopover label={t("raport.porownanie.infoLabel")}>{t("raport.porownanie.betterInfo")}</InfoPopover>
      </div>
      <p className="grid grid-cols-[1fr_auto_1fr] gap-3 font-mono text-[42px] font-bold leading-[1.15] tabular-nums">
        <span className="text-right">{digit("a")}</span>
        <span className="font-normal text-[var(--text-tertiary)]">:</span>
        <span className="text-left">{digit("b")}</span>
      </p>
      <p className="font-display text-[15px] font-semibold text-[var(--text-primary)]">
        {caption}
      </p>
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
