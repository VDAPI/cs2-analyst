import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { TFunction } from "@/lib/i18n/translate";
import type { MatchScores } from "@/lib/team/overview";
import { cn } from "@/lib/utils/cn";
import { formatDate } from "@/lib/utils/formatters";
import { mapThumbUrl } from "@/lib/utils/maps";
import { mapDisplayName } from "@/lib/utils/mapNames";

export interface MatchLine {
  matchId: string;
  map: string;
  date: string;
  own: number;
  opp: number;
  opponent: { name: string; rival: boolean };
  /** Rounds won and lost per side and in the pistols; null when unknown. */
  scores?: MatchScores | null;
  uploader?: string;
}

const COLUMNS = "@[52rem]/studio:grid-cols-[32px_minmax(0,1.6fr)_80px_64px_72px_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_16px]";

/** The map is written in the row; on a phone the score per side needs the room more. */
const NARROW_OFF = "max-sm:hidden";

/** Team matches, one line each; a line opens the match round by round. `wide`: the whole screen, so every fact gets a column. */
export function MatchList({ t, matches, wide }: { t: TFunction; matches: MatchLine[]; wide?: boolean }) {
  const fact = "hidden truncate text-sm text-[var(--text-secondary)] @[52rem]/studio:block";
  return (
    <>
      {wide && (
        <div aria-hidden className={cn("hidden gap-x-3 border-b border-[var(--border)] px-3 py-2 text-xs text-[var(--text-tertiary)] sm:px-5 @[52rem]/studio:grid", COLUMNS)}>
          <span />
          <span>{t("teamOverview.colOpponent")}</span>
          <span>{t("teamOverview.colScore")}</span>
          <span className="text-[var(--ct-blue)]">CT</span>
          <span className="text-[var(--t-gold)]">T</span>
          <span>{t("teamOverview.mapFilter")}</span>
          <span>{t("teamOverview.colDate")}</span>
          <span>{t("teamOverview.topic.pistol")}</span>
          <span />
        </div>
      )}
      <ul className="divide-y divide-[var(--border)]">
        {matches.map((m) => (
          <li key={m.matchId}>
            <Link
              href={`/matches/${m.matchId}/team`}
              title={m.uploader && t("teamOverview.uploadedBy", { name: m.uploader })}
              className={cn(
                "grid min-h-[52px] grid-cols-[32px_minmax(0,1fr)_auto_16px] items-center gap-x-3 px-3 py-2 transition-colors hover:bg-[var(--surface-2)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:px-5",
                wide && cn("max-sm:grid-cols-[minmax(0,1fr)_auto_16px]", COLUMNS)
              )}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={mapThumbUrl(m.map)} alt="" className={cn("h-8 w-8 object-contain brightness-200", wide && NARROW_OFF)} />
              <span className="min-w-0">
                <span className={cn("block truncate text-sm", m.opponent.rival ? "font-display text-base font-semibold leading-tight" : "text-[var(--text-secondary)]")}>{m.opponent.name}</span>
                <span className={cn("block truncate text-xs text-[var(--text-tertiary)]", wide && "@[52rem]/studio:hidden")}>
                  {mapDisplayName(m.map)} · <span className="font-mono tabular-nums">{formatDate(m.date)}</span>
                </span>
              </span>
              <span className={cn("text-right font-mono text-lg font-semibold tabular-nums", wide && "@[52rem]/studio:text-left", m.own > m.opp ? "text-[var(--accent-2)]" : "text-[var(--text-primary)]")}>
                {m.own}:{m.opp}
                <span className="sr-only"> {t(m.own > m.opp ? "teamOverview.win" : m.own < m.opp ? "teamOverview.loss" : "teamOverview.draw")}</span>
                {wide && m.scores && (
                  <span className="flex justify-end gap-x-2 text-xs font-normal leading-tight text-[var(--text-secondary)] @[52rem]/studio:hidden">
                    <span>
                      <span className="text-[var(--ct-blue)]">CT</span> {m.scores.CT.join(":")}
                    </span>
                    <span>
                      <span className="text-[var(--t-gold)]">T</span> {m.scores.T.join(":")}
                    </span>
                  </span>
                )}
              </span>
              {wide && (
                <>
                  {(["CT", "T"] as const).map((side) => (
                    <span key={side} className={cn(fact, "font-mono text-[15px] tabular-nums text-[var(--text-primary)]")}>
                      {m.scores ? m.scores[side].join(":") : "–"}
                    </span>
                  ))}
                  <span className={fact}>{mapDisplayName(m.map)}</span>
                  <span className={cn(fact, "font-mono tabular-nums")}>{formatDate(m.date)}</span>
                  <span className={cn(fact, "font-mono tabular-nums")}>{m.scores ? `${m.scores.pistols[0]}/${m.scores.pistols[0] + m.scores.pistols[1]}` : "–"}</span>
                </>
              )}
              <ChevronRight className="h-4 w-4 text-[var(--text-tertiary)]" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
