/**
 * Mechanics 1: movement while shooting, counter-strafe timing, first-bullet
 * accuracy and HS% per weapon.
 *
 * Pure module (no parser, no DB) — inputs are the stored ShotEvent /
 * DamageEvent rows plus decoded RoundTicks frames, so it runs after the .dem is
 * gone and is covered by `npm run test:mechanics`.
 *
 * Definitions:
 * - A shot is "moving" when the movement made it less accurate (`firedMoving`):
 *   the shooter was airborne or faster than the weapon's accuracy threshold (34%
 *   of its max speed) AND the game's own inaccuracy for that bullet is above
 *   standing quality. The speed alone lies: it is the last tick's move, so a
 *   player who has just stopped still reads 70–110 u/s while the bullet is
 *   perfect (about half of the "moving" shots in six real demos). Demos
 *   without the inaccuracy fall back to the speed.
 * - Shots by one player with the same weapon at most BURST_GAP_S apart form a
 *   burst. Its first shot is the "first shot", the rest are "spray".
 * - A burst is an engagement when the shooter hit an enemy during it, or an
 *   enemy hit the shooter shortly before or during it. Shots outside
 *   engagements (spam, prefires into nothing) only count in the "all shots"
 *   totals, never in the headline first-shot / spray numbers.
 * - Counter-strafe time: from the moment the shooter's speed drops below
 *   RUNNING_FRACTION of max speed to the moment it drops below the accuracy
 *   threshold, measured before the first shot of an engagement. Interpolated
 *   between the 4-tick replay frames, with the exact weapon_fire velocity as the
 *   last sample.
 * - A moment (what the player sees as a mistake) is much stricter than the
 *   counters: at most one per burst, on its first bullet, and only when all of
 *   this holds (`movementMistake`; each rule answers a false alarm of the blind
 *   review of 2026-12-23):
 *   1. the crosshair was on an enemy's body, so from a standstill the bullet hits;
 *   2. the player could see that enemy: no smoke between them, not blind, spotted;
 *   3. the movement spread the bullet too wide for the enemy's size at that range;
 *   4. it cost something: that enemy hit him before he hit the enemy, but later
 *      than a stop takes. A fight won cheaply, a second bullet that landed at
 *      once or a death too fast to stop is no mistake. When the burst opened with
 *      RUNNING_SPRAY wide bullets on the run, the answer may come a little later.
 *   A shot in the air also needs the player's own jump (not a drop off a ledge).
 */

import { airborneAtFrame, jumpedAtFrame } from "./airborne";
import { pointSegmentDistance, SMOKE_RADIUS } from "./utility";

/** Weapon max movement speed (units/s, unscoped) — CS2 weapon data. */
export const WEAPON_MAX_SPEED: Record<string, number> = {
  // Pistols
  glock: 240, hkp2000: 240, usp_silencer: 240, p250: 240, elite: 240,
  fiveseven: 240, tec9: 240, cz75a: 240, deagle: 230, revolver: 220,
  // SMGs
  mac10: 240, mp9: 240, mp7: 220, mp5sd: 235, ump45: 230, p90: 230, bizon: 240,
  // Rifles
  ak47: 215, m4a1: 225, m4a1_silencer: 225, galilar: 215, famas: 220,
  sg556: 210, aug: 220,
  // Snipers
  awp: 200, ssg08: 230, scar20: 215, g3sg1: 215,
  // Heavy
  nova: 220, xm1014: 215, mag7: 225, sawedoff: 210, m249: 195, negev: 150,
};

/** Movement inaccuracy starts above this share of the weapon's max speed. */
export const ACCURATE_SPEED_FRACTION = 0.34;
/** Above this share of max speed the player counts as running (start of a stop). */
export const RUNNING_FRACTION = 0.6;
/** Shots further apart than this start a new burst. */
export const BURST_GAP_S = 0.35;
/** An enemy hit on the shooter this long before a burst makes it an engagement. */
export const ENGAGEMENT_LOOKBACK_S = 2;
/** How far back to look for the start of a counter-strafe. */
export const STRAFE_LOOKBACK_S = 1;
/** Just letting go of the keys stops a player within ~210 ms: anything longer was walking, not braking. */
export const MAX_STOP_MS = 250;
/** Braking = at least this share of the speed already gone at the shot; less is a steady run or walk. */
const BRAKED_SHARE = 0.25;
/** Vertical speed above which the shooter is in the air, for shots with nothing better to go by. */
export const AIRBORNE_SPEED = 30;
/** player_hurt belongs to a shot at most this many ticks earlier (same tick on every demo measured). */
const HIT_WINDOW_TICKS = 4;
/** An enemy hit on the shooter this soon after the last bullet was still part of the same fight. */
export const ENGAGEMENT_AFTER_S = 0.125;

