import Link from "next/link";
import { ArrowRight, Play } from "lucide-react";
import { LazyDetails } from "@/components/ui";
import { findingCopy } from "@/lib/coach/copy";
import { prisma } from "@/lib/db/prisma";
import type { Locale } from "@/lib/i18n/config";
import type { TFunction } from "@/lib/i18n/translate";
import { playlistHref } from "@/lib/replay/playlist";
import { loadCurrentFindings, mistakeMoments, rankMistakes, type Moment, type PlayedMatch } from "@/lib/team/overview";
import { buildTeamDashboard, type TeamDashboard, type TeamMatchInput } from "@/lib/team/stats";

const SHOWN = 8;
const OPEN = 3;
/** Moments one row plays, newest first. */
const MAX_MOMENTS = 20;

export type MistakesData = TeamDashboard & { moments: Map<string, Moment[]> };

/** The lineup's mistakes over the matches with current findings, the costliest first; outdated ones are analysed again first, so never wait for this above the fold. */
export async function loadMistakes(inputs: TeamMatchInput[], played: PlayedMatch[], roster: string[]): Promise<MistakesData> {
  const findings = await loadCurrentFindings(
    prisma,
    inputs.map((m) => m.matchId)
  );
  const d = buildTeamDashboard(
    inputs.flatMap((m) => (findings.has(m.matchId) ? [{ ...m, findings: findings.get(m.matchId)! }] : [])),
    roster
  );
  return { ...d, findings: rankMistakes(d.findings).slice(0, SHOWN), moments: mistakeMoments(played, findings, roster) };
}

/** The first line of the list, for the shut section. */
export async function TopMistake({ t, locale, mistakes, of }: { t: TFunction; locale: Locale; mistakes: Promise<MistakesData>; of: number }) {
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
export async function Mistakes({ t, locale, mistakes, of }: { t: TFunction; locale: Locale; mistakes: Promise<MistakesData>; of: number }) {
  const d = await mistakes;
  const nameOf = new Map(d.players.map((p) => [p.steamId, p.name]));
  if (d.findings.length === 0) return <p className="px-3 py-4 text-sm text-[var(--text-secondary)] sm:px-5">{t("teamOverview.noMistakes")}</p>;
  const per10 = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const list = (rows: TeamDashboard["findings"], first = false) => (
    <ul className="divide-y divide-[var(--border)]">
      {rows.map((f, i) => (
        <li key={f.type}>
          <Link
            href={playlistHref((d.moments.get(f.type) ?? []).slice(0, MAX_MOMENTS), 0, true)}
            aria-label={t("teamOverview.watchLabel", { title: findingCopy(f.type, locale).label, rounds: Math.min(f.count, MAX_MOMENTS) })}
            className="group/fault grid min-h-[52px] grid-cols-[minmax(0,1fr)_auto_32px] items-center gap-x-3 px-3 py-2 transition-colors hover:bg-[var(--surface-2)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:px-5"
          >
            <span className="min-w-0">
              <span className="block text-sm font-medium">{findingCopy(f.type, locale).label}</span>
              <span className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-[var(--text-secondary)]">
                {f.players.slice(0, 3).map((p) => (
                  <span key={p.steamId} className="whitespace-nowrap">
                    {nameOf.get(p.steamId) ?? p.steamId} <span className="font-mono tabular-nums">{p.count}</span>
                  </span>
                ))}
              </span>
              {/* What to do about it, only for the one that costs most. */}
              {first && i === 0 && (
                <span className="mt-1 flex items-start gap-1.5 text-sm leading-snug">
                  <ArrowRight aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" />
                  {findingCopy(f.type, locale).advice}
                </span>
              )}
            </span>
            <span className="text-right">
              <span className="block font-mono text-base font-semibold leading-5 tabular-nums">{f.count}</span>
              <span className="block whitespace-nowrap font-mono text-xs tabular-nums text-[var(--text-tertiary)]">{t("team.per10", { n: per10.format(f.per10) })}</span>
            </span>
            <span aria-hidden className="grid h-8 w-8 place-items-center rounded-md border border-[var(--border-hover)] text-[var(--accent-hover)] transition-colors group-hover/fault:border-[var(--accent)] group-hover/fault:bg-[var(--accent)] group-hover/fault:text-[var(--on-accent)]">
              <Play className="h-3 w-3 fill-current" />
            </span>
          </Link>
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
      {list(d.findings.slice(0, OPEN), true)}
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
