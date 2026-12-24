import { LazyDetails } from "@/components/ui";
import { findingCopy } from "@/lib/coach/copy";
import { prisma } from "@/lib/db/prisma";
import type { Locale } from "@/lib/i18n/config";
import type { TFunction } from "@/lib/i18n/translate";
import { loadCurrentFindings, rankMistakes } from "@/lib/team/overview";
import { buildTeamDashboard, type TeamDashboard, type TeamMatchInput } from "@/lib/team/stats";

const SHOWN = 8;
const OPEN = 3;

/** The lineup's mistakes over the matches with current findings, the costliest first; outdated ones are analysed again first, so never wait for this above the fold. */
export async function loadMistakes(inputs: TeamMatchInput[], roster: string[]): Promise<TeamDashboard> {
  const findings = await loadCurrentFindings(
    prisma,
    inputs.map((m) => m.matchId)
  );
  const d = buildTeamDashboard(
    inputs.flatMap((m) => (findings.has(m.matchId) ? [{ ...m, findings: findings.get(m.matchId)! }] : [])),
    roster
  );
  return { ...d, findings: rankMistakes(d.findings).slice(0, SHOWN) };
}

/** The first line of the list, for the shut section. */
export async function TopMistake({ t, locale, mistakes, of }: { t: TFunction; locale: Locale; mistakes: Promise<TeamDashboard>; of: number }) {
  const d = await mistakes;
  const top = d.findings[0];
  if (!top) return <>0</>;
  return (
    <>
      <span className="font-sans">{findingCopy(top.type, locale).label}</span> {top.count}
      {d.matches < of && <span className="font-sans font-normal text-[var(--text-tertiary)]"> · {t("teamOverview.mistakesOf", { n: d.matches, of })}</span>}
    </>
  );
}

/** What the lineup does wrong most: the first few open, the rest one click away. */
export async function Mistakes({ t, locale, mistakes, of }: { t: TFunction; locale: Locale; mistakes: Promise<TeamDashboard>; of: number }) {
  const d = await mistakes;
  const nameOf = new Map(d.players.map((p) => [p.steamId, p.name]));
  if (d.findings.length === 0) return <p className="px-3 py-4 text-sm text-[var(--text-secondary)] sm:px-5">{t("teamOverview.noMistakes")}</p>;
  const list = (rows: TeamDashboard["findings"]) => (
    <ul className="divide-y divide-[var(--border)]">
      {rows.map((f) => (
        <li key={f.type} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 px-3 py-2 sm:px-5">
          <p className="truncate text-sm font-medium">{findingCopy(f.type, locale).label}</p>
          <p className="text-right font-mono text-base font-semibold leading-5 tabular-nums">{f.count}</p>
          <p className="truncate text-xs text-[var(--text-secondary)]">
            {f.players
              .slice(0, 3)
              .map((p) => `${nameOf.get(p.steamId) ?? p.steamId} ${p.count}`)
              .join(" · ")}
          </p>
          <p className="text-right font-mono text-xs tabular-nums text-[var(--text-tertiary)]">{t("team.per10", { n: f.per10.toFixed(1) })}</p>
        </li>
      ))}
    </ul>
  );
  const more = d.findings.slice(OPEN);
  return (
    <>
      {d.matches < of && (
        <p className="border-b border-[var(--border)] px-3 py-2 font-mono text-xs text-[var(--text-secondary)] sm:px-5">{t("teamOverview.mistakesOf", { n: d.matches, of })}</p>
      )}
      {list(d.findings.slice(0, OPEN))}
      {more.length > 0 && (
        <LazyDetails
          className="group/more border-t border-[var(--border)]"
          summary={
            <summary className="flex min-h-9 cursor-pointer list-none items-center px-3 text-[13px] font-semibold text-[var(--accent-hover)] hover:underline focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:px-5 pointer-coarse:min-h-11 group-open/more:hidden [&::-webkit-details-marker]:hidden">
              {t("teamOverview.more", { n: more.length })}
            </summary>
          }
        >
          {list(more)}
        </LazyDetails>
      )}
    </>
  );
}