/** Half the width of a player (u). */
export const BODY_HALF_WIDTH = 16;
/** Height of a standing player (u). */
const BODY_HEIGHT = 72;
const EYE_HEIGHT = 64;
/** Error of the enemy's position between two replay frames (u). */
const AIM_SLACK = 4;
/** The player shoots at what his screen shows: the enemy up to this long ago (ping + interpolation). */
const SCREEN_LAG_S = 0.125;
/**
 * The bullet strays up to this many body half-widths: past 3 it misses a
 * centred body about 4 times in 10. With a slow gun every bullet counts (the
 * next one is 0.25 s or more away), so 1.5 (1 in 8 misses) is already a mistake.
 */
const SPREAD_BODIES = 3;
const SPREAD_BODIES_SLOW = 1.5;
const SLOW_GUNS = new Set(["deagle", "revolver", "awp", "ssg08", "scar20", "g3sg1"]);
/** Shotguns throw a cloud of pellets: running in with one is how they are played. */
const SHOTGUNS = new Set(["nova", "xm1014", "mag7", "sawedoff"]);
/** Counter-strafe plus a shot: what the enemy did sooner than this, stopping would not have changed. */
export const STOP_S = 0.125;
/** The enemy must answer within this time for the first bullet to be what cost the fight. */
export const COST_WINDOW_S = 0.5;
/**
 * This many bullets in a row on the run, all wide, is no longer one unlucky
 * bullet but ~0.3 s of the fight thrown away: the answer may come later, and a
 * hit after finally stopping doesn't undo it.
 */
export const RUNNING_SPRAY = 3;
export const RUNNING_SPRAY_COST_S = 1;
/** HP lost that makes the miss costly: one rifle hit in the body... */
export const COST_HP = 25;
/** ...or half a life when the player won that fight anyway. */
export const COST_HP_WON = 50;
/** The game refreshes spotting about twice a second, so it may still catch up this long after the shot. */
const SPOT_AFTER_S = 0.25;
const SPOT_BEFORE_S = 0.5;
/** Blind for longer than this = the player could not see. */
const BLIND_S = 0.3;
/** A smoke with no stored duration blocks the view this long. */
const SMOKE_S = 22;

/** Demo inaccuracy (rad) below this is a standing-quality shot, whatever the speed. */
export const STANDING_INACCURACY = 0.02;
/**
 * Without the demo's inaccuracy: share of max speed above which the first
 * bullet is a gamble, and the distance (u) from which it matters. Pistols and
 * SMGs keep most of their accuracy on the move, so only at long range.
 */
const FAST_SHOT = {
  light: { speed: 0.6, distance: 900 },
  other: { speed: 0.5, distance: 250 },
};
const LIGHT_GUNS = new Set([
  "glock", "hkp2000", "usp_silencer", "p250", "elite", "fiveseven", "tec9", "cz75a",
  "mac10", "mp9", "mp7", "mp5sd", "ump45", "p90", "bizon",
]);
/** SSG 08 is accurate at the top of a jump: jump-scouting is a technique, not a mistake. */
const JUMP_ACCURATE = new Set(["ssg08"]);
/** Cap on stored moments per player, to bound the row size. */
export const MAX_MOMENTS = 150;

/** Bump when the analysis changes, so stored stats are recomputed. */
export const MECHANICS_VERSION = 6;

/** Display names (replay frames' active_weapon_name, after stripping spaces/dashes). */
const DISPLAY_ALIASES: Record<string, string> = {
  m4a1s: "m4a1_silencer", usps: "usp_silencer", deserteagle: "deagle", cz75auto: "cz75a",
  dualberettas: "elite", ppbizon: "bizon", sg553: "sg556", r8revolver: "revolver",
};

