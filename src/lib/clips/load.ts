/**
 * Data of the "Akcje" screen: the highlights of the latest matches, for the
 * team, for the player or for everyone in them. Matches come from the
 * player's own library and from their teams' matches (`findTeamMatches`),
 * never from the rest of a teammate's library. Reads stored rounds, kills
 * and bomb events only.
 */
import type { PrismaClient } from "@prisma/client";
import { ownScore } from "@/lib/match-score";
import { clockAt, fmtClock } from "@/lib/replay/clock";
import { clockByNote } from "@/lib/replay/notes-load";
import { resolvePlayer } from "@/lib/progress/identity";
import { getReplayViewer } from "@/lib/replay/viewer-context";
import { findTeamMatches, getTeamContext, listUserTeams } from "@/lib/team/load";
import { createSideResolver, type Side } from "@/lib/utils/sideSplit";
import { detectHighlights, pickHighlights, type Highlight } from "./highlights";

/** Latest matches listed. */
export const CLIPS_MATCHES = 30;
/** Own matches looked at to find the player's (the same as the progress screen). */
const OWN_SCAN = 200;

export const CLIP_SCOPES = ["team", "me", "all"] as const;
export type ClipScope = (typeof CLIP_SCOPES)[number];

export interface ClipHighlight extends Highlight {
  /** Names of `players`. */
  names: string[];
  /** Game clock at its first kill (or where a quiet clutch starts): tells two 2Ks of a player apart. */
  clock: string;
}

export interface ClipMatch {
  id: string;
  map: string;
  date: string;
  /** Uploaded by the viewer (a teammate's match has no match page for them). */
  uploaded: boolean;
  /** Own side first. */
  score: [number, number];
  highlights: ClipHighlight[];
}

export interface ClipsData {
  scope: ClipScope;
  /** Scopes that have matches at all. */
  scopes: ClipScope[];
  matches: ClipMatch[];
}

/** A match the player may see here, with who is "us" in it. */
interface Head {
  id: string;
  date: Date;
  uploaded: boolean;
  /** Final side of the player's team, when it is a team match. */
  teamSide: Side | null;
  /** Final side of the player, when they played. */
  mySide: Side | null;
}

const sideIn = (players: Array<{ steamId: string; team: string }>, steamIds: string[]): Side | null => {
  const team = players.find((p) => steamIds.includes(p.steamId))?.team;
  return team === "CT" || team === "T" ? team : null;
};

/** Everything in the player's library and their teams' matches, newest first. */
async function loadHeads(prisma: PrismaClient, userId: string): Promise<{ heads: Head[]; me: string[] }> {
  const [user, own, memberships] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { steamId: true, faceitNickname: true } }),
    prisma.match.findMany({
      where: { upload: { kind: "PLAYER", userId, deletedAt: null } },
      orderBy: { date: "desc" },
      take: OWN_SCAN,
      select: {
        id: true, map: true, date: true, totalTicks: true, scoreCT: true, scoreT: true,
        players: { select: { steamId: true, name: true, team: true } },
      },
    }),
    listUserTeams(prisma, userId),
  ]);
  const teams = await Promise.all(
    memberships.map(async ({ team }) => {
      const ctx = await getTeamContext(prisma, userId, team.id);
      return ctx ? { ctx, matches: await findTeamMatches(prisma, ctx) } : null;
    })
  );

  const inOwn = resolvePlayer({
    sessionSteamId: user?.steamId,
    faceitNickname: user?.faceitNickname,
    appearances: own.flatMap((m) => m.players.map((p) => ({ steamId: p.steamId, name: p.name, date: m.date.toISOString() }))),
    totalMatches: own.length,
  }).steamId;
  // Every account the player goes by: linked, picked in a team, found in their own demos.
  const inTeams = teams.map((t) => t?.ctx.members.find((m) => m.userId === userId)?.steamId);
  const me = [...new Set([user?.steamId, inOwn, ...inTeams].filter((id): id is string => !!id))];

  // One demo uploaded by two teammates is one match; the player's own upload wins.
  const demoKey = (m: (typeof own)[number] | NonNullable<(typeof teams)[number]>["matches"][number]) =>
    `${m.map}|${m.totalTicks}|${m.scoreCT}:${m.scoreT}|${m.players.map((p) => p.steamId).sort().join()}`;
  const heads = new Map<string, Head>();
  for (const m of own) {
    const key = demoKey(m);
    if (!heads.has(key)) heads.set(key, { id: m.id, date: m.date, uploaded: true, teamSide: null, mySide: sideIn(m.players, me) });
  }
  for (const m of teams.flatMap((t) => t?.matches ?? [])) {
    const key = demoKey(m);
    const known = heads.get(key);
    if (known) known.teamSide ??= m.teamSide;
    else heads.set(key, { id: m.id, date: m.date, uploaded: false, teamSide: m.teamSide, mySide: sideIn(m.players, me) });
  }
  return { heads: [...heads.values()].sort((a, b) => b.date.getTime() - a.date.getTime()), me };
}

/** The one match of `?match=`, or null when it is neither the player's nor their team's. */
async function loadHead(prisma: PrismaClient, userId: string, matchId: string): Promise<{ head: Head; me: string[] } | null> {
  const viewer = await getReplayViewer(prisma, userId, matchId);
  if (!viewer || (!viewer.isUploader && !viewer.team)) return null;
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    select: { date: true, players: { select: { steamId: true, team: true } } },
  });
  if (!match) return null;
  // No linked Steam: the player the rest of the library points at.
  const me = viewer.steamId ? [viewer.steamId] : (await loadHeads(prisma, userId)).me;
  return {
    head: {
      id: matchId,
      date: match.date,
      uploaded: viewer.isUploader,
      teamSide: viewer.team ? sideIn(match.players, viewer.ownSteamIds) : null,
      mySide: sideIn(match.players, me),
    },
    me,
  };
}

