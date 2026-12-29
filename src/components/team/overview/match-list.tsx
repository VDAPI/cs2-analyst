import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { TFunction } from "@/lib/i18n/translate";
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
}

/** Team matches, one line each; a line opens the match round by round. */
export function MatchList({ t, matches }: { t: TFunction; matches: MatchLine[] }) {
  return (
    <ul className="divide-y divide-[var(--border)]">
      {matches.map((m) => (
        <li key={m.matchId}>
          <Link
            href={`/matches/${m.matchId}/team`}
            className="grid min-h-[52px] grid-cols-[32px_minmax(0,1fr)_auto_16px] items-center gap-x-3 px-3 py-2 transition-colors hover:bg-[var(--surface-2)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:px-5"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={mapThumbUrl(m.map)} alt="" className="h-8 w-8 object-contain brightness-200" />
            <span className="min-w-0">
              <span className={cn("block truncate text-sm", m.opponent.rival ? "font-display text-base font-semibold leading-tight" : "text-[var(--text-secondary)]")}>{m.opponent.name}</span>
              <span className="block truncate text-xs text-[var(--text-tertiary)]">
                {mapDisplayName(m.map)} · <span className="font-mono tabular-nums">{formatDate(m.date)}</span>
              </span>
            </span>
            <span className={cn("text-right font-mono text-lg font-semibold tabular-nums", m.own > m.opp ? "text-[var(--accent-2)]" : "text-[var(--text-primary)]")}>
              {m.own}:{m.opp}
              <span className="sr-only"> {t(m.own > m.opp ? "teamOverview.win" : m.own < m.opp ? "teamOverview.loss" : "teamOverview.draw")}</span>
            </span>
            <ChevronRight className="h-4 w-4 text-[var(--text-tertiary)]" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}