/** "weapon_ak47" / "AK47" / "AK-47" → "ak47". Returns null for non-guns. */
export function normalizeWeapon(raw: string): string | null {
  const w0 = raw.toLowerCase().replace(/^weapon_/, "").replace(/[\s-]/g, "");
  const w = DISPLAY_ALIASES[w0] ?? w0;
  if (w === "m4a4") return "m4a1";
  if (w === "usp" || w === "usp_s") return "usp_silencer";
  if (w === "m4a1_s") return "m4a1_silencer";
  if (w === "p2000") return "hkp2000";
  if (w === "glock18" || w === "glock-18") return "glock";
  return w in WEAPON_MAX_SPEED ? w : null;
}

/**
 * The gun a damage row belongs to. `player_hurt` names the base item, so M4A1-S
 * hits arrive as "m4a1" and USP-S hits as "hkp2000"; both of a pair share one
 * family, and the shooter's latest shot says which gun it was.
 */
export function gunFamily(gun: string): string {
  if (gun === "m4a1_silencer") return "m4a1";
  if (gun === "usp_silencer") return "hkp2000";
  return gun;
}

export function accurateSpeed(weapon: string): number {
  return Math.round((WEAPON_MAX_SPEED[weapon] ?? 250) * ACCURATE_SPEED_FRACTION);
}

// ─── Inputs ──────────────────────────────────────────────

export interface ShotInput {
  tick: number;
  roundNumber: number;
  steamId: string;
  weapon: string;
  velX: number;
  velY: number;
  velZ: number;
  /** Where the shooter stood and looked: without it nobody knows what the shot was aimed at, so no moments. */
  x?: number;
  y?: number;
  z?: number;
  pitch?: number;
  yaw?: number;
  /** The game's own inaccuracy and spread (rad) for this bullet, when the demo has them. */
  inaccuracy?: number | null;
  spread?: number | null;
  /** The game's own "not on the ground", when the demo has it. */
  airborne?: boolean | null;
}

export interface DamageInput {
  tick: number;
  roundNumber: number;
  attackerSteamId: string | null;
  victimSteamId: string;
  weapon: string;
  hitgroup: string;
  /** HP taken and left: without them there is no cost, so no moments. */
  dmgHealth?: number;
  healthAfter?: number;
}

/** A smoke that went off (position and tick of the detonation). */
export interface SmokeInput {
  roundNumber: number;
  tick: number;
  x: number;
  y: number;
  z: number;
  /** Seconds it lasted; null when unknown. */
  duration: number | null;
}

/** One replay frame — a subset of ReplayFrame from round-ticks.ts. */
export interface FrameInput {
  tick: number;
  players: Array<{
    steamId: string;
    team: "CT" | "T";
    velX: number;
    velY: number;
    isAlive: boolean;
    /** Position: without it there is no distance, so no moments. */
    x?: number;
    y?: number;
    z?: number;
    /** Who has this player spotted (the game's own line of sight); absent on old replay blobs. */
    spottedBy?: string[];
    /** Full length of the last flash (s), 0 without one; absent = unknown. */
    flashDuration?: number;
  }>;
}

export interface MovementInput {
  tickRate: number;
  rounds: Array<{ number: number; startTick: number; frames: FrameInput[] }>;
  shots: ShotInput[];
  damages: DamageInput[];
  /** Absent = unknown (nothing is blocked). */
  smokes?: SmokeInput[];
}

// ─── Outputs ─────────────────────────────────────────────

export interface WeaponMechanics {
  weapon: string;
  shots: number;
  movingShots: number;
  firstShots: number;
  firstShotsMoving: number;
  firstShotHits: number;
  hits: number;
  headHits: number;
}

export interface MovementMoment {
  roundNumber: number;
  tick: number;
  /** Seconds since round start (freeze time included). */
  roundTime: number;
  weapon: string;
  speed: number;
  threshold: number;
  airborne: boolean;
  hit: boolean;
  /** Counter-strafe that was still in progress when the shot went off; null when the player wasn't braking. */
  strafeMs: number | null;
  /** The enemy the crosshair was on. */
  enemy?: string;
  /** Distance to that enemy at the shot (u). */
  distance?: number;
}