/** `Round.liveTick` is the sample after the last one everybody stood on, the clock's zero: `freezeEndTick`. */
const LIVE_TICK_LAG = 8;

const startOf = (h: Highlight) => h.marks[0] ?? h.focus;

/** The game clock where each highlight starts, by key. Rounds whose start isn't stored are read from their frames, once per process. */
async function clocksOf(
  prisma: PrismaClient,
  matchId: string,
  rounds: Array<{ number: number; liveTick: number | null; bombs: Array<{ tick: number; type: string }> }>,
  highlights: Highlight[]
): Promise<Map<string, string>> {
  const byNumber = new Map(rounds.map((r) => [r.number, r]));
  const known = highlights.flatMap((h) => {
    const r = byNumber.get(h.round);
    if (r?.liveTick == null) return [];
    const bombEvents = r.bombs.filter((b) => b.type === "PLANTED").map((b) => ({ tick: b.tick, type: "PLANTED" as const, x: 0, y: 0, z: 0, site: null }));
    return [[h.key, clockAt({ bombEvents, freezeEnd: r.liveTick - LIVE_TICK_LAG }, startOf(h))] as const];
  });
  const out = new Map(known);
  const rest = highlights.filter((h) => !out.has(h.key)).map((h) => ({ id: h.key, roundNumber: h.round, tick: startOf(h) }));
  for (const [key, seconds] of await clockByNote(prisma, matchId, rest)) out.set(key, fmtClock(seconds));
  return out;
}

async function loadMatches(prisma: PrismaClient, heads: Head[], scope: ClipScope, me: string[]): Promise<ClipMatch[]> {
  const rows = await prisma.match.findMany({
    where: { id: { in: heads.map((h) => h.id) } },
    select: {
      id: true,
      map: true,
      date: true,
      scoreCT: true,
      scoreT: true,
      tickRate: true,
      players: { select: { steamId: true, name: true, team: true } },
      rounds: {
        orderBy: { number: "asc" },
        select: {
          number: true,
          startTick: true,
          endTick: true,
          liveTick: true,
          winner: true,
          ctScore: true,
          tScore: true,
          kills: { select: { tick: true, attackerSteamId: true, victimSteamId: true, weapon: true, headshot: true } },
          bombs: { orderBy: { tick: "asc" }, select: { tick: true, type: true, playerSteamId: true } },
          ticks: { select: { id: true } },
        },
      },
    },
  });
  const byId = new Map(rows.map((r) => [r.id, r]));
  const read = async (head: Head): Promise<ClipMatch | null> => {
    const m = byId.get(head.id);
    if (!m) return null;
    const finalTeamBySteamId = new Map<string, Side>(m.players.map((p) => [p.steamId, p.team === "T" ? "T" : "CT"]));
    const nameOf = new Map(m.players.map((p) => [p.steamId, p.name]));
    // A round without stored positions has no film to show.
    const in2D = new Set(m.rounds.flatMap((r) => (r.ticks ? [r.number] : [])));
    const all = detectHighlights({
      rounds: m.rounds.map((r) => ({ ...r, winner: r.winner === "T" ? "T" : "CT" })),
      finalTeamBySteamId,
      sideAt: createSideResolver(m.rounds),
      tickRate: m.tickRate || 64,
    }).filter((h) => in2D.has(h.round));
    const shown = pickHighlights(
      scope === "all"
        ? all
        : all.filter((h) =>
            scope === "me" ? h.players.some((id) => me.includes(id)) : finalTeamBySteamId.get(h.steamId) === head.teamSide
          )
    );
    const side = (scope === "me" ? head.mySide : head.teamSide ?? head.mySide) ?? "CT";
    const clocks = await clocksOf(prisma, m.id, m.rounds, shown);
    return {
      id: m.id,
      map: m.map,
      date: m.date.toISOString(),
      uploaded: head.uploaded,
      score: ownScore(side, m.scoreCT, m.scoreT),
      highlights: shown.map((h) => ({ ...h, names: h.players.map((id) => nameOf.get(id) || id), clock: clocks.get(h.key) ?? "" })),
    };
  };
  return (await Promise.all(heads.map(read))).filter((m) => m !== null);
}

/**
 * Highlights for the screen. Without a `scope` it opens on the team's, or
 * the player's own without a team, or everyone's; the first that has any.
 * Null = no matches at all (or none under `matchId` the user may see).
 */
export async function loadClips(
  prisma: PrismaClient,
  opts: { userId: string; scope?: ClipScope | null; matchId?: string | null }
): Promise<ClipsData | null> {
  let heads: Head[];
  let me: string[];
  if (opts.matchId) {
    const one = await loadHead(prisma, opts.userId, opts.matchId);
    if (!one) return null;
    heads = [one.head];
    me = one.me;
  } else {
    ({ heads, me } = await loadHeads(prisma, opts.userId));
  }
  if (heads.length === 0) return null;

  const headsOf = (scope: ClipScope) =>
    scope === "all" ? heads : heads.filter((h) => (scope === "team" ? h.teamSide : h.mySide) != null);
  const scopes = CLIP_SCOPES.filter((s) => headsOf(s).length > 0);
  const tries = opts.scope && scopes.includes(opts.scope) ? [opts.scope] : scopes;
  let data: ClipsData | null = null;
  for (const scope of tries) {
    const matches = await loadMatches(prisma, headsOf(scope).slice(0, CLIPS_MATCHES), scope, me);
    const next = { scope, scopes, matches };
    if (matches.some((m) => m.highlights.length > 0)) return next;
    data ??= next;
  }
  return data;
}
