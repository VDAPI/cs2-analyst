import { getServerSession } from "next-auth";
import { notFound } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { ownMatchWhere } from "@/lib/sharing/access";
import { guessMemberSteamId } from "@/lib/team/load";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { radarConfigFor } from "@/lib/utils/maps";
import { GrenadeViewer } from "./grenade-viewer";

interface Props {
  params: Promise<{ matchId: string }>;
}

export default async function GrenadeAnalysisPage({ params }: Props) {
  const { matchId } = await params;
  const session = await getServerSession(authOptions);
  // Teammates read a team match too, like the 2D replay.
  const where = await ownMatchWhere(matchId, { allowTeam: true });
  if (!where || !session?.user?.id) notFound();

  const [match, me] = await Promise.all([
    prisma.match.findFirst({
      where,
      select: {
        map: true,
        scoreCT: true,
        scoreT: true,
        players: { select: { steamId: true, name: true, team: true }, orderBy: { name: "asc" } },
        _count: { select: { rounds: true } },
      },
    }),
    viewerSteamId(session.user.id),
  ]);
  if (!match) notFound();

  const players = match.players.map((p) => ({ steamId: p.steamId, name: p.name, team: p.team === "T" ? ("T" as const) : ("CT" as const) }));
  return (
    <GrenadeViewer
      matchId={matchId}
      mapName={mapDisplayName(match.map)}
      mapConfig={radarConfigFor(match.map)}
      players={players}
      rounds={match._count.rounds}
      scoreCT={match.scoreCT}
      scoreT={match.scoreT}
      myTeam={players.find((p) => p.steamId === me)?.team ?? null}
    />
  );
}

/** The linked Steam account, else the player this account's demos have in common. */
async function viewerSteamId(userId: string): Promise<string | null> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { steamId: true } });
  return user?.steamId ?? guessMemberSteamId(prisma, userId);
}
