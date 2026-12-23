import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { MapThumb, ResultBadge, resultColor, type MatchResult } from "@/components/match";
import { rowDate } from "@/components/match-list/format";
import type { HeatMatch, ListedMatch } from "@/lib/analysis/duel-zones-load";
import { getT } from "@/lib/i18n/server";
import { cn } from "@/lib/utils/cn";
import { mapDisplayName } from "@/lib/utils/mapNames";

/** Shared by every list of matches and maps a tool starts from. */
export const TOOL_ROW = "flex min-h-14 items-center gap-2.5 px-3 py-1.5 sm:gap-3 sm:px-5";
export const TOOL_ROW_LINK = "hover:bg-[var(--surface-2)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none";
export const TOOL_THUMB = "h-10 w-10 ![filter:brightness(1.15)]";

const resultOf = ({ side, score: [own, other] }: HeatMatch): MatchResult | null =>
  side && (own > other ? "W" : own < other ? "L" : "D");

/** Match rows that open a tool: map, result (ours first), rival and date. */
export async function MatchRows({
  matches,
  href,
  openLabel,
  closed,
}: {
  matches: readonly ListedMatch[];
  href: (matchId: string) => string;
  /** What a row does, for screen readers: "Otwórz replay". */
  openLabel: string;
  /** Matches the tool can't open, and the reason shown instead of the link. */
  closed?: { ids: ReadonlySet<string>; reason: string };
}) {
  const { t, locale } = await getT();
  return (
    <ul className="divide-y divide-[var(--border)]">
      {matches.map((m) => {
        const map = mapDisplayName(m.map);
        const date = rowDate(m.date, locale);
        const result = resultOf(m);
        const shut = closed?.ids.has(m.id) ? closed.reason : null;
        const row = (
          <>
            <MapThumb map={m.map} className={cn(TOOL_THUMB, shut && "opacity-50")} />
            <span className="flex w-24 shrink-0 items-center gap-1.5 sm:w-32 sm:gap-2">
              <span className={cn("truncate font-display text-[15px] font-semibold", shut && "text-[var(--text-tertiary)]")}>{map}</span>
              {result && <ResultBadge result={result} className={cn(shut && "opacity-50")} />}
            </span>
            <span
              className={cn("w-12 shrink-0 font-mono text-sm font-semibold tabular-nums", shut && "opacity-50")}
              style={{ color: result ? resultColor(result) : "var(--text-secondary)" }}
            >
              {m.score.join(":")}
            </span>
            <span className="min-w-0 flex-1 text-sm text-[var(--text-secondary)] sm:max-w-72">
              {/* Both lineups are named when neither is "us": they need twice the room on a phone. */}
              <span className={cn("[overflow-wrap:anywhere] sm:line-clamp-1", m.side ? "line-clamp-2" : "line-clamp-4")}>{m.rival}</span>
              <span className="block text-xs text-[var(--text-tertiary)]">
                <span className="mr-2 inline-block font-mono tabular-nums sm:hidden">{date}</span>
                {!m.own && <span className="mr-2 inline-block text-[var(--text-secondary)]">{t("tools.teamMatch")}</span>}
                {shut && <span className="inline-block text-[var(--warning)]">{shut}</span>}
              </span>
            </span>
            <span className="hidden shrink-0 font-mono text-[13px] tabular-nums text-[var(--text-tertiary)] sm:block">{date}</span>
            <ChevronRight aria-hidden className={cn("ml-auto hidden h-4 w-4 shrink-0 text-[var(--text-tertiary)] sm:block", shut && "invisible")} />
          </>
        );
        return (
          <li key={m.id}>
            {shut ? (
              <div className={TOOL_ROW}>{row}</div>
            ) : (
              <Link href={href(m.id)} aria-label={`${openLabel}: ${map}, ${m.score.join(":")}${result ? ` (${t(`matchResult.${result}.label`)})` : ""}, ${m.rival}${m.own ? "" : ` (${t("tools.teamMatch")})`}, ${date}`} className={cn(TOOL_ROW, TOOL_ROW_LINK)}>
                {row}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}
