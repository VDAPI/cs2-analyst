/**
 * Utility analysis (S11): smokes, flashes, molotovs, HE grenades and grenades
 * left unused at death, per player per match.
 *
 * Pure module (no parser, no DB), covered by `npm run test:utility`. Inputs are
 * the replay data already stored in the DB (RoundTicks frames, GrenadeEvent
 * detonations, grenade throws from ShotEvent, DamageEvent, Kill), so it runs
 * after the .dem is deleted.
 *
 * Judged by what the player could know (see CLAUDE.md): a smoke or molotov
 * is only "wasted" when nobody on the thrower's team had seen an enemy near
 * its landing in the seconds before (game spotting, `spottedBy`), no enemy came
 * into it or behind it while it lasted, and the team did nothing with it.
 *
 * - Smoke: an enemy is "influenced" while standing in/at the smoke or while a
 *   line between his eyes and an alive teammate's passes through it. A void
 *   smoke is "early" when enemies reached the spot within ~30 s after it faded,
 *   or when it went out in the first seconds of the round (the "A main at 1:45
 *   as CT" case); otherwise it is a void smoke.
 * - Flash: who was blinded comes from `flashDuration` on the replay frames
 *   (new value right after the detonation), so teammates count too. A flash
 *   that blinded enemies is "followed" when a teammate saw, hit or killed one
 *   of them while he was blind. A team flash is a mistake only when it took a
 *   fighter out of a fight the thrower could see coming: he was already facing
 *   the spot or running at it when the flash left the hand, an enemy was in
 *   reach (or fighting him), and the team lost clearly more blind time than the
 *   enemies. Never a support throw that blinded only its thrower far from the
 *   fight, a flash whose blinded enemy got killed at no cost, or a fake before a
 *   plant elsewhere. A hit is blamed on the flash only when the fight started
 *   after it (`punished`), not when he was already being shot.
 *   `flashDuration` is the FULL length of the last blind, constant until the
 *   next flash or its reset, never the time left; a second flash on a blind
 *   player stores max(time left, its own blind), so only what it added is its doing.
 * - HE / molotov: damage from DamageEvent (enemy vs team) within the
 *   grenade's window; a molotov that hurt nobody still counts when enemies
 *   were at the fire (area denial) or the team knew they were there. Damage to
 *   teammates is a mistake only while an enemy is still alive to use it.
 * - Death with utility: the victim's inventory at death (Kill.victimInventory,
 *   parsed since S11; older matches have none). Counted always, a mistake only
 *   when the throw can be named: ≥ 3 grenades left (≥ 2 when he threw none all
 *   round), the team had just seen or fought an enemy where the killer stood,
 *   and he then had ≥ 3 s without contact, in range, to throw at that spot.
 *   Never with a grenade in his hand, while grenades were already going in (his
 *   or a mate's), with three players more, or once the round is decided.
 *
 * Changing the analysis means bumping UTILITY_VERSION.
 */
import { linkThrows, thrownKind } from "@/lib/parsers/grenade-throws";

export const UTILITY_VERSION = 7;

/** Smoke lasts ~18 s once it blooms (CS2). */
export const SMOKE_LIFE_S = 18;
/** Smoke cloud radius used for line-of-sight blocking. */
export const SMOKE_RADIUS = 150;
/** An enemy this close (2D) to a smoke/fire is in it or right at it. */
const AT_UTILITY = 450;
/** The team "knew" about an enemy seen this close to the landing… */
const INFO_RANGE = 1100;
/** …within this many seconds before the detonation. */
const INFO_WINDOW_S = 10;
/** A teammate this close to the smoke in the first seconds used it. */
const TEAM_ACTION_RANGE = 700;
const TEAM_ACTION_S = 8;
/** Enemies arriving this long after the smoke faded → it was thrown too early. */
const LATE_ENEMY_WINDOW_S = 30;
/** A void smoke within this many seconds of the freeze-time end is "early". */
export const EARLY_SMOKE_S = 25;
/** Round clock in CS2 competitive (1:55). */
export const ROUND_CLOCK_S = 115;
/** A blind shorter than this barely matters. */
export const BLIND_MIN_S = 1;
/** Flash is "strong" (worth following up) when an enemy is blind this long. */
const STRONG_BLIND_S = 1.5;
/** An own player blind this long is out of the fight (a turned-away mate gets ~1 s)… */
const TEAM_BLIND_LONG_S = 2;
/** …and one blind this long who gets hit meanwhile paid for the flash. */
const TEAM_BLIND_HIT_S = 1.5;
/** From the throw to the explosion of a flash; used when the throw itself isn't stored. */
const FLASH_FUSE_S = 1.7;
/** A shot this soon after the flash was already on its way: nobody reacts to a blind enemy faster. */
const REACTION_S = 0.5;
/** Shots given or taken this long before the flash: the fight was on already. */
const FIGHT_BEFORE_S = 1;
/** An own flash going off closer than this was not a support throw from the back. */
const SELF_FLASH_RANGE = 500;
/** Running at the landing spot this fast (u/s) at the throw: the thrower could see him going in. */
const RUN_IN_SPEED = 100;
/** A flash on one site and the bomb planted this soon and this far away: a fake. */
const FAKE_PLANT_S = 20;
const FAKE_PLANT_RANGE = 1500;
/** Below this the "extra" blind on an already blind player is sampling error. */
const BLIND_ADDED_MIN_S = 0.15;
/** What happened to a blinded / hurt teammate is looked up this far ahead. */
const FATE_WINDOW_S = 3;
/** Team damage of one grenade worth a moment. */
const TEAM_DAMAGE_MIN = 20;
/** Molotov / incendiary burn time. */
const FIRE_LIFE_S = 7;
/** Cap on stored moments per type per player, to bound the row size. */
export const MAX_MOMENTS_PER_TYPE = 40;
/** Only deaths at least this far into the round can be blamed for unused utility. */
const DEATH_UTILITY_MIN_LIVE_S = 20;
/** Grenades left at death that are a mistake, and the lower bar when he threw none in the round. */
const DEATH_HELD_MIN = 3;
const DEATH_HELD_UNUSED_MIN = 2;
/** Time without contact long enough to take a grenade out, aim and throw it. */
const CALM_MIN_S = 3;
/** The enemy seen, hit or shooting this close to where the killer stood: that area was known. */
const KNOWN_AREA = 600;
/** Too close to throw at, and farther than a quick throw without a lineup reaches. */
const THROW_MIN_RANGE = 250;
const THROW_MAX_RANGE = 1500;
/** A grenade of the own team going off near him or the killer this shortly before: utility was being used. */
const UTILITY_GOING_S = 8;
const UTILITY_GOING_RANGE = 1000;
/** This many players more: keeping the grenades is fine. */
const BIG_LEAD = 3;
const EYE = 64;

