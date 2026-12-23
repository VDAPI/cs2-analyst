/**
 * Lineups (S11): grenades thrown the same way. One "way" is the same grenade
 * and technique, started and landed at the same spots:
 *
 * - start within 50 u of the group's middle (a player stands a step off, the
 *   grenade still lands there), landing within a smoke's radius (144 u), and
 *   the view within 10 degrees, so a lob and a flat throw stay apart.
 * - Groups live in the DB with an id that never changes (src/lib/lineups/):
 *   `placeThrow` puts each new throw into the nearest group that fits.
 * - A group thrown often enough, in more than one match, is a lineup of the
 *   base. `matchLineup` recognises a throw as one; `suggestLineup` finds the
 *   one a player was probably going for when his smoke/molotov landed off it.
 * - `canTrain`: only a throw known to be from standing (or a jump on the spot)
 *   can be repeated from one setpos; what is stored is where the grenade LEFT the hand.
 * - Names come from callouts: "Smoke Window · z T Spawn".
 *
 * Pure module, covered by `npm run test:lineups` and `npm run test:utility`.
 */
import type { GrenadeKind, Point3, ThrowTechnique, UtilityThrow } from "./utility";

/** Throws start this close to the middle of their group (units)… */
export const START_TOL = 50;
/** …on the same level… */
const START_Z_TOL = 64;
/** …with the view this close (degrees)… */
const ANGLE_TOL = 10;
/** …and land this close to its landing spot: a smoke's radius (2D units). */
export const LAND_TOL = 144;
const LAND_Z_TOL = 150;
/** A jump released faster than this (u/s) was a run-up: standing on the spot doesn't repeat it. */
const JUMP_ON_SPOT = 60;
/** A lineup of the base needs this many throws… */
export const LINEUP_MIN_SAMPLES = 3;
/** …from at least this many matches. */
export const LINEUP_MIN_MATCHES = 2;
/** A known lineup lands within this distance of a throw → it was the target. */
const TARGET_RANGE = 350;
/** Landing this far from the lineup's spot is worth a hint; inside LAND_TOL it is the same spot. */
export const LINEUP_MISS_MIN = 150;

export interface LineupThrow extends UtilityThrow {
  matchId: string;
  steamId: string;
  /** Horizontal speed at the release (u/s), when known. */
  speed?: number | null;
}

export interface Lineup {
  /** Id of the stored group (LineupGroup.id). */
  key: string;
  type: GrenadeKind;
  technique: ThrowTechnique;
  side: "CT" | "T" | "both";
  /** Where to stand and look (setpos / setang): the real throw nearest to the group's middle. */
  x: number;
  y: number;
  z: number;
  pitch: number;
  yaw: number;
  /** Horizontal speed of that throw at the release; null/absent = not known. */
  speed?: number | null;
  land: Point3;
  samples: number;
  matches: number;
  players: number;
  /** Of `samples`, thrown in pro demos. */
  pros?: number;
  /** Seen only by the viewer and their team: counted on their matches, not in the common base. */
  own?: boolean;
  /** Callout of the landing / of the throw spot, when known. */
  landPlace: string | null;
  throwPlace: string | null;
}

const wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;
const d2 = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

/** Can the throw be repeated from one spot: thrown standing, or jumping on the spot. An unknown speed may have been a run-up: no. */
export function canTrain(l: { technique: ThrowTechnique | string; speed?: number | null }): boolean {
  return l.speed != null && (l.technique === "stand" || (l.technique === "jump" && l.speed <= JUMP_ON_SPOT));
}

type GroupThrow = Pick<UtilityThrow, "type" | "technique" | "x" | "y" | "z" | "pitch" | "yaw" | "land"> & { speed?: number | null };

/** The middle of a group and how many throws it is the mean of. */
export interface ThrowGroup extends GroupThrow {
  n: number;
}

/** Is `t` one more throw of group `g`? Distances to the start are to the middle with `t` in it. */
export function fitsGroup(g: ThrowGroup, t: GroupThrow): boolean {
  if (g.type !== t.type || g.technique !== t.technique || canTrain(g) !== canTrain(t)) return false;
  const share = g.n / (g.n + 1);
  return (
    d2(g, t) * share <= START_TOL &&
    Math.abs(g.z - t.z) <= START_Z_TOL &&
    Math.abs(wrap(g.yaw - t.yaw)) <= ANGLE_TOL &&
    Math.abs(g.pitch - t.pitch) <= ANGLE_TOL &&
    d2(g.land, t.land) <= LAND_TOL &&
    Math.abs(g.land.z - t.land.z) <= LAND_Z_TOL
  );
}

/** The group a throw belongs to: the nearest one it fits, or null (it starts a new one). */
export function placeThrow<G extends ThrowGroup>(t: GroupThrow, groups: readonly G[]): G | null {
  let best: G | null = null;
  let bestOff = Infinity;
  for (const g of groups) {
    if (!fitsGroup(g, t)) continue;
    const off = d2(g, t) / START_TOL + d2(g.land, t.land) / LAND_TOL;
    if (off < bestOff) {
      best = g;
      bestOff = off;
    }
  }
  return best;
}