export interface PlayerMechanics {
  steamId: string;
  shots: number;
  movingShots: number;
  firstShots: number;
  firstShotsMoving: number;
  firstShotHits: number;
  sprayShots: number;
  sprayShotsMoving: number;
  sprayHits: number;
  hits: number;
  headHits: number;
  counterStrafes: number;
  counterStrafeAvgMs: number | null;
  counterStrafeMedianMs: number | null;
  /** First shots fired before the stop finished (counter-strafe too slow / none). */
  shotBeforeStop: number;
  weapons: WeaponMechanics[];
  moments: MovementMoment[];
}

// ─── Analysis ────────────────────────────────────────────

interface ShotState extends Omit<ShotInput, "airborne"> {
  gun: string;
  speed: number;
  /** Shooter off the ground: the demo's flag, else free fall in the frames, else vertical speed. */
  airborne: boolean;
  moving: boolean;
  hit: boolean;
  head: boolean;
  /** Enemy this shot hit. */
  victim?: string;
}

export function analyzeMovement(input: MovementInput): PlayerMechanics[] {
  const { tickRate } = input;
  const roundByNumber = new Map(input.rounds.map((r) => [r.number, r]));

  // Side per round from the replay frames (per-half correct, see CLAUDE.md).
  const teamOf = new Map<string, "CT" | "T">();
  for (const r of input.rounds) {
    for (const f of r.frames) {
      for (const p of f.players) {
        const key = `${r.number}:${p.steamId}`;
        if (!teamOf.has(key)) teamOf.set(key, p.team);
      }
    }
  }
  const isEnemy = (round: number, a: string, b: string) => {
    if (a === b) return false;
    const ta = teamOf.get(`${round}:${a}`);
    const tb = teamOf.get(`${round}:${b}`);
    return !ta || !tb || ta !== tb;
  };

  const shots: ShotState[] = [];
  for (const s of input.shots) {
    const gun = normalizeWeapon(s.weapon);
    if (!gun) continue;
    const speed = Math.hypot(s.velX, s.velY);
    const frames = roundByNumber.get(s.roundNumber)?.frames ?? [];
    const airborne =
      s.airborne ??
      airborneAtFrame(frames, frameIndexAt(frames, s.tick), s.steamId, tickRate) ??
      Math.abs(s.velZ) > AIRBORNE_SPEED;
    shots.push({
      ...s,
      gun,
      speed,
      airborne,
      moving: firedMoving({ gun, speed, airborne, inaccuracy: s.inaccuracy }),
      hit: false,
      head: false,
    });
  }
  shots.sort((a, b) => a.tick - b.tick);

  // Shots per shooter (tick order), for hit matching and bursts.
  const byShooter = new Map<string, ShotState[]>();
  for (const s of shots) {
    const list = byShooter.get(s.steamId) ?? [];
    list.push(s);
    byShooter.set(s.steamId, list);
  }

  // Enemy damage → the shooter's latest shot with that gun at or before it.
  const enemyHitsOn = new Map<string, EnemyHit[]>(); // victim → hits by an enemy
  for (const d of [...input.damages].sort((x, y) => x.tick - y.tick)) {
    if (!d.attackerSteamId || !isEnemy(d.roundNumber, d.attackerSteamId, d.victimSteamId)) continue;
    const victimHits = enemyHitsOn.get(d.victimSteamId) ?? [];
    const gun = normalizeWeapon(d.weapon);
    victimHits.push({
      tick: d.tick,
      attacker: d.attackerSteamId,
      gun: gun != null,
      hp: d.dmgHealth ?? 0,
      killed: d.healthAfter != null && d.healthAfter <= 0,
    });
    enemyHitsOn.set(d.victimSteamId, victimHits);

    const list = gun ? byShooter.get(d.attackerSteamId) : undefined;
    if (!gun || !list) continue;
    let shot: ShotState | undefined;
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].tick > d.tick) continue;
      if (d.tick - list[i].tick > HIT_WINDOW_TICKS) break;
      if (gunFamily(list[i].gun) === gunFamily(gun)) {
        shot = list[i];
        break;
      }
    }
    if (!shot) continue;
    shot.hit = true;
    shot.victim ??= d.victimSteamId;
    if (d.hitgroup.toLowerCase() === "head") shot.head = true;
  }

  const burstGap = BURST_GAP_S * tickRate;
  const results: PlayerMechanics[] = [];

  for (const [steamId, list] of byShooter) {
    const out: PlayerMechanics = {
      steamId,
      shots: 0, movingShots: 0,
      firstShots: 0, firstShotsMoving: 0, firstShotHits: 0,
      sprayShots: 0, sprayShotsMoving: 0, sprayHits: 0,
      hits: 0, headHits: 0,
      counterStrafes: 0, counterStrafeAvgMs: null, counterStrafeMedianMs: null,
      shotBeforeStop: 0,
      weapons: [],
      moments: [],
    };
    const weapons = new Map<string, WeaponMechanics>();
    const strafeTimes: number[] = [];
    const takenHits = enemyHitsOn.get(steamId) ?? [];

    // Split into bursts.
    const bursts: ShotState[][] = [];
    for (const s of list) {
      const cur = bursts[bursts.length - 1];
      const prev = cur?.[cur.length - 1];
      if (prev && prev.gun === s.gun && prev.roundNumber === s.roundNumber && s.tick - prev.tick <= burstGap) {
        cur.push(s);
      } else {
        bursts.push([s]);
      }
    }

    for (const burst of bursts) {
      const first = burst[0];
      const last = burst[burst.length - 1];
      const takenInBurst = takenHits.filter(
        (h) =>
          h.tick >= first.tick - ENGAGEMENT_LOOKBACK_S * tickRate &&
          h.tick <= last.tick + ENGAGEMENT_AFTER_S * tickRate
      );
      const engaged = burst.some((s) => s.hit) || takenInBurst.length > 0;

      for (const s of burst) {
        let w = weapons.get(s.gun);
        if (!w) {
          w = {
            weapon: s.gun, shots: 0, movingShots: 0,
            firstShots: 0, firstShotsMoving: 0, firstShotHits: 0, hits: 0, headHits: 0,
          };
          weapons.set(s.gun, w);
        }
        out.shots++;
        w.shots++;
        if (s.moving) {
          out.movingShots++;
          w.movingShots++;
        }
        if (s.hit) {
          out.hits++;
          w.hits++;
          if (s.head) {
            out.headHits++;
            w.headHits++;
          }
        }
        if (!engaged) continue;
        if (s === first) {
          out.firstShots++;
          w.firstShots++;
          if (s.moving) {
            out.firstShotsMoving++;
            w.firstShotsMoving++;
          }
          if (s.hit) {
            out.firstShotHits++;
            w.firstShotHits++;
          }
        } else {
          out.sprayShots++;
          if (s.moving) out.sprayShotsMoving++;
          if (s.hit) out.sprayHits++;
        }
      }

      const round = roundByNumber.get(first.roundNumber);
      if (engaged) {
        const strafe = round ? measureCounterStrafe(first, round.frames, tickRate) : null;
        if (strafe?.kind === "stopped") strafeTimes.push(strafe.ms);
        if (strafe?.kind === "late" && first.moving) out.shotBeforeStop++;
      }

      // Not tied to `engaged`: one bullet answered 0.2 s later is outside that
      // window, and movementMistake asks for the enemy's answer itself.
      if (!round || !first.moving || first.hit || out.moments.length >= MAX_MOMENTS) continue;
      const target = movementMistake(burst, {
        frames: round.frames,
        tickRate,
        smokes: (input.smokes ?? []).filter((x) => x.roundNumber === first.roundNumber),
        hitsOn: (id) => enemyHitsOn.get(id) ?? [],
      });
      if (!target) continue;
      out.moments.push({
        roundNumber: first.roundNumber,
        tick: first.tick,
        roundTime: round1((first.tick - round.startTick) / tickRate),
        weapon: first.gun,
        speed: Math.round(first.speed),
        threshold: accurateSpeed(first.gun),
        airborne: first.airborne,
        hit: first.hit,
        strafeMs: first.airborne ? null : brakingMs(first, round.frames, tickRate),
        enemy: target.enemy,
        distance: Math.round(target.distance),
      });
    }

    out.counterStrafes = strafeTimes.length;
    if (strafeTimes.length > 0) {
      out.counterStrafeAvgMs = Math.round(strafeTimes.reduce((a, b) => a + b, 0) / strafeTimes.length);
      out.counterStrafeMedianMs = Math.round(median(strafeTimes));
    }
    out.weapons = [...weapons.values()].sort((a, b) => b.shots - a.shots);
    results.push(out);
  }

  return results.sort((a, b) => b.shots - a.shots);
}

