import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";
import { isShareToken } from "@/lib/sharing/share";
import { teamMaps } from "@/lib/team/load";
import { getTeamMapReport } from "@/lib/team/map-report";
import { positionsTeamId } from "@/lib/team/map-lanes-load";
import { mapHref, type RawQuery } from "@/lib/team/map-view";
import { Studio } from "@/components/studio";
import { MapPicker } from "@/components/team/map-picker";
import { PrintButton } from "@/components/team/print-button";
import { MapAnalysis } from "@/components/team/map-analysis/map-analysis";
import { NoDemos } from "@/components/team/map-analysis/no-demos";

interface Props {
  params: Promise<{ token: string }>;
  searchParams: Promise<RawQuery>;
}

export const metadata: Metadata = { title: "Analiza drużyny — CS2 Analyst", robots: { index: false } };

/**
 * /s/team/<token> — a shared team analysis, read-only and without signing in:
 * the owner's team-analysis demos of the shared roster, one map at a time.
 * No replay links or boards (those need the owner's account).
 */
export default async function SharedTeamPage({ params, searchParams }: Props) {
  const { token } = await params;
  const raw = await searchParams;
  if (!isShareToken(token)) notFound();
  const share = await prisma.teamShare.findUnique({ where: { token } });
  if (!share || share.revokedAt) notFound();
  const { t } = await getT();

  const maps = await teamMaps(prisma, share.userId, share.steamIds);
  const map = maps.find((m) => m.map === raw.map)?.map ?? maps[0]?.map;
  const teamId = await positionsTeamId(prisma, share.userId);
  const report = map ? await getTeamMapReport(prisma, share.userId, share.steamIds, map, undefined, teamId) : null;
  const path = `/s/team/${token}`;

  return (
    <main className="mx-auto max-w-[1440px] px-3 py-4 sm:px-6 sm:py-8">
      {/* clip, not hidden: the map stays in view while the list scrolls. */}
      <Studio inset className="overflow-clip">
        <header className="flex min-h-16 flex-wrap items-center gap-x-4 gap-y-2 border-b border-[var(--border)] px-3 py-2 sm:px-5">
          <h1 className="min-w-0 truncate font-display text-xl font-bold leading-tight tracking-[0.02em] sm:text-[26px]">{share.title}</h1>
          <div className="ml-auto flex min-w-0 flex-wrap items-center gap-2">
            {maps.length > 0 && <MapPicker className="max-sm:hidden" label={t("teamMap.mapsLabel")} items={maps.map((m) => ({ map: m.map, matches: m.matches, href: mapHref(path, m.map, raw), active: m.map === map }))} />}
            <PrintButton label={t("teamMap.print")} />
          </div>
        </header>
        {report && map ? <MapAnalysis report={report} map={map} maps={maps} path={path} raw={raw} whose="rival" shared /> : <NoDemos shared />}
      </Studio>
    </main>
  );
}
