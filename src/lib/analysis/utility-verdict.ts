/**
 * What one grenade gave the team (/grenades, lineups, team utility): it worked,
 * it gave nothing, it hit the thrower's own team, or nobody can tell. A fact
 * about the outcome, not a mistake: a flash that blinded nobody can still be a
 * good call, so only `team` (the utility analysis' own moments) counts as one.
 *
 * - HE: works from HE_MIN_HP taken from enemies, or with a kill.
 * - Flash: works when an enemy was blind for 1 s or longer. Matches parsed by
 *   older rules counted shorter blinds too; the replay frames (`rounds`) sort them out.
 * - Molotov: works from FIRE_MIN_HP taken from enemies, with a kill, or when an
 *   enemy stood or walked slowly at the fire. Gave nothing when the analysis says so
 *   (`molotov_no_effect`). Everything between has no verdict: an enemy who ran
 *   through it, a few HP, a fire the team had a reason for but nobody met.
 * - Smoke, decoy: no verdict. What a smoke blocked can't be read from a demo.
 *
 * Everything unknown gives `none`, never a guess. Pure module, covered by
 * `npm run test:utility-verdict`.
 *
 * Usage: `const effects = throwEffects(match)`, with `rounds` and the landings
 * wherever they are at hand (without them fewer grenades get a verdict), then
 * `throwVerdict(effects.get(effectKey(steamId, { roundNumber, tick: t.detTick, type: t.type })))`.
 */
import { BLIND_MIN_S, GRENADE_PRICE, type GrenadeKind, type UtilityFrame, type UtilityFramePlayer, type UtilityMoment } from "./utility";

export type ThrowVerdict = "worked" | "wasted" | "team" | "none";

/** Damage to enemies from which an HE counts as thrown at someone. */
export const HE_MIN_HP = 20;
/** Damage to enemies from which a molotov counts as one that hurt; less is a step on its edge. */
export const FIRE_MIN_HP = 10;
/** An enemy this close to where a molotov broke is at the fire (flames spread to about 180 u)… */
export const FIRE_REACH = 300;
/** …on the same level… */
const FIRE_REACH_Z = 128;
/** …when he stays there this long without a break… */
export const FIRE_STAY_S = 0.5;
/** …no faster than this (u/s): a run is 220–250, so running through is not enough. */
export const FIRE_SLOW = 100;
/** Longest burn of a molotov. */
const FIRE_LIFE_S = 7;
/** Frame blinds and the stored sum are the same blinds when they differ by no more. */
const BLIND_SUM_TOL_S = 0.1;

export interface ThrowEffect {
  type: GrenadeKind;
  /** HP taken from enemies; null = not known. */
  damage?: number | null;
  /** Enemies killed by the grenade itself. */
  kills?: number;
  /** Enemies blind for ≥ 1 s; null = not known. */
  flashed?: number | null;
  /** Their blind time together, seconds. */
  blindSec?: number;
  /** HP taken from teammates (only what the analysis calls a mistake). */
  teamHp?: number;
  /** Seconds teammates were blind (only what the analysis calls a mistake). */
  teamBlindSec?: number;
  /** Molotov: the analysis found nobody hurt, nobody near and no reason to expect anyone. */
  noEffect?: boolean;
  /** Molotov: an enemy stood or walked slowly at the fire; absent = not seen, or no frames to look at. */
  enemyAtFire?: boolean;
}

export function throwVerdict(t: ThrowEffect | null | undefined): ThrowVerdict {
  if (!t) return "none";
  const damage = t.damage ?? 0;
  const kills = t.kills ?? 0;
  switch (t.type) {
    case "FLASH":
      if ((t.teamBlindSec ?? 0) > 0) return "team";
      return t.flashed == null ? "none" : t.flashed > 0 ? "worked" : "wasted";
    case "HE":
      if (hurtOwnMore(t)) return "team";
      if (kills > 0 || damage >= HE_MIN_HP) return "worked";
      return t.damage == null ? "none" : "wasted";
    case "MOLOTOV":
      if (hurtOwnMore(t)) return "team";
      if (kills > 0 || damage >= FIRE_MIN_HP || t.enemyAtFire) return "worked";
      return t.noEffect && damage === 0 ? "wasted" : "none";
    default:
      return "none";
  }
}

/** Teammates lost at least as much HP as the enemies, and it killed no enemy. */
const hurtOwnMore = (t: ThrowEffect) => (t.teamHp ?? 0) > 0 && !t.kills && (t.teamHp ?? 0) >= (t.damage ?? 0);

/** Did the grenade give nothing (nobody hit, or the own team hit)? */
export const isWaste = (v: ThrowVerdict) => v === "wasted" || v === "team";