/** Did the shooter's movement cost this bullet accuracy? The game's inaccuracy decides when the demo has it. */
export function firedMoving(shot: { gun: string; speed: number; airborne: boolean; inaccuracy?: number | null }): boolean {
  if (!shot.airborne && shot.speed <= accurateSpeed(shot.gun)) return false;
  return shot.inaccuracy == null || shot.inaccuracy > STANDING_INACCURACY;
}

interface EnemyHit {
  tick: number;
  attacker: string;
  gun: boolean;
  hp: number;
  killed: boolean;
}

interface FightContext {
  frames: FrameInput[];
  tickRate: number;
  /** Smokes of this round. */
  smokes: SmokeInput[];
  /** Hits by enemies on a player, in tick order. */
  hitsOn: (steamId: string) => EnemyHit[];
}

/** The enemy whose fight the missed first bullet of this burst spoiled because of the movement; null = not a mistake. */
function movementMistake(burst: ShotState[], ctx: FightContext): { enemy: string; distance: number } | null {
  const shot = burst[0];
  if (SHOTGUNS.has(shot.gun)) return null;
  const { frames, tickRate } = ctx;
  const i = frameIndexAt(frames, shot.tick);
  const me = frames[i]?.players.find((p) => p.steamId === shot.steamId);
  if (!me) return null;
  if (shot.airborne && !jumpedAtFrame(frames, i, shot.steamId, tickRate)) return null;
  if (blindLeft(frames, i, shot.steamId, tickRate) > BLIND_S) return null;
  for (const e of frames[i].players) {
    if (e.team === me.team || !e.isAlive) continue;
    const distance = aimedAtFrom(shot, e.steamId, frames, i, tickRate);
    if (distance == null || !movementSpoiledShot(shot, distance)) continue;
    if (smokeOnLine(shot, e, ctx) || !couldSee(shot, e.steamId, frames, tickRate)) continue;
    const stopped = burst.findIndex((s) => s.hit || !s.moving || !movementSpoiledShot(s, distance));
    const wide = stopped < 0 ? burst.length : stopped;
    if (missWasPunished(shot, wide, e.steamId, ctx)) return { enemy: e.steamId, distance };
  }
  return null;
}

