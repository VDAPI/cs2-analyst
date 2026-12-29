/**
 * A rival made of demos (team screen "Rywale"): the coach drops a few .dem
 * files, and who the rival is comes out of the demos themselves. The pure
 * half (name from the files, lineup from the demos, "do we have this rival
 * already") is covered by scripts/team-tests/rivals.ts; the DB half reads the
 * queue of one rival and settles its lineup as soon as the demos tell.
 *
 * Demos point at the rival through `DemoUpload.rivalId`. That link only feeds
 * the queue and the lineup: once the players are known, the rival's matches
 * are found by SteamID in every member's library, as before.
 */
import type { PrismaClient } from "@prisma/client";
import type { Locale } from "@/lib/i18n/config";
import { getQueueItems, queueStage, type QueueStage } from "@/lib/library";
import { faceitIdFromFileName } from "@/lib/parsers/match-date";
import { failureReason, type FailureReason } from "@/lib/uploads/failure";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { CORE_SIZE, SAME_TEAM_PLAYERS, detectTeams, type DetectedTeam, type Lineup } from "./detect";
import { uniqueDemos, withTeamLock, type MatchHead, type TeamContext } from "./load";
import { MAX_RIVAL_PLAYERS, TEAM_NAME_MAX, rivalSideInMatch, teamSideInMatch, type FinalSide } from "./roster";

// ─── Pure: who is the rival ──────────────────────────────

export interface DemoHead extends MatchHead {
  players: Array<{ steamId: string; name: string; team: FinalSide }>;
}

const SIDES = ["CT", "T"] as const;
const other = (side: FinalSide): FinalSide => (side === "CT" ? "T" : "CT");
const lineupOf = (m: DemoHead, side: FinalSide) => m.players.filter((p) => p.team === side);
const scoreOf = (m: MatchHead, side: FinalSide): [number, number] =>
  side === "CT" ? [m.scoreCT, m.scoreT] : [m.scoreT, m.scoreCT];

/** Players two rivals must share to be one rival saved twice. */
export const SAME_RIVAL_PLAYERS = 4;

/** The rival this lineup already is, the one sharing the most players first. */
export function findSameRival<T extends { steamIds: string[] }>(steamIds: string[], rivals: T[]): T | null {
  const ids = new Set(steamIds);
  let best: { rival: T; shared: number } | null = null;
  for (const rival of rivals) {
    const shared = rival.steamIds.filter((id) => ids.has(id)).length;
    // Rivals typed in by SteamID can have fewer players than the rule asks for.
    const same = shared >= SAME_RIVAL_PLAYERS || (shared > 0 && shared === ids.size && shared === rival.steamIds.length);
    if (same && shared > (best?.shared ?? 0)) best = { rival, shared };
  }
  return best?.rival ?? null;
}

/**
 * Players of a detected team that make the rival: the core plus stand-ins who
 * came back (or played as often as the fifth player, when two of them shared
 * the seat).
 */
export function rosterOfTeam(team: DetectedTeam): string[] {
  const last = team.core.at(-1)?.matches ?? 1;
  return [...team.core, ...team.standIns.filter((p) => p.matches >= 2 || p.matches === last)]
    .slice(0, MAX_RIVAL_PLAYERS)
    .map((p) => p.steamId);
}

/** "nick +4": a team without a name. */
export const lineupName = (names: string[]) =>
  (names.length > 1 ? `${names[0]} +${Math.min(names.length, CORE_SIZE) - 1}` : (names[0] ?? "?")).slice(0, TEAM_NAME_MAX);

export interface RosterOption {
  /** A demo and a side that show this team; the answer to "who is the rival?". */
  matchId: string;
  side: FinalSide;
  steamIds: string[];
  names: string[];
  map: string;
  /** Their score first. */
  score: [number, number];
  demos: number;
}

export type RosterGuess = { kind: "wait" } | { kind: "roster"; team: RosterOption } | { kind: "ask"; options: RosterOption[] };

/** Teams offered when the demos don't tell who the rival is. */
const MAX_OPTIONS = 4;

/** Every team in the demos except ours, most demos first. */
export function teamsInDemos(demos: DemoHead[], ourRoster: string[]): RosterOption[] {
  const unique = uniqueDemos(demos);
  const lineups: Lineup[] = unique.flatMap((m) => {
    const ours = teamSideInMatch(m.players, ourRoster);
    return SIDES.filter((side) => side !== ours).map((side) => ({
      matchId: m.id,
      map: m.map,
      date: m.date.toISOString(),
      side,
      players: lineupOf(m, side),
    }));
  });
  return detectTeams(lineups).flatMap((team) => {
    const core = new Set(team.core.map((p) => p.steamId));
    const need = Math.min(SAME_TEAM_PLAYERS, core.size);
    const seen = lineups.find((l) => l.players.filter((p) => core.has(p.steamId)).length >= need);
    const match = seen && unique.find((m) => m.id === seen.matchId);
    if (!match) return [];
    return [
      {
        matchId: match.id,
        side: seen.side,
        steamIds: rosterOfTeam(team),
        names: team.core.map((p) => p.name),
        map: match.map,
        score: scoreOf(match, seen.side),
        demos: team.matches,
      },
    ];
  });
}

