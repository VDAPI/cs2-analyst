import { getServerSession } from "next-auth";
import { notFound } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";
import { ownMatchWhere } from "@/lib/sharing/access";
import { defaultLineup, lineupName, loadViewerSide } from "@/lib/team/viewer-side";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { radarConfigFor } from "@/lib/utils/maps";
import { GrenadeViewer } from "./grenade-viewer";

interface Props {
  params: Promise<{ matchId: string }>;
}

export default async function GrenadeAnalysisPage({ params }: Props) {
  const { matchId } = await params;
  const [session, { t }] = await Promise.all([getServerSession(authOptions), getT()]);
  // Teammates read a team match too, like the 2D replay.
  const where = await ownMatchWhere(matchId, { allowTeam: true });
  if (!where || !session?.user?.id) notFound();

  const [match, sideOf] = await Promise.all([
    prisma.match.findFirst({
      where,
      select: {
        map: true,
        scoreCT: true,
        scoreT: true,
        players: { select: { steamId: true, name: true, team: true, kills: true }, orderBy: { name: "asc" } },
        _count: { select: { rounds: true } },
      },
    }),
    loadViewerSide(prisma, session.user.id),
  ]);
  if (!match) notFound();

  const players = match.players.map((p) => ({ ...p, team: p.team === "T" ? ("T" as const) : ("CT" as const) }));
  const ours = sideOf(players);
  const name = (side: "CT" | "T") =>
    ours ? t(side === ours ? "grenadesView.ours" : "grenadesView.rivals") : lineupName(players.filter((p) => p.team === side));
  return (
    <GrenadeViewer
      matchId={matchId}
      map={match.map}
      mapName={mapDisplayName(match.map)}
      mapConfig={radarConfigFor(match.map)}
      players={players}
      rounds={match._count.rounds}
      score={{ CT: match.scoreCT, T: match.scoreT }}
      home={ours ?? defaultLineup(match)}
      teamNames={{ CT: name("CT"), T: name("T") }}
      won={ours ? match[ours === "CT" ? "scoreCT" : "scoreT"] > match[ours === "CT" ? "scoreT" : "scoreCT"] : false}
    />
  );
}
