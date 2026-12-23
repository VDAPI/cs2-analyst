import Link from "next/link";
import { getServerSession } from "next-auth";
import { ChevronRight, Flame } from "lucide-react";
import { MapThumb } from "@/components/match";
import { rowDate } from "@/components/match-list/format";
import { Panel, PanelGroup, Studio, StudioHeader } from "@/components/studio";
import { MatchRows, TOOL_ROW, TOOL_ROW_LINK, TOOL_THUMB } from "@/components/tools/match-rows";
import { pageSlice } from "@/components/ui";
import { ScreenCount, ToolEmptyScreen, ToolPager } from "@/components/tools/tool-screen";
import { allHeatMatches, type HeatMatch } from "@/lib/analysis/duel-zones-load";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";
import { MATCHES_PER_PAGE } from "@/lib/library";
import { cn } from "@/lib/utils/cn";
import { mapDisplayName } from "@/lib/utils/mapNames";

const MAPS_PANEL = "heatmapy.mapy";
const MATCHES_PANEL = "heatmapy.lista";

/** Every map with matches, then every match: both open the same screen. */
export default async function HeatmapsListPage({ searchParams }: { searchParams: Promise<{ page?: string | string[] }> }) {
  const [session, { t, locale }, { page }] = await Promise.all([getServerSession(authOptions), getT(), searchParams]);
  const userId = session?.user?.id;
  const matches = userId ? await allHeatMatches(prisma, userId) : [];

  if (matches.length === 0) {
    return <ToolEmptyScreen title={t("heatmaps.title")} icon={Flame} empty={t("heatmaps.emptyTitle")} text={t("heatmaps.emptyText")} />;
  }

  // Newest match first, so the first one of a map is its latest.
  const maps = new Map<string, HeatMatch[]>();
  for (const m of matches) maps.set(m.map, [...(maps.get(m.map) ?? []), m]);
  const byCount = [...maps].sort((a, b) => b[1].length - a[1].length);
  const shown = pageSlice(matches, Number(page), MATCHES_PER_PAGE);

  return (
    <Studio>
      <StudioHeader title={t("heatmaps.title")} meta={<ScreenCount label={t("tools.matches")} n={matches.length} />} />
      <PanelGroup panels={[MAPS_PANEL, MATCHES_PANEL]}>
        <Panel id={MAPS_PANEL} title={t("heatmaps.maps")} summary={byCount.length}>
          <div className="overflow-hidden">
            <ul
              className={cn(
                "-mb-px -mr-px grid *:border-b *:border-r *:border-[var(--border)]",
                byCount.length > 1 && "@[45rem]/studio:grid-cols-2",
                byCount.length > 2 && "@[72rem]/studio:grid-cols-3"
              )}
            >
              {byCount.map(([map, list]) => (
                <li key={map}>
                  <Link href={`/heatmaps/map/${map}`} aria-label={t("heatmaps.openMap", { map: mapDisplayName(map) })} className={cn(TOOL_ROW, TOOL_ROW_LINK)}>
                    <MapThumb map={map} className={TOOL_THUMB} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-display text-[15px] font-semibold">{mapDisplayName(map)}</span>
                      <span className="block truncate text-xs text-[var(--text-tertiary)]">{t("heatmaps.lastMatch", { date: rowDate(list[0].date, locale) })}</span>
                    </span>
                    <span className="shrink-0 text-[13px] text-[var(--text-tertiary)]">
                      {t("heatmaps.matches")} <span className="ml-1 font-mono text-[15px] font-semibold tabular-nums text-[var(--text-primary)]">{list.length}</span>
                    </span>
                    <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-[var(--text-tertiary)]" />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </Panel>
        <Panel id={MATCHES_PANEL} title={t("heatmaps.matches")} summary={matches.length} bodyClassName="scroll-mt-28">
          <MatchRows matches={shown.items} href={(id) => `/heatmaps/${id}`} openLabel={t("heatmaps.open")} />
          <ToolPager page={shown.page} pages={shown.pages} path="/heatmaps" anchor={`panel-${MATCHES_PANEL.replaceAll(".", "-")}`} />
        </Panel>
      </PanelGroup>
    </Studio>
  );
}
