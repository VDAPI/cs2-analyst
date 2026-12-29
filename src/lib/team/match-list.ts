/**
 * The team's match list: every round of a match as won or lost, and the
 * reason that cost it most rounds. Reasons come from the same analysis as the
 * match screen, only without replay data (a reason needs kills, plants and
 * money, not positions), so a page of matches is one query and no cache.
 *
 * Covered by scripts/team-tests/match.ts.
 */
import type { PrismaClient } from "@prisma/client";
import type { TFunction } from "@/lib/i18n/translate";
import type { PlaylistEntry } from "@/lib/replay/playlist";
import type { AxisRound } from "@/lib/studio/rounds";
import { analyzeRival, type AntiStratMatch, type RoundBreakdown } from "./antistrat";
import { keyMoment, lossReason, type LossGroup, type LossReason } from "./loss-reason";
import { BUY_LETTER, PLAYED, REPLAY_LEAD_S, sharedFacts, tickAt, whyGroups } from "./match-view";
import type { FinalSide } from "./roster";

export interface MatchLine {
  rounds: AxisRound[];
  lost: number;
  /** Where the replay opens each round, in the order of `rounds`: a lost one at the moment it slipped, a won one at its start. */
  at: PlaylistEntry[];
  /** Lost rounds by reason, money and one-offs too: what a page of matches adds up. */
  reasons: Partial<Record<LossReason, PlaylistEntry[]>>;
  /** Most frequent reason of the lost rounds, from two of them up: one round is no pattern. */
  why: { reason: LossReason; rounds: PlaylistEntry[]; /** What those rounds share: "apEX ginie ×3". */ fact: string } | null;
}

export function matchLine(t: TFunction, rounds: RoundBreakdown[], names: Record<string, string>, tickRate: number): MatchLine {
  const { top: played, rest } = whyGroups(rounds);
  const [top] = played;
  const byRound = new Map(rounds.map((r) => [r.round, r]));
  const at = rounds.map((r): PlaylistEntry => {
    const s = r.won ? 0 : keyMoment(r, lossReason(r, (n) => byRound.get(n))).s - REPLAY_LEAD_S;
    return { matchId: r.matchId, round: r.round, tick: tickAt(r, Math.max(0, s), tickRate) };
  });
  const entries = (g: LossGroup) => g.rounds.map((r) => at[rounds.indexOf(r)]);
  return {
    rounds: rounds.map((r) => ({ nr: r.round, side: r.side, won: r.won, buy: BUY_LETTER[r.buy] })),
    lost: rounds.filter((r) => !r.won).length,
    at,
    reasons: Object.fromEntries([...played, ...rest].map((g) => [g.reason, entries(g)])),
    why: top && top.rounds.length > 1 ? { reason: top.reason, rounds: entries(top), fact: sharedFacts(t, top, (id) => names[id] ?? id, () => "")[0] ?? "" } : null,
  };
}

/** One match without its frames, ready for `analyzeRival`. */
export type LightMatch = Omit<AntiStratMatch, "grenades" | "players"> & { players: Array<{ steamId: string; name: string; team: FinalSide }> };

export function lineOf(t: TFunction, m: LightMatch): MatchLine {
  const five = m.players.filter((p) => p.team === m.rivalSide).map((p) => p.steamId);
  const players = m.players.map((p) => ({ ...p, kills: 0, deaths: 0, adr: 0, hltvRating: 0, firstKills: 0, firstDeaths: 0 }));
  const { rounds, names } = analyzeRival({ rival: five, matches: [{ ...m, players, grenades: [] }], maps: {} });
  return matchLine(t, rounds, names, m.tickRate);
}

export interface ListTotals {
  record: { won: number; lost: number; drawn: number };
  /** Rounds won of played. */
  CT: Tally;
  T: Tally;
  pistols: Tally;
  /** The reason behind most of the lost rounds, over every match listed; null under three of them. */
  why: { reason: LossReason; rounds: PlaylistEntry[]; lost: number } | null;
}
export interface Tally {
  won: number;
  of: number;
}

/** Everything the listed matches add up to, `lines` newest match first; `scores`: the team's first. */
export function listTotals(lines: MatchLine[], scores: Array<[number, number]>): ListTotals {
  const rounds = lines.map((l) => l.rounds);
  const tally = (pick: (r: AxisRound) => boolean): Tally => {
    const picked = rounds.flat().filter(pick);
    return { won: picked.filter((r) => r.won).length, of: picked.length };
  };
  const sums = new Map<LossReason, PlaylistEntry[]>();
  for (const l of lines) for (const [reason, at] of Object.entries(l.reasons) as Array<[LossReason, PlaylistEntry[]]>) sums.set(reason, [...(sums.get(reason) ?? []), ...at]);
  // "Lost duels" and money rounds are what is left over, nothing to work on.
  const [top] = [...sums].filter(([reason]) => PLAYED.includes(reason)).sort((a, b) => b[1].length - a[1].length);
  return {
    record: { won: scores.filter(([us, them]) => us > them).length, lost: scores.filter(([us, them]) => us < them).length, drawn: scores.filter(([us, them]) => us === them).length },
    CT: tally((r) => r.side === "CT"),
    T: tally((r) => r.side === "T"),
    pistols: tally((r) => r.buy === "P"),
    why: top && top[1].length >= 3 ? { reason: top[0], rounds: top[1], lost: lines.reduce((n, l) => n + l.lost, 0) } : null,
  };
}

export async function loadMatchLines(prisma: PrismaClient, t: TFunction, heads: Array<{ id: string; teamSide: FinalSide }>): Promise<Map<string, MatchLine>> {
  const sideOf = new Map(heads.map((h) => [h.id, h.teamSide]));
  const rows = await prisma.match.findMany({
    where: { id: { in: [...sideOf.keys()] } },
    select: {
      id: true,
      map: true,
      date: true,
      tickRate: true,
      scoreCT: true,
      scoreT: true,
      players: { select: { steamId: true, name: true, team: true } },
      rounds: {
        orderBy: { number: "asc" },
        select: {
          number: true,
          startTick: true,
          endTick: true,
          winner: true,
          winReason: true,
          ctScore: true,
          tScore: true,
          kills: { select: { tick: true, attackerSteamId: true, victimSteamId: true } },
          bombs: { where: { type: "PLANTED" }, select: { tick: true, type: true, playerSteamId: true, posX: true, posY: true, posZ: true, site: true } },
          players: { select: { steamId: true, equipValue: true, money: true } },
        },
      },
    },
  });
  /** Where a kill happened plays no part in why the round was lost. */
  const nowhere = { attackerPosX: 0, attackerPosY: 0, attackerPosZ: 0, victimPosX: 0, victimPosY: 0, victimPosZ: 0 };
  const inRound = <T, X extends object = object>(m: (typeof rows)[number], pick: (r: (typeof rows)[number]["rounds"][number]) => T[], extra?: X) =>
    m.rounds.flatMap((r) => pick(r).map((x) => ({ ...x, ...(extra as X), roundNumber: r.number })));
  return new Map(
    rows.map((m) => [
      m.id,
      lineOf(t, {
        matchId: m.id,
        map: m.map,
        date: m.date.toISOString(),
        tickRate: m.tickRate,
        scoreCT: m.scoreCT,
        scoreT: m.scoreT,
        rivalSide: sideOf.get(m.id)!,
        players: m.players,
        rounds: m.rounds.map((r) => ({ ...r, frames: [] })),
        kills: inRound(m, (r) => r.kills, nowhere),
        bombs: inRound(m, (r) => r.bombs),
        economy: inRound(m, (r) => r.players),
      }),
    ])
  );
}
