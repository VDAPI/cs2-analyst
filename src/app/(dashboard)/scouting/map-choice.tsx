"use client";

import { MapThumb } from "@/components/match";
import { Badge } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { mapDisplayName } from "@/lib/utils/mapNames";
import type { MapChoice } from "@/lib/scouting/insights";

const pct = (x: number | null) => (x === null ? "–" : `${Math.round(x * 100)}%`);

/** The pool by how often the opponents play it, at most one ban; a row opens the plan for its map. */
export function MapChoiceList({
  choice,
  selected,
  onSelect,
}: {
  choice: MapChoice;
  selected: string;
  onSelect: (map: string) => void;
}) {
  const t = useT();
  const max = Math.max(1, ...choice.rows.map((r) => r.played));
  return (
    <>
      {!choice.ban && <p className="px-3 pt-3 sm:px-5 text-sm text-[var(--text-secondary)]">{t(choice.compared ? "scouting.noGap" : "scouting.noSample")}</p>}
      <p className="flex justify-between gap-3 px-3 pt-2 text-xs text-[var(--text-tertiary)] sm:px-5">
        <span>{t("scouting.colPlayed", { total: choice.total })}</span>
        <span>{t("scouting.colWinrate")}</span>
      </p>
      <ul className="space-y-1 p-1 sm:px-3">
        {choice.rows.map((r) => (
          <li key={r.map}>
            <button
              type="button"
              aria-pressed={r.map === selected}
              onClick={() => onSelect(r.map)}
              className={cn(
                "flex min-h-12 w-full items-center gap-3 rounded-lg border px-2 py-1 text-left transition-colors",
                r.map === selected
                  ? "border-[var(--accent)] bg-[var(--accent-muted)]"
                  : "border-transparent hover:border-[var(--border-hover)]"
              )}
            >
              <MapThumb map={r.map} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2 text-sm font-medium text-[var(--text-primary)]">
                  {mapDisplayName(r.map)}
                  {r.map === choice.ban && <Badge variant="error">{t("scouting.ban")}</Badge>}
                  {choice.complete && r.played === 0 && <Badge variant="neutral">{t("scouting.notPlayed")}</Badge>}
                </span>
                <span className="mt-1.5 flex items-center gap-2">
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--surface-3)]" aria-hidden>
                    <span className="block h-full rounded-full bg-[var(--accent)]" style={{ width: `${(r.played / max) * 100}%` }} />
                  </span>
                  <span className="w-7 text-right font-mono text-xs text-[var(--text-secondary)]">{r.played}</span>
                </span>
              </span>
              <span className="w-20 shrink-0 text-right font-mono text-xs text-[var(--text-tertiary)]">
                <span className="block">
                  {t("scouting.us")} <span className="text-[var(--text-primary)]">{pct(r.ours)}</span>
                </span>
                <span className="block">
                  {t("scouting.them")} <span className="text-[var(--text-primary)]">{pct(r.theirs)}</span>
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
