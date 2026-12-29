import Link from "next/link";
import { ChevronRight, Play } from "lucide-react";
import { SIDE_VAR } from "@/components/studio/tones";
import type { TFunction } from "@/lib/i18n/translate";
import { playlistHref, type PlaylistEntry } from "@/lib/replay/playlist";
import { splitHalves, type AxisRound } from "@/lib/studio/rounds";
import type { ListTotals, MatchLine, Tally } from "@/lib/team/match-list";
import { shareText } from "@/lib/team/squad";
import { cn } from "@/lib/utils/cn";
import { formatDate } from "@/lib/utils/formatters";
import { mapThumbUrl } from "@/lib/utils/maps";
import { mapDisplayName } from "@/lib/utils/mapNames";

export interface MatchRow {
  matchId: string;
  map: string;
  date: string;
  own: number;
  opp: number;
  opponent: { name: string; rival: boolean };
  /** Every round and why they were lost; null for a match without rounds. */
  line: MatchLine | null;
  /** Who added the demo, when it wasn't the viewer. */
  uploader?: string;
}

const COLUMNS = "@[52rem]/studio:grid-cols-[32px_minmax(0,1fr)_76px_292px_minmax(0,1.35fr)_64px_72px_16px]";

/** What the listed matches add up to: the record, both sides, pistols and the reason behind most lost rounds. */
export function MatchTotals({ t, totals: { record, CT, T, pistols, why } }: { t: TFunction; totals: ListTotals }) {
  const cell = (label: React.ReactNode, big: React.ReactNode, small?: React.ReactNode, className?: string) => (
    <div className={cn("min-w-0 border-[var(--border)] px-3 py-2.5 sm:px-5", className)}>
      <dt className="text-xs text-[var(--text-secondary)]">{label}</dt>
      <dd className="mt-0.5 flex items-baseline gap-2">
        <b className="font-mono text-xl font-semibold leading-tight tabular-nums">{big}</b>
        {small && <span className="truncate font-mono text-[13px] tabular-nums text-[var(--text-secondary)]">{small}</span>}
      </dd>
    </div>
  );
  const side = (name: "CT" | "T", x: Tally, className?: string) =>
    cell(<b className="font-mono text-[13px]" style={{ color: SIDE_VAR[name] }}>{name}</b>, shareText(x.won, x.of) ?? "–", x.of >= 8 && `${x.won}:${x.of - x.won}`, className);
  return (
    <dl aria-label={t("teamMatch.totals")} className="grid grid-cols-6 border-b border-[var(--border)] @[52rem]/studio:flex @[52rem]/studio:divide-x @[52rem]/studio:divide-[var(--border)] @[52rem]/studio:[&>div]:border-0">
      {cell(t("teamMatch.record"), [record.won, record.lost, ...(record.drawn ? [record.drawn] : [])].join("–"), null, "col-span-2 @max-[52rem]/studio:border-r")}
      {side("CT", CT, "col-span-2 @max-[52rem]/studio:border-r")}
      {side("T", T, "col-span-2")}
      {cell(t("teamMatch.colPistols"), pistols.of ? `${pistols.won}/${pistols.of}` : "–", null, "col-span-2 @max-[52rem]/studio:border-r @max-[52rem]/studio:border-t")}
      {why && (
        <div className="col-span-4 min-w-0 border-[var(--border)] px-3 py-2.5 @max-[52rem]/studio:border-t sm:px-5 @[52rem]/studio:flex-1">
          <dt className="text-xs text-[var(--text-secondary)]">{t("teamMatch.whyAll")}</dt>
          <dd className="flex">
            <WhyLink t={t} name={t(`teamMatch.short.${why.reason}`)} rounds={why.rounds} className="items-baseline !py-0.5">
              <b className="font-mono text-xl font-semibold leading-tight tabular-nums">
                {why.rounds.length}
                <span className="text-[13px] font-normal text-[var(--text-tertiary)]">/{why.lost}</span>
              </b>
              <span className="truncate text-sm">{t(`teamMatch.short.${why.reason}`)}</span>
              <PlayMark />
            </WhyLink>
          </dd>
        </div>
      )}
    </dl>
  );
}