/**
 * Distance to the enemy when the bullet, fired from a standstill, would have hit
 * his body: the crosshair lay on it where the player's screen showed him.
 */
function aimedAtFrom(shot: ShotState, enemy: string, frames: FrameInput[], i: number, tickRate: number): number | null {
  const { x, y, z, yaw, pitch } = shot;
  if (x == null || y == null || z == null || yaw == null || pitch == null) return null;
  const rad = Math.PI / 180;
  for (let k = i; k >= 0 && frames[k].tick >= shot.tick - SCREEN_LAG_S * tickRate; k--) {
    const e = frames[k].players.find((p) => p.steamId === enemy);
    if (e?.x == null || e.y == null || e.z == null) continue;
    const dx = e.x - x;
    const dy = e.y - y;
    const forward = dx * Math.cos(yaw * rad) + dy * Math.sin(yaw * rad);
    const side = Math.abs(dy * Math.cos(yaw * rad) - dx * Math.sin(yaw * rad));
    if (forward <= 0 || side > BODY_HALF_WIDTH + AIM_SLACK) continue;
    const height = z + EYE_HEIGHT - Math.tan(pitch * rad) * forward;
    if (height < e.z - AIM_SLACK || height > e.z + BODY_HEIGHT + AIM_SLACK) continue;
    return Math.hypot(dx, dy, e.z - z);
  }
  return null;
}

/**
 * Did the movement make this shot a gamble at that distance? With the demo's own
 * inaccuracy: the bullet could stray several body widths and the shot was far
 * from standing quality. Without it: a jump, or running fast at a range where
 * the gun no longer forgives it.
 */