export type GrenadeKind = "SMOKE" | "FLASH" | "HE" | "MOLOTOV" | "DECOY";

/** Buy price per grenade (CS2), for the value left at death. */
export const GRENADE_PRICE: Record<string, number> = {
  SMOKE: 300,
  FLASH: 200,
  HE: 300,
  MOLOTOV: 400,
  INCENDIARY: 500,
  DECOY: 50,
};

/** "weapon_smokegrenade" / "Smoke Grenade" / "incgrenade" → grenade kind (incendiary = MOLOTOV). */
export function grenadeKind(raw: string): GrenadeKind | null {
  const w = raw.toLowerCase().replace(/^weapon_/, "").replace(/[\s_-]/g, "");
  if (w.includes("smoke")) return "SMOKE";
  if (w.includes("flash")) return "FLASH";
  if (w === "hegrenade" || w.includes("highexplosive") || w === "he") return "HE";
  if (w.includes("molotov") || w.includes("incendiary") || w.includes("incgrenade") || w === "inferno" || w === "firebomb")
    return "MOLOTOV";
  if (w.includes("decoy")) return "DECOY";
  return null;
}

/** Price of one inventory item if it is a grenade (incendiary priced apart from molotov). */
function inventoryGrenade(raw: string): { kind: GrenadeKind; price: number } | null {
  const kind = grenadeKind(raw);
  if (!kind) return null;
  const w = raw.toLowerCase();
  const price = kind === "MOLOTOV" && (w.includes("inc") || w.includes("incendiary")) ? GRENADE_PRICE.INCENDIARY : GRENADE_PRICE[kind];
  return { kind, price };
}

const FIRE_WEAPONS = new Set(["inferno", "molotov", "incgrenade", "firebomb"]);

// ─── Inputs ──────────────────────────────────────────────

export interface UtilityFramePlayer {
  steamId: string;
  team: "CT" | "T";
  x: number;
  y: number;
  z: number;
  velX: number;
  velY: number;
  /** View direction (degrees); absent = not checked. */
  yaw?: number;
  /** Active weapon; absent = not checked. */
  weapon?: string;
  isAlive: boolean;
  /** Full blind length set by the last flash (seconds); not the time left. */
  flashDuration: number;
  /** Who can see this player; undefined when the round has no spotting data. */
  spottedBy?: string[];
}

export interface UtilityFrame {
  tick: number;
  players: UtilityFramePlayer[];
}

export interface UtilityRound {
  number: number;
  startTick: number;
  endTick: number;
  frames: UtilityFrame[];
}

/** A grenade going off (GrenadeEvent): smoke bloom, flash/HE explosion, fire start. */
export interface UtilityDetonation {
  tick: number;
  roundNumber: number;
  throwerSteamId: string;
  type: GrenadeKind;
  x: number;
  y: number;
  z: number;
}

/** A grenade leaving the hand (weapon_fire of a grenade, stored as a ShotEvent). */
export interface UtilityThrowEvent {
  tick: number;
  roundNumber: number;
  steamId: string;
  weapon: string;
  x: number;
  y: number;
  z: number;
  pitch: number;
  yaw: number;
  velX: number;
  velY: number;
  velZ: number;
}

export interface UtilityDamage {
  tick: number;
  roundNumber: number;
  attackerSteamId: string | null;
  victimSteamId: string;
  weapon: string;
  dmgHealth: number;
}

export interface UtilityKill {
  tick: number;
  roundNumber: number;
  attackerSteamId: string;
  victimSteamId: string;
  /** Item names at death; null when not recorded. */
  victimInventory: string[] | null;
}

export interface UtilityInput {
  tickRate: number;
  rounds: UtilityRound[];
  detonations: UtilityDetonation[];
  throws: UtilityThrowEvent[];
  damages: UtilityDamage[];
  kills: UtilityKill[];
  /** Bomb plants (the round clock stops meaning "time left" after one), with their place when known. */
  plants: Array<{ roundNumber: number; tick: number; x?: number; y?: number }>;
}

// ─── Outputs ─────────────────────────────────────────────

export type UtilityMomentType =
  | "smoke_early"
  | "smoke_void"
  | "team_flash"
  | "flash_no_peek"
  | "he_no_effect"
  | "molotov_no_effect"
  | "nade_team_damage"
  | "death_with_utility";

export interface Point3 {
  x: number;
  y: number;
  z: number;
}

/** One teammate (or the thrower) hit by the player's own flash / grenade, and what came of it. */
export interface MateOutcome {
  steamId: string;
  /** Seconds of blindness this flash caused (team_flash) or HP lost (nade_team_damage). */
  amount: number;
  /** Killed / hit by an enemy within 3 s (or killed by the grenade itself); absent = got away with it. */
  fate?: "died" | "hit";
  /** Seconds from the detonation to that. */
  after?: number;
  /** Who did it. */
  by?: string;
  /** team_flash: it happened while he was still blind. */
  whileBlind?: boolean;
  /** team_flash: shots were already flying before the flash, so what came next isn't blamed on it (no `fate`; since version 7). */
  inFight?: boolean;
}

export interface UtilityMoment {
  type: UtilityMomentType;
  roundNumber: number;
  tick: number;
  /** Seconds since round start (freeze time included). */
  roundTime: number;
  /** Seconds left on the round clock (1:55 at freeze end); null after a plant. */
  clock: number | null;
  side: "CT" | "T";
  /** Main number of the moment, see `type`. */
  value: number;
  costly: boolean;
  /** Enemy to highlight in the clip (the one who punished it), if any. */
  enemy?: string;
  grenade?: GrenadeKind;
  /** Where the grenade went off. */
  land?: Point3;
  /** Smoke faded this many seconds before an enemy reached the spot. */
  lateBy?: number;
  /** Teammates (or self) blinded / hurt. */
  mates?: string[];
  /** Per teammate in `mates`: how hard he was hit and what happened next (since version 4). */
  outcomes?: MateOutcome[];
  /** team_flash: seconds of blindness the same flash gave the enemies (since version 4). */
  enemySec?: number;
  /** Grenades held at death. */
  held?: GrenadeKind[];
  /** death_with_utility: grenades he did throw this round (since version 4). */
  thrown?: number;
  /**
   * death_with_utility: his last stretch without contact (≥ 3 s, nobody saw
   * nobody, no damage): its length and how many seconds before the death
   * it ended. Absent without spotting data or when there was none.
   */
  calmLasted?: number;
  calmBefore?: number;
  /**
   * death_with_utility, since version 7: how many seconds he had to throw at the
   * known enemy, how long before the death the team last had him there, and where.
   */
  chanceSec?: number;
  knownBefore?: number;
  knownAt?: Point3;
}

