import { getServerSession } from "next-auth";
import { notFound } from "next/navigation";
import { HeatmapExplorer } from "@/components/maps/heatmap-explorer";
import { DEFAULT_MATCHES } from "@/lib/analysis/duel-zones";
import { loadZoneShapes, mapScope } from "@/lib/analysis/duel-zones-load";
import { TRADE_WINDOW_S } from "@/lib/analysis/tactics";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { mapDisplayName } from "@/lib/utils/mapNames";

interface Props {
  params: Promise<{ mapName: string }>;
}

/** Duels on one map across the viewer's and their teams' matches, the latest ones picked. */
export default async function MapHeatmapPage({ params }: Props) {
  const { mapName: map } = await params;
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) notFound();
  const [scope, shapes] = await Promise.all([mapScope(prisma, userId, map), loadZoneShapes(prisma, userId, map)]);
  if (!scope) notFound();

  const recent = Math.min(DEFAULT_MATCHES, scope.matches.filter((m) => m.side !== null).length);
  return <HeatmapExplorer map={map} mapName={mapDisplayName(map)} scope={scope} shapes={shapes} recent={recent} recentOurs={scope.focus.mode === "ours"} tradeSeconds={TRADE_WINDOW_S} />;
}
