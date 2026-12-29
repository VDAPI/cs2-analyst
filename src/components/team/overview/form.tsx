import Link from "next/link";
import type { TFunction } from "@/lib/i18n/translate";
import type { Record2, TeamDashboard, TeamRecentMatch } from "@/lib/team/stats";
import { cn } from "@/lib/utils/cn";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { shareText } from "./share";

/** Rounds of difference that fill a bar. */
const FULL_BAR = 9;
const SHORT: Record<string, string> = { de_dust2: "DU2", de_cache: "CCH", de_cobblestone: "CBL" };
const shortMap = (map: string) => SHORT[map] ?? mapDisplayName(map).slice(0, 3).toUpperCase();

export const matchRecord = (rows: TeamRecentMatch[]) => {
  const n = (r: TeamRecentMatch["result"]) => rows.filter((m) => m.result === r).length;
  return `${n("W")}–${n("L")}${n("D") ? `–${n("D")}` : ""}`;
};

/** What our opponents won on a side is what we lost on the other one. */
const lost = (r: Record2): Record2 => ({ played: r.played, won: r.played - r.won });

/**
 * How it goes: the record and the rounds behind it. `sides`: each side next to
 * our opponents' on it, unless the screen already leads with one of them.
 * `bars`: one per match (up = won, height = rounds of difference), when there
 * are more matches than the list under it shows.
 */
export function Form({ t, d, opponents, sides, bars }: { t: TFunction; d: TeamDashboard; opponents: Map<string, string>; sides: boolean; bars: boolean }) {
  return (
    <div className="border-b border-[var(--border)] px-3 py-4 sm:px-5">
      <div className="flex items-start justify-between gap-x-6">
        <div>
          <p className="whitespace-nowrap font-mono text-[40px] font-semibold leading-none tracking-[-0.05em] tabular-nums">{matchRecord(d.recent)}</p>
          <p className="mt-1.5 flex flex-wrap gap-x-4 text-[13px] text-[var(--text-secondary)]">
            <span className="whitespace-nowrap">
              {t("teamOverview.roundsScore")}{" "}
              <span className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">
                {d.rounds.won}:{d.rounds.played - d.rounds.won}
              </span>
            </span>
            {bars && (
              <span className="whitespace-nowrap">
                {t("teamOverview.lastFive")} <span className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">{matchRecord(d.recent.slice(0, 5))}</span>
              </span>
            )}
          </p>
        </div>
        {sides && (
          <dl className="flex gap-6">
            {[
              { label: "CT", r: d.ct, them: lost(d.t), color: "var(--ct-blue)" },
              { label: "T", r: d.t, them: lost(d.ct), color: "var(--t-gold)" },
            ].map((s) => (
              <div key={s.label}>
                <dt className="text-xs" style={{ color: s.color }}>
                  {s.label}
                </dt>
                <dd>
                  <span className="block font-mono text-2xl font-semibold leading-tight tabular-nums">{shareText(s.r)}</span>
                  <span className="whitespace-nowrap text-xs text-[var(--text-secondary)]">
                    {t("teamOverview.rivals")} <span className="font-mono tabular-nums">{shareText(s.them)}</span>
                  </span>
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      {bars && <Bars t={t} matches={d.recent} opponents={opponents} />}
    </div>
  );
}

function Bars({ t, matches, opponents }: { t: TFunction; matches: TeamRecentMatch[]; opponents: Map<string, string> }) {
  const above = matches.some((m) => m.own >= m.opp);
  const below = matches.some((m) => m.own < m.opp);
  const word = { W: t("teamOverview.win"), L: t("teamOverview.loss"), D: t("teamOverview.draw") };
  return (
    <ol className="mt-4 flex min-w-0 gap-0.5 sm:gap-1">
      {[...matches].reverse().map((m) => {
        const diff = m.own - m.opp;
        const height = `${20 + Math.min(1, Math.abs(diff) / FULL_BAR) * 80}%`;
        return (
          <li key={m.matchId} className="min-w-0 max-w-14 flex-1">
            <Link
              href={`/matches/${m.matchId}/team`}
              title={`${opponents.get(m.matchId) ?? ""} ${m.own}:${m.opp}`}
              aria-label={`${mapDisplayName(m.map)}, ${opponents.get(m.matchId) ?? ""} ${m.own}:${m.opp}, ${word[m.result]}`}
              className="group/bar flex flex-col rounded focus-visible:shadow-[0_0_0_2px_var(--accent)] focus-visible:outline-none"
            >
              {above && (
                <span className="flex h-8 items-end border-b border-[var(--border-hover)]">
                  {diff >= 0 && (
                    <span
                      className={cn("w-full rounded-t-sm", diff > 0 ? "bg-[var(--accent-2)] group-hover/bar:bg-[var(--accent-2-hover)]" : "bg-[var(--text-tertiary)]")}
                      style={{ height: diff > 0 ? height : 3 }}
                    />
                  )}
                </span>
              )}
              {below && (
                <span className={cn("flex h-8 items-start", !above && "border-t border-[var(--border-hover)]")}>
                  {diff < 0 && <span className="w-full rounded-b-sm bg-[var(--text-tertiary)] group-hover/bar:bg-[var(--text-secondary)]" style={{ height }} />}
                </span>
              )}
              <span className="pt-1 text-center font-mono text-xs leading-none tracking-[-0.04em] text-[var(--text-secondary)] group-hover/bar:text-[var(--text-primary)]">{shortMap(m.map)}</span>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