export type ThrowTechnique = "stand" | "walk" | "run" | "jump";

/** A throw linked to its detonation: feeds the lineup base (lineups.ts). */
export interface UtilityThrow {
  type: GrenadeKind;
  roundNumber: number;
  side: "CT" | "T";
  throwTick: number;
  detTick: number;
  /** Seconds since round start at the detonation. */
  roundTime: number;
  /** Player origin at the throw (setpos). */
  x: number;
  y: number;
  z: number;
  pitch: number;
  yaw: number;
  technique: ThrowTechnique;
  land: Point3;
}

export interface PlayerUtility {
  steamId: string;
  smokes: number;
  smokesVoid: number;
  smokesEarly: number;
  flashes: number;
  flashesBlinding: number;
  flashesFollowed: number;
  flashEnemySec: number;
  flashTeamSec: number;
  teamFlashes: number;
  hes: number;
  heDamage: number;
  molotovs: number;
  molotovDamage: number;
  nadeTeamDamage: number;
  nadesNoEffect: number;
  deaths: number;
  deathsWithUtility: number;
  unusedUtilityValue: number;
  inventoryData: boolean;
  throws: UtilityThrow[];
  moments: UtilityMoment[];
}

function emptyPlayer(steamId: string): PlayerUtility {
  return {
    steamId,
    smokes: 0, smokesVoid: 0, smokesEarly: 0,
    flashes: 0, flashesBlinding: 0, flashesFollowed: 0, flashEnemySec: 0, flashTeamSec: 0, teamFlashes: 0,
    hes: 0, heDamage: 0, molotovs: 0, molotovDamage: 0, nadeTeamDamage: 0, nadesNoEffect: 0,
    deaths: 0, deathsWithUtility: 0, unusedUtilityValue: 0, inventoryData: false,
    throws: [], moments: [],
  };
}

// ─── Geometry ────────────────────────────────────────────

const dist2 = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

