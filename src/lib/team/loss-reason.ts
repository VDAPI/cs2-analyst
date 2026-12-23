/**
 * Why a round was lost, by rule: one reason per round, the first that fits.
 * Money first (a pistol, the rounds it decides, an eco are lost before they
 * start), then what the team gave away in play: a man advantage, a plant or a
 * retake, an opening death nobody traded. The rest stay "other" rather than
 * get a made-up cause.
 *
 * Pure module, covered by `npm run test:team`.
 */
import type { RoundBreakdown } from "./antistrat";

export type LossReason = "pistol" | "afterPistol" | "eco" | "advantage" | "postPlant" | "retake" | "opening" | "time" | "force" | "other";

/** Alive on both sides after every kill of the round, from 5v5. */
export function aliveTimeline(r: RoundBreakdown): Array<{ s: number; us: number; them: number }> {
  let us = 5;
  let them = 5;
  return r.duels.map((d) => {
    if (d.ours) us = Math.max(0, us - 1);
    else them = Math.max(0, them - 1);
    return { s: d.s, us, them };
  });
}

/** The biggest lead in players the team had while still able to use it, e.g. { us: 5, them: 3 }. */
export function bestLead(r: RoundBreakdown): { us: number; them: number; s: number } | null {
  let best: { us: number; them: number; s: number } | null = null;
  const line = aliveTimeline(r);
  line.forEach((a, i) => {
    // A lead traded back within the same fight (next kill under 3 s later) was never held.
    const next = line[i + 1];
    if (a.us <= a.them || (next && next.us - next.them < a.us - a.them && next.s - a.s < 3)) return;
    if (!best || a.us - a.them > best.us - best.them) best = { us: a.us, them: a.them, s: a.s };
  });
  return best;
}

/** The team's first death when it was the round's opening duel and nobody traded it. */
export function untradedOpening(r: RoundBreakdown) {
  const first = r.duels.find((d) => d.killer != null);
  return first && first.ours && !first.traded ? first : null;
}

/** `prev` = the same match's previous rounds by number (for the pistol's aftermath). */
export function lossReason(r: RoundBreakdown, roundOf: (n: number) => RoundBreakdown | undefined): LossReason | null {
  if (r.won) return null;
  if (r.buy === "pistol") return "pistol";
  // The two rounds after a lost pistol, unless they are already bought in full.
  for (const back of [1, 2]) {
    const p = roundOf(r.round - back);
    if (p?.buy === "pistol" && !p.won && r.buy !== "full") return "afterPistol";
  }
  if (r.buy === "eco") return "eco";
  const planted = r.plantS != null;
  const lead = bestLead(r);
  if (lead && lead.us - lead.them >= 2) return "advantage";
  if (r.side === "T" && planted) return "postPlant";
  if (r.side === "CT" && r.retake?.result === "lost" && r.retake.alive >= 2) return "retake";
  if (untradedOpening(r)) return "opening";
  if (lead) return "advantage";
  if (r.side === "T" && !planted && /time|saved/i.test(r.endReason)) return "time";
  if (r.buy === "force") return "force";
  return "other";
}

export interface LossGroup {
  reason: LossReason;
  rounds: RoundBreakdown[];
}

/** One match's lost rounds by reason, most rounds first, "other" last. */
export function lossGroups(rounds: RoundBreakdown[]): LossGroup[] {
  const byRound = new Map(rounds.map((r) => [`${r.matchId}|${r.round}`, r]));
  const groups = new Map<LossReason, RoundBreakdown[]>();
  for (const r of rounds) {
    const reason = lossReason(r, (n) => byRound.get(`${r.matchId}|${n}`));
    if (reason) groups.set(reason, [...(groups.get(reason) ?? []), r]);
  }
  return [...groups.entries()]
    .map(([reason, rs]) => ({ reason, rounds: rs }))
    .sort((a, b) => Number(a.reason === "other") - Number(b.reason === "other") || b.rounds.length - a.rounds.length);
}
