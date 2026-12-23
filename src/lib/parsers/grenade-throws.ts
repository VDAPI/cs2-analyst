/**
 * Link grenade detonations to the throws they came from.
 *
 * The detonate events only say who threw the grenade and where it went off,
 * not when or from where it left the hand; reading the thrower's position on
 * the detonate tick is wrong whenever they moved on (~190 u at the median).
 * The throw itself is a `weapon_fire` of the grenade. Used by the parser, by
 * the repair of older matches (stored ShotEvent rows) and by the utility
 * analysis.
 *
 * Pure module, covered by `npm run test:utility`.
 */

export type ThrownKind = "SMOKE" | "FLASH" | "HE" | "MOLOTOV" | "DECOY";

const KIND_BY_WEAPON: Record<string, ThrownKind> = {
  smokegrenade: "SMOKE",
  flashbang: "FLASH",
  hegrenade: "HE",
  molotov: "MOLOTOV",
  incgrenade: "MOLOTOV",
  decoy: "DECOY",
};

/** Grenade kind of a weapon_fire weapon ("weapon_smokegrenade"), or null for anything else. */
export function thrownKind(weapon: string): ThrownKind | null {
  return KIND_BY_WEAPON[weapon.toLowerCase().replace(/^weapon_/, "")] ?? null;
}

/** ShotEvent.weapon values that are grenade throws. */
export const GRENADE_WEAPONS = Object.keys(KIND_BY_WEAPON).flatMap((w) => [w, `weapon_${w}`]);

/**
 * Longest time from the throw to the detonate event, in seconds. Flashes, HEs
 * and fire have a fuse; a smoke waits until it lies still and a decoy goes off
 * after making noise.
 */
const MAX_FLIGHT_S: Record<ThrownKind, number> = { FLASH: 5, HE: 5, MOLOTOV: 6, SMOKE: 14, DECOY: 30 };

export interface ThrowRef {
  tick: number;
  steamId: string;
  weapon: string;
}

export interface DetonationRef {
  tick: number;
  throwerSteamId: string;
  type: ThrownKind;
}

/**
 * The throw behind every detonation. Same player, same kind, first thrown
 * goes off first; a throw that never went off (extinguished molotov, round
 * over) ages out of the window and isn't handed to a later one.
 */
export function linkThrows<T extends ThrowRef, D extends DetonationRef>(
  throws: T[],
  detonations: D[],
  tickRate: number
): Map<D, T> {
  const byKey = new Map<string, T[]>();
  for (const t of [...throws].sort((a, b) => a.tick - b.tick)) {
    const kind = thrownKind(t.weapon);
    if (!kind) continue;
    const key = `${t.steamId}|${kind}`;
    const list = byKey.get(key);
    if (list) list.push(t);
    else byKey.set(key, [t]);
  }
  const out = new Map<D, T>();
  for (const d of [...detonations].sort((a, b) => a.tick - b.tick)) {
    const list = byKey.get(`${d.throwerSteamId}|${d.type}`);
    if (!list) continue;
    const oldest = d.tick - MAX_FLIGHT_S[d.type] * tickRate;
    while (list.length > 0 && list[0].tick < oldest) list.shift();
    if (list.length === 0 || list[0].tick > d.tick) continue;
    out.set(d, list.shift()!);
  }
  return out;
}
