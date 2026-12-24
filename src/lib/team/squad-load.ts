/** Roster screen from the DB: one scan of the members' libraries gives the team matches and who plays with us. */
import type { PrismaClient } from "@prisma/client";
import { anchorSite, isRole, type SideProfile } from "@/lib/roles/roles";
import { guessMemberSteamId, memberCandidates, uniqueDemos, type TeamContext } from "./load";
import { loadOverviewMatches, openingsBySide } from "./overview";
import { minTogether, teamSideInMatch, type FinalSide } from "./roster";
import { countRoles, identityChoices, squadPeers, type Squad, type SquadPlayer, type Suggestion } from "./squad";
import { buildTeamDashboard } from "./stats";

const SCAN_LIMIT = 200;
const MAX_PEERS = 6;

/** Newest in-game name of each SteamID. */
export async function inGameNames(prisma: PrismaClient, steamIds: string[]): Promise<Map<string, string>> {
  if (steamIds.length === 0) return new Map();
  const rows = await prisma.matchPlayer.findMany({
    where: { steamId: { in: steamIds } },
    orderBy: { match: { date: "desc" } },
    distinct: ["steamId"],
    select: { steamId: true, name: true },
  });
  return new Map(rows.map((r) => [r.steamId, r.name]));
}

/**
 * An invitation: the players the team lists without an account, whom the
 * visitor may be. Null when there is nothing to pick: nobody is listed, or the
 * demos already know the visitor as somebody else.
 */
export async function joinChoices(prisma: PrismaClient, teamId: string, userId: string, invited: string | null) {
  const [team, user, guess] = await Promise.all([
    prisma.team.findUnique({ where: { id: teamId }, select: { extraSteamIds: true, members: { select: { steamId: true, user: { select: { steamId: true } } } } } }),
    prisma.user.findUnique({ where: { id: userId }, select: { steamId: true } }),
    guessMemberSteamId(prisma, userId),
  ]);
  const taken = new Set(team?.members.map((m) => m.steamId ?? m.user.steamId));
  const names = await inGameNames(prisma, (team?.extraSteamIds ?? []).filter((id) => !taken.has(id)));
  const known = user?.steamId ?? guess;
  const preset = [invited, known].find((id) => id != null && names.has(id)) ?? null;
  if (names.size === 0 || (known !== null && preset === null)) return null;
  return { players: [...names].map(([steamId, name]) => ({ steamId, name })), preset };
}

/**
 * What each player did on each side over the given matches. The one place
 * team screens take a role from, so the roster and a match never disagree.
 */
export async function loadSideRoles(prisma: PrismaClient, matchIds: string[], steamIds: string[]): Promise<(steamId: string | null) => SquadPlayer["roles"]> {
  const samples = await prisma.normSample.findMany({
    where: { matchId: { in: matchIds }, steamId: { in: steamIds }, side: { in: ["CT", "T"] }, role: { not: null } },
    select: { steamId: true, side: true, role: true, profile: true },
  });
  const rolesOn = (steamId: string | null, side: FinalSide) =>
    countRoles(
      samples.flatMap((x) =>
        x.steamId === steamId && x.side === side && isRole(x.role) ? [{ role: x.role, site: anchorSite(x.profile as SideProfile | null) }] : [],
      ),
    );
  return (steamId) => ({ CT: rolesOn(steamId, "CT"), T: rolesOn(steamId, "T") });
}

