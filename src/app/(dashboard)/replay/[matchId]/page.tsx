import { prisma } from "@/lib/db/prisma";
import { ownMatchWhere } from "@/lib/sharing/access";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { notFound } from "next/navigation";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { radarConfigFor } from "@/lib/utils/maps";
import { WEAPON_PRICE } from "@/lib/match/economy";
import { ReplayViewer } from "./replay-viewer";
import { roundBuys } from "./round-economy";
import { getReplayViewer } from "@/lib/replay/viewer-context";
import type { Side } from "@/lib/replay/types";
import { decodePlaylist, playlistHref } from "@/lib/replay/playlist";

interface Props {
  params: Promise<{ matchId: string }>;
  searchParams: Promise<{ round?: string; tick?: string; player?: string; finding?: string; pl?: string; pi?: string; }>;
}

export default async function ReplayPage({ params, searchParams }: Props) {
  const { matchId } = await params;
  // Deep link to a moment (mechanics page, report): ?round=N&tick=T&player=S&finding=F
  const query = await searchParams;
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) notFound();
  const linkedRound = Number(query.round) || 1;
  const linkedTick = Number(query.tick) || null;

  // The uploader's own match, or a team / rival match of a teammate (S17):
  // the replay APIs (ticks, kills, bombs) answer the owner, a teammate of such
  // a match or a share token; shares open /s/[token] instead.
  const where = await ownMatchWhere(matchId, { allowTeam: true });
  if (!where) notFound();

  const [match, viewer, shots] = await Promise.all([
    prisma.match.findFirst({
      where,
      include: {
        rounds: {
          orderBy: { number: "asc" },
          select: {
            id: true,
            number: true,
            winner: true,
            winReason: true,
            ctScore: true,
            tScore: true,
            ctEquipVal: true,
            tEquipVal: true,
            ctMoney: true,
            tMoney: true,
            buyType_CT: true,
            players: { select: { steamId: true, equipValue: true, money: true } },
            kills: { select: { tick: true }, orderBy: { tick: "asc" }, take: 1 },
          },
        },
        players: {
          select: {
            steamId: true,
            name: true,
            team: true,
          },
        },
      },
    }),
    getReplayViewer(prisma, userId, matchId),
    // Only to leave out amounts read before the buying ended (older analyses).
    prisma.shotEvent.groupBy({
      by: ["roundId", "steamId", "weapon"],
      where: { round: { matchId }, weapon: { in: Object.keys(WEAPON_PRICE) } },
      _min: { tick: true },
    }),
  ]);
  if (!match || !viewer) notFound();

  // Open with the linked player selected; a team's member starts with the whole
  // team, a lone player with themselves.
  const linked = match.players.some((p) => p.steamId === query.player) ? query.player! : null;
  const round = match.rounds.some((r) => r.number === linkedRound) ? linkedRound : (match.rounds[0]?.number ?? 1);

  // A playlist from the team analysis: the rounds to step through (?pl=&pi=).
  const entries = decodePlaylist(query.pl);
  const pi = Math.min(Math.max(0, Number(query.pi) || 0), Math.max(0, entries.length - 1));

  return (
    <ReplayViewer
      // A new round of the playlist remounts the viewer on that round.
      key={`${matchId}:${round}:${linkedTick ?? ""}:${query.finding ?? ""}`}
      match={{
        matchId,
        mapName: mapDisplayName(match.map),
        mapConfig: radarConfigFor(match.map),
        rounds: match.rounds.map(({ number, winner, winReason, ctScore, tScore }) => ({ number, winner: winner as Side, winReason, ctScore, tScore })),
        buys: roundBuys(
          match.rounds,
          match.players,
          shots.map((s) => ({ ...s, tick: s._min.tick ?? 0 }))
        ),
        players: match.players.map((p) => ({ ...p, team: p.team as Side })),
        scoreCT: match.scoreCT,
        scoreT: match.scoreT,
        viewer,
        playlist:
          entries.length > 1
            ? {
                index: pi,
                total: entries.length,
                prevHref: pi > 0 ? playlistHref(entries, pi - 1) : null,
                nextHref: pi < entries.length - 1 ? playlistHref(entries, pi + 1) : null,
              }
            : null,
      }}
      start={{
        round,
        tick: round === linkedRound ? linkedTick : null,
        player: linked ?? (viewer.team ? null : viewer.steamId),
        findingId: query.finding ?? null,
      }}
    />
  );
}
