/**
 * The economy screen's numbers (pure): both teams' gear per round, "did we lose
 * on gear?", who stood out from the team and one piece of advice with a number.
 *
 * Everything is in dollars of gear as the game reports it
 * (`current_equip_value`): the free starting pistol counts as $200.
 */
import { lossBonus, isLastOfHalf } from "@/lib/analysis/tactics";
import { teamBuySyncScore } from "@/lib/utils/buySync";
import type { BuyTypeKey } from "@/lib/utils/buyType";
import { createSideResolver, halfIndex, otherSide, type ScoredRound, type Side } from "@/lib/utils/sideSplit";

/**
 * CS2 prices, checked 2026-12-23:
 * - M4A4 and M4A1-S $2,900 (M4A4 since the 28 Jan 2025 patch, was $3,000), FAMAS $1,950:
 *   https://www.talkesport.com/news/cs2/cs2-premier-season-2-begins-m4a4-famas-price-cuts-train-added-to-map-pool-full-patch-notes/
 * - AK-47 $2,700, AWP $4,750, Deagle $700, vest with helmet $1,000:
 *   https://www.switchbladegaming.com/cs2/economy-guide/
 * - vest alone $650 (helmet $350): a "M4 + vest" buyer in our real demo went from $200 to $3,750 of gear.
 */
const RIFLE: Record<Side, number> = { CT: 2900, T: 2700 };
const VEST = 650;
const STARTING_PISTOL = 200;

/** Cash for a full buy: rifle and vest. The helmet ($350) is extra on both sides. */
export const FULL_BUY_CASH: Record<Side, number> = { CT: RIFLE.CT + VEST, T: RIFLE.T + VEST };
/** The same as gear value: CT $3,750, T $3,550. The only full-buy limit on this screen. */
const FULL_BUY_GEAR: Record<Side, number> = {
  CT: FULL_BUY_CASH.CT + STARTING_PISTOL,
  T: FULL_BUY_CASH.T + STARTING_PISTOL,
};
/** Below: eco. */
const ECO_GEAR = 1000;
/** Below: half buy; from here to a full buy: force. */
const HALF_GEAR = 2500;

/** Gear within ±10% of the richer team's is "similar". */
export const SIMILAR_GEAR = 0.1;
/** A player stands out from this distance to the team's median. */
export const OUTLIER_GEAR = 1500;
/** Fewer lost rounds than this say nothing about gear. */
const MIN_LOSSES = 3;

/** Weapons nobody starts with, for `recordedBeforeBuyEnd`. */
export const WEAPON_PRICE: Record<string, number> = {
  weapon_deagle: 700,
  weapon_ssg08: 1700,
  weapon_galilar: 1800,
  weapon_famas: 1950,
  weapon_ak47: 2700,
  weapon_m4a1: 2900,
  weapon_m4a1_silencer: 2900,
  weapon_awp: 4750,
};

export function buyTypeOf(gear: number, side: Side): BuyTypeKey {
  if (gear < ECO_GEAR) return "ECO";
  if (gear < HALF_GEAR) return "HALF_BUY";
  return gear < FULL_BUY_GEAR[side] ? "FORCE_BUY" : "FULL_BUY";
}

export interface EconomyInput {
  rounds: Array<
    ScoredRound & {
      ctEquipVal: number;
      tEquipVal: number;
      ctMoney: number;
      tMoney: number;
      buyType_CT: string;
      players: Array<{ steamId: string; equipValue: number; money: number }>;
      /** SteamIDs killed in this round. */
      died: string[];
    }
  >;
  roster: Array<{ steamId: string; name: string; team: string }>;
  /** The team to look at, by the side it finished on (`MatchPlayer.team`). */
  team: Side;
  /** The amounts were read before players finished buying (`recordedBeforeBuyEnd`). */
  early: boolean;
}

export interface EconomyPlayer {
  steamId: string;
  name: string;
  gear: number;
  left: number;
  buy: BuyTypeKey;
  /** Distance to the team's median gear when it is worth pointing at, else null. */
  off: number | null;
}

export interface EconomyTeam {
  side: Side;
  gear: number;
  left: number;
  buy: BuyTypeKey;
  /** Share of players with the same kind of buy, 0–100. */
  sync: number | null;
  players: EconomyPlayer[];
}

/**
 * save: spent on an eco and can't afford a rifle next round;
 * drop: a mate had a rifle's worth of cash left; buy: had the cash, didn't buy with the team.
 */
export interface EconomyAdvice {
  kind: "save" | "drop" | "buy";
  steamId: string;
  /** save: cash to keep; drop: the mate's cash; buy: the player's own cash. */
  amount: number;
  left: number;
  /** drop: who has the cash. */
  mate?: string;
  /** save: loss bonus he can count on, and the price of rifle and vest. */
  bonus?: number;
  price?: number;
}