/** Middle of a group's throws. */
export function groupCentre(members: ReadonlyArray<Omit<GroupThrow, "type" | "technique">>): { x: number; y: number; z: number; pitch: number; yaw: number; land: Point3 } {
  const mean = (f: (t: (typeof members)[number]) => number) => members.reduce((s, t) => s + f(t), 0) / members.length;
  // Yaw around the first member, so -179/179 average to 180, not 0.
  const y0 = members[0].yaw;
  return {
    x: mean((t) => t.x),
    y: mean((t) => t.y),
    z: mean((t) => t.z),
    pitch: mean((t) => t.pitch),
    yaw: wrap(y0 + mean((t) => wrap(t.yaw - y0))),
    land: { x: mean((t) => t.land.x), y: mean((t) => t.land.y), z: mean((t) => t.land.z) },
  };
}

/** The real throw nearest to the middle of its group, start and landing together. */
export function typicalThrow<T extends { x: number; y: number; land: Point3 }>(members: readonly T[], centre: { x: number; y: number; land: Point3 }): T {
  const off = (t: T) => d2(t, centre) / START_TOL + d2(t.land, centre.land) / LAND_TOL;
  return members.reduce((a, b) => (off(b) < off(a) ? b : a));
}

const r2 = (v: number) => Math.round(v * 100) / 100;

/** Groups throws in memory, in the order they are stored, and keeps what repeats across matches. */
export function buildLineups(
  throws: LineupThrow[],
  placeOf: (p: Point3) => string | null = () => null
): Lineup[] {
  const groups: Array<ThrowGroup & { members: LineupThrow[] }> = [];
  const sorted = [...throws].sort((a, b) => a.matchId.localeCompare(b.matchId) || a.throwTick - b.throwTick);
  for (const t of sorted) {
    const g = placeThrow(t, groups);
    if (g) {
      g.members.push(t);
      Object.assign(g, groupCentre(g.members), { n: g.members.length });
    } else {
      groups.push({ ...t, n: 1, members: [t] });
    }
  }
  const out: Lineup[] = [];
  for (const g of groups) {
    const matches = new Set(g.members.map((m) => m.matchId)).size;
    if (g.members.length < LINEUP_MIN_SAMPLES || matches < LINEUP_MIN_MATCHES) continue;
    const sides = new Set(g.members.map((m) => m.side));
    const land = { x: Math.round(g.land.x), y: Math.round(g.land.y), z: Math.round(g.land.z) };
    const best = typicalThrow(g.members, g);
    out.push({
      key: `${g.type}:${g.technique}:${Math.round(g.x / 16)}:${Math.round(g.y / 16)}:${Math.round(land.x / 64)}:${Math.round(land.y / 64)}`,
      type: g.type,
      technique: g.technique,
      side: sides.size === 1 ? [...sides][0] : "both",
      x: r2(best.x),
      y: r2(best.y),
      z: r2(best.z),
      pitch: r2(best.pitch),
      yaw: r2(best.yaw),
      speed: best.speed,
      land,
      samples: g.members.length,
      matches,
      players: new Set(g.members.map((m) => m.steamId)).size,
      landPlace: placeOf(land),
      throwPlace: placeOf({ x: best.x, y: best.y, z: best.z }),
    });
  }
  return out.sort((a, b) => b.samples - a.samples || a.key.localeCompare(b.key));
}

/** The lineup this throw is, if any. */
export function matchLineup(t: UtilityThrow, lineups: Lineup[]): Lineup | null {
  return lineups.find((l) => fitsGroup({ ...l, n: l.samples }, { ...t, speed: l.speed })) ?? null;
}

/**
 * The lineup the player was probably going for: same grenade, landing near
 * his, but his landed at least LINEUP_MISS_MIN away from the lineup's spot.
 * Only one that can be repeated from its setpos: the hint quotes it.
 */
export function suggestLineup(t: UtilityThrow, lineups: Lineup[]): { lineup: Lineup; offBy: number } | null {
  if (matchLineup(t, lineups)) return null;
  let best: { lineup: Lineup; offBy: number } | null = null;
  for (const l of lineups) {
    if (l.type !== t.type || !canTrain(l) || (l.side !== "both" && l.side !== t.side)) continue;
    if (Math.abs(l.land.z - t.land.z) > 200) continue;
    const off = d2(l.land, t.land);
    if (off > TARGET_RANGE) continue;
    if (!best || off < best.offBy) best = { lineup: l, offBy: Math.round(off) };
  }
  return best && best.offBy >= LINEUP_MISS_MIN ? best : null;
}

/** Console commands that put you on the lineup (sv_cheats 1). */
export function setposCommand(l: Pick<Lineup, "x" | "y" | "z" | "pitch" | "yaw">): string {
  return `setpos ${l.x.toFixed(2)} ${l.y.toFixed(2)} ${l.z.toFixed(2)};setang ${l.pitch.toFixed(2)} ${l.yaw.toFixed(2)} 0`;
}

/** Metres over the ground from the hand to the landing (a CS2 unit is an inch). */
export const flightMeters = (l: { x: number; y: number; land: Point3 }) => Math.round(d2(l, l.land) * 0.0254);

const TYPE_NAME: Record<GrenadeKind, string> = {
  SMOKE: "Smoke",
  FLASH: "Flash",
  HE: "HE",
  MOLOTOV: "Molotov",
  DECOY: "Decoy",
};

/** "Smoke Window · z T Spawn" (or "Smoke #3" without callouts). */
export function lineupName(l: Pick<Lineup, "type" | "landPlace" | "throwPlace">, fallbackIndex?: number): string {
  const head = `${TYPE_NAME[l.type]} ${l.landPlace ?? (fallbackIndex != null ? `#${fallbackIndex + 1}` : "")}`.trim();
  return l.throwPlace && l.throwPlace !== l.landPlace ? `${head} · z ${l.throwPlace}` : head;
}
