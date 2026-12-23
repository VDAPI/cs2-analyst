import { getServerSession } from "next-auth";
import { notFound } from "next/navigation";
import { HeatmapExplorer } from "@/components/maps/heatmap-explorer";
import { heatScope, loadZoneShapes, recentMatches } from "@/lib/analysis/duel-zones-load";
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
  const [scope, shapes, recent] = await Promise.all([
    heatScope(prisma, userId, [match.id]),
    loadZoneShapes(prisma, userId, match.map),
    recentMatches(prisma, userId, match.map, match.id),
  ]);

  return <HeatmapExplorer matchId={match.id} map={match.map} mapName={mapDisplayName(match.map)} scope={scope} shapes={shapes} recent={recent} tradeSeconds={TRADE_WINDOW_S} />;
}