/**
 * Who the rival is: the team that plays in more of the demos than any other,
 * or the only one left when we are on the other side. Two teams seen equally
 * often (one demo of someone else's match, both demos of one series) is a
 * question for the coach, never a guess.
 */
export function guessRival(demos: DemoHead[], ourRoster: string[]): RosterGuess {
  const teams = teamsInDemos(demos, ourRoster);
  if (teams.length === 0) return { kind: "wait" };
  const tied = teams.filter((t) => t.demos === teams[0].demos);
  if (tied.length === 1) return { kind: "roster", team: teams[0] };
  return { kind: "ask", options: tied.slice(0, MAX_OPTIONS) };
}

/** The team of the demos the coach pointed at (a demo and a side). */
export function pickRival(demos: DemoHead[], ourRoster: string[], matchId: string, side: FinalSide): RosterOption | null {
  const match = demos.find((m) => m.id === matchId);
  if (!match) return null;
  const ids = new Set(lineupOf(match, side).map((p) => p.steamId));
  const shared = (t: RosterOption) => t.steamIds.filter((id) => ids.has(id)).length;
  const best = teamsInDemos(demos, ourRoster).sort((a, b) => shared(b) - shared(a))[0];
  return best && shared(best) > 0 ? best : null;
}

// ─── Pure: a name from the file names ────────────────────

/** A rival nobody named and whose files don't say: renamed after the lineup once it is known. */
export const DRAFT_NAME: Record<Locale, string> = { pl: "Nowy rywal", en: "New rival" };
const isDraftName = (name: string) => Object.values(DRAFT_NAME).includes(name);

const MAP_WORD = /^(mirage|inferno|dust|dust2|nuke|overpass|vertigo|ancient|anubis|train|cache|cobblestone|office|italy)$/i;
const NOISE =
  /^(de|cs|faceit|hltv|esea|esl|blast|iem|pgl|liga|league|cup|lan|online|match\w*|mecz\w*|map\w*|mapa\w*|m\d|g\d|bo\d|demo|demka|dem|replay|auto\w*|gotv|tv|pov|pug|scrim|sparing|final\w*|semi\w*|quarter\w*|group\w*|vs|team|cs2|csgo|counterstrike|workshop|wygrana|przegrana|kopia|copy|new|nowe)$/i;

/** Words of a file name that can be a team: no maps, dates, ids or tournament noise. */
function teamWords(text: string): string[] {
  return text
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 1 && !MAP_WORD.test(w) && !NOISE.test(w) && /\p{L}/u.test(w) && !/^(?=.*\d)[0-9a-f]{6,}$/i.test(w));
}

const title = (words: string[]) =>
  words.map((w) => (w === w.toLowerCase() ? w[0].toUpperCase() + w.slice(1) : w)).join(" ").slice(0, TEAM_NAME_MAX);

/**
 * The rival's name when the files carry it: "vitality-vs-mouz-m1-mirage.dem"
 * next to another Vitality demo, "wilki_vs_orka.dem" when we are Wilki, or
 * "orka_mirage_3.dem". Null when they don't (FACEIT names are match ids).
 */
export function rivalNameFromFiles(files: string[], ourNames: Array<string | null>): string | null {
  const stems = files.filter((f) => !faceitIdFromFileName(f)).map((f) => f.replace(/\.dem$/i, ""));
  if (stems.length === 0) return null;
  const ours = new Set(ourNames.flatMap((n) => (n ? [n, teamWords(n).join(" ")] : [])).map((n) => n.toLowerCase()));
  const versus = stems.map((s) => /^(.+?)[-_ .]+(?:vs|versus)[-_ .]+(.+)$/i.exec(s));

  if (versus.some(Boolean)) {
    const count = new Map<string, { words: string[]; n: number }>();
    for (const m of versus) {
      if (!m) continue;
      for (const words of [teamWords(m[1]), teamWords(m[2])]) {
        const key = words.join(" ").toLowerCase();
        if (!key || ours.has(key)) continue;
        count.set(key, { words, n: (count.get(key)?.n ?? 0) + 1 });
      }
    }
    const [first, second] = [...count.values()].sort((a, b) => b.n - a.n);
    return first && first.n > (second?.n ?? 0) ? title(first.words) : null;
  }

  // One file must at least look like "<team>_<map>"; several must agree.
  const hasMap = stems.every((s) => s.split(/[^\p{L}\p{N}]+/u).some((w) => MAP_WORD.test(w)));
  if (stems.length === 1 && !hasMap) return null;
  const [head, ...rest] = stems.map(teamWords);
  const common = head.filter((w) => rest.every((words) => words.some((x) => x.toLowerCase() === w.toLowerCase())));
  const name = common.join(" ").toLowerCase();
  return common.length > 0 && common.length <= 3 && name.length >= 3 && !ours.has(name) ? title(common) : null;
}

