import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { MapThumb } from "@/components/match";
import type { HeatMatch } from "@/lib/analysis/duel-zones-load";
import { getT } from "@/lib/i18n/server";
import { formatDate } from "@/lib/utils/formatters";
import { mapDisplayName } from "@/lib/utils/mapNames";

/** Match rows that open a map tool: map, result (ours first), rival and date. The same rows as on /heatmaps. */
export async function MatchRows({ matches, href }: { matches: readonly HeatMatch[]; href: (matchId: string) => string }) {
  const { t } = await getT();
  return (
    <ul className="divide-y divide-[var(--border)]">
      {matches.map((m) => (
        <li key={m.id}>
          <Link
            href={href(m.id)}
            aria-label={t("grenadesView.openMatch", { map: mapDisplayName(m.map), score: m.score.join(":"), rival: m.rival })}
            className="flex min-h-14 items-center gap-3 px-3 hover:bg-[var(--surface-2)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:px-5"
          >
            <MapThumb map={m.map} size="sm" />
            <span className="w-20 shrink-0 truncate font-display text-sm font-semibold">{mapDisplayName(m.map)}</span>
            <span className="w-14 shrink-0 font-mono text-[15px] font-semibold tabular-nums">
              <span className={m.side && m.score[0] > m.score[1] ? "text-[var(--accent-2)]" : undefined}>{m.score[0]}</span>:{m.score[1]}
            </span>
            <span className="min-w-0 flex-1 text-sm text-[var(--text-secondary)]">
              <span className="line-clamp-2 sm:line-clamp-1">{m.rival}</span>
              <span className="block font-mono text-xs tabular-nums text-[var(--text-tertiary)] sm:hidden">{formatDate(m.date)}</span>
            </span>
            <span className="hidden shrink-0 font-mono text-[13px] tabular-nums text-[var(--text-tertiary)] sm:block">{formatDate(m.date)}</span>
            <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-[var(--text-tertiary)]" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
