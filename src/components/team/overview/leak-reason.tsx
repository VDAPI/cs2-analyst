import Link from "next/link";
import { ArrowRight, ChevronRight } from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import type { Locale } from "@/lib/i18n/config";
import type { TFunction } from "@/lib/i18n/translate";
import { loadLineupBase } from "@/lib/lineups/base";
import { lineupPlaces } from "@/lib/lineups/names";
import type { TeamContext } from "@/lib/team/load";
import { getOwnMapReport } from "@/lib/team/map-report";
import type { PlayedMatch, SideLeak } from "@/lib/team/overview";
import { answerLineup, leakStage, leakWhy, type LeakWhy } from "@/lib/team/overview-why";
import { flatPoint, focusCrop, radarPoint } from "@/lib/team/play-map";
import { cn } from "@/lib/utils/cn";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { PlayMap } from "@/components/team/play-map";
import { leakTitle } from "./cost";
import { Watch } from "./watch";

/** Maps whose reports are read for one reason. */
const MAX_MAPS = 3;

interface XY {
  x: number;
  y: number;
}

/** The smoke the advice asks for, opened in the lineups; without one there, the map's list. */
async function lineupLink(t: TFunction, ctx: TeamContext, viewerId: string, why: LeakWhy) {
  if (!why.answer || !why.at || !why.from) return null;
  const { map } = why.at;
  const base = await loadLineupBase(prisma, map, await lineupPlaces(prisma, viewerId, map, ctx.team.id), viewerId);
  const found = answerLineup(base, why.from, flatPoint(map));
  return {
    href: `/lineups?${new URLSearchParams({ map, tab: "base", ...(found && { lineup: found.key }) })}`,
    text: found ? t("teamOverview.lineupOn", { place: why.from.place }) : t("teamOverview.lineupsOn", { map: mapDisplayName(map) }),
  };
}

/** A name goes past the end of the shots, not on top of the crosses. */
function beyond(from: XY | null, to: XY): XY {
  if (!from) return { x: to.x, y: to.y + LABEL_U };
  const k = LABEL_U / Math.max(1, Math.hypot(to.x - from.x, to.y - from.y));
  return { x: to.x + (to.x - from.x) * k, y: to.y + (to.y - from.y) * k };
}
const LABEL_U = 330;

/** The shots with enough of the map around them to see which part it is. */
function crop(map: string, duels: LeakWhy["duels"]) {
  const at = radarPoint(map);
  const points = duels.flatMap((d) => [at(...d.from), at(...d.to)]);
  return focusCrop(map, points.flatMap(([x, y]) => [[x - AROUND, y - AROUND], [x + AROUND, y + AROUND]] as Array<[number, number]>), 1.25);
}
/** Radar pixels. */
const AROUND = 130;

interface Props {
  t: TFunction;
  locale: Locale;
  ctx: TeamContext;
  leak: SideLeak;
  viewerId: string;
  matches: PlayedMatch[];
  /** Matches the team's plan shows. */
  limit?: number;
}

/** Why the weak side loses: the shared reason, where, from where, and the rounds to watch. Without one, only the rounds. */
export async function LeakReason({ t, locale, ctx, viewerId, leak, matches, limit }: Props) {
  const lostOn = new Map<string, number>();
  for (const m of matches) lostOn.set(m.map, (lostOn.get(m.map) ?? 0) + m.rounds.filter((r) => r.side === leak.side && !r.won).length);
  const maps = leak.map ? [leak.map] : [...lostOn].sort((a, b) => b[1] - a[1]).slice(0, MAX_MAPS).map(([map]) => map);
  // One at a time: a report that isn't cached yet decodes its matches' whole replay.
  const sheets = [];
  for (const map of maps) {
    const { report } = await getOwnMapReport(prisma, ctx, map, limit);
    if (report) sheets.push({ map, report });
  }
  const why = leakWhy(
    leak,
    sheets,
    matches.map((m) => ({ matchId: m.matchId, tickRate: m.rounds[0]?.tickRate ?? 64 }))
  );
  const box = "mt-4 border-t border-[var(--border)] pt-4";
  if (!why) {
    return (
      <div className={box}>
        <Watch t={t} locale={locale} title={leakTitle(t, leak)} moments={leak.missed} />
      </div>
    );
  }
  const { at, from, answer, duels } = why;
  // The advice stands without its link.
  const lineup = await lineupLink(t, ctx, viewerId, why).catch((err) => {
    console.error(`[team] lineup for the advice team=${ctx.team.id}`, err);
    return null;
  });
  const title = t(`teamMatch.why.${why.reason}`);
  const shared = duels.filter((d) => d.shared);
  const mean = (i: 0 | 1) => shared.reduce((sum, d) => sum + d.to[i], 0) / Math.max(1, shared.length);
  const dead = { x: mean(0), y: mean(1) };
  const fact = (label: string, n: number, of: number) => (
    <span className="whitespace-nowrap">
      {label}{" "}
      <span className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">
        {n}/{of}
      </span>
    </span>
  );
  return (
    <div className={cn(box, "grid gap-x-4 gap-y-3", at && shared.length > 0 && "sm:grid-cols-[minmax(0,1fr)_200px]")}>
      <div className="min-w-0">
        <p className="flex items-baseline gap-x-2">
          <b className="font-mono text-[28px] font-semibold leading-none tracking-[-0.05em] tabular-nums">
            {why.n}/{why.of}
          </b>
          <span className="text-xs text-[var(--text-secondary)]">{t(`teamOverview.whyOf.${leak.side}.${leakStage(leak)}`)}</span>
        </p>
        <h3 className="mt-1.5 font-display text-lg font-semibold leading-tight">{title}</h3>
        {at && (
          <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-sm text-[var(--text-secondary)]">
            {fact(maps.length > 1 ? `${mapDisplayName(at.map)}: ${at.place}` : at.place, at.n, why.n)}
            {from && fact(t(from.awp === from.n ? "teamOverview.awpFrom" : "teamOverview.shotFrom", { place: from.place }), from.n, at.n)}
          </p>
        )}
        {answer && at && from && (
          <p className="mt-2 flex items-start gap-1.5 text-sm font-semibold leading-snug">
            <ArrowRight aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" />
            {t("teamOverview.smokeFirst", { at: at.place, from: from.place })}
          </p>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
          <Watch t={t} locale={locale} title={title} moments={why.moments} />
          {lineup && (
            <Link
              href={lineup.href}
              className="inline-flex h-8 items-center gap-1 rounded text-sm font-semibold text-[var(--accent-hover)] hover:underline focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11"
            >
              {lineup.text}
              <ChevronRight className="h-4 w-4" aria-hidden />
            </Link>
          )}
        </div>
      </div>
      {at && shared.length > 0 && (
        <PlayMap
          map={at.map}
          label={t("teamOverview.whyMap", { map: mapDisplayName(at.map) })}
          crop={crop(at.map, shared)}
          lines={shared.map((d) => ({ ...d, tone: "mistake" as const, cross: leak.side }))}
          callouts={[
            { ...beyond(from, dead), text: at.place },
            ...(from ? [{ ...beyond(dead, from), text: from.place }] : []),
          ]}
          className="self-start overflow-hidden rounded-md"
        />
      )}
    </div>
  );
}
