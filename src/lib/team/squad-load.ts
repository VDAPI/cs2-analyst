/** Roster screen from the DB: one scan of the members' libraries gives the team matches and who plays with us. */
import type { PrismaClient } from "@prisma/client";
import { findingCopy } from "@/lib/coach/copy";
import { findingDef } from "@/lib/findings/catalog";
import type { Locale } from "@/lib/i18n/config";
import { anchorSite, isRole, type SideProfile } from "@/lib/roles/roles";
import { guessMemberSteamId, memberCandidates, uniqueDemos, type TeamContext } from "./load";
import { loadMapLanes } from "./map-lanes-load";
import { deathsOf, loadCurrentFindings, loadOverviewMatches, openingKill, openingsBySide, triesOf, type PlayedRound } from "./overview";
import { minTogether, teamSideInMatch, type FinalSide } from "./roster";
import { anchorOf, countRoles, identityChoices, jobGaps, squadPeers, type JobTry, type PlayerMistake, type RoleCount, type Squad, type SquadPlayer, type Suggestion } from "./squad";
import { buildTeamDashboard } from "./stats";

const SCAN_LIMIT = 200;
const MAX_PEERS = 6;
/** Moments one link plays: a training's worth. */
const MAX_MOMENTS = 10;
/** Seconds of play before a death or a mistake. */
const DEATH_LEAD_S = 5;
const MISTAKES_PER_PLAYER = 2;
/** Once is not what a player does wrong. */
const MIN_MISTAKES = 2;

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
    select: { steamId: true, side: true, role: true, profile: true, match: { select: { map: true } } },
  });
  await Promise.all([...new Set(samples.map((x) => x.match.map))].map((map) => loadMapLanes(prisma, map)));
  const rolesOn = (steamId: string | null, side: FinalSide) =>
    countRoles(
      samples.flatMap((x): Array<Pick<RoleCount, "role" | "site">> => {
        if (x.steamId !== steamId || x.side !== side || !isRole(x.role)) return [];
        const profile = x.profile as SideProfile | null;
        return [x.role === "anchor" ? anchorOf(x.match.map, profile?.roundSpots?.flatMap((r) => r.place ?? []) ?? [], anchorSite(profile)) : { role: x.role, site: null }];
      }),
    );
  return (steamId) => ({ CT: rolesOn(steamId, "CT"), T: rolesOn(steamId, "T") });
}