function movementSpoiledShot(
  shot: Pick<ShotState, "gun" | "speed" | "airborne" | "inaccuracy" | "spread">,
  distance: number
): boolean {
  if (shot.airborne && JUMP_ACCURATE.has(shot.gun)) return false;
  if (shot.inaccuracy != null) {
    const bodies = SLOW_GUNS.has(shot.gun) ? SPREAD_BODIES_SLOW : SPREAD_BODIES;
    return (
      shot.inaccuracy > STANDING_INACCURACY &&
      distance * (shot.inaccuracy + (shot.spread ?? 0)) > bodies * BODY_HALF_WIDTH
    );
  }
  if (shot.airborne) return true;
  const rule = LIGHT_GUNS.has(shot.gun) ? FAST_SHOT.light : FAST_SHOT.other;
  return shot.speed > rule.speed * WEAPON_MAX_SPEED[shot.gun] && distance > rule.distance;
}

/** Is there a smoke between the shooter's eyes and the enemy's body (either end inside it counts)? */
function smokeOnLine(shot: ShotState, e: FrameInput["players"][number], { smokes, tickRate }: FightContext): boolean {
  if (shot.x == null || shot.y == null || shot.z == null || e.x == null || e.y == null || e.z == null) return false;
  const eye = { x: shot.x, y: shot.y, z: shot.z + EYE_HEIGHT };
  const body = { x: e.x, y: e.y, z: e.z + BODY_HEIGHT / 2 };
  return smokes.some(
    (s) =>
      shot.tick >= s.tick &&
      shot.tick <= s.tick + (s.duration ?? SMOKE_S) * tickRate &&
      pointSegmentDistance(s, eye, body) <= SMOKE_RADIUS
  );
}

/** Did the game have the enemy spotted by the shooter around the shot? Replays without spotting can't say no. */
function couldSee(shot: ShotState, enemy: string, frames: FrameInput[], tickRate: number): boolean {
  let known = false;
  const to = shot.tick + SPOT_AFTER_S * tickRate;
  for (let k = frameIndexAt(frames, to); k >= 0 && frames[k].tick >= shot.tick - SPOT_BEFORE_S * tickRate; k--) {
    const spottedBy = frames[k].players.find((p) => p.steamId === enemy)?.spottedBy;
    if (!spottedBy) continue;
    if (spottedBy.includes(shot.steamId)) return true;
    known = true;
  }
  return !known;
}

/**
 * Did the enemy use the miss? He hit the shooter late enough that a stop first
 * would have changed it, it hurt, and the shooter hadn't already hit him by then
 * (unless he had thrown away a whole opening on the run). `wide` = how many
 * bullets in a row the movement spoiled.
 */
function missWasPunished(shot: ShotState, wide: number, enemy: string, { hitsOn, tickRate }: FightContext): boolean {
  const spray = wide >= RUNNING_SPRAY;
  const from = shot.tick + STOP_S * tickRate;
  const to = shot.tick + (spray ? RUNNING_SPRAY_COST_S : COST_WINDOW_S) * tickRate;
  const answer = hitsOn(shot.steamId).filter((h) => h.gun && h.attacker === enemy && h.tick > from && h.tick <= to);
  if (answer.length === 0) return false;
  const mine = hitsOn(enemy).filter((h) => h.attacker === shot.steamId && h.tick >= shot.tick && h.tick <= to);
  if (!spray && mine.length > 0 && mine[0].tick <= answer[0].tick) return false;
  if (answer.some((h) => h.killed)) return true;
  const lost = answer.reduce((sum, h) => sum + h.hp, 0);
  return lost >= (mine.some((h) => h.killed) ? COST_HP_WON : COST_HP);
}

/** Seconds of blindness left at frame i (the stored length stays constant, so count from where it appeared). */
function blindLeft(frames: FrameInput[], i: number, steamId: string, tickRate: number): number {
  const flash = (k: number) => frames[k].players.find((p) => p.steamId === steamId)?.flashDuration ?? 0;
  const length = flash(i);
  if (length <= 0) return 0;
  let k = i;
  while (k > 0 && Math.abs(flash(k - 1) - length) < 0.02) k--;
  return length - (frames[i].tick - frames[k].tick) / tickRate;
}

