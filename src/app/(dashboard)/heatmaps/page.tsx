import Link from "next/link";
import { getServerSession } from "next-auth";
import { ChevronRight, Flame } from "lucide-react";
import { MapThumb } from "@/components/match";
import { Panel, PanelGroup, Studio, StudioHeader } from "@/components/studio";
import { ToolEmptyState } from "@/components/tools/tool-match-grid";
import { allHeatMatches, type HeatMatch } from "@/lib/analysis/duel-zones-load";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";
import { formatDate } from "@/lib/utils/formatters";
import { mapDisplayName } from "@/lib/utils/mapNames";

const MAPS_PANEL = "heatmapy.mapy";
const MATCHES_PANEL = "heatmapy.lista";

/** Every map with matches, then every match: both open the same screen. */
export default async function HeatmapsListPage() {
  const [session, { t }] = await Promise.all([getServerSession(authOptions), getT()]);
  const userId = session?.user?.id;
  const matches = userId ? await allHeatMatches(prisma, userId) : [];

  if (matches.length === 0) {
    return (
      <div className="space-y-6">
        <h1 className="font-display text-2xl font-bold">{t("heatmaps.title")}</h1>
        <ToolEmptyState icon={Flame} title={t("heatmaps.emptyTitle")} text={t("heatmaps.emptyText")} />
      </div>
    );
  }

  // Newest match first, so the first one of a map is its latest.
  const maps = new Map<string, HeatMatch[]>();
  for (const m of matches) maps.set(m.map, [...(maps.get(m.map) ?? []), m]);
  const byCount = [...maps].sort((a, b) => b[1].length - a[1].length);
  const row = "flex min-h-14 items-center gap-3 px-3 hover:bg-[var(--surface-2)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:px-5";

  return (
    <Studio>
      <StudioHeader title={t("heatmaps.title")} />
      <PanelGroup panels={[MAPS_PANEL, MATCHES_PANEL]}>
        <Panel id={MAPS_PANEL} title={t("heatmaps.maps")} summary={byCount.length}>
          <ul className="grid divide-y divide-[var(--border)] @[45rem]/studio:grid-cols-2 @[45rem]/studio:divide-y-0 @[72rem]/studio:grid-cols-3">
            {byCount.map(([map, list]) => (
              <li key={map}>
                <Link href={`/heatmaps/map/${map}`} aria-label={t("heatmaps.openMap", { map: mapDisplayName(map) })} className={row}>
                  <MapThumb map={map} size="md" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-display text-base font-semibold">{mapDisplayName(map)}</span>
                    <span className="block truncate text-[13px] text-[var(--text-tertiary)]">{t("heatmaps.lastMatch", { date: formatDate(list[0].date) })}</span>
                  </span>
                  <span className="shrink-0 text-[13px] text-[var(--text-tertiary)]">
                    {t("heatmaps.matches")} <span className="ml-1 font-mono text-[15px] font-semibold tabular-nums text-[var(--text-primary)]">{list.length}</span>
                  </span>
                  <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-[var(--text-tertiary)]" />
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel id={MATCHES_PANEL} title={t("heatmaps.matches")} summary={matches.length}>
          <ul className="divide-y divide-[var(--border)]">
            {matches.map((m) => (
              <li key={m.id}>
                <Link
                  href={`/heatmaps/${m.id}`}
                  aria-label={t("heatmaps.open", { map: mapDisplayName(m.map), score: m.score.join(":"), rival: m.rival })}
                  className={row}
                >
                  <MapThumb map={m.map} size="sm" />
                  <span className="w-20 shrink-0 truncate font-display text-sm font-semibold">{mapDisplayName(m.map)}</span>
                  <span className="w-14 shrink-0 font-mono text-[15px] font-semibold tabular-nums">
                    <span className={m.side && m.score[0] > m.score[1] ? "text-[var(--accent-2)]" : undefined}>{m.score[0]}</span>:{m.score[1]}
                  </span>
                  <span className="min-w-0 flex-1 text-sm text-[var(--text-secondary)]">
                    <span className="block truncate">{m.rival}</span>
                    <span className="block text-xs text-[var(--text-tertiary)] sm:hidden">{formatDate(m.date)}</span>
                  </span>
                  <span className="hidden shrink-0 font-mono text-[13px] tabular-nums text-[var(--text-tertiary)] sm:block">{formatDate(m.date)}</span>
                  <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-[var(--text-tertiary)]" />
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      </PanelGroup>
    </Studio>
  );
}