// ─── DB: the queue of one rival ──────────────────────────

export interface RivalDemo {
  id: string;
  fileName: string;
  stage: QueueStage;
  progress: number;
  /** Seconds until it should be ready; null when unknown (a teammate's demo, no analysis to go by). */
  readyInS: number | null;
  /** Why it failed; null while it hasn't. */
  failure: FailureReason | null;
  /** The viewer's own, and running it again could end differently. */
  retryable: boolean;
  /** Analysed: "Mirage", the rival's score first (null while the rival is unknown), who they played. */
  map: string | null;
  score: [number, number] | null;
  opponent: string | null;
  /** Analysed, but this rival isn't in it. */
  wrongTeam: boolean;
}

export interface RivalDemosState {
  rivalId: string;
  name: string;
  /** Nicknames of the lineup; empty until it is known. */
  players: string[];
  /** The prep sheet has at least one demo to stand on. */
  ready: boolean;
  demos: RivalDemo[];
  ask: Array<Omit<RosterOption, "steamIds"> & { knownAs: string | null }>;
}

/** Finished demos leave the queue after this; failed and foreign ones stay until dealt with. */
const DONE_SHOWN_MS = 24 * 60 * 60 * 1000;

const HEAD = {
  id: true,
  map: true,
  date: true,
  totalTicks: true,
  scoreCT: true,
  scoreT: true,
  players: { select: { steamId: true, name: true, team: true } },
} as const;

type Ctx = Pick<TeamContext, "roster"> & { team: { id: string; name: string } };

/** Analysed demos linked to a rival, newest first. */
async function linkedDemos(prisma: PrismaClient, rivalId: string): Promise<DemoHead[]> {
  return prisma.match.findMany({
    where: { upload: { rivalId, deletedAt: null, status: "COMPLETED" } },
    orderBy: { date: "desc" },
    select: HEAD,
  });
}

/**
 * Gives a rival without players its lineup. When the team already has that
 * rival, the demos move there and the empty one goes. Returns the rival that
 * now stands for these demos; safe to run twice (the second run finds the
 * players set and changes nothing).
 */
async function settleRival(prisma: PrismaClient, teamId: string, rivalId: string, pick: RosterOption): Promise<string | null> {
  return withTeamLock(prisma, teamId, async (tx) => {
    const rivals = await tx.teamRival.findMany({
      where: { teamId },
      select: { id: true, name: true, steamIds: true, notes: true, plan: true, folderId: true },
    });
    const draft = rivals.find((r) => r.id === rivalId);
    if (!draft) return null;
    if (draft.steamIds.length > 0) return rivalId;
    const same = findSameRival(pick.steamIds, rivals);
    if (!same) {
      await tx.teamRival.update({
        where: { id: rivalId },
        data: { steamIds: pick.steamIds, ...(isDraftName(draft.name) ? { name: lineupName(pick.names) } : {}) },
      });
      return rivalId;
    }
    await tx.demoUpload.updateMany({ where: { rivalId }, data: { rivalId: same.id } });
    await tx.tacticBoard.updateMany({ where: { rivalId }, data: { rivalId: same.id } });
    // Whatever was already written on the empty one is not lost.
    await tx.teamRival.update({
      where: { id: same.id },
      data: {
        ...(draft.notes ? { notes: [same.notes, draft.notes].filter(Boolean).join("\n") } : {}),
        ...(draft.plan && !same.plan ? { plan: draft.plan } : {}),
        ...(draft.folderId && !same.folderId ? { folderId: draft.folderId } : {}),
      },
    });
    await tx.teamRival.delete({ where: { id: rivalId } });
    return same.id;
  });
}

/** The coach's answer to "who is the rival?". Null when the demo isn't one of this rival's. */
export async function answerRival(prisma: PrismaClient, ctx: Ctx, rivalId: string, matchId: string, side: FinalSide): Promise<string | null> {
  const pick = pickRival(await linkedDemos(prisma, rivalId), ctx.roster, matchId, side);
  return pick ? settleRival(prisma, ctx.team.id, rivalId, pick) : null;
}

/**
 * The rival's demos as the queue shows them, settling the lineup on the way.
 * `state.rivalId` differs from the one asked for when the demos turned out to
 * be of a rival the team already has.
 */