/** `limit`: newest team matches the numbers come from. */
export async function loadSquad(prisma: PrismaClient, ctx: TeamContext, viewerId: string, limit: number): Promise<Squad> {
  const { roster } = ctx;
  const scan =
    roster.length === 0
      ? []
      : await prisma.match.findMany({
          where: {
            upload: { userId: { in: ctx.memberUserIds }, deletedAt: null, pro: false, status: "COMPLETED" },
            players: { some: { steamId: { in: roster } } },
          },
          orderBy: { date: "desc" },
          take: SCAN_LIMIT,
          select: {
            id: true,
            map: true,
            date: true,
            totalTicks: true,
            scoreCT: true,
            scoreT: true,
            upload: { select: { userId: true } },
            players: { select: { steamId: true, name: true, team: true } },
          },
        });
  // The viewer's copy of a demo first: it may be read more freely than a teammate's.
  const own = (m: (typeof scan)[number]) => m.upload?.userId === viewerId;
  const demos = uniqueDemos([...scan].sort((a, b) => Number(own(b)) - Number(own(a)))).sort((a, b) => b.date.getTime() - a.date.getTime());
  const heads = demos
    .flatMap((m) => {
      const teamSide = teamSideInMatch(m.players, roster);
      return teamSide ? [{ ...m, teamSide }] : [];
    })
    .slice(0, limit)
    .reverse();

  // The overview's loader: both screens count from the same rounds.
  const [matches, rolesOf, names, mine] = await Promise.all([
    loadOverviewMatches(prisma, heads),
    loadSideRoles(prisma, heads.map((m) => m.id), roster),
    inGameNames(prisma, roster),
    memberCandidates(prisma, viewerId),
  ]);
  const inputs = matches.map((m) => m.input);
  const rounds = matches.flatMap((m) => m.played.rounds);
  const summary = new Map(buildTeamDashboard(inputs, roster).players.map((p) => [p.steamId, p]));
  const linesOf = new Map(inputs.map((m) => [m.matchId, m.players.filter((p) => p.team === m.teamSide)]));

  const player = (steamId: string | null, rest: Pick<SquadPlayer, "key" | "member" | "name" | "image">): SquadPlayer => {
    const s = steamId ? summary.get(steamId) : undefined;
    return {
      ...rest,
      steamId,
      inGameName: (steamId && names.get(steamId)) || null,
      stats: s
        ? {
            matches: s.matches,
            rounds: s.rounds,
            rating: s.rating,
            adr: s.adr,
            kills: s.kills,
            deaths: s.deaths,
            openings: openingsBySide(rounds, s.steamId),
            clutchWins: s.clutchWins,
            clutchAttempts: s.clutchAttempts,
            tradedDeaths: s.deathsTraded.won,
            tradeDeaths: s.deathsTraded.played,
          }
        : null,
      form: s ? heads.map((m) => linesOf.get(m.id)?.find((p) => p.steamId === steamId)?.hltvRating ?? null) : [],
      roles: rolesOf(steamId),
    };
  };

  const members = ctx.members.map((m) =>
    player(m.steamId ?? m.user.steamId, {
      key: m.id,
      member: {
        id: m.id,
        userId: m.userId,
        role: m.role,
        isMe: m.id === ctx.memberId,
        linkedSteam: !m.user.steamId ? null : m.steamId && m.steamId !== m.user.steamId ? "hidden" : "used",
      },
      name: m.user.name,
      image: m.user.image,
    }),
  );
  const taken = new Set(members.flatMap((m) => m.steamId ?? []));
  const extras = ctx.team.extraSteamIds
    .filter((id) => !taken.has(id))
    .map((id) => player(id, { key: id, member: null, name: names.get(id) ?? null, image: null }));

  const peers = squadPeers(
    demos.map((m) => ({ players: m.players, own: own(m) })),
    roster,
    minTogether(roster.length),
  );
  const listed: Suggestion[] = extras.flatMap((p) => (p.steamId && p.name ? [{ steamId: p.steamId, name: p.name, matches: p.stats?.matches ?? null }] : []));
  return {
    players: [...members, ...extras],
    matches: heads.map((m) => ({
      id: m.id,
      map: m.map,
      us: m.teamSide === "CT" ? m.scoreCT : m.scoreT,
      them: m.teamSide === "CT" ? m.scoreT : m.scoreCT,
    })),
    peers: peers.slice(0, MAX_PEERS),
    me: identityChoices([listed, mine, peers], taken),
    others: identityChoices([listed, peers], taken),
  };
}