/** Is the grenade part of "n of m worked"? */
export const isJudged = (v: ThrowVerdict) => v !== "none";

/** From so many judged throws of one way, none of which worked, the way is worth changing. */
export const CHANGE_FROM = 8;

/**
 * Should throws of one way be done differently? The one rule for /grenades and
 * /lineups. Two of three flashes blind nobody, so three empty ones in a row are
 * mostly chance: below CHANGE_FROM show the plain result ("0/3"), no colour and
 * no word that suggests a mistake. Unjudged throws count for nothing.
 */
export function needsChange(verdicts: readonly ThrowVerdict[]): boolean {
  return verdicts.filter(isJudged).length >= CHANGE_FROM && !verdicts.includes("worked");
}

/** Buy price; CTs buy the incendiary, Ts the molotov. */
export function throwPrice(type: GrenadeKind, side: "CT" | "T"): number {
  return type === "MOLOTOV" && side === "CT" ? GRENADE_PRICE.INCENDIARY : GRENADE_PRICE[type];
}

// ─── Effects from the stored rows ────────────────────────

/** GrenadeEvent, as stored. */
export interface GrenadeRow {
  throwerSteamId: string;
  roundNumber: number;
  tick: number;
  grenadeType: string;
  damageDealt: number;
  playersFlashed: number;
  /** ms; for a flash, the enemies' summed blind time. */
  duration: number | null;
  /** Where it went off; without it nobody can be told to stand at a fire. */
  landPosX?: number;
  landPosY?: number;
  landPosZ?: number;
}

/** One round's replay frames: who was blind for how long, who stood at a fire. */
export interface VerdictRound {
  number: number;
  endTick: number;
  frames: readonly UtilityFrame[];
}

/** Kill, as stored; only grenade kills matter. */
export interface GrenadeKillRow {
  attackerSteamId: string;
  victimSteamId: string;
  roundNumber: number;
  tick: number;
  weapon: string;
}

export const asKind = (type: string): GrenadeKind => (type === "INCENDIARY" ? "MOLOTOV" : (type as GrenadeKind));

/** One detonation: the same key from a GrenadeEvent, a UtilityStats throw (`detTick`) and a moment. */
export const effectKey = (steamId: string, d: { roundNumber: number; tick: number; type: string }) =>
  `${steamId}|${d.roundNumber}|${d.tick}|${asKind(d.type)}`;

/** Ticks a grenade kill may come after the detonation. */
const KILL_AFTER: Partial<Record<GrenadeKind, number>> = { HE: 16, MOLOTOV: 8 * 64 };

/** What every grenade of a match did, by `effectKey`. */
export function throwEffects(match: {
  grenades: GrenadeRow[];
  /** UtilityStats.moments per player; empty when the match has no analysis. */
  utility: Array<{ steamId: string; moments: UtilityMoment[] }>;
  /** Kills of enemies with a grenade or fire. */
  kills?: GrenadeKillRow[];
  /** Rounds with replay frames; without them short blinds and fires nobody burned in stay unknown. */
  rounds?: readonly VerdictRound[];
  tickRate?: number;
}): Map<string, ThrowEffect> {
  const tickRate = match.tickRate ?? 64;
  const rounds = new Map((match.rounds ?? []).map((r) => [r.number, r]));
  const out = new Map<string, ThrowEffect>();
  for (const g of match.grenades) {
    const type = asKind(g.grenadeType);
    const round = rounds.get(g.roundNumber);
    out.set(effectKey(g.throwerSteamId, { roundNumber: g.roundNumber, tick: g.tick, type }), {
      type,
      ...(type === "FLASH" ? blinded(g, round) : {}),
      ...(type === "HE" || type === "MOLOTOV" ? { damage: g.damageDealt } : {}),
      ...(type === "MOLOTOV" && round && enemyAtFire(g, round, tickRate) ? { enemyAtFire: true } : {}),
    });
  }
  for (const { steamId, moments } of match.utility) {
    for (const m of moments) {
      const e = m.grenade && out.get(effectKey(steamId, { roundNumber: m.roundNumber, tick: m.tick, type: m.grenade }));
      if (!e) continue;
      if (m.type === "molotov_no_effect") e.noEffect = true;
      else if (m.type === "team_flash") e.teamBlindSec = m.value;
      else if (m.type === "nade_team_damage") e.teamHp = m.value;
    }
  }
  const scale = tickRate / 64;
  for (const k of match.kills ?? []) {
    const kind = killKind(k.weapon);
    if (!kind) continue;
    // The thrower's latest grenade of that kind before the kill.
    let best: { tick: number; key: string } | null = null;
    for (const g of match.grenades) {
      if (g.throwerSteamId !== k.attackerSteamId || g.roundNumber !== k.roundNumber || asKind(g.grenadeType) !== kind) continue;
      const after = k.tick - g.tick;
      if (after < -8 || after > (KILL_AFTER[kind] ?? 0) * scale) continue;
      if (!best || g.tick > best.tick) best = { tick: g.tick, key: effectKey(g.throwerSteamId, { ...g, type: kind }) };
    }
    const e = best && out.get(best.key);
    if (e) e.kills = (e.kills ?? 0) + 1;
  }
  return out;
}

