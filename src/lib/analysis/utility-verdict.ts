/**
 * What one grenade gave the team (/grenades, lineups, team utility): it worked,
 * it gave nothing, it hit the thrower's own team, or nobody can tell. A fact
 * about the outcome, not a mistake: a flash that blinded nobody can still be a
 * good call, so only `team` (the utility analysis' own moments) counts as one.
 *
 * - HE: works from HE_MIN_HP taken from enemies, or with a kill.
 * - Flash: works when an enemy was blind for 1 s or longer.
 * - Molotov: works when it hurt an enemy, or enemies stood at the fire or were
 *   known to be there (the analysis then stores no `molotov_no_effect`).
 * - Smoke, decoy: no verdict. What a smoke blocked can't be read from a demo.
 *
 * Everything unknown gives `none`, never a guess. Pure module, covered by
 * `npm run test:utility-verdict`.
 *
 * Usage: `const effects = throwEffects(match)`, then
 * `throwVerdict(effects.get(effectKey(steamId, { roundNumber, tick: t.detTick, type: t.type })))`.
 */
import { GRENADE_PRICE, type GrenadeKind, type UtilityMoment } from "./utility";

export type ThrowVerdict = "worked" | "wasted" | "team" | "none";

/** Damage to enemies from which an HE counts as thrown at someone. */
export const HE_MIN_HP = 20;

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
  /** Molotov: no damage and no enemy at the fire; null = the match has no analysis. */
  noEffect?: boolean | null;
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
      if (kills > 0 || damage > 0) return "worked";
      return t.noEffect == null ? "none" : t.noEffect ? "wasted" : "worked";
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
  tickRate?: number;
}): Map<string, ThrowEffect> {
  const analysed = match.utility.length > 0;
  const out = new Map<string, ThrowEffect>();
  for (const g of match.grenades) {
    const type = asKind(g.grenadeType);
    out.set(effectKey(g.throwerSteamId, { roundNumber: g.roundNumber, tick: g.tick, type }), {
      type,
      ...(type === "FLASH" ? { flashed: g.playersFlashed, blindSec: Math.round((g.duration ?? 0) / 100) / 10 } : {}),
      ...(type === "HE" || type === "MOLOTOV" ? { damage: g.damageDealt } : {}),
      ...(type === "MOLOTOV" ? { noEffect: analysed ? false : null } : {}),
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
  const scale = (match.tickRate ?? 64) / 64;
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

function killKind(weapon: string): GrenadeKind | null {
  const w = weapon.toLowerCase().replace(/^weapon_/, "");
  if (w === "hegrenade") return "HE";
  return w === "inferno" || w === "molotov" || w === "incgrenade" ? "MOLOTOV" : null;
}
