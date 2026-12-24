/**
 * Why a round was lost, by rule: one reason per round, the first that fits.
 * Money first (a pistol, the rounds it decides, an eco are lost before they
 * start), then what the team gave away in play: a man advantage, a plant or a
 * retake, an opening death nobody traded. The rest stay "other" rather than
 * get a made-up cause.
 *
 * Pure module, covered by `npm run test:team`.
 */
import type { RoundBreakdown, RoundDuel } from "./antistrat";

/** A trade: the killer dies this soon after the kill. */
export const TRADE_S = 5;

/** Behind by no more than this share of players, a planted bomb still evens it out. */
const SHORT_BUT_IN = 0.75;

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

/** Alive on both sides `s` seconds into the round. */
export function aliveAt(r: RoundBreakdown, s: number): { us: number; them: number } {
  const { us, them } = aliveTimeline(r).filter((a) => a.s <= s).at(-1) ?? { us: 5, them: 5 };
  return { us, them };
}

/** Alive on both sides when the bomb went down; null without a plant. */
export function plantAlive(r: RoundBreakdown): { us: number; them: number } | null {
  if (r.plantS == null) return null;
  return r.aliveAtPlant ? { us: r.aliveAtPlant.ours, them: r.aliveAtPlant.theirs } : aliveAt(r, r.plantS);
}

/**
 * The bomb went down with the team not behind in players: only then does the
 * result say anything about how it plays after a plant or retakes. 1v3 is
 * lost whoever plays it. A lone CT has no retake to run.
 */
export function evenAtPlant(r: RoundBreakdown): boolean {
  const alive = plantAlive(r);
  return alive != null && alive.us >= alive.them && (r.side === "T" || alive.us >= 2);
}

/** The biggest lead in players the team held for at least TRADE_S, e.g. { us: 5, them: 3 }: one gone sooner was traded back in the same fight. */
export function bestLead(r: RoundBreakdown): { us: number; them: number; s: number } | null {
  let best: { us: number; them: number; s: number } | null = null;
  const line = aliveTimeline(r);
  line.forEach((a, i) => {
    const lead = a.us - a.them;
    if (lead <= 0 || (best && lead <= best.us - best.them)) return;
    const lostAt = line.slice(i + 1).find((b) => b.us - b.them < lead)?.s ?? r.endS;
    if (lostAt - a.s >= TRADE_S) best = { us: a.us, them: a.them, s: a.s };
  });
  return best;
}

/**
 * The team's first death when it was the round's opening duel, nobody traded
 * it and the team never got back to even numbers before the plant: a 4v5 that
 * was levelled later is not what lost the round.
 */
export function untradedOpening(r: RoundBreakdown) {
  const first = r.duels.find((d) => d.killer != null);
  if (!first?.ours || first.traded) return null;
  const until = r.plantS ?? Infinity;
  const levelled = aliveTimeline(r).some((a) => a.s > first.s && a.s <= until && a.us >= a.them);
  return levelled ? null : first;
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
  // Behind when the bomb went down: what cost those players comes first.
  if (evenAtPlant(r)) {
    if (r.side === "T") return "postPlant";
    if (r.retake?.result === "lost" && r.retake.alive >= 2) return "retake";
  }
  if (untradedOpening(r)) return "opening";
  if (lead) return "advantage";
  if (r.side === "T" && !planted && /time|saved/i.test(r.endReason)) return "time";
  // One man short with the bomb down (3v4, 4v5) is still a round to hold; 2v3 is not.
  const atPlant = plantAlive(r);
  if (r.side === "T" && atPlant && atPlant.us >= atPlant.them * SHORT_BUT_IN) return "postPlant";
  if (r.buy === "force") return "force";
  return "other";
}

/** Before the clock ran out: long enough to see that nobody went in. */
const TIME_LEAD_S = 15;

/**
 * The moment to look at in a round: where a lost one slipped (the death that
 * cost the lead, the plant that wasn't held or retaken, the death after which
 * the team was never even again), and in a won one the kill that put the team
 * ahead for good. `reason` = `lossReason` of the round, null when won.
 */
export function keyMoment(r: RoundBreakdown, reason: LossReason | null): { s: number; duel: RoundDuel | null } {
  const ownDeath = (from: number) => r.duels.find((d) => d.ours && d.s >= from) ?? null;
  if (reason === "time") return { s: Math.max(0, r.endS - TIME_LEAD_S), duel: null };
  if ((reason === "postPlant" || reason === "retake") && r.plantS != null) return { s: r.plantS, duel: ownDeath(r.plantS) };
  if (reason === "advantage") {
    const lead = bestLead(r);
    // The death that evened it out, not the first one of a lead that still held (4v3 after 5v3).
    const line = aliveTimeline(r);
    const after = lead ? r.duels.map((x, i) => ({ x, even: line[i].us <= line[i].them })).filter(({ x }) => x.ours && x.s > lead.s) : [];
    const d = (after.find((a) => a.even) ?? after[0])?.x;
    if (d) return { s: d.s, duel: d };
  }
  // The last time the count of players tipped to the side that won the round.
  const ahead = aliveTimeline(r).map((a) => (r.won ? a.us > a.them : a.us < a.them));
  let i = ahead.length - 1;
  while (i > 0 && ahead[i] && ahead[i - 1]) i--;
  if (ahead[i]) return { s: r.duels[i].s, duel: r.duels[i] };
  return { s: r.plantS ?? r.hitS ?? 0, duel: null };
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