/**
 * How long the shooter had been slowing down when he fired; null when he wasn't
 * braking (steady speed, speeding up, or slower than a stop takes). Counted from
 * the start of the slowdown, not from RUNNING_FRACTION as the counter-strafe metric.
 */
function brakingMs(shot: Pick<ShotState, "tick" | "steamId" | "speed">, frames: FrameInput[], tickRate: number): number | null {
  let from = { tick: shot.tick, speed: shot.speed };
  for (let k = frameIndexAt(frames, shot.tick - 1); k >= 0; k--) {
    const p = frames[k].players.find((q) => q.steamId === shot.steamId);
    if (!p) break;
    const speed = Math.hypot(p.velX, p.velY);
    if (speed <= from.speed) break;
    from = { tick: frames[k].tick, speed };
  }
  const ms = Math.round(((shot.tick - from.tick) / tickRate) * 1000);
  return from.speed > 0 && 1 - shot.speed / from.speed >= BRAKED_SHARE && ms <= MAX_STOP_MS ? ms : null;
}

/** Index of the last frame at or before `tick`, -1 when there is none. */
function frameIndexAt(frames: FrameInput[], tick: number): number {
  let lo = 0;
  let hi = frames.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].tick <= tick) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

export type CounterStrafe =
  /** Was running, stopped below the threshold before shooting; ms = stop duration. */
  | { kind: "stopped"; ms: number }
  /** Was running and fired before reaching the threshold; ms = time spent stopping so far. */
  | { kind: "late"; ms: number };

/**
 * Counter-strafe before `shot`, from the shooter's sampled speed. Returns null
 * when the shooter wasn't running in the lookback window (already still or
 * walking — no stop needed) or has no frames.
 */
export function measureCounterStrafe(
  shot: Pick<ShotInput, "tick" | "steamId" | "velX" | "velY"> & { gun: string },
  frames: FrameInput[],
  tickRate: number
): CounterStrafe | null {
  const maxSpeed = WEAPON_MAX_SPEED[shot.gun] ?? 250;
  const running = maxSpeed * RUNNING_FRACTION;
  const accurate = accurateSpeed(shot.gun);
  const from = shot.tick - STRAFE_LOOKBACK_S * tickRate;

  const series: Array<{ tick: number; speed: number }> = [];
  for (const f of frames) {
    if (f.tick < from || f.tick >= shot.tick) continue;
    const p = f.players.find((pl) => pl.steamId === shot.steamId);
    if (p && p.isAlive) series.push({ tick: f.tick, speed: Math.hypot(p.velX, p.velY) });
  }
  series.push({ tick: shot.tick, speed: Math.hypot(shot.velX, shot.velY) });

  // Last sample at running speed — the stop starts after it.
  let i = -1;
  for (let k = series.length - 1; k >= 0; k--) {
    if (series[k].speed >= running) {
      i = k;
      break;
    }
  }
  if (i === -1) return null;
  if (i === series.length - 1) return { kind: "late", ms: 0 };

  const startTick = crossing(series[i], series[i + 1], running);
  for (let j = i + 1; j < series.length; j++) {
    if (series[j].speed <= accurate) {
      const endTick = crossing(series[j - 1], series[j], accurate);
      return { kind: "stopped", ms: Math.round(((endTick - startTick) / tickRate) * 1000) };
    }
  }
  return { kind: "late", ms: Math.round(((shot.tick - startTick) / tickRate) * 1000) };
}

/** Tick at which speed crosses `level` going down between two samples (linear). */
function crossing(a: { tick: number; speed: number }, b: { tick: number; speed: number }, level: number) {
  if (a.speed === b.speed) return b.tick;
  const t = (a.speed - level) / (a.speed - b.speed);
  return a.tick + Math.min(1, Math.max(0, t)) * (b.tick - a.tick);
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function round1(x: number): number {
  return Math.round(x * 10) / 10;
}

/** Share as a 0–100 percentage, or null when there is nothing to divide. */
export function pct(part: number, total: number): number | null {
  return total > 0 ? (part / total) * 100 : null;
}