/** The rounds that show whether somebody does a job: first duels on T, the retakes of each site, frags with the AWP of both teams. */
async function loadJobTries(prisma: PrismaClient, matchIds: string[], rounds: PlayedRound[]): Promise<JobTry[]> {
  const [plants, awps] = await Promise.all([
    prisma.bombEvent.findMany({ where: { type: "PLANTED", round: { matchId: { in: matchIds } } }, select: { site: true, round: { select: { matchId: true, number: true } } } }),
    prisma.kill.findMany({
      where: { weapon: { contains: "awp", mode: "insensitive" }, round: { matchId: { in: matchIds } } },
      orderBy: { tick: "asc" },
      select: { tick: true, attackerSteamId: true, victimSteamId: true, round: { select: { matchId: true, number: true } } },
    }),
  ]);
  const key = (r: { matchId: string; number: number }) => `${r.matchId}|${r.number}`;
  const siteOf = new Map(plants.map((p) => [key(p.round), p.site]));
  const awpOf = new Map<string, typeof awps>();
  for (const k of awps) awpOf.set(key(k.round), [...(awpOf.get(key(k.round)) ?? []), k]);
  return rounds.flatMap((r): JobTry[] => {
    const at = (tick: number) => ({ matchId: r.matchId, round: r.number, tick: Math.max(r.startTick, tick - DEATH_LEAD_S * r.tickRate) });
    const site = siteOf.get(key(r));
    return [
      ...triesOf(r).flatMap((x): JobTry[] => {
        if (x.key === "firstKill") return [{ side: r.side, job: "entry", won: x.won, at: at(x.tick) }];
        return x.key === "retake" && (site === "A" || site === "B") ? [{ side: r.side, job: site, won: x.won, at: at(x.tick) }] : [];
      }),
      ...(awpOf.get(key(r)) ?? []).flatMap((k): JobTry[] => {
        const ours = r.us.has(k.attackerSteamId) && r.them.has(k.victimSteamId);
        return ours || (r.them.has(k.attackerSteamId) && r.us.has(k.victimSteamId)) ? [{ side: r.side, job: "awp", won: ours, at: at(k.tick) }] : [];
      }),
    ];
  });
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
  const tries = await loadJobTries(prisma, heads.map((m) => m.id), rounds);
  // Newest match first, by the overview's five seconds: both screens call the same death traded.
  const deaths = rounds.flatMap((r) => {
    const first = openingKill(r);
    return deathsOf(r).map((d) => ({
      ...d,
      opening: first?.tick === d.tick && first.victimSteamId === d.steamId ? r.side : null,
      at: { matchId: r.matchId, round: r.number, tick: Math.max(r.startTick, d.tick - DEATH_LEAD_S * r.tickRate) },
    }));
  });
  const summary = new Map(buildTeamDashboard(inputs, roster).players.map((p) => [p.steamId, p]));
  const linesOf = new Map(inputs.map((m) => [m.matchId, m.players.filter((p) => p.team === m.teamSide)]));

  const player = (steamId: string | null, rest: Pick<SquadPlayer, "key" | "member" | "name" | "image">): SquadPlayer => {
    const s = steamId ? summary.get(steamId) : undefined;
    const died = deaths.filter((d) => d.steamId === steamId);
    const untraded = died.filter((d) => !d.traded);
    const moments = (list: typeof died) => list.slice(0, MAX_MOMENTS).map((d) => d.at);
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
            tradedDeaths: died.length - untraded.length,
            tradeDeaths: died.length,
          }
        : null,
      form: s ? heads.map((m) => linesOf.get(m.id)?.find((p) => p.steamId === steamId)?.hltvRating ?? null) : [],
      roles: rolesOf(steamId),
      missed: { trade: moments(untraded), openT: moments(died.filter((d) => d.opening === "T")), openCT: moments(died.filter((d) => d.opening === "CT")) },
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
    gaps: jobGaps(tries, MAX_MOMENTS),
    peers: peers.slice(0, MAX_PEERS),
    me: identityChoices([listed, mine, peers], taken),
    others: identityChoices([listed, peers], taken),
  };
}

/**
 * What each player of the roster pays for most, by SteamID: how often times how
 * much it costs. Outdated matches are analysed again first, so never wait for
 * this before showing the screen.
 */
export async function loadPlayerMistakes(prisma: PrismaClient, matchIds: string[], roster: string[], locale: Locale): Promise<Record<string, PlayerMistake[]>> {
  if (matchIds.length === 0 || roster.length === 0) return {};
  const current = [...(await loadCurrentFindings(prisma, matchIds)).keys()];
  const rows = await prisma.finding.findMany({
    where: { matchId: { in: current }, steamId: { in: roster } },
    orderBy: [{ match: { date: "desc" } }, { tick: "asc" }],
    select: { matchId: true, steamId: true, type: true, roundNumber: true, tick: true, match: { select: { tickRate: true } } },
  });
  const by = new Map<string, typeof rows>();
  for (const r of rows) by.set(`${r.steamId}|${r.type}`, [...(by.get(`${r.steamId}|${r.type}`) ?? []), r]);
  const out: Record<string, PlayerMistake[]> = {};
  for (const [, list] of [...by].sort((a, b) => b[1].length * findingDef(b[1][0].type).weight - a[1].length * findingDef(a[1][0].type).weight)) {
    const { steamId, type } = list[0];
    const mine = (out[steamId] ??= []);
    if (list.length < MIN_MISTAKES || mine.length >= MISTAKES_PER_PLAYER) continue;
    mine.push({ type, label: findingCopy(type, locale).label, count: list.length, moments: list.slice(0, MAX_MOMENTS).map((f) => ({ matchId: f.matchId, round: f.roundNumber, tick: Math.max(0, f.tick - DEATH_LEAD_S * f.match.tickRate) })) });
  }
  return out;
}