export type GearGroup = "cheaper" | "similar" | "pricier";

export interface EconomyRound {
  number: number;
  half: number;
  won: boolean;
  /** Null: nothing was recorded (a surrender before the round went live). */
  us: EconomyTeam | null;
  them: EconomyTeam | null;
  side: Side;
  /** Null for pistol rounds and rounds without data. */
  group: GearGroup | null;
  advice: EconomyAdvice | null;
}

export interface Economy {
  rounds: EconomyRound[];
  groups: Record<GearGroup, { won: number; total: number }>;
  /** Did the lost rounds come from cheaper gear? */
  verdict: "yes" | "partly" | "no" | "unknown";
}

const median = (values: number[]): number => {
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

/**
 * What the team gets for losing round `n`. A lost pistol already pays the
 * second step ($1,900) and a win resets the count: checked on the cash in a
 * real Valve match (R1 lost 1900, R2 won, R3 1400, R4 1900, R5 won, R6–R8 1400–2400).
 */
export function lossBonusAt(rounds: Array<{ number: number; half: number; won: boolean }>, n: number): number {
  const half = rounds.find((r) => r.number === n)?.half;
  let streak = 1;
  for (let i = n - 1; ; i--) {
    const r = rounds.find((x) => x.number === i);
    if (!r || r.half !== half) return lossBonus(streak + 1);
    if (r.won) return lossBonus(streak);
    streak++;
  }
}

/** The other team wins the match with this round, so nobody saves for the next one. */
function rivalsOnMatchPoint(before: number, n: number): boolean {
  return before >= (n <= 24 ? 12 : 12 + 3 * Math.ceil((n - 24) / 6));
}

/**
 * Older analyses read gear and cash at the end of freeze time, while buying
 * goes on for ~20 s. Proof: before the round's first death (nothing to pick up
 * yet) somebody fires a weapon worth more than all the gear recorded for him.
 * No proof doesn't mean the amounts are final.
 */
export function recordedBeforeBuyEnd(
  shots: Array<{ round: number; steamId: string; weapon: string; tick: number }>,
  rounds: Array<{ number: number; firstDeathTick: number | null; players: Array<{ steamId: string; equipValue: number }> }>
): boolean {
  const byNumber = new Map(rounds.map((r) => [r.number, r]));
  return shots.some((s) => {
    const r = byNumber.get(s.round);
    const gear = r?.players.find((p) => p.steamId === s.steamId)?.equipValue;
    if (!r || gear == null || (r.firstDeathTick != null && s.tick >= r.firstDeathTick)) return false;
    return (WEAPON_PRICE[s.weapon] ?? 0) > gear;
  });
}

function buildAdvice(
  round: Omit<EconomyRound, "advice">,
  rounds: Array<{ number: number; half: number; won: boolean }>,
  previous: { died: ReadonlySet<string>; sameHalf: boolean } | null,
  input: { early: boolean; themBefore: number }
): EconomyAdvice | null {
  const { us, side, number: n } = round;
  if (!us || round.won || us.buy === "PISTOL" || us.players.length < 2) return null;
  const mid = median(us.players.map((p) => p.gear));

  if (us.buy === "HALF_BUY") return null;
  if (us.buy === "ECO") {
    // Overtime starts with $10,000, there is nothing to save for.
    const next = rounds.some((r) => r.number === n + 1);
    if (n > 24 || !next || isLastOfHalf(n) || rivalsOnMatchPoint(input.themBefore, n)) return null;
    const bonus = lossBonusAt(rounds, n);
    const keep = Math.ceil((FULL_BUY_CASH[side] - bonus) / 50) * 50;
    const spender = us.players
      .filter((p) => p.gear - mid >= OUTLIER_GEAR && p.left < keep)
      // Whoever survived the last round may just carry its gear.
      .filter((p) => !previous?.sameHalf || previous.died.has(p.steamId))
      .sort((a, b) => a.left - b.left)[0];
    return spender
      ? { kind: "save", steamId: spender.steamId, amount: keep, left: spender.left, bonus, price: FULL_BUY_CASH[side] }
      : null;
  }

  // Cheap gear in an early record may only mean "not bought yet": no advice from it.
  if (input.early) return null;
  const poor = us.players.filter((p) => mid - p.gear >= OUTLIER_GEAR).sort((a, b) => a.left - b.left);
  const broke = poor.find((p) => p.left < RIFLE[side]);
  const rich = us.players.filter((p) => p.left >= RIFLE[side] && !poor.includes(p)).sort((a, b) => b.left - a.left)[0];
  if (broke && rich) return { kind: "drop", steamId: broke.steamId, mate: rich.steamId, amount: rich.left, left: broke.left };
  const passive = poor.filter((p) => p.left >= FULL_BUY_CASH[side]).at(-1);
  return passive ? { kind: "buy", steamId: passive.steamId, amount: passive.left, left: passive.left } : null;
}

export function buildEconomy({ rounds: raw, roster, team, early }: EconomyInput): Economy {
  const input = [...raw].sort((a, b) => a.number - b.number);
  const sideAt = createSideResolver(input);
  const teamOf = new Map(roster.map((p) => [p.steamId, p]));

  const teamIn = (r: EconomyInput["rounds"][number], finalSide: Side): EconomyTeam | null => {
    if (r.ctEquipVal + r.tEquipVal === 0) return null;
    const side = sideAt(finalSide, r.number);
    const pistol = r.buyType_CT === "PISTOL";
    const gear = side === "CT" ? r.ctEquipVal : r.tEquipVal;
    const recorded = r.players.filter((p) => teamOf.get(p.steamId)?.team === finalSide);
    const mid = median(recorded.map((p) => p.equipValue));
    const players = recorded
      .map((p): EconomyPlayer => {
        const diff = p.equipValue - mid;
        const off = !pistol && (diff >= OUTLIER_GEAR || (diff <= -OUTLIER_GEAR && !early)) ? diff : null;
        return {
          steamId: p.steamId,
          name: teamOf.get(p.steamId)!.name,
          gear: p.equipValue,
          left: p.money,
          buy: pistol ? "PISTOL" : buyTypeOf(p.equipValue, side),
          off,
        };
      })
      .sort((a, b) => b.gear - a.gear);
    return {
      side,
      gear,
      left: side === "CT" ? r.ctMoney : r.tMoney,
      // Matches without per-player rows still have the team totals (5 players).
      buy: pistol ? "PISTOL" : buyTypeOf(gear / (players.length || 5), side),
      sync: players.length ? teamBuySyncScore(players.map((p) => p.buy)) : null,
      players,
    };
  };

  const bare = input.map((r) => {
    const side = sideAt(team, r.number);
    const us = teamIn(r, team);
    const them = teamIn(r, otherSide(team));
    let group: GearGroup | null = null;
    if (us && them && us.buy !== "PISTOL") {
      const diff = (us.gear - them.gear) / Math.max(us.gear, them.gear);
      group = Math.abs(diff) <= SIMILAR_GEAR ? "similar" : diff < 0 ? "cheaper" : "pricier";
    }
    return { number: r.number, half: halfIndex(r.number), won: r.winner === side, us, them, side, group };
  });

  const rounds = bare.map((r, i): EconomyRound => {
    const prev = i > 0 ? { died: new Set(input[i - 1].died), sameHalf: bare[i - 1].half === r.half } : null;
    const themBefore = bare.slice(0, i).filter((x) => !x.won).length;
    return { ...r, advice: buildAdvice(r, bare, prev, { early, themBefore }) };
  });

  const count = (g: GearGroup) => {
    const list = rounds.filter((r) => r.group === g);
    return { won: list.filter((r) => r.won).length, total: list.length };
  };
  const groups = { cheaper: count("cheaper"), similar: count("similar"), pricier: count("pricier") };
  const lost = rounds.filter((r) => r.group && !r.won);
  const share = lost.length ? (groups.cheaper.total - groups.cheaper.won) / lost.length : 0;
  const judged = rounds.some((r) => r.group);
  const verdict =
    !judged || (lost.length > 0 && lost.length < MIN_LOSSES) ? "unknown" : share >= 0.75 ? "yes" : share > 0.34 ? "partly" : "no";
  return { rounds, groups, verdict };
}

/** The old screen's totals, kept under "all numbers": per side, full buys on both sides, weak buys that beat a full buy. */
export function economyTotals(rounds: EconomyRound[]) {
  const played = rounds.flatMap((r) => (r.us && r.them ? [{ won: r.won, us: r.us, them: r.them }] : []));
  const avg = (values: number[]) => (values.length ? Math.round(values.reduce((s, v) => s + v, 0) / values.length) : 0);
  const onSide = (side: Side) => avg(played.map((r) => (r.us.side === side ? r.us : r.them).gear));
  const weak = (t: EconomyTeam) => t.buy === "ECO" || t.buy === "HALF_BUY" || t.buy === "FORCE_BUY";
  const syncOf = (pick: (r: (typeof played)[number]) => EconomyTeam) => {
    const values = played.map((r) => pick(r).sync).filter((v): v is number => v != null);
    return values.length ? avg(values) : null;
  };
  return {
    ct: onSide("CT"),
    t: onSide("T"),
    bothFull: played.filter((r) => r.us.buy === "FULL_BUY" && r.them.buy === "FULL_BUY").length,
    upsetsUs: played.filter((r) => r.won && weak(r.us) && r.them.buy === "FULL_BUY").length,
    upsetsThem: played.filter((r) => !r.won && weak(r.them) && r.us.buy === "FULL_BUY").length,
    syncUs: syncOf((r) => r.us),
    syncThem: syncOf((r) => r.them),
  };
}