/** Team matches, one line each: the score, where it ran away and what cost most rounds. A line opens the match. */
export function MatchRows({ t, matches }: { t: TFunction; matches: MatchRow[] }) {
  return (
    <>
      <div aria-hidden className={cn("hidden gap-x-4 border-b border-[var(--border)] px-5 py-2 text-xs text-[var(--text-tertiary)] @[52rem]/studio:grid", COLUMNS)}>
        <span className="col-span-2">{t("teamMatch.colOpponent")}</span>
        <span>{t("teamMatch.colScore")}</span>
        <span>{t("teamMatch.colRounds")}</span>
        <span>{t("teamMatch.colWhy")}</span>
        <span>{t("teamMatch.colPistols")}</span>
        <span>{t("teamMatch.lostRounds")}</span>
        <span />
      </div>
      <ul className="divide-y divide-[var(--border)]">
        {matches.map((m) => (
          <li
            key={m.matchId}
            className={cn(
              "relative grid min-h-[68px] grid-cols-[minmax(0,1fr)_auto_16px] items-center gap-x-3 gap-y-2.5 px-3 py-3 transition-colors hover:bg-[var(--surface-2)] sm:px-5 @[52rem]/studio:gap-x-4 @[52rem]/studio:py-2",
              COLUMNS
            )}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={mapThumbUrl(m.map)} alt="" className="hidden h-8 w-8 object-contain brightness-200 @[52rem]/studio:block" />
            <span className="min-w-0">
              {/* The whole line opens the match; the lost rounds are a link of their own above it. */}
              <Link
                href={`/matches/${m.matchId}/team`}
                className={cn(
                  "block truncate after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:shadow-[inset_0_0_0_2px_var(--accent)]",
                  m.opponent.rival ? "font-display text-base font-semibold leading-tight" : "text-sm text-[var(--text-secondary)]"
                )}
              >
                {m.opponent.name}
              </Link>
              <span className="block truncate text-[13px] text-[var(--text-secondary)]">
                {mapDisplayName(m.map)} · <span className="font-mono tabular-nums">{formatDate(m.date)}</span>
                {m.uploader && <span className="text-[var(--text-tertiary)]"> · {t("teamMatch.uploadedBy", { name: m.uploader })}</span>}
              </span>
            </span>
            <span className={cn("font-mono text-xl font-semibold tabular-nums", m.own > m.opp ? "text-[var(--accent-2)]" : "text-[var(--text-primary)]")}>
              {m.own}:{m.opp}
              <span className="sr-only"> {t(m.own > m.opp ? "teamOverview.win" : m.own < m.opp ? "teamOverview.loss" : "teamOverview.draw")}</span>
            </span>
            <ChevronRight className="h-4 w-4 text-[var(--text-tertiary)] @[52rem]/studio:order-last" aria-hidden />
            <Halves line={m.line} />
            <Why t={t} line={m.line} />
            <span className="hidden font-mono text-sm tabular-nums text-[var(--text-secondary)] @[52rem]/studio:block">{pistols(m.line?.rounds ?? []) ?? "–"}</span>
            <Lost t={t} match={m} />
          </li>
        ))}
      </ul>
    </>
  );
}

const pistols = (rounds: AxisRound[]) => {
  const played = rounds.filter((r) => r.buy === "P");
  return played.length ? `${played.filter((r) => r.won).length}/${played.length}` : null;
};

/** The match's lost rounds one after another in the replay; on a phone the pistols stand next to it. */
function Lost({ t, match: { opponent, line } }: { t: TFunction; match: MatchRow }) {
  if (!line) return <span className="hidden @[52rem]/studio:block" />;
  const won = pistols(line.rounds);
  const lost = line.at.filter((_, i) => !line.rounds[i].won);
  return (
    <span className="col-span-full flex items-center justify-between gap-3 @[52rem]/studio:col-auto">
      {lost.length > 0 ? (
        <Link
          href={playlistHref(lost, 0, true)}
          aria-label={t("teamMatch.playLostOf", { n: line.lost, name: opponent.name })}
          className="relative z-10 -mx-2 inline-flex h-9 items-center gap-2 rounded-md px-2 text-sm font-semibold text-[var(--accent-hover)] hover:bg-[var(--accent-muted)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:-my-2 pointer-coarse:h-11"
        >
          <Play aria-hidden className="h-3.5 w-3.5 fill-current text-[var(--accent)]" />
          <span>
            {/* The column says it on a wide screen. */}
            <span className="@[52rem]/studio:hidden">{t("teamMatch.lostRounds")} </span>
            <span className="font-mono tabular-nums">{lost.length}</span>
          </span>
        </Link>
      ) : (
        <span />
      )}
      {won && (
        <span className="text-[13px] text-[var(--text-secondary)] @[52rem]/studio:hidden">
          {t("teamMatch.colPistols")} <span className="font-mono tabular-nums text-[var(--text-primary)]">{won}</span>
        </span>
      )}
    </span>
  );
}

