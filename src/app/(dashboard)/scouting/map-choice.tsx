"use client";

import { MapThumb } from "@/components/match";
import { Badge } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { BAN_GAP, type MapChoice } from "@/lib/scouting/insights";

const pct = (x: number) => `${Math.round(x * 100)}%`;

/** A winrate gap under the threshold is noise, so it isn't written down. */
const gapShown = (r: MapChoice["rows"][number]) => r.gap !== null && Math.abs(r.gap) >= BAN_GAP;

/** The pool by how often the opponents play it, at most one ban; a row opens the plan for its map. */
export function MapChoiceList({
  choice,
  veto,
  selected,
  onSelect,
}: {
  choice: MapChoice;
  /** False once it is over: no point in a ban then. */
  veto: boolean;
  selected: string;
  onSelect: (map: string) => void;
}) {
  const t = useT();
  const ban = veto ? choice.rows.find((r) => r.map === choice.ban) : undefined;
  // The ban's numbers are in the sentence above the list.
  const shown = (r: MapChoice["rows"][number]) => r !== ban && gapShown(r);
  const gaps = choice.rows.some(shown);
  const max = Math.max(1, ...choice.rows.map((r) => r.played));
  return (
    <>
      <p className="px-3 pt-3 text-sm sm:px-5">
        {ban ? (
          <>
            <b className="text-[15px] font-semibold text-[var(--text-primary)]">{t("scouting.banMap", { map: mapDisplayName(ban.map) })}</b>{" "}
            <span className="text-[var(--text-secondary)]">{t("scouting.banFact", { ours: pct(ban.ours!), theirs: pct(ban.theirs!) })}</span>
          </>
        ) : (
          <span className="text-[var(--text-secondary)]">{t(!veto ? "scouting.whichMap" : !choice.known ? "scouting.noPlayer" : choice.compared ? "scouting.noGap" : "scouting.noSample")}</span>
        )}
      </p>
      <p className="flex justify-between gap-3 px-3 pt-2 text-xs text-[var(--text-tertiary)] sm:px-5">
        {t("scouting.colPlayed", { total: choice.total })}
        {gaps && <span className="text-right">{t("scouting.colWins")}</span>}
      </p>
      <ul className="p-1 sm:px-3">
        {choice.rows.map((r) => (
          <li key={r.map}>
            <button
              type="button"
              aria-pressed={r.map === selected}
              onClick={() => onSelect(r.map)}
              className={cn(
                "flex min-h-10 w-full items-center gap-3 rounded-lg border px-2 py-0.5 text-left transition-colors pointer-coarse:min-h-11",
                r.map === selected
                  ? "border-[var(--accent)] bg-[var(--accent-muted)]"
                  : "border-transparent hover:border-[var(--border-hover)]"
              )}
            >
              <MapThumb map={r.map} size="sm" />
              <span className="flex w-28 shrink-0 flex-wrap items-center gap-x-2 text-sm font-medium text-[var(--text-primary)] sm:w-36">
                {mapDisplayName(r.map)}
                {r === ban && <Badge variant="error">{t("scouting.ban")}</Badge>}
                {choice.complete && r.played === 0 && <Badge variant="neutral">{t("scouting.notPlayed")}</Badge>}
              </span>
              <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-[var(--surface-3)]" aria-hidden>
                <span className="block h-full rounded-full bg-[var(--accent)]" style={{ width: `${(r.played / max) * 100}%` }} />
              </span>
              <span className="w-6 shrink-0 text-right font-mono text-xs text-[var(--text-secondary)]">{r.played}</span>
              {gaps && (
                <span className="w-[4.5rem] shrink-0 text-right font-mono text-xs text-[var(--text-secondary)]">
                  {shown(r) && (
                    <>
                      <span className={r.gap! > 0 ? "text-[var(--accent-2)]" : "text-[var(--mistake)]"}>{pct(r.ours!)}</span> : {pct(r.theirs!)}
                    </>
                  )}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