export async function loadRivalDemos(prisma: PrismaClient, ctx: Ctx, rivalId: string, viewerId: string): Promise<RivalDemosState | null> {
  const load = (id: string) =>
    prisma.teamRival.findFirst({
      where: { id, teamId: ctx.team.id },
      select: {
        id: true,
        name: true,
        steamIds: true,
        uploads: {
          where: { deletedAt: null },
          orderBy: { createdAt: "asc" },
          select: { id: true, userId: true, fileName: true, status: true, progress: true, error: true, updatedAt: true, match: { select: HEAD } },
        },
      },
    });
  let rival = await load(rivalId);
  if (!rival) return null;

  let options: RosterOption[] = [];
  if (rival.steamIds.length === 0) {
    const guess = guessRival(rival.uploads.flatMap((u) => (u.match ? [u.match] : [])), ctx.roster);
    if (guess.kind === "ask") options = guess.options;
    if (guess.kind === "roster") {
      const settled = await settleRival(prisma, ctx.team.id, rivalId, guess.team);
      rival = settled ? await load(settled) : null;
      if (!rival) return null;
    }
  }

  // The waiting time counts every analysis on the server, so it comes from the player's own queue.
  const waiting = rival.uploads.some((u) => u.userId === viewerId && u.status !== "COMPLETED");
  const queue = new Map(waiting ? (await getQueueItems(prisma, viewerId)).map((i) => [i.id, i]) : []);

  const { steamIds } = rival;
  const others = await prisma.teamRival.findMany({
    where: { teamId: ctx.team.id, NOT: { id: rival.id } },
    select: { id: true, name: true, steamIds: true },
  });
  const nameOf = (players: Array<{ steamId: string; name: string }>) =>
    findSameRival(players.map((p) => p.steamId), others)?.name ?? null;

  const names = new Map<string, string>();
  let ready = false;
  const demos = rival.uploads.flatMap((u): RivalDemo[] => {
    const m = u.match;
    const side = m && steamIds.length > 0 ? rivalSideInMatch(m.players, steamIds) : null;
    if (m && side) {
      ready = true;
      for (const p of lineupOf(m, side)) if (steamIds.includes(p.steamId)) names.set(p.steamId, p.name);
    }
    const wrongTeam = m !== null && steamIds.length > 0 && !side;
    if (u.status === "COMPLETED" && !wrongTeam && steamIds.length > 0 && Date.now() - u.updatedAt.getTime() > DONE_SHOWN_MS) return [];
    const enemies = m && side ? lineupOf(m, other(side)) : [];
    return [
      {
        id: u.id,
        fileName: u.fileName,
        stage: queueStage(u.status),
        progress: u.progress,
        readyInS: queue.get(u.id)?.readyInS ?? null,
        failure: u.status === "FAILED" ? failureReason(u.error) : null,
        retryable: queue.get(u.id)?.retryable ?? false,
        map: m ? mapDisplayName(m.map) : null,
        score: m && side ? scoreOf(m, side) : null,
        opponent:
          m && side
            ? teamSideInMatch(m.players, ctx.roster) === other(side)
              ? ctx.team.name
              : (nameOf(enemies) ?? lineupName(enemies.map((p) => p.name)))
            : null,
        wrongTeam,
      },
    ];
  });

  return {
    rivalId: rival.id,
    name: rival.name,
    players: steamIds.flatMap((id) => names.get(id) ?? []),
    ready,
    demos,
    // A rival the team already scouts is the likelier answer.
    ask: options.map(({ steamIds: ids, ...o }) => ({ ...o, knownAs: findSameRival(ids, others)?.name ?? null })).sort((a, b) => Number(b.knownAs != null) - Number(a.knownAs != null)),
  };
}

/**
 * Links demos the user already has instead of sending hundreds of megabytes
 * again. Matches a file the way POST /api/uploads finds duplicates (stored
 * name and size, or the FACEIT match id). Returns the indexes that were found.
 */
export async function linkOwnDemos(
  prisma: PrismaClient,
  userId: string,
  rivalId: string,
  files: Array<{ name: string; size: number }>
): Promise<number[]> {
  const linked: number[] = [];
  for (const [i, f] of files.entries()) {
    const faceitId = faceitIdFromFileName(f.name);
    const own = await prisma.demoUpload.findFirst({
      where: {
        userId,
        deletedAt: null,
        pro: false,
        status: { not: "FAILED" },
        OR: [
          { fileName: f.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 255), fileSize: f.size },
          ...(faceitId ? [{ faceitMatchId: faceitId }, { fileName: { startsWith: faceitId } }] : []),
        ],
      },
      select: { id: true },
    });
    if (!own) continue;
    await prisma.demoUpload.update({ where: { id: own.id }, data: { rivalId } });
    linked.push(i);
  }
  return linked;
}
