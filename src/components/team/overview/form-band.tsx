import Link from "next/link";
import type { Locale } from "@/lib/i18n/config";
import { pluralForm, type TFunction } from "@/lib/i18n/translate";
import type { Record2, TeamDashboard, TeamRecentMatch } from "@/lib/team/stats";
import { cn } from "@/lib/utils/cn";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { shareText } from "./share";

/** Rounds of difference that fill a bar. */
const FULL_BAR = 9;
const SHORT: Record<string, string> = { de_dust2: "DU2", de_cache: "CCH", de_cobblestone: "CBL" };
const shortMap = (map: string) => SHORT[map] ?? mapDisplayName(map).slice(0, 3).toUpperCase();

const record = (rows: TeamRecentMatch[]) => {
  const n = (r: TeamRecentMatch["result"]) => rows.filter((m) => m.result === r).length;
  return `${n("W")}–${n("L")}${n("D") ? `–${n("D")}` : ""}`;
};

/** What our opponents won on a side is what we lost on the other one. */
const lost = (r: Record2): Record2 => ({ played: r.played, won: r.played - r.won });

/** Who we are lately: the record, one bar per match (up = won, height = rounds of difference, no empty half), rounds won per side next to our opponents' on it. */
export function FormBand({ t, locale, d, opponents }: { t: TFunction; locale: Locale; d: TeamDashboard; opponents: Map<string, string> }) {
  const sides = [
    { label: t("teamOverview.rounds"), r: d.rounds, them: null, color: undefined },
    { label: "CT", r: d.ct, them: lost(d.t), color: "var(--ct-blue)" },
    { label: "T", r: d.t, them: lost(d.ct), color: "var(--t-gold)" },
  ];
  const above = d.recent.some((m) => m.own >= m.opp);
  const below = d.recent.some((m) => m.own < m.opp);
  const word = { W: t("teamOverview.win"), L: t("teamOverview.loss"), D: t("teamOverview.draw") };
  return (
    <section
      aria-label={t("teamOverview.form", { n: d.matches })}
      className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-6 gap-y-4 border-b border-[var(--border)] px-3 py-4 sm:px-5 @[52rem]/studio:grid-cols-[auto_minmax(0,1fr)_auto] @[52rem]/studio:gap-x-10"
    >
      <div>
        <p className="whitespace-nowrap font-mono text-[40px] font-semibold leading-none tracking-[-0.05em] tabular-nums sm:text-[46px]">{record(d.recent)}</p>
        <p className="mt-1.5 text-[13px] text-[var(--text-secondary)]">{t(`teamOverview.lastMatches.${pluralForm(locale, d.matches)}`, { n: d.matches })}</p>
        {d.recent.length > 5 && (
          <p className="text-[13px] text-[var(--text-secondary)]">
            {t("teamOverview.lastFive")} <span className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">{record(d.recent.slice(0, 5))}</span>
          </p>
        )}
      </div>
      <dl className="flex justify-end gap-4 sm:gap-7 @[52rem]/studio:order-last">
        {sides.map((s) => (
          <div key={s.label} className={cn(!s.them && "max-sm:hidden")}>
            <dt className="text-xs text-[var(--text-secondary)]" style={s.color ? { color: s.color } : undefined}>
              {s.label}
            </dt>
            <dd className="font-mono tabular-nums">
              <span className="block text-xl font-semibold leading-tight sm:text-2xl">{shareText(s.r)}</span>
              {s.them ? (
                <span className="font-sans text-xs text-[var(--text-secondary)]">
                  {t("teamOverview.rivals")} <span className="font-mono">{shareText(s.them)}</span>
                </span>
              ) : (
                <span className="text-xs text-[var(--text-tertiary)]">
                  {s.r.won}/{s.r.played}
                </span>
              )}
            </dd>
          </div>
        ))}
      </dl>
      <ol className="col-span-2 flex min-w-0 max-w-[720px] gap-0.5 sm:gap-1 @[52rem]/studio:col-span-1">
        {[...d.recent].reverse().map((m) => {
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
                  <span className="flex h-7 sm:h-9 items-end border-b border-[var(--border-hover)]">
                    {diff >= 0 && (
                      <span
                        className={cn("w-full rounded-t-sm", diff > 0 ? "bg-[var(--accent-2)] group-hover/bar:bg-[var(--accent-2-hover)]" : "bg-[var(--text-tertiary)]")}
                        style={{ height: diff > 0 ? height : 3 }}
                      />
                    )}
                  </span>
                )}
                {below && (
                  <span className={cn("flex h-7 sm:h-9 items-start", !above && "border-t border-[var(--border-hover)]")}>
                    {diff < 0 && <span className="w-full rounded-b-sm bg-[var(--text-tertiary)] group-hover/bar:bg-[var(--text-secondary)]" style={{ height }} />}
                  </span>
                )}
                <span className="pt-1 text-center font-mono text-xs leading-none tracking-[-0.04em] text-[var(--text-secondary)] group-hover/bar:text-[var(--text-primary)]">{shortMap(m.map)}</span>
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