/** Distance from point p to segment ab (3D). */
export function pointSegmentDistance(p: Point3, a: Point3, b: Point3): number {
  const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
  const len2 = abx * abx + aby * aby + abz * abz;
  let t = len2 > 0 ? ((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(a.x + abx * t - p.x, a.y + aby * t - p.y, a.z + abz * t - p.z);
}

/** Does the line between two players' eyes pass through a smoke centred at c? */
export function smokeBlocksLine(c: Point3, a: Point3, b: Point3): boolean {
  const ea = { x: a.x, y: a.y, z: a.z + EYE };
  const eb = { x: b.x, y: b.y, z: b.z + EYE };
  // Both ends outside the cloud (an enemy inside it is counted separately).
  if (dist2(ea, c) < SMOKE_RADIUS || dist2(eb, c) < SMOKE_RADIUS) return false;
  return pointSegmentDistance(c, ea, eb) <= SMOKE_RADIUS;
}

/** Degrees between where a player looks and a point (0 = straight at it); 0 when the view isn't known. */
function lookAngle(p: { x: number; y: number; yaw?: number }, at: { x: number; y: number }): number {
  if (p.yaw == null) return 0;
  const off = (Math.atan2(at.y - p.y, at.x - p.x) * 180) / Math.PI - p.yaw;
  return Math.abs(((((off + 180) % 360) + 360) % 360) - 180);
}

/** Speed (u/s) at which a player closes in on a point. */
function speedTowards(p: { x: number; y: number; velX: number; velY: number }, at: { x: number; y: number }): number {
  const d = dist2(p, at);
  return d > 0 ? (p.velX * (at.x - p.x) + p.velY * (at.y - p.y)) / d : 0;
}

/** Damage from a shot (or knife), not from a grenade, fire or the world. */
const isGunDamage = (weapon: string) => {
  const w = weapon.toLowerCase().replace(/^weapon_/, "");
  return !FIRE_WEAPONS.has(w) && grenadeKind(w) == null && w !== "world" && w !== "planted_c4";
};

/** "1:45" from seconds left on the round clock. */
export const fmtClock = (s: number) => {
  const v = Math.max(0, Math.round(s));
  return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, "0")}`;
};

// ─── Analysis ────────────────────────────────────────────

interface RoundCtx {
  r: UtilityRound;
  frames: UtilityFrame[];
  index: Array<Map<string, UtilityFramePlayer>>;
  freezeEnd: number;
  plant: number | null;
  hasSpotting: boolean;
}

/**
 * Freeze time ends on the first frame anyone moves (nobody can move during it).
 * Speeds above MAX_PLAYER_SPEED are the respawn teleport, not movement.
 */
const MAX_PLAYER_SPEED = 400;

export function freezeEndTick(frames: UtilityFrame[], fallback: number): number {
  for (const f of frames) {
    if (
      f.players.some((p) => {
        const v = Math.hypot(p.velX, p.velY);
        return p.isAlive && v > 20 && v <= MAX_PLAYER_SPEED;
      })
    )
      return f.tick;
  }
  return fallback;
}

export function analyzeUtility(input: UtilityInput): PlayerUtility[] {
  const { tickRate } = input;
  const s2t = (s: number) => Math.round(s * tickRate);

  const rounds = new Map<number, RoundCtx>();
  for (const r of input.rounds) {
    const frames = [...r.frames].sort((a, b) => a.tick - b.tick);
    const plantTicks = input.plants.filter((p) => p.roundNumber === r.number).map((p) => p.tick);
    rounds.set(r.number, {
      r,
      frames,
      index: frames.map((f) => new Map(f.players.map((p) => [p.steamId, p]))),
      freezeEnd: freezeEndTick(frames, r.startTick + s2t(15)),
      plant: plantTicks.length ? Math.min(...plantTicks) : null,
      hasSpotting: frames.some((f) => f.players.some((p) => p.spottedBy !== undefined)),
    });
  }

  const players = new Map<string, PlayerUtility>();
  const out = (id: string) => {
    let p = players.get(id);
    if (!p) {
      p = emptyPlayer(id);
      players.set(id, p);
    }
    return p;
  };
  const addMoment = (id: string, m: UtilityMoment) => {
    const p = out(id);
    if (p.moments.filter((x) => x.type === m.type).length < MAX_MOMENTS_PER_TYPE) p.moments.push(m);
  };

  /** Index of the last frame at or before `tick` (−1 if none). */
  const frameAt = (ctx: RoundCtx, tick: number) => {
    let lo = 0, hi = ctx.frames.length - 1, ans = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (ctx.frames[mid].tick <= tick) {
        ans = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return ans;
  };
  /** Frame indices with from ≤ tick ≤ to. */
  const framesIn = (ctx: RoundCtx, from: number, to: number) => {
    const idx: number[] = [];
    let i = Math.max(0, frameAt(ctx, from));
    if (ctx.frames[i] && ctx.frames[i].tick < from) i++;
    for (; i < ctx.frames.length && ctx.frames[i].tick <= to; i++) idx.push(i);
    return idx;
  };
  const sideAt = (ctx: RoundCtx, id: string, tick: number): "CT" | "T" | undefined => {
    const i = frameAt(ctx, tick);
    const p = ctx.index[Math.max(0, i)]?.get(id);
    if (p) return p.team;
    for (const m of ctx.index) {
      const q = m.get(id);
      if (q) return q.team;
    }
    return undefined;
  };
  const roundTime = (ctx: RoundCtx, tick: number) => Math.round(((tick - ctx.r.startTick) / tickRate) * 10) / 10;
  const liveTime = (ctx: RoundCtx, tick: number) => (tick - ctx.freezeEnd) / tickRate;
  const clockAt = (ctx: RoundCtx, tick: number): number | null => {
    if (ctx.plant != null && tick >= ctx.plant) return null;
    const left = ROUND_CLOCK_S - liveTime(ctx, tick);
    return left >= 0 && left <= ROUND_CLOCK_S ? Math.round(left) : null;
  };
  /** Did someone on `side` (other than nobody) see an enemy near `at` in [from, to]? */
  const teamKnewEnemyNear = (ctx: RoundCtx, side: "CT" | "T", at: Point3, from: number, to: number, range: number) => {
    for (const i of framesIn(ctx, from, to)) {
      for (const e of ctx.frames[i].players) {
        if (!e.isAlive || e.team === side || dist2(e, at) > range) continue;
        // Without spotting data we can't tell what the team saw: assume they knew.
        if (!ctx.hasSpotting) return true;
        if (e.spottedBy?.some((id) => ctx.index[i].get(id)?.team === side)) return true;
      }
    }
    return false;
  };

  /** Seconds of blindness left for a player at frame `i` (flashDuration is constant, so count from its first frame). */
  const blindLeft = (ctx: RoundCtx, i: number, id: string, tick: number): number => {
    const dur = ctx.index[i]?.get(id)?.flashDuration ?? 0;
    if (dur <= 0) return 0;
    let start = i;
    while (start > 0 && ctx.index[start - 1].get(id)?.flashDuration === dur) start--;
    return Math.max(0, dur - (tick - ctx.frames[start].tick) / tickRate);
  };
  /** Is anyone of the other side alive after `tick`? Kills since the last frame, the tick itself included, count as done. */
  const enemyAliveAfter = (ctx: RoundCtx, side: "CT" | "T", tick: number) => {
    const f = ctx.frames[Math.max(0, frameAt(ctx, tick))];
    const dead = new Set(
      input.kills
        .filter((k) => k.roundNumber === ctx.r.number && k.tick >= f.tick && k.tick <= tick)
        .map((k) => k.victimSteamId)
    );
    return f.players.some((e) => e.isAlive && e.team !== side && !dead.has(e.steamId));
  };
  /** Shots between `id` and an enemy (either way) with from ≤ tick ≤ to, in order. */
  const fightDamage = (ctx: RoundCtx, id: string, side: "CT" | "T", from: number, to: number) =>
    input.damages
      .filter((x) => {
        if (x.roundNumber !== ctx.r.number || x.tick < from || x.tick > to || !x.attackerSteamId || !isGunDamage(x.weapon)) return false;
        const other = x.victimSteamId === id ? x.attackerSteamId : x.attackerSteamId === id ? x.victimSteamId : null;
        const s = other != null ? sideAt(ctx, other, x.tick) : null;
        return s != null && s !== side;
      })
      .sort((a, b) => a.tick - b.tick);
  /** What enemies did to `id` in the seconds after `tick` (or `base`, which `after` counts from): a death wins over a hit. */
  const fateOf = (ctx: RoundCtx, id: string, side: "CT" | "T", tick: number, base = tick): Omit<MateOutcome, "steamId" | "amount"> => {
    const to = tick + s2t(FATE_WINDOW_S);
    const byEnemy = (x: { tick: number; roundNumber: number; attackerSteamId: string | null; victimSteamId: string }) => {
      if (x.roundNumber !== ctx.r.number || x.victimSteamId !== id || x.tick < tick || x.tick > to || !x.attackerSteamId) return false;
      const s = sideAt(ctx, x.attackerSteamId, x.tick);
      return s != null && s !== side;
    };
    const kill = input.kills.find(byEnemy);
    const event = kill ?? input.damages.filter(byEnemy).sort((a, b) => a.tick - b.tick)[0];
    if (!event) return {};
    return {
      fate: kill ? "died" : "hit",
      after: Math.round(((event.tick - base) / tickRate) * 10) / 10,
      by: event.attackerSteamId ?? undefined,
    };
  };
  /**
   * The player's last stretch of ≥ CALM_MIN_S before `tick` in which he saw no
   * enemy, no enemy saw him and nobody hurt anybody: his last free chance to throw.
   */
  const lastCalm = (ctx: RoundCtx, id: string, side: "CT" | "T", tick: number): { lasted: number; before: number } | null => {
    if (!ctx.hasSpotting) return null;
    const hits = input.damages
      .filter((x) => x.roundNumber === ctx.r.number && x.tick <= tick && (x.victimSteamId === id || x.attackerSteamId === id))
      .map((x) => x.tick);
    let best: { from: number; to: number } | null = null;
    let from: number | null = null;
    let prev = ctx.freezeEnd;
    for (const i of framesIn(ctx, ctx.freezeEnd, tick - 1)) {
      const t = ctx.frames[i].tick;
      const me = ctx.index[i].get(id);
      const contact =
        !me?.isAlive ||
        hits.some((h) => h > prev && h <= t) ||
        ctx.frames[i].players.some(
          (e) => e.isAlive && e.team !== side && (e.spottedBy?.includes(id) || me.spottedBy?.includes(e.steamId))
        );
      if (contact) from = null;
      else {
        from ??= t;
        if (t - from >= s2t(CALM_MIN_S)) best = { from, to: t };
      }
      prev = t;
    }
    if (!best) return null;
    return {
      lasted: Math.round((best.to - best.from) / tickRate),
      before: Math.round((tick - best.to) / tickRate),
    };
  };

  /**
   * The seconds before `tick` in which he could have thrown at the enemy who then
   * killed him: the team had seen or fought an enemy near the killer's spot in the
   * last INFO_WINDOW_S, he had that spot in range, wasn't blind and had no contact.
   * Null when there was no stretch of CALM_MIN_S.
   */
  const throwChance = (
    ctx: RoundCtx,
    id: string,
    side: "CT" | "T",
    tick: number,
    killerAt: Point3
  ): Pick<UtilityMoment, "chanceSec" | "knownBefore" | "knownAt"> | null => {
    if (!ctx.hasSpotting) return null;
    const idx = framesIn(ctx, Math.max(ctx.freezeEnd, tick - s2t(2 * INFO_WINDOW_S)), tick - 1);
    const fights = input.damages.filter(
      (x) => x.roundNumber === ctx.r.number && x.tick < tick && x.attackerSteamId != null && isGunDamage(x.weapon)
    );
    let known: { tick: number; at: Point3 } | null = null;
    let best: { free: number; known: { tick: number; at: Point3 } } | null = null;
    let free = 0;
    let prev = ctx.frames[idx[0]]?.tick ?? tick;
    for (const i of idx) {
      const t = ctx.frames[i].tick;
      const at = ctx.index[i];
      const shots = fights.filter((x) => x.tick > prev && x.tick <= t);
      const shotAt = (e: UtilityFramePlayer) =>
        shots.some((x) => {
          const other = x.victimSteamId === e.steamId ? x.attackerSteamId : x.attackerSteamId === e.steamId ? x.victimSteamId : null;
          return other != null && at.get(other)?.team === side;
        });
      const me = at.get(id);
      let contact = !me?.isAlive || shots.some((x) => x.victimSteamId === id || x.attackerSteamId === id);
      for (const e of ctx.frames[i].players) {
        if (e.team === side) continue;
        const fought = shotAt(e);
        if (!e.isAlive && !fought) continue;
        if (e.spottedBy?.includes(id) || me?.spottedBy?.includes(e.steamId)) contact = true;
        if ((fought || e.spottedBy?.some((s) => at.get(s)?.team === side)) && dist2(e, killerAt) <= KNOWN_AREA)
          known = { tick: t, at: { x: e.x, y: e.y, z: e.z } };
      }
      const range = me && known ? dist2(me, known.at) : 0;
      const canThrow =
        !contact && known != null && t - known.tick <= s2t(INFO_WINDOW_S) && blindLeft(ctx, i, id, t) <= 0 &&
        range >= THROW_MIN_RANGE && range <= THROW_MAX_RANGE;
      free = canThrow ? free + t - prev : 0;
      // The last stretch that was long enough: the chance closest to the death.
      if (known && free >= s2t(CALM_MIN_S)) best = { free, known };
      prev = t;
    }
    if (!best) return null;
    return {
      chanceSec: Math.round(best.free / tickRate),
      knownBefore: Math.round((tick - best.known.tick) / tickRate),
      knownAt: best.known.at,
    };
  };
  /** A grenade of `side` (the player's own throws included) went off near one of the spots shortly before `tick`, or he had just thrown one. */
  const utilityGoing = (ctx: RoundCtx, id: string, side: "CT" | "T", tick: number, spots: Point3[]) => {
    const from = tick - s2t(UTILITY_GOING_S);
    return (
      input.throws.some((t) => t.roundNumber === ctx.r.number && t.steamId === id && t.tick >= from && t.tick <= tick && thrownKind(t.weapon) != null) ||
      input.detonations.some(
        (g) =>
          g.roundNumber === ctx.r.number && g.type !== "DECOY" && g.tick >= from && g.tick <= tick &&
          sideAt(ctx, g.throwerSteamId, g.tick) === side && spots.some((p) => dist2(p, g) <= UTILITY_GOING_RANGE)
      )
    );
  };

  // ── Throws → detonations (lineup base) ──
  const detonations = [...input.detonations].sort((a, b) => a.tick - b.tick);
  const throwOf = linkThrows(input.throws, detonations, tickRate);

  // ── Grenade damage → the one HE / molotov that caused it ──
  // Two grenades of one thrower can have overlapping windows; each damage row
  // belongs to one of them only (the latest to go off before the hit, else the nearest).
  const nadeWindow = (d: UtilityDetonation) => ({
    from: d.tick - 8,
    to: d.tick + (d.type === "MOLOTOV" ? s2t(FIRE_LIFE_S) : 16),
  });
  const damageOwner = new Map<UtilityDamage, UtilityDetonation>();
  for (const x of input.damages) {
    if (!x.attackerSteamId) continue;
    const w = x.weapon.toLowerCase().replace(/^weapon_/, "");
    const kind: GrenadeKind | null = FIRE_WEAPONS.has(w) ? "MOLOTOV" : w === "hegrenade" ? "HE" : null;
    if (!kind) continue;
    let best: UtilityDetonation | null = null;
    for (const d of detonations) {
      if (d.type !== kind || d.throwerSteamId !== x.attackerSteamId) continue;
      const win = nadeWindow(d);
      if (x.tick < win.from || x.tick > win.to) continue;
      if (!best) best = d;
      else if (d.tick <= x.tick && (best.tick > x.tick || d.tick > best.tick)) best = d;
      else if (d.tick > x.tick && best.tick > x.tick && d.tick < best.tick) best = d;
    }
    if (best) damageOwner.set(x, best);
  }

  for (const d of detonations) {
    const ctx = rounds.get(d.roundNumber);
    if (!ctx || ctx.frames.length === 0) continue;
    const side = sideAt(ctx, d.throwerSteamId, d.tick);
    if (!side) continue;
    const p = out(d.throwerSteamId);
    const land: Point3 = { x: d.x, y: d.y, z: d.z };

    const thr = throwOf.get(d);
    if (thr && d.type !== "DECOY") {
      const speed = Math.hypot(thr.velX, thr.velY);
      p.throws.push({
        type: d.type,
        roundNumber: d.roundNumber,
        side,
        throwTick: thr.tick,
        detTick: d.tick,
        roundTime: roundTime(ctx, d.tick),
        x: Math.round(thr.x * 100) / 100,
        y: Math.round(thr.y * 100) / 100,
        z: Math.round(thr.z * 100) / 100,
        pitch: Math.round(thr.pitch * 100) / 100,
        yaw: Math.round(thr.yaw * 100) / 100,
        technique: Math.abs(thr.velZ) > 50 ? "jump" : speed > 150 ? "run" : speed > 20 ? "walk" : "stand",
        land,
      });
    }

    const base = {
      roundNumber: d.roundNumber,
      tick: d.tick,
      roundTime: roundTime(ctx, d.tick),
      clock: clockAt(ctx, d.tick),
      side,
      grenade: d.type,
      land,
    };

    if (d.type === "SMOKE") {
      p.smokes++;
      analyzeSmoke(ctx, d, side, land, base);
    } else if (d.type === "FLASH") {
      p.flashes++;
      analyzeFlash(ctx, d, side, base);
    } else if (d.type === "HE" || d.type === "MOLOTOV") {
      analyzeNade(ctx, d, side, land, base);
    }
  }

  function influencedAt(ctx: RoundCtx, i: number, side: "CT" | "T", c: Point3, lineOfSight: boolean): string | null {
    const f = ctx.frames[i];
    const mates = f.players.filter((q) => q.isAlive && q.team === side);
    for (const e of f.players) {
      if (!e.isAlive || e.team === side) continue;
      if (dist2(e, c) <= AT_UTILITY && Math.abs(e.z - c.z) < 250) return e.steamId;
      if (lineOfSight && mates.some((m) => dist2(m, e) < 3500 && smokeBlocksLine(c, m, e))) return e.steamId;
    }
    return null;
  }

  function analyzeSmoke(
    ctx: RoundCtx,
    d: UtilityDetonation,
    side: "CT" | "T",
    land: Point3,
    base: Omit<UtilityMoment, "type" | "value" | "costly">
  ) {
    const p = out(d.throwerSteamId);
    const c = { x: land.x, y: land.y, z: land.z + 60 };
    const fade = d.tick + s2t(SMOKE_LIFE_S);
    const life = framesIn(ctx, d.tick, Math.min(fade, ctx.r.endTick));
    // Every other frame (8/s) is plenty for "was anyone behind it".
    if (life.some((i, k) => k % 2 === 0 && influencedAt(ctx, i, side, c, true) != null)) return;
    if (teamKnewEnemyNear(ctx, side, land, d.tick - s2t(INFO_WINDOW_S), d.tick, INFO_RANGE)) return;
    const teamUsed = framesIn(ctx, d.tick, d.tick + s2t(TEAM_ACTION_S)).some((i) =>
      ctx.frames[i].players.some((q) => q.isAlive && q.team === side && dist2(q, land) <= TEAM_ACTION_RANGE)
    );
    if (teamUsed) return;

    p.smokesVoid++;
    // Did enemies come to the spot after it faded? Then it was thrown too early.
    let late: { tick: number; enemy: string } | null = null;
    for (const i of framesIn(ctx, fade, Math.min(ctx.r.endTick, fade + s2t(LATE_ENEMY_WINDOW_S)))) {
      const e = influencedAt(ctx, i, side, c, false);
      if (e) {
        late = { tick: ctx.frames[i].tick, enemy: e };
        break;
      }
    }
    const live = liveTime(ctx, d.tick);
    if (late) {
      const lateBy = Math.round(((late.tick - fade) / tickRate) * 10) / 10;
      p.smokesEarly++;
      addMoment(d.throwerSteamId, {
        ...base,
        type: "smoke_early",
        value: lateBy,
        lateBy,
        costly: true,
        enemy: late.enemy,
      });
    } else if (live <= EARLY_SMOKE_S) {
      p.smokesEarly++;
      addMoment(d.throwerSteamId, { ...base, type: "smoke_early", value: Math.round(live), costly: false });
    } else {
      addMoment(d.throwerSteamId, { ...base, type: "smoke_void", value: SMOKE_LIFE_S, costly: false });
    }
  }

  function analyzeFlash(
    ctx: RoundCtx,
    d: UtilityDetonation,
    side: "CT" | "T",
    base: Omit<UtilityMoment, "type" | "value" | "costly">
  ) {
    const p = out(d.throwerSteamId);
    const bi = frameAt(ctx, d.tick - 1);
    const ai = framesIn(ctx, d.tick, d.tick + 12)[0];
    if (ai == null) return;
    // Another flash going off at the same moment makes the blind ambiguous.
    const ambiguous = input.detonations.some(
      (o) => o !== d && o.type === "FLASH" && o.roundNumber === d.roundNumber && Math.abs(o.tick - d.tick) <= 12
    );
    const blinded: Array<{ q: UtilityFramePlayer; dur: number }> = [];
    for (const q of ctx.frames[ai].players) {
      if (!q.isAlive) continue;
      const before = bi >= 0 ? ctx.index[bi].get(q.steamId)?.flashDuration ?? 0 : 0;
      if (q.flashDuration >= 0.3 && Math.abs(q.flashDuration - before) > 0.05) blinded.push({ q, dur: q.flashDuration });
    }
    const enemies = blinded.filter((b) => b.q.team !== side);
    const mates = blinded.filter((b) => b.q.team === side);
    const enemySec = enemies.reduce((s, b) => s + b.dur, 0);
    const mateSec = mates.reduce((s, b) => s + b.dur, 0);
    p.flashEnemySec += enemySec;
    p.flashTeamSec += mateSec;
    if (mates.some((b) => b.dur >= BLIND_MIN_S)) p.teamFlashes++;

    const strong = enemies.filter((b) => b.dur >= BLIND_MIN_S);
    if (strong.length > 0) {
      p.flashesBlinding++;
      // Was any blinded enemy seen, hit or killed by the team while blind?
      const followed = strong.some((b) => {
        const until = d.tick + s2t(b.dur + 0.3);
        const hit =
          input.damages.some(
            (x) =>
              x.victimSteamId === b.q.steamId && x.tick >= d.tick && x.tick <= until &&
              x.attackerSteamId != null && sideAt(ctx, x.attackerSteamId, x.tick) === side
          ) ||
          input.kills.some(
            (k) => k.victimSteamId === b.q.steamId && k.tick >= d.tick && k.tick <= until && sideAt(ctx, k.attackerSteamId, k.tick) === side
          );
        if (hit) return true;
        if (!ctx.hasSpotting) return false;
        return framesIn(ctx, d.tick, until).some((i) =>
          ctx.index[i].get(b.q.steamId)?.spottedBy?.some((id) => ctx.index[i].get(id)?.team === side)
        );
      });
      if (followed) p.flashesFollowed++;
      else if (!ambiguous && strong.some((b) => b.dur >= STRONG_BLIND_S)) {
        addMoment(d.throwerSteamId, {
          ...base,
          type: "flash_no_peek",
          value: Math.round(enemySec * 10) / 10,
          costly: false,
          enemy: strong[0].q.steamId,
        });
      }
    }

    if (ambiguous) return;
    // What THIS flash did: a player already blind keeps max(time left, new blind),
    // so only the extra seconds are its doing.
    const caused = (list: typeof blinded) =>
      list
        .map((b) => ({ id: b.q.steamId, dur: b.dur, sec: b.dur - (bi >= 0 ? blindLeft(ctx, bi, b.q.steamId, d.tick) : 0) }))
        .filter((b) => b.sec >= BLIND_ADDED_MIN_S);
    const foeSec = caused(enemies).reduce((sum, b) => sum + b.sec, 0);
    if (d.tick > ctx.r.endTick || !enemyAliveAfter(ctx, side, d.tick)) return;

    const throwTick = throwOf.get(d)?.tick ?? d.tick - s2t(FLASH_FUSE_S);
    const throwFrame = ctx.index[Math.max(0, frameAt(ctx, throwTick))];
    const victims: Array<{ id: string; dur: number; sec: number; hit: UtilityDamage | null; inFight: boolean }> = [];
    for (const b of caused(mates)) {
      if (b.dur < TEAM_BLIND_HIT_S || b.sec < BLIND_MIN_S) continue;
      const me = ctx.index[ai].get(b.id);
      const atThrow = throwFrame?.get(b.id);
      if (!me) continue;
      const self = b.id === d.throwerSteamId;
      // A mate who looked elsewhere and stood still at the throw turned or walked into it himself.
      if (!self && atThrow && lookAngle(atThrow, d) > 90 && speedTowards(atThrow, d) < RUN_IN_SPEED) continue;

      const shots = fightDamage(ctx, b.id, side, d.tick - s2t(FIGHT_BEFORE_S), d.tick + s2t(b.dur));
      const inFight = shots.some((x) => x.tick <= d.tick + s2t(REACTION_S));
      const hit = inFight ? null : shots.find((x) => x.victimSteamId === b.id) ?? null;
      const enemyInReach = ctx.frames[ai].players.some(
        (e) => e.isAlive && e.team !== side && dist2(e, me) <= INFO_RANGE && Math.abs(e.z - me.z) < 250
      );
      // Nobody to fight, or his own flash from the back: the blindness cost nothing.
      if (!inFight && !hit && !(enemyInReach && (!self || dist2(me, d) <= SELF_FLASH_RANGE))) continue;
      if (!hit && b.dur < TEAM_BLIND_LONG_S) continue;
      victims.push({ ...b, hit, inFight });
    }
    if (victims.length === 0) return;
    const punisher = victims.find((v) => v.hit)?.hit?.attackerSteamId ?? undefined;
    const ownSec = victims.reduce((sum, v) => sum + v.sec, 0);
    // After what the enemies lost, the team is still short of a whole blinded player.
    if (ownSec - foeSec < (punisher ? TEAM_BLIND_HIT_S : TEAM_BLIND_LONG_S)) return;
    if (!punisher) {
      // It opened a kill at no cost.
      const paidOff = caused(enemies).some((e) =>
        input.kills.some(
          (k) =>
            k.roundNumber === d.roundNumber && k.victimSteamId === e.id && k.tick >= d.tick &&
            k.tick <= d.tick + s2t(e.dur) && sideAt(ctx, k.attackerSteamId, k.tick) === side
        )
      );
      const fake =
        side === "T" &&
        input.plants.some(
          (q) =>
            q.roundNumber === d.roundNumber && q.x != null && q.y != null && q.tick > d.tick &&
            q.tick <= d.tick + s2t(FAKE_PLANT_S) && dist2({ x: q.x, y: q.y }, d) > FAKE_PLANT_RANGE
        );
      if (paidOff || fake) return;
    }
    addMoment(d.throwerSteamId, {
      ...base,
      type: "team_flash",
      value: Math.round(ownSec * 10) / 10,
      costly: punisher != null,
      enemy: punisher,
      mates: victims.map((v) => v.id),
      outcomes: victims.map((v) => {
        const amount = Math.round(v.sec * 10) / 10;
        if (v.inFight) return { steamId: v.id, amount, inFight: true };
        const fate = v.hit ? fateOf(ctx, v.id, side, v.hit.tick, d.tick) : {};
        return {
          steamId: v.id,
          amount,
          ...fate,
          ...(fate.after != null ? { whileBlind: fate.after <= v.dur } : {}),
        };
      }),
      enemySec: Math.round(foeSec * 10) / 10,
    });
  }

  function analyzeNade(
    ctx: RoundCtx,
    d: UtilityDetonation,
    side: "CT" | "T",
    land: Point3,
    base: Omit<UtilityMoment, "type" | "value" | "costly">
  ) {
    const p = out(d.throwerSteamId);
    const fire = d.type === "MOLOTOV";
    const { to } = nadeWindow(d);
    let enemyDmg = 0;
    let teamDmg = 0;
    // Team damage while an enemy was still alive to use it: HP per teammate.
    const hurtMates = new Map<string, number>();
    const killedMates = new Map<string, number>();
    for (const x of input.damages) {
      if (damageOwner.get(x) !== d) continue;
      const vs = sideAt(ctx, x.victimSteamId, x.tick);
      if (vs === side) {
        if (x.victimSteamId !== d.throwerSteamId) {
          teamDmg += x.dmgHealth;
          if (x.tick <= ctx.r.endTick && enemyAliveAfter(ctx, side, x.tick)) {
            hurtMates.set(x.victimSteamId, (hurtMates.get(x.victimSteamId) ?? 0) + x.dmgHealth);
            const own = input.kills.find(
              (k) => k.victimSteamId === x.victimSteamId && k.attackerSteamId === d.throwerSteamId && k.tick === x.tick
            );
            if (own) killedMates.set(x.victimSteamId, own.tick);
          }
        }
      } else enemyDmg += x.dmgHealth;
    }
    if (fire) {
      p.molotovs++;
      p.molotovDamage += enemyDmg;
    } else {
      p.hes++;
      p.heDamage += enemyDmg;
    }
    p.nadeTeamDamage += teamDmg;

    const badDmg = [...hurtMates.values()].reduce((s, hp) => s + hp, 0);
    if (badDmg >= TEAM_DAMAGE_MIN) {
      addMoment(d.throwerSteamId, {
        ...base,
        type: "nade_team_damage",
        value: badDmg,
        costly: badDmg >= 50,
        mates: [...hurtMates.keys()],
        outcomes: [...hurtMates].map(([steamId, hp]) => {
          const killed = killedMates.get(steamId);
          return {
            steamId,
            amount: hp,
            ...(killed != null
              ? { fate: "died" as const, after: Math.round(((killed - d.tick) / tickRate) * 10) / 10, by: d.throwerSteamId }
              : fateOf(ctx, steamId, side, d.tick)),
          };
        }),
      });
    }
    if (enemyDmg > 0) return;

    // No damage. A fire still worked if enemies stood at it (denied the area)…
    const window = framesIn(ctx, d.tick, Math.min(to, ctx.r.endTick));
    if (fire && window.some((i) => influencedAt(ctx, i, side, land, false) != null)) return;
    // …and either grenade was a fair call if the team knew enemies were there.
    const knew = teamKnewEnemyNear(ctx, side, land, d.tick - s2t(fire ? INFO_WINDOW_S : 4), d.tick, fire ? INFO_RANGE : 600);
    if (fire && knew) return;
    p.nadesNoEffect++;
    // Nearest enemy at the detonation, for the card.
    const fi = frameAt(ctx, d.tick);
    const nearest = (ctx.frames[Math.max(0, fi)]?.players ?? [])
      .filter((e) => e.isAlive && e.team !== side)
      .sort((a, b) => dist2(a, land) - dist2(b, land))[0];
    addMoment(d.throwerSteamId, {
      ...base,
      type: fire ? "molotov_no_effect" : "he_no_effect",
      value: nearest ? Math.round(dist2(nearest, land)) : -1,
      // An HE thrown at an enemy the team had just seen, that missed.
      costly: !fire && knew,
      enemy: nearest?.steamId,
    });
  }

  // ── Deaths with utility in the pocket ──
  for (const k of input.kills) {
    if (!k.victimInventory) continue;
    const ctx = rounds.get(k.roundNumber);
    if (!ctx) continue;
    const p = out(k.victimSteamId);
    p.inventoryData = true;
    p.deaths++;
    const held = k.victimInventory.map(inventoryGrenade).filter((g): g is { kind: GrenadeKind; price: number } => g != null);
    const useful = held.filter((g) => g.kind !== "DECOY");
    if (useful.length === 0) continue;
    const value = useful.reduce((s, g) => s + g.price, 0);
    p.deathsWithUtility++;
    p.unusedUtilityValue += value;
    // Exit frags after the round is decided cost nothing (the counters above keep them).
    if (k.tick > ctx.r.endTick || liveTime(ctx, k.tick) < DEATH_UTILITY_MIN_LIVE_S) continue;
    const mine = (list: Array<{ tick: number; roundNumber: number; id: string }>) =>
      list.filter((t) => t.id === k.victimSteamId && t.roundNumber === k.roundNumber && t.tick <= k.tick).length;
    // Detonations as well: older matches may lack the weapon_fire of a throw.
    const thrown = Math.max(
      mine(input.throws.filter((t) => grenadeKind(t.weapon)).map((t) => ({ ...t, id: t.steamId }))),
      mine(input.detonations.map((t) => ({ ...t, id: t.throwerSteamId })))
    );
    if (useful.length >= (thrown === 0 ? DEATH_HELD_UNUSED_MIN : DEATH_HELD_MIN)) {
      const side = sideAt(ctx, k.victimSteamId, k.tick - 1);
      if (!side) continue;
      const last = ctx.index[Math.max(0, frameAt(ctx, k.tick - 1))];
      const me = last?.get(k.victimSteamId);
      const killer = k.attackerSteamId !== k.victimSteamId ? last?.get(k.attackerSteamId) : undefined;
      if (!me || !killer || killer.team === side) continue;
      if (me.weapon && grenadeKind(me.weapon)) continue;
      const alive = [...last.values()].filter((q) => q.isAlive);
      const lead = alive.filter((q) => q.team === side).length - alive.filter((q) => q.team !== side).length;
      if (lead >= BIG_LEAD) continue;
      const chance = throwChance(ctx, k.victimSteamId, side, k.tick, killer);
      if (!chance || utilityGoing(ctx, k.victimSteamId, side, k.tick, [me, killer])) continue;
      const calm = lastCalm(ctx, k.victimSteamId, side, k.tick);
      addMoment(k.victimSteamId, {
        type: "death_with_utility",
        roundNumber: k.roundNumber,
        tick: k.tick,
        roundTime: roundTime(ctx, k.tick),
        clock: clockAt(ctx, k.tick),
        side,
        value,
        costly: true,
        enemy: k.attackerSteamId,
        held: useful.map((g) => g.kind),
        thrown,
        ...(calm ? { calmLasted: calm.lasted, calmBefore: calm.before } : {}),
        ...chance,
      });
    }
  }

  for (const p of players.values()) {
    p.flashEnemySec = Math.round(p.flashEnemySec * 10) / 10;
    p.flashTeamSec = Math.round(p.flashTeamSec * 10) / 10;
    p.moments.sort((a, b) => a.roundNumber - b.roundNumber || a.tick - b.tick);
  }
  return [...players.values()].sort((a, b) => a.steamId.localeCompare(b.steamId));
}

// ─── Match metrics (report) ──────────────────────────────

export type UtilitySummary = Omit<PlayerUtility, "steamId" | "throws" | "moments">;
