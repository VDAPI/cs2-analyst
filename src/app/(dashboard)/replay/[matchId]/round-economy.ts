/** What each side bought, for the roster headers. Server only (reads the match page's query). */
import { buildEconomy, recordedBeforeBuyEnd, type EconomyInput } from "@/lib/match/economy";
import type { Side } from "@/lib/replay/types";
import type { BuyTypeKey } from "@/lib/utils/buyType";

export interface SideBuy {
  buy: BuyTypeKey;
  /** The team's gear in dollars. */
  gear: number;
}
/** Per round number; a round nothing was recorded for is missing. */
export type RoundBuys = Record<number, Record<Side, SideBuy>>;

type Round = Omit<EconomyInput["rounds"][number], "died"> & { id: string; kills: { tick: number }[] };

/** The same names and amounts as the economy screen; empty when they were read before the players finished buying. */
export function roundBuys(
  rounds: Round[],
  roster: EconomyInput["roster"],
  /** First shot with each bought weapon. */
  shots: { roundId: string; steamId: string; weapon: string; tick: number }[]
): RoundBuys {
  const numberOf = new Map(rounds.map((r) => [r.id, r.number]));
  const early = recordedBeforeBuyEnd(
    shots.map((s) => ({ ...s, round: numberOf.get(s.roundId) ?? 0 })),
    rounds.map((r) => ({ number: r.number, firstDeathTick: r.kills.length ? Math.min(...r.kills.map((k) => k.tick)) : null, players: r.players }))
  );
  if (early) return {};
  const economy = buildEconomy({ rounds: rounds.map((r) => ({ ...r, died: [] })), roster, team: "CT", early });
  const out: RoundBuys = {};
  for (const { number, us, them } of economy.rounds) {
    if (!us || !them) continue;
    const [ct, t] = us.side === "CT" ? [us, them] : [them, us];
    out[number] = { CT: { buy: ct.buy, gear: ct.gear }, T: { buy: t.buy, gear: t.gear } };
  }
  return out;
}