/** The thrower's side in the round, from the frames; undefined when he is in none. */
const sideOf = (frames: readonly UtilityFrame[], steamId: string) => {
  for (const f of frames) for (const p of f.players) if (p.steamId === steamId) return p.team;
  return undefined;
};

/** Enemies blind for BLIND_MIN_S or longer; null when the stored row counted shorter blinds and nothing tells which. */
function blinded(g: GrenadeRow, round: VerdictRound | undefined): Pick<ThrowEffect, "flashed" | "blindSec"> {
  const n = g.playersFlashed;
  const total = (g.duration ?? 0) / 1000;
  const tenths = (s: number) => Math.round(s * 10) / 10;
  const seen = round && n > 0 ? enemyBlinds(g, round) : [];
  // The frames show the very blinds the row was counted from: keep the long ones.
  if (n > 0 && seen.length === n && Math.abs(seen.reduce((a, b) => a + b, 0) - total) <= BLIND_SUM_TOL_S) {
    const long = seen.filter((s) => s >= BLIND_MIN_S);
    return { flashed: long.length, blindSec: tenths(long.reduce((a, b) => a + b, 0)) };
  }
  if (g.duration == null || total >= n * BLIND_MIN_S) return { flashed: n, blindSec: tenths(total) };
  return n === 1 ? { flashed: 0, blindSec: 0 } : { flashed: null };
}

/** Enemies' blind lengths that appeared with this flash, seconds. */
function enemyBlinds(g: GrenadeRow, { frames }: VerdictRound): number[] {
  const i = frames.findIndex((f) => f.tick >= g.tick);
  const side = sideOf(frames, g.throwerSteamId);
  if (i < 0 || !side || frames[i].tick > g.tick + 12) return [];
  const before = new Map(frames[i - 1]?.players.map((p) => [p.steamId, p.flashDuration]));
  return frames[i].players.flatMap((p) =>
    p.team !== side && p.flashDuration > 0 && Math.abs(p.flashDuration - (before.get(p.steamId) ?? 0)) > 0.02 ? [p.flashDuration] : []
  );
}

/** Did a living enemy stand or walk slowly at the fire for FIRE_STAY_S while it burned and the round was on? */
function enemyAtFire(g: GrenadeRow, { frames, endTick }: VerdictRound, tickRate: number): boolean {
  const { landPosX: x, landPosY: y, landPosZ: z } = g;
  const side = sideOf(frames, g.throwerSteamId);
  if (x == null || y == null || z == null || !side) return false;
  const burn = Math.min(FIRE_LIFE_S, g.duration ? g.duration / 1000 : FIRE_LIFE_S);
  const to = Math.min(endTick, g.tick + burn * tickRate);
  const near = (p: UtilityFramePlayer) => p.isAlive && p.team !== side && Math.abs(p.z - z) <= FIRE_REACH_Z && Math.hypot(p.x - x, p.y - y) <= FIRE_REACH;
  let stayed = new Map<string, number>();
  for (let i = 0; i + 1 < frames.length && frames[i].tick < to; i++) {
    if (frames[i].tick < g.tick) continue;
    const ticks = frames[i + 1].tick - frames[i].tick;
    const next = new Map(frames[i + 1].players.map((p) => [p.steamId, p]));
    const now = new Map<string, number>();
    for (const p of frames[i].players) {
      const then = near(p) ? next.get(p.steamId) : undefined;
      // Speed from the positions: a round's first stored velocities are missing.
      if (!then || (Math.hypot(then.x - p.x, then.y - p.y) / ticks) * tickRate >= FIRE_SLOW) continue;
      const total = (stayed.get(p.steamId) ?? 0) + ticks;
      if (total >= FIRE_STAY_S * tickRate) return true;
      now.set(p.steamId, total);
    }
    stayed = now;
  }
  return false;
}

function killKind(weapon: string): GrenadeKind | null {
  const w = weapon.toLowerCase().replace(/^weapon_/, "");
  if (w === "hegrenade") return "HE";
  return w === "inferno" || w === "molotov" || w === "incgrenade" ? "MOLOTOV" : null;
}
