import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { SIDE_VAR } from "@/components/studio/tones";
import type { TFunction } from "@/lib/i18n/translate";
import { splitHalves, type AxisRound } from "@/lib/studio/rounds";
import type { MatchLine } from "@/lib/team/match-list";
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
  uploader?: string;
}

const COLUMNS = "@[52rem]/studio:grid-cols-[32px_minmax(0,1fr)_76px_292px_minmax(0,1fr)_64px_16px]";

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
        <span />
      </div>
      <ul className="divide-y divide-[var(--border)]">
        {matches.map((m) => (
          <li key={m.matchId}>
            <Link
              href={`/matches/${m.matchId}/team`}
              title={m.uploader && t("teamMatch.uploadedBy", { name: m.uploader })}
              className={cn(
                "grid min-h-[68px] grid-cols-[minmax(0,1fr)_auto_16px] items-center gap-x-3 gap-y-2.5 px-3 py-3 transition-colors hover:bg-[var(--surface-2)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:px-5 @[52rem]/studio:gap-x-4 @[52rem]/studio:py-2",
                COLUMNS
              )}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={mapThumbUrl(m.map)} alt="" className="hidden h-8 w-8 object-contain brightness-200 @[52rem]/studio:block" />
              <span className="min-w-0">
                <span className={cn("block truncate", m.opponent.rival ? "font-display text-base font-semibold leading-tight" : "text-sm text-[var(--text-secondary)]")}>{m.opponent.name}</span>
                <span className="block truncate text-[13px] text-[var(--text-secondary)]">
                  {mapDisplayName(m.map)} · <span className="font-mono tabular-nums">{formatDate(m.date)}</span>
                </span>
              </span>
              <span className={cn("font-mono text-xl font-semibold tabular-nums", m.own > m.opp ? "text-[var(--accent-2)]" : "text-[var(--text-primary)]")}>
                {m.own}:{m.opp}
                <span className="sr-only"> {t(m.own > m.opp ? "teamOverview.win" : m.own < m.opp ? "teamOverview.loss" : "teamOverview.draw")}</span>
              </span>
              <ChevronRight className="h-4 w-4 text-[var(--text-tertiary)] @[52rem]/studio:order-last" aria-hidden />
              <Halves rounds={m.line?.rounds ?? []} />
              <Why t={t} line={m.line} />
              <span className="hidden font-mono text-sm tabular-nums text-[var(--text-secondary)] @[52rem]/studio:block">{pistols(m.line?.rounds ?? [])}</span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

const pistols = (rounds: AxisRound[]) => {
  const played = rounds.filter((r) => r.buy === "P");
  return played.length ? `${played.filter((r) => r.won).length}/${played.length}` : "–";
};

/** The whole match as bars, a gap at each change of sides: where it was won and where it ran away. */
function Halves({ rounds }: { rounds: AxisRound[] }) {
  return (
    <span className="col-span-full flex gap-x-3 @[52rem]/studio:col-auto">
      {splitHalves(rounds).map((h) => (
        <span key={h.key} className="grid gap-1">
          <span className="font-mono text-xs leading-none tabular-nums text-[var(--text-secondary)]">
            <b className="font-semibold" style={h.side ? { color: SIDE_VAR[h.side] } : undefined}>
              {h.side ?? h.key.toUpperCase()}
            </b>{" "}
            {h.won}:{h.lost}
          </span>
          <span aria-hidden className="flex gap-0.5">
            {h.rounds.map((r) => (
              <i key={r.nr} className={cn("h-4 w-1.5 rounded-sm sm:w-[7px]", r.won ? "bg-[var(--accent-2)]" : "bg-[var(--surface-3)] ring-1 ring-inset ring-[var(--border-hover)]")} />
            ))}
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
    <span className="col-span-full flex min-w-0 items-baseline gap-x-2 text-sm leading-tight @[52rem]/studio:col-auto @[52rem]/studio:grid @[52rem]/studio:grid-cols-[auto_minmax(0,1fr)]">
      <span className="font-mono text-base font-semibold tabular-nums">
        {rounds}
        <span className="text-[13px] font-normal text-[var(--text-tertiary)]">/{line.lost}</span>
      </span>
      <span className="min-w-0 truncate @[52rem]/studio:whitespace-normal">
        {t(`teamMatch.short.${reason}`)}
        {fact && <span className="text-[13px] text-[var(--text-secondary)] max-[52rem]:before:content-['_·_'] @[52rem]/studio:block">{fact}</span>}
      </span>
    </span>
  );
}
