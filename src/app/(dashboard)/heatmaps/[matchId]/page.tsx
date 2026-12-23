import { getServerSession } from "next-auth";
import { notFound } from "next/navigation";
import { HeatmapExplorer } from "@/components/maps/heatmap-explorer";
import { heatScope, loadViewer, loadZoneShapes, recentMatches } from "@/lib/analysis/duel-zones-load";
import { TRADE_WINDOW_S } from "@/lib/analysis/tactics";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { ownMatchWhere } from "@/lib/sharing/access";
import { mapDisplayName } from "@/lib/utils/mapNames";

interface Props {
  params: Promise<{ matchId: string }>;
}

/** Duels of one match, for its uploader and, in a team or rival match, their teammates. */
export default async function HeatmapPage({ params }: Props) {
  const { matchId } = await params;
  const [session, where] = await Promise.all([getServerSession(authOptions), ownMatchWhere(matchId, { allowTeam: true })]);
  const userId = session?.user?.id;
  const match = userId && where ? await prisma.match.findFirst({ where, select: { id: true, map: true } }) : null;
  if (!userId || !match) notFound();
  const [[scope, recent], shapes] = await Promise.all([
    loadViewer(prisma, userId).then((viewer) =>
      Promise.all([heatScope(prisma, viewer, [match.id]), recentMatches(prisma, viewer, match.map, match.id)])
    ),
    loadZoneShapes(prisma, userId, match.map),
  ]);

  return <HeatmapExplorer matchId={match.id} map={match.map} mapName={mapDisplayName(match.map)} scope={scope} shapes={shapes} recent={recent.n} recentOurs={recent.ours} tradeSeconds={TRADE_WINDOW_S} />;
}
