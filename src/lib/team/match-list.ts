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
import type { AxisRound } from "@/lib/studio/rounds";
import { analyzeRival, type AntiStratMatch, type RoundBreakdown } from "./antistrat";
import type { LossReason } from "./loss-reason";
import { BUY_LETTER, sharedFacts, whyGroups } from "./match-view";
import type { FinalSide } from "./roster";

export interface MatchLine {
  rounds: AxisRound[];
  lost: number;
  /** Most frequent reason of the lost rounds, from two of them up: one round is no pattern. */
  why: { reason: LossReason; rounds: number; /** What those rounds share: "apEX ginie ×3". */ fact: string } | null;
}

export function matchLine(t: TFunction, rounds: RoundBreakdown[], names: Record<string, string>): MatchLine {
  const [top] = whyGroups(rounds).top;
  return {
    rounds: rounds.map((r) => ({ nr: r.round, side: r.side, won: r.won, buy: BUY_LETTER[r.buy] })),
    lost: rounds.filter((r) => !r.won).length,
    why: top && top.rounds.length > 1 ? { reason: top.reason, rounds: top.rounds.length, fact: sharedFacts(t, top, (id) => names[id] ?? id, () => "")[0] ?? "" } : null,
  };
}

/** One match without its frames, ready for `analyzeRival`. */
export type LightMatch = Omit<AntiStratMatch, "grenades" | "players"> & { players: Array<{ steamId: string; name: string; team: FinalSide }> };

export function lineOf(t: TFunction, m: LightMatch): MatchLine {
  const five = m.players.filter((p) => p.team === m.rivalSide).map((p) => p.steamId);
  const players = m.players.map((p) => ({ ...p, kills: 0, deaths: 0, adr: 0, hltvRating: 0, firstKills: 0, firstDeaths: 0 }));
  const { rounds, names } = analyzeRival({ rival: five, matches: [{ ...m, players, grenades: [] }], maps: {} });
  return matchLine(t, rounds, names);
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
