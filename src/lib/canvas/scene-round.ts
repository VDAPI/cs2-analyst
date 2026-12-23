/** What a scene needs to know about its round, worked out once per round. Pure. */
import { TICK_RATE, type KillEvent, type ReplayBombEvent, type ReplayGrenadeEvent, type RoundData, type Side } from "@/lib/replay/types";

export interface Blinded {
  from: number;
  until: number;
  /** Ticks from the flash to full sight. */
  total: number;
}

export interface RoundFacts {
  sideOf: Map<string, Side>;
  nameOf: Map<string, string>;
  /** One death per victim: the stored rounds sometimes repeat a kill. */
  deaths: KillEvent[];
  blinded: Map<string, Blinded[]>;
}

/** Shorter flashes don't change what the player could do. */
const MIN_BLIND_S = 0.5;
const SMOKE_S = 18;
const FIRE_S = 7;

export function roundFacts(data: RoundData): RoundFacts {
  const sideOf = new Map<string, Side>();
  const nameOf = new Map<string, string>();
  const blinded = new Map<string, Blinded[]>();
  const last = new Map<string, number>();
  for (const f of data.frames) {
    for (const p of f.players) {
      if (!sideOf.has(p.steamId)) {
        sideOf.set(p.steamId, p.team);
        nameOf.set(p.steamId, p.name);
      }
      // The game keeps the flash's full length until sight is back, then 0.
      const s = p.blind ?? 0;
      if (s === (last.get(p.steamId) ?? 0)) continue;
      last.set(p.steamId, s);
      const list = blinded.get(p.steamId) ?? [];
      const open = list[list.length - 1];
      if (open && open.until > f.tick) open.until = f.tick;
      if (s >= MIN_BLIND_S) list.push({ from: f.tick, until: f.tick + s * TICK_RATE, total: s * TICK_RATE });
      if (list.length > 0) blinded.set(p.steamId, list);
    }
  }
  const byVictim = new Map<string, KillEvent>();
  for (const k of data.kills) {
    const known = byVictim.get(k.victimSteamId);
    if (!known || k.tick < known.tick) byVictim.set(k.victimSteamId, k);
  }
  return { sideOf, nameOf, deaths: [...byVictim.values()].sort((a, b) => a.tick - b.tick), blinded };
}

/** Share of a flash still to go (1 → 0), 0 when the player sees. */
export function blindLeft(facts: RoundFacts, steamId: string, tick: number): number {
  const b = facts.blinded.get(steamId)?.find((x) => tick >= x.from && tick < x.until);
  return b ? Math.max(0.02, 1 - (tick - b.from) / b.total) : 0;
}

/** Ticks a smoke or fire stays; 0 for the rest. */
export function cloudTicks(g: ReplayGrenadeEvent): number {
  if (g.type === "SMOKE") return (g.duration ? g.duration / 1000 : SMOKE_S) * TICK_RATE;
  if (g.type === "MOLOTOV" || g.type === "INCENDIARY") return (g.duration ? g.duration / 1000 : FIRE_S) * TICK_RATE;
  return 0;
}

/** The planted bomb at `tick` and how it ended, if it already has. */
export function bombAt(bombs: ReplayBombEvent[], tick: number): { plant: ReplayBombEvent; end: ReplayBombEvent | null } | null {
  const plant = bombs.find((b) => b.type === "PLANTED" && b.tick <= tick);
  if (!plant) return null;
  return { plant, end: bombs.find((b) => b.type !== "PLANTED" && b.tick >= plant.tick && b.tick <= tick) ?? null };
}

/** Shared with the replay lists (`weapon-name.ts`), which add the kill feed keys. */
const SHORT_NAMES: Record<string, string> = {
  "Desert Eagle": "Deagle",
  "Dual Berettas": "Dualies",
  "SSG 08": "Scout",
  "Galil AR": "Galil",
  "Glock-18": "Glock",
  "CZ75-Auto": "CZ75",
  "R8 Revolver": "R8",
  "PP-Bizon": "Bizon",
  "Zeus x27": "Zeus",
  "Smoke Grenade": "smoke",
  Flashbang: "flash",
  "High Explosive Grenade": "HE",
  "Incendiary Grenade": "molo",
  Molotov: "molo",
  "Decoy Grenade": "decoy",
  "C4 Explosive": "C4",
};
const KNIFE = /knife|bayonet|karambit|dagger/i;

/** Weapon as it fits on a label ("Deagle", "smoke"). `knife`: the reader's word for any knife. */
export function shortWeapon(weapon: string, knife: string): string {
  return KNIFE.test(weapon) ? knife : (SHORT_NAMES[weapon] ?? weapon);
}