/**
 * The whole match as bars, a gap at each change of sides: where it was won and
 * where it ran away. With a mouse each bar opens its round; for a finger they
 * are too narrow, and the keyboard gets the lost rounds and the match itself.
 */
function Halves({ line }: { line: MatchLine | null }) {
  const at = new Map(line?.at.map((x) => [x.round, x]));
  return (
    <span className="col-span-full flex gap-x-3 @[52rem]/studio:col-auto">
      {splitHalves(line?.rounds ?? []).map((h) => (
        <span key={h.key} className="grid gap-1">
          <span className="font-mono text-xs leading-none tabular-nums text-[var(--text-secondary)]">
            <b className="font-semibold" style={h.side ? { color: SIDE_VAR[h.side] } : undefined}>
              {h.side ?? h.key.toUpperCase()}
            </b>{" "}
            {h.won}:{h.lost}
          </span>
          <span aria-hidden className="flex">
            {h.rounds.map((r) => {
              const to = at.get(r.nr);
              const bar = <i className={cn("block h-4 w-1.5 rounded-sm transition-transform group-hover/bar:scale-y-150 sm:w-[7px]", r.won ? "bg-[var(--accent-2)]" : "bg-[var(--surface-3)] ring-1 ring-inset ring-[var(--border-hover)] group-hover/bar:bg-[var(--text-secondary)]")} />;
              return to ? (
                <Link key={r.nr} href={`/replay/${to.matchId}?round=${to.round}&tick=${to.tick}`} prefetch={false} tabIndex={-1} title={`R${r.nr}`} className="group/bar relative z-10 -my-1.5 py-1.5 pr-0.5 pointer-coarse:pointer-events-none @max-[52rem]/studio:pointer-events-none">
                  {bar}
                </Link>
              ) : (
                <span key={r.nr} className="pr-0.5">{bar}</span>
              );
            })}
          </span>
        </span>
      ))}
    </span>
  );
}

function Why({ t, line }: { t: TFunction; line: MatchLine | null }) {
  if (!line?.why) return <span className="hidden @[52rem]/studio:block" />;
  const { reason, rounds, fact } = line.why;
  return (
    <WhyLink t={t} name={t(`teamMatch.short.${reason}`)} rounds={rounds} className="col-span-full items-baseline leading-tight @[52rem]/studio:col-auto">
      <span className="font-mono text-base font-semibold tabular-nums">
        {rounds.length}
        <span className="text-[13px] font-normal text-[var(--text-tertiary)]">/{line.lost}</span>
      </span>
      <span className="min-w-0 truncate">
        {t(`teamMatch.short.${reason}`)}
        {fact && <span className="text-[13px] text-[var(--text-secondary)] max-[52rem]:before:content-['_·_'] @[52rem]/studio:block @[52rem]/studio:truncate">{fact}</span>}
      </span>
      <PlayMark />
    </WhyLink>
  );
}

const PlayMark = () => <Play aria-hidden className="h-3 w-3 shrink-0 self-center fill-current text-[var(--accent)]" />;

/** A reason with its rounds behind it, above the link of the whole line. */
function WhyLink({ t, name, rounds, className, children }: { t: TFunction; name: string; rounds: PlaylistEntry[]; className?: string; children: React.ReactNode }) {
  return (
    <Link
      href={playlistHref(rounds, 0, true)}
      aria-label={t("teamMatch.playWhy", { name, n: rounds.length })}
      className={cn("relative z-10 -mx-2 flex min-w-0 gap-x-2 justify-self-start rounded-md px-2 py-1 text-sm hover:bg-[var(--accent-muted)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:-my-2.5 pointer-coarse:min-h-11 pointer-coarse:items-center", className)}
    >
      {children}
    </Link>
  );
}
