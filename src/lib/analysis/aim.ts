/**
 * Mechanics 2: aim and duels — crosshair placement, reaction time, time to
 * damage, spray control, flick vs tracking (and overflicks), peek types,
 * running and jumping within earshot of enemies, reloads at a bad moment.
 *
 * Pure module (no parser, no DB). Inputs are the stored replay data
 * (RoundTicks frames, ShotEvent, DamageEvent, Kill, GrenadeEvent, ReloadEvent),
 * so it runs after the .dem is gone and is covered by `npm run test:aim`.
 *
 * Visibility ("when did the player see the enemy"):
 * - Replay format v2 stores the game's own spotting (m_bSpottedByMask): an
 *   enemy is visible to P on frames where P is in its `spottedBy` list. That
 *   is real line of sight, so walls and smokes count.
 * - Older matches (format v1) fall back to an approximation without map
 *   geometry: the enemy is inside P's field of view and within VISIBLE_RANGE,
 *   only in the last FOV_LOOKBACK_S before the duel's first damage. Reaction
 *   time is not measured there, because the moment of first sight is unknown.
 *
 * A duel is a run of damage between two enemies with gaps under DUEL_GAP_S.
 * Every metric is judged from what the player could know: the crosshair angle
 * is taken at the first frame the player could see the enemy; running/jumping
 * near an enemy only counts as a mistake when the player's team had seen that
 * enemy recently (spotting data) or got hit by them soon after.
 *
 * A moment is a mistake the player could have avoided, so it is stricter than
 * the measurement behind it (R01 audit and R02 blind review of 6 real demos): a
 * dry peek is a walk into an expected enemy who was already set, with a flash unused
 * or a teammate's grenade still flying; a bad crosshair stays off a known enemy
 * the whole time around first sight; a reload counts only when someone used it;
 * a spray only when most bullets went at an enemy the shooter could see. The
 * counters (crosshairBad, dryPeeksLost, sprayHits…) stay wider than the moments.
 *
 * The game refreshes spotting about every 0.5 s, so an enemy is marked visible
 * 0–0.5 s late. That is why movement before a fight is read from the path up to
 * the first contact either way, not from the speed at first sight.
 */
import { airborneAtFrame } from "./airborne";
import { accurateSpeed, gunFamily, normalizeWeapon, WEAPON_MAX_SPEED } from "./movement";
import { freezeEndTick } from "./tactics";

/** Bump when the analysis changes, so stored stats are recomputed. */
export const AIM_VERSION = 8;

// ─── Tunables ────────────────────────────────────────────

/** Damage between the same two players closer than this belongs to one duel. */
export const DUEL_GAP_S = 3;
/** How far back from a duel's first damage to look for the first sight (spotting data). */
export const SPOT_LOOKBACK_S = 4;
/** Same, for the FOV approximation (no spotting data). */
export const FOV_LOOKBACK_S = 1;
/** Half-angle of the player's field of view used by the FOV approximation. */
export const FOV_HALF_DEG = 50;
/** Beyond this distance the FOV approximation does not count an enemy as visible. */
export const VISIBLE_RANGE = 3000;
/** Eye height above the origin; heads are at the same height. */
const EYE_HEIGHT = 64;
/** Crosshair further than this from the enemy's head at first sight is a moment. */
export const CROSSHAIR_BAD_DEG = 15;
/** Another enemy within this angle at first sight: the crosshair was on him, not misplaced. */
const AIMED_AT_OTHER_DEG = 10;
/**
 * The crosshair has to stay off for this whole time around first sight: one
 * frame of mouse movement away from the enemy is not bad placement.
 */
const CROSSHAIR_BEFORE_S = 0.4;
const CROSSHAIR_AFTER_S = 0.15;
/** Closer than this every step of the enemy is tens of degrees: not a placement question. */
const CROSSHAIR_MIN_DIST = 250;
/** An enemy on another level (ledge, box, stairs) isn't where "head height" would be. */
const CROSSHAIR_MAX_DZ = 100;
/** Another fight this long before (or just after) first sight explains where the crosshair was. */
const OTHER_FIGHT_BEFORE_S = 2;
const OTHER_FIGHT_AFTER_S = 0.25;
/** The enemy must have been known at least this long before to prepare for him. */
const KNOWN_LEAD_S = 0.5;
/** Reaction: the aim must swing this much toward the enemy between two frames. */
const REACT_MIN_DEG = 1.5;
/** Ignore reactions / time to damage beyond these (player engaged someone else first). */
const REACTION_MAX_S = 1.5;
/** Faster than this is anticipation (sound, info) or spotting lag, not a reaction. */
const REACTION_MIN_MS = 100;
const TTD_MAX_S = 3;
/** Error before the hit at or below which the shot was pre-aimed. */
export const PREAIM_DEG = 4;
/** Error before the hit at or above which a fast correction is a flick. */
export const FLICK_MIN_DEG = 6;
/** Peak view speed of a flick (deg/s). */
export const FLICK_SPEED = 180;
/** How far before the hit the flick/tracking window starts. */
const FLICK_WINDOW_S = 0.3;
/** Crossing the head and continuing this far past it is an overflick. */
export const OVERFLICK_DEG = 3;
/** Sprays: shots per burst before "spray control" starts to matter. */
export const SPRAY_FROM_BULLET = 4;
/** Judged bullets (4th and later, at a visible enemy) a spray needs before it is a moment. */
export const SPRAY_MIN_JUDGED = 6;
/** At most this share of them may hit; pros land about a third. */
const SPRAY_MAX_HIT_SHARE = 0.1;
/** The enemy a bullet was meant for: the visible one closest to the crosshair, within this yaw. */
const SPRAY_TARGET_DEG = 15;
/** Radius (units) of the 30 cm plate the game itself uses for "accurate range": a wider cone is too far for a spray. */
const PLATE_RADIUS = 8;
/** Typical cone (radians) of a rifle standing still mid-spray, for matches without the game's own number. */
const SPRAY_CONE_RAD = 0.014;
/** Shots further apart than this start a new burst (as in movement.ts). */
const BURST_GAP_S = 0.35;
/** player_hurt may land a few ticks after weapon_fire (sub-tick). */
const HIT_WINDOW_TICKS = 4;
/** Peeker: covered ground at least this fast (u/s) in the last MOVE_WINDOW_S before contact; a slow walk counts. */
export const PEEK_MIN_SPEED = 60;
/** How far back movement before a fight is measured. */
const MOVE_WINDOW_S = 0.5;
/** Contact may precede first sight by this much (spotting lag). */
const CONTACT_LAG_S = 0.5;
/** An enemy who covered at most this share of the peeker's ground was holding; above it, both walked into each other. */
export const HOLDER_PATH_SHARE = 0.5;
/** Blind for longer than this = flashed. */
const BLIND_S = 0.3;
/** A death the team answers within this time is a trade (as in tactics.ts). */
const TRADED_S = 3;
/** Going for an enemy who killed a teammate this recently is a trade attempt, not a peek. */
const REFRAG_S = 1.5;
/** An enemy slower than this before contact was set and waiting. */
const HOLDER_MAX_SPEED = 60;
/** Damage taken this long before the contact: already under fire, not choosing to peek. */
const UNDER_FIRE_S = 2;
/** The team's information about a place counts this long… */
const PEEK_KNOWN_S = 10;
/** …for enemies seen this close to it (about one site). */
const PEEK_KNOWN_RANGE = 1000;
/** An enemy this close to where he was last seen hasn't moved. */
const SAME_SPOT_RANGE = 200;
/** Dealing this much before dying is a duel lost on aim, a flash was not what was missing. */
const EVEN_DUEL_HP = 50;
/** A teammate's flash or smoke landing this close to the enemy was meant for this peek. */
const SUPPORT_NADE_RANGE = 800;
/** Round and bomb clocks (competitive rules). */
const ROUND_S = 115;
const BOMB_S = 40;
/** With less than this on the clock the side that has to act can't wait. */
const NO_TIME_S = 20;
/** Scoped rifles take picks alone and from far away; that is their job. */
const PICK_WEAPONS = new Set(["awp", "ssg08"]);
/** Wide peek: lateral distance covered around first sight. */
export const WIDE_PEEK_UNITS = 90;
/** Peek window around first sight. */
const PEEK_BEFORE_S = 0.25;
const PEEK_AFTER_S = 0.6;
/** Lateral speed that counts as moving in one direction during a jiggle. */
const JIGGLE_SPEED = 80;
/** A teammate flash popped this long before the peek makes it not dry. */
export const FLASH_SUPPORT_S = 3;
/** Footsteps: running faster than this share of max speed is audible. */
export const NOISY_SPEED_FRACTION = 0.55;
/** Footsteps / landings are heard within this distance (units). */
export const HEAR_RANGE = 1100;
/** Minimum length of a noisy run. */
const NOISE_MIN_S = 0.25;
/** No noise check while a fight is on (damage either way this recently). */
const IN_FIGHT_S = 2;
/** Noise or a jump is "costly" when the player takes enemy damage this soon after. */
export const COSTLY_AFTER_S = 4;
/** The team saw the enemy this recently → the player knew someone was near. */
const KNEW_S = 5;
/** Vertical speed of a jump take-off (CS2 jump impulse is ~300 u/s); stairs stay well below. */
const JUMP_VZ = 200;
/** Vertical speed above which the player may be airborne (as in movement.ts). */
const AIRBORNE_SPEED = 30;
/** Reloading is risky this long after it starts (rifle reloads are ~2.5 s). */
export const RELOAD_RISK_S = 2.5;
/** With less than this share of the magazine left the player had to reload. */
export const RELOAD_EARLY_FRACTION = 0.3;
/** Cap on stored moments per type per player, to bound the row size. */
export const MAX_MOMENTS_PER_TYPE = 40;

/** Magazine size per gun (normalizeWeapon names). */
export const MAG_SIZE: Record<string, number> = {
  glock: 20, hkp2000: 13, usp_silencer: 12, p250: 13, elite: 30, fiveseven: 20,
  tec9: 18, cz75a: 12, deagle: 7, revolver: 8,
  mac10: 30, mp9: 30, mp7: 30, mp5sd: 30, ump45: 25, p90: 50, bizon: 64,
  ak47: 30, m4a1: 30, m4a1_silencer: 20, galilar: 35, famas: 25, sg556: 30, aug: 30,
  awp: 5, ssg08: 10, scar20: 20, g3sg1: 20,
  nova: 8, xm1014: 7, mag7: 5, sawedoff: 7, m249: 100, negev: 150,
};

/** Guns with a real spray (automatic fire). */
const AUTOMATIC = new Set([
  "mac10", "mp9", "mp7", "mp5sd", "ump45", "p90", "bizon",
  "ak47", "m4a1", "m4a1_silencer", "galilar", "famas", "sg556", "aug",
  "m249", "negev", "cz75a",
]);

/** Accurate at the top of a jump: jump-scouting is a technique, not a mistake. */
const JUMP_ACCURATE = new Set(["ssg08"]);

// ─── Inputs ──────────────────────────────────────────────

export interface AimFramePlayer {
  steamId: string;
  team: "CT" | "T";
  x: number;
  y: number;
  z: number;
  velX: number;
  velY: number;
  velZ: number;
  pitch: number;
  yaw: number;
  isAlive: boolean;
  weapon: string;
  /** Length of the last flash that blinded this player (s), 0 when not blind; absent = unknown. */
  flashDuration?: number;
  /** Who can see this player; undefined when the round has no spotting data. */
  spottedBy?: string[];
}

export interface AimFrame {
  tick: number;
  players: AimFramePlayer[];
}

export interface AimShot {
  tick: number;
  roundNumber: number;
  steamId: string;
  weapon: string;
  velX: number;
  velY: number;
  velZ: number;
  /** The game's own ground flag, when the demo has it (null in older matches). */
  airborne?: boolean | null;
  /** The game's own cone for this shot (radians), when the demo has it. */
  inaccuracy?: number | null;
  spread?: number | null;
}

export interface AimDamage {
  tick: number;
  roundNumber: number;
  attackerSteamId: string | null;
  victimSteamId: string;
  weapon: string;
  /** Health taken; absent = unknown. */
  dmgHealth?: number;
}

export interface AimKill {
  tick: number;
  roundNumber: number;
  attackerSteamId: string;
  victimSteamId: string;
  /** What the victim still carried (item names); null or absent = unknown. */
  victimInventory?: string[] | null;
}

/** A flash or smoke with its throw, to know what was already on the way. */
export interface AimSupportNade {
  roundNumber: number;
  throwerSteamId: string;
  throwTick: number;
  /** Detonation / bloom. */
  tick: number;
  x: number;
  y: number;
}

/** A flashbang detonation. */
export interface AimFlash {
  tick: number;
  roundNumber: number;
  throwerSteamId: string;
}

export interface AimReload {
  tick: number;
  roundNumber: number;
  steamId: string;
  weapon: string;
  clip: number | null;
}

export interface AimInput {
  tickRate: number;
  /** `endTick` = when the round was decided; without it nothing is excluded as "after the round". */
  rounds: Array<{ number: number; startTick: number; endTick?: number; frames: AimFrame[] }>;
  shots: AimShot[];
  damages: AimDamage[];
  kills: AimKill[];
  flashes: AimFlash[];
  reloads: AimReload[];
  /** Flashes and smokes with a known throw; absent = unknown. */
  nades?: AimSupportNade[];
  /** Bomb plants (for the clock); absent = unknown. */
  plants?: Array<{ tick: number; roundNumber: number }>;
}

// ─── Outputs ─────────────────────────────────────────────

export type PeekType = "wide" | "tight" | "jiggle" | "shoulder";
export const PEEK_TYPES: PeekType[] = ["wide", "tight", "jiggle", "shoulder"];

export type AimMomentType =
  | "crosshair"
  | "reaction"
  | "spray"
  | "overflick"
  | "dry_peek"
  | "noise"
  | "jump"
  | "air_shot"
  | "reload";

/**
 * What went wrong, where one type has different advice:
 * spray — `range`: at that distance the cone is too wide for a long burst
 * (shorter bursts); `moving`: the player moved while spraying; `control`: close
 * enough to hit, the crosshair left the enemy.
 * dry_peek — `own_flash`: died with a flash in the pocket; `mate_nade`: a
 * teammate's flash or smoke for this enemy was already in the air.
 */
export type AimMomentCause = "range" | "moving" | "control" | "own_flash" | "mate_nade";

export interface AimMoment {
  type: AimMomentType;
  roundNumber: number;
  tick: number;
  /** Seconds since round start (freeze time included). */
  roundTime: number;
  /** The main number of the moment (degrees, ms, %, units…), see `type`. */
  value: number;
  /** Short facts in Polish for the moment card. */
  detail: string;
  /** Did it end badly (lost duel, got hit, died)? */
  costly: boolean;
  /** The enemy the moment is about (duel opponent, enemy within earshot…), if known. */
  enemy?: string;
  /** Gun, for moments about one shot (air_shot). */
  weapon?: string;
  /** dry_peek: the player's team had more players alive, so waiting for a flash cost nothing. */
  advantage?: boolean;
  /** spray and dry_peek (v7): which mistake it was. */
  cause?: AimMomentCause;
}

export interface PeekTally {
  count: number;
  won: number;
  lost: number;
}

export interface PlayerAim {
  steamId: string;
  visibility: "spotted" | "fov" | "mixed";
  duels: number;
  /** Fights an enemy opened while the player had no sight of him. */
  duelsUnseen: number;
  crosshairSamples: number;
  crosshairAvgDeg: number | null;
  crosshairMedianDeg: number | null;
  crosshairBad: number;
  reactionSamples: number;
  reactionMedianMs: number | null;
  ttdSamples: number;
  ttdMedianMs: number | null;
  sprays: number;
  sprayBullets: number;
  sprayHits: number;
  flicks: number;
  trackings: number;
  preaims: number;
  overflicks: number;
  peeks: number;
  peeksWon: number;
  dryPeeks: number;
  dryPeeksLost: number;
  noiseEpisodes: number;
  noiseCostly: number;
  jumps: number;
  jumpsNearEnemy: number;
  airShots: number;
  reloads: number;
  badReloads: number;
  reloadData: boolean;
  peekTypes: Record<PeekType, PeekTally>;
  moments: AimMoment[];
}

// ─── Geometry ────────────────────────────────────────────

const RAD = Math.PI / 180;

/** Signed difference a − b wrapped into (−180, 180]. */
export function wrapDeg(d: number): number {
  let x = ((d + 180) % 360 + 360) % 360 - 180;
  if (x === -180) x = 180;
  return x;
}

/** Yaw/pitch (CS convention: pitch positive = looking down) from a to b. */
export function anglesTo(
  a: { x: number; y: number; z: number },
  b: { x: number; y: number; z: number }
): { yaw: number; pitch: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  return {
    yaw: Math.atan2(dy, dx) / RAD,
    pitch: -Math.atan2(dz, Math.hypot(dx, dy)) / RAD,
  };
}

/** Angle in degrees between two view directions. */
export function angleBetween(yaw1: number, pitch1: number, yaw2: number, pitch2: number): number {
  const v = (yaw: number, pitch: number) => [
    Math.cos(pitch * RAD) * Math.cos(yaw * RAD),
    Math.cos(pitch * RAD) * Math.sin(yaw * RAD),
    -Math.sin(pitch * RAD),
  ];
  const a = v(yaw1, pitch1);
  const b = v(yaw2, pitch2);
  const dot = Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  return Math.acos(dot) / RAD;
}

/** Crosshair error from `p`'s view to `e`'s head: total and signed yaw part. */
export function aimError(p: AimFramePlayer, e: AimFramePlayer): { total: number; yaw: number } {
  const want = anglesTo(
    { x: p.x, y: p.y, z: p.z + EYE_HEIGHT },
    { x: e.x, y: e.y, z: e.z + EYE_HEIGHT }
  );
  return {
    total: angleBetween(p.yaw, p.pitch, want.yaw, want.pitch),
    yaw: wrapDeg(p.yaw - want.yaw),
  };
}

const dist = (a: AimFramePlayer, b: AimFramePlayer) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const speed2d = (p: { velX: number; velY: number }) => Math.hypot(p.velX, p.velY);
const maxSpeedOf = (weapon: string) => {
  const g = normalizeWeapon(weapon);
  return g ? WEAPON_MAX_SPEED[g] : 250;
};

// ─── Analysis ────────────────────────────────────────────

interface RoundCtx {
  number: number;
  startTick: number;
  endTick: number;
  frames: AimFrame[];
  hasSpotting: boolean;
  /** frame index → steamId → player */
  index: Array<Map<string, AimFramePlayer>>;
}

interface Duel {
  round: number;
  a: string;
  b: string;
  start: number;
  end: number;
  /** Who dealt the first damage. */
  opener: string;
  /** Who died in the duel, if anyone. */
  died: string | null;
}

function emptyPlayer(steamId: string): PlayerAim {
  return {
    steamId,
    visibility: "fov",
    duels: 0, duelsUnseen: 0,
    crosshairSamples: 0, crosshairAvgDeg: null, crosshairMedianDeg: null, crosshairBad: 0,
    reactionSamples: 0, reactionMedianMs: null,
    ttdSamples: 0, ttdMedianMs: null,
    sprays: 0, sprayBullets: 0, sprayHits: 0,
    flicks: 0, trackings: 0, preaims: 0, overflicks: 0,
    peeks: 0, peeksWon: 0, dryPeeks: 0, dryPeeksLost: 0,
    noiseEpisodes: 0, noiseCostly: 0,
    jumps: 0, jumpsNearEnemy: 0, airShots: 0,
    reloads: 0, badReloads: 0, reloadData: false,
    peekTypes: { wide: tally(), tight: tally(), jiggle: tally(), shoulder: tally() },
    moments: [],
  };
}

function tally(): PeekTally {
  return { count: 0, won: 0, lost: 0 };
}

export function analyzeAim(input: AimInput): PlayerAim[] {
  const { tickRate } = input;
  const s2t = (s: number) => s * tickRate;

  const rounds = new Map<number, RoundCtx>();
  for (const r of input.rounds) {
    const frames = [...r.frames].sort((a, b) => a.tick - b.tick);
    rounds.set(r.number, {
      number: r.number,
      startTick: r.startTick,
      endTick: r.endTick ?? Infinity,
      frames,
      hasSpotting: frames.some((f) => f.players.some((p) => p.spottedBy !== undefined)),
      index: frames.map((f) => new Map(f.players.map((p) => [p.steamId, p]))),
    });
  }

  const players = new Map<string, PlayerAim>();
  const out = (id: string) => {
    let p = players.get(id);
    if (!p) {
      p = emptyPlayer(id);
      players.set(id, p);
    }
    return p;
  };
  const seenModes = new Map<string, Set<"spotted" | "fov">>();
  const crosshairs = new Map<string, number[]>();
  const reactions = new Map<string, number[]>();
  const ttds = new Map<string, number[]>();
  const push = (m: Map<string, number[]>, id: string, v: number) => {
    const list = m.get(id) ?? [];
    list.push(v);
    m.set(id, list);
  };
  const addMoment = (id: string, m: AimMoment) => {
    const p = out(id);
    if (p.moments.filter((x) => x.type === m.type).length < MAX_MOMENTS_PER_TYPE) p.moments.push(m);
  };
  const roundTime = (round: number, tick: number) => {
    const r = rounds.get(round);
    return r ? Math.round(((tick - r.startTick) / tickRate) * 10) / 10 : 0;
  };

  // Side per round from the frames (per-half correct, see CLAUDE.md).
  const teamOf = (round: number, id: string): "CT" | "T" | undefined => {
    const r = rounds.get(round);
    if (!r) return undefined;
    for (const m of r.index) {
      const p = m.get(id);
      if (p) return p.team;
    }
    return undefined;
  };
  const isEnemy = (round: number, a: string, b: string) => {
    if (a === b) return false;
    const ta = teamOf(round, a);
    const tb = teamOf(round, b);
    return !!ta && !!tb && ta !== tb;
  };

  /** Index of the last frame at or before `tick` (−1 if none). */
  const frameAt = (r: RoundCtx, tick: number) => {
    let lo = 0;
    let hi = r.frames.length - 1;
    let ans = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (r.frames[mid].tick <= tick) {
        ans = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return ans;
  };

  /** Can `obs` see `target` on frame i? */
  const sees = (r: RoundCtx, i: number, obs: string, target: string) => {
    const o = r.index[i]?.get(obs);
    const t = r.index[i]?.get(target);
    if (!o || !t || !o.isAlive || !t.isAlive) return false;
    if (r.hasSpotting) return !!t.spottedBy?.includes(obs);
    if (dist(o, t) > VISIBLE_RANGE) return false;
    return aimError(o, t).total <= FOV_HALF_DEG;
  };

  /** Did anyone on `team` see `target` within the last KNEW_S before frame i? */
  const teamKnew = (r: RoundCtx, i: number, team: "CT" | "T", target: string): boolean | null => {
    if (!r.hasSpotting) return null;
    const from = r.frames[i].tick - s2t(KNEW_S);
    for (let k = i; k >= 0 && r.frames[k].tick >= from; k--) {
      const t = r.index[k].get(target);
      if (!t?.spottedBy) continue;
      for (const id of t.spottedBy) {
        if (r.index[k].get(id)?.team === team) return true;
      }
    }
    return false;
  };

  /** Ground speed (u/s) from the path walked in the last MOVE_WINDOW_S before frame i. */
  const pathSpeed = (r: RoundCtx, i: number, id: string): number => {
    let path = 0;
    let k = i;
    for (; k > 0 && r.frames[k - 1].tick >= r.frames[i].tick - s2t(MOVE_WINDOW_S); k--) {
      const cur = r.index[k].get(id);
      const prev = r.index[k - 1].get(id);
      if (cur && prev) path += Math.hypot(cur.x - prev.x, cur.y - prev.y);
    }
    const time = (r.frames[i].tick - r.frames[k].tick) / tickRate;
    return time > 0 ? path / time : 0;
  };

  /** Seconds of blindness left on frame i (the stored duration stays constant while blind). */
  const blindLeft = (r: RoundCtx, i: number, id: string): number => {
    const cur = r.index[i].get(id)?.flashDuration ?? 0;
    if (cur <= 0) return 0;
    let k = i;
    while (k > 0 && Math.abs((r.index[k - 1].get(id)?.flashDuration ?? 0) - cur) < 0.02) k--;
    return cur - (r.frames[i].tick - r.frames[k].tick) / tickRate;
  };

  /** Players of `team` alive on frame i. */
  const alive = (r: RoundCtx, i: number, team: "CT" | "T"): number => {
    let n = 0;
    for (const p of r.index[i].values()) if (p.isAlive && p.team === team) n++;
    return n;
  };

  /** Did `killer` kill a teammate of `id` within `within` seconds before `tick`? */
  const killedMate = (round: number, id: string, killer: string, tick: number, within: number) =>
    input.kills.some(
      (k) =>
        k.roundNumber === round &&
        k.attackerSteamId === killer &&
        k.victimSteamId !== id &&
        !isEnemy(round, k.victimSteamId, id) &&
        k.tick >= tick - s2t(within) &&
        k.tick <= tick
    );

  /** Was the death of `id` answered by a teammate within TRADED_S? */
  const wasTraded = (round: number, id: string): boolean => {
    const death = input.kills.find((k) => k.roundNumber === round && k.victimSteamId === id);
    return (
      !!death &&
      input.kills.some(
        (k) =>
          k.roundNumber === round &&
          k.victimSteamId === death.attackerSteamId &&
          k.attackerSteamId !== id &&
          isEnemy(round, k.attackerSteamId, k.victimSteamId) &&
          k.tick > death.tick &&
          k.tick <= death.tick + s2t(TRADED_S)
      )
    );
  };

  // ── Hits: enemy damage → the attacker's latest shot with that gun ──
  const shotsBy = new Map<string, Array<AimShot & { gun: string; hit: boolean; victims: string[] }>>();
  for (const s of [...input.shots].sort((a, b) => a.tick - b.tick)) {
    const gun = normalizeWeapon(s.weapon);
    if (!gun) continue;
    const list = shotsBy.get(s.steamId) ?? [];
    list.push({ ...s, gun, hit: false, victims: [] });
    shotsBy.set(s.steamId, list);
  }
  const enemyDamage = input.damages
    .filter((d) => d.attackerSteamId && isEnemy(d.roundNumber, d.attackerSteamId, d.victimSteamId))
    .sort((a, b) => a.tick - b.tick) as Array<AimDamage & { attackerSteamId: string }>;
  for (const d of enemyDamage) {
    const gun = normalizeWeapon(d.weapon);
    const list = gun ? shotsBy.get(d.attackerSteamId) : undefined;
    if (!gun || !list) continue;
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].tick > d.tick) continue;
      if (d.tick - list[i].tick > HIT_WINDOW_TICKS) break;
      if (gunFamily(list[i].gun) === gunFamily(gun)) {
        list[i].hit = true;
        list[i].victims.push(d.victimSteamId);
        break;
      }
    }
  }
  // Duels are gunfights: grenade, molotov and knife damage neither opens nor
  // extends one (it still counts as damage taken / a fight below).
  const gunDamage = enemyDamage.filter((d) => normalizeWeapon(d.weapon) != null);
  const damageTakenTicks = new Map<string, number[]>();
  for (const d of enemyDamage) {
    const l = damageTakenTicks.get(d.victimSteamId) ?? [];
    l.push(d.tick);
    damageTakenTicks.set(d.victimSteamId, l);
  }
  const fightTicks = new Map<string, number[]>(); // damage dealt or taken
  for (const d of enemyDamage) {
    for (const id of [d.attackerSteamId, d.victimSteamId]) {
      const l = fightTicks.get(id) ?? [];
      l.push(d.tick);
      fightTicks.set(id, l);
    }
  }
  const anyIn = (ticks: number[] | undefined, from: number, to: number) =>
    !!ticks && ticks.some((t) => t >= from && t <= to);

  // ── Duels ──
  const duels: Duel[] = [];
  const open = new Map<string, Duel>();
  for (const d of gunDamage) {
    const [a, b] = [d.attackerSteamId, d.victimSteamId].sort();
    const key = `${d.roundNumber}:${a}:${b}`;
    const cur = open.get(key);
    if (cur && d.tick - cur.end <= s2t(DUEL_GAP_S)) {
      cur.end = d.tick;
    } else {
      const duel: Duel = { round: d.roundNumber, a, b, start: d.tick, end: d.tick, opener: d.attackerSteamId, died: null };
      duels.push(duel);
      open.set(key, duel);
    }
  }
  for (const k of input.kills) {
    const duel = duels.find(
      (x) =>
        x.round === k.roundNumber &&
        ((x.a === k.attackerSteamId && x.b === k.victimSteamId) ||
          (x.b === k.attackerSteamId && x.a === k.victimSteamId)) &&
        k.tick >= x.start &&
        k.tick <= x.end + HIT_WINDOW_TICKS
    );
    if (duel) duel.died = k.victimSteamId;
  }

  const flashesBy = input.flashes;

  /**
   * Was the crosshair wrong and could P have had it ready for E at frame i?
   * It has to be off the whole time around first sight, on an enemy the team
   * knew about, away from where he was last seen. Not while blind, already shot
   * at, busy with or aiming at someone else, point blank or on another level.
   */
  const couldPreaim = (r: RoundCtx, i: number, pId: string, eId: string): boolean => {
    const tick = r.frames[i].tick;
    const me = r.index[i].get(pId)!;
    const foe = r.index[i].get(eId)!;
    if (tick > r.endTick || blindLeft(r, i, pId) > BLIND_S) return false;
    if (Math.hypot(me.x - foe.x, me.y - foe.y) < CROSSHAIR_MIN_DIST || Math.abs(me.z - foe.z) > CROSSHAIR_MAX_DZ) return false;
    const until = tick + s2t(CROSSHAIR_AFTER_S);
    for (let k = i; k >= 0 && r.frames[k].tick >= tick - s2t(CROSSHAIR_BEFORE_S); k--) if (!off(r, k, pId, eId)) return false;
    for (let k = i; k < r.frames.length && r.frames[k].tick <= until; k++) if (!off(r, k, pId, eId)) return false;
    // Shot at before he could answer: the enemy decided this, not the crosshair.
    if (input.shots.some((s) => s.steamId === eId && s.roundNumber === r.number && s.tick >= tick - s2t(CONTACT_LAG_S) && s.tick <= tick)) return false;
    const otherFight = gunDamage.some(
      (d) =>
        d.roundNumber === r.number &&
        d.tick >= tick - s2t(OTHER_FIGHT_BEFORE_S) &&
        d.tick <= tick + s2t(OTHER_FIGHT_AFTER_S) &&
        ((d.attackerSteamId === pId && d.victimSteamId !== eId) || (d.victimSteamId === pId && d.attackerSteamId !== eId))
    );
    if (otherFight) return false;
    for (const o of r.index[i].values()) {
      if (o.steamId === eId || o.team === me.team) continue;
      if (sees(r, i, pId, o.steamId) && aimError(me, o).total <= AIMED_AT_OTHER_DEG) return false;
    }
    const before = frameAt(r, tick - s2t(KNOWN_LEAD_S) - 1);
    if (before < 0) return false;
    // Aiming at the place he was last seen is right, even when he has moved.
    const last = lastSeen(r, before, me.team, eId, KNEW_S);
    if (last) return aimError(me, last).total > CROSSHAIR_BAD_DEG;
    return killedMate(r.number, pId, eId, tick, KNEW_S);
  };

  const off = (r: RoundCtx, i: number, pId: string, eId: string): boolean => {
    const a = r.index[i].get(pId);
    const b = r.index[i].get(eId);
    return !!a?.isAlive && !!b?.isAlive && aimError(a, b).total > CROSSHAIR_BAD_DEG;
  };

  /** Where `team` last saw `target`, within `within` seconds before frame i. */
  const lastSeen = (r: RoundCtx, i: number, team: "CT" | "T", target: string, within: number): AimFramePlayer | null => {
    const from = r.frames[i].tick - s2t(within);
    for (let k = i; k >= 0 && r.frames[k].tick >= from; k--) {
      const t = r.index[k].get(target);
      if (t?.spottedBy?.some((id) => r.index[k].get(id)?.team === team)) return t;
    }
    return null;
  };

  /**
   * Could P expect an enemy where `foe` stands, by what the team knew on frame i?
   * Somebody was seen around there or killed a teammate lately, he hasn't left
   * the place he was last seen in, or the bomb is down and T are guarding it.
   */
  const expected = (r: RoundCtx, i: number, team: "CT" | "T", pId: string, foe: AimFramePlayer): boolean => {
    if (i < 0) return false;
    const tick = r.frames[i].tick;
    if (killedMate(r.number, pId, foe.steamId, tick, PEEK_KNOWN_S)) return true;
    if (team === "CT" && input.plants?.some((b) => b.roundNumber === r.number && b.tick <= tick)) return true;
    for (const id of r.index[i].keys()) {
      if (teamOf(r.number, id) === team) continue;
      const near = lastSeen(r, i, team, id, PEEK_KNOWN_S);
      if (near && dist(near, foe) <= PEEK_KNOWN_RANGE) return true;
    }
    const last = lastSeen(r, i, team, foe.steamId, Infinity);
    return !!last && dist(last, foe) <= SAME_SPOT_RANGE;
  };

  /** Is time running out for the side that has to act: T before the plant, CT after it? */
  const clockPressure = (r: RoundCtx, tick: number, team: "CT" | "T"): boolean => {
    const plant = input.plants?.find((b) => b.roundNumber === r.number && b.tick <= tick);
    if (plant) return team === "CT" && BOMB_S - (tick - plant.tick) / tickRate < NO_TIME_S;
    return team === "T" && ROUND_S - (tick - freezeEndTick(r, tickRate)) / tickRate < NO_TIME_S;
  };

  /**
   * Was this lost dry peek a mistake the player could see at the time? The help
   * has to be there and unused: a flash still in the pocket (from the inventory
   * at death), or a teammate's flash or smoke for this enemy already flying.
   */
  const unusedHelp = (r: RoundCtx, first: number, contact: number, pId: string, eId: string): AimMomentCause | null => {
    const tick = r.frames[first].tick;
    const me = r.index[first].get(pId)!;
    const foe = r.index[first].get(eId)!;
    const team = me.team;
    const inRound = (d: { roundNumber: number }) => d.roundNumber === r.number;
    const death = input.kills.find((k) => inRound(k) && k.victimSteamId === pId);
    if (!death || death.tick > r.endTick) return null;
    if (pathSpeed(r, contact, eId) > HOLDER_MAX_SPEED) return null;
    // Moving more away from the enemy than sideways: running for cover, not a peek.
    const back = r.index[Math.max(0, frameAt(r, r.frames[contact].tick - s2t(MOVE_WINDOW_S)))]?.get(pId);
    const now = r.index[contact].get(pId)!;
    if (back && dist(now, foe) - dist(back, foe) > 0.7 * Math.hypot(now.x - back.x, now.y - back.y)) return null;
    if (enemyDamage.some((d) => inRound(d) && d.victimSteamId === pId && d.tick < r.frames[contact].tick && d.tick >= r.frames[contact].tick - s2t(UNDER_FIRE_S))) return null;
    if (alive(r, first, team === "CT" ? "T" : "CT") - alive(r, first, team) >= 2) return null;
    if (clockPressure(r, tick, team)) return null;
    const gun = normalizeWeapon(me.weapon);
    if (gun && PICK_WEAPONS.has(gun)) return null;
    const dealt = enemyDamage
      .filter((d) => inRound(d) && d.attackerSteamId === pId && d.victimSteamId === eId && d.tick >= r.frames[contact].tick && d.tick <= death.tick)
      .reduce((n, d) => n + (d.dmgHealth ?? 0), 0);
    if (dealt >= EVEN_DUEL_HP) return null;
    // A teammate fighting the same enemy was there with him.
    const together = enemyDamage.some(
      (d) =>
        inRound(d) &&
        d.tick >= tick - s2t(1) &&
        d.tick <= death.tick + s2t(TRADED_S) &&
        ((d.victimSteamId === eId && d.attackerSteamId !== pId) || (d.attackerSteamId === eId && d.victimSteamId !== pId && d.tick <= death.tick + s2t(1)))
    );
    if (together) return null;
    // Nobody throws a flash at every corner: his own counts where he had to expect an enemy.
    if (expected(r, frameAt(r, r.frames[contact].tick - s2t(KNOWN_LEAD_S)), team, pId, foe) && death.victimInventory?.some((i) => /flash/i.test(i))) return "own_flash";
    const coming = input.nades?.some(
      (n) =>
        inRound(n) &&
        n.throwerSteamId !== pId &&
        teamOf(r.number, n.throwerSteamId) === team &&
        n.throwTick <= r.frames[contact].tick &&
        n.tick > tick &&
        Math.hypot(n.x - foe.x, n.y - foe.y) <= SUPPORT_NADE_RANGE
    );
    return coming ? "mate_nade" : null;
  };

  /**
   * First contact of a duel: the earliest of P seeing E, E seeing P and E
   * shooting, up to CONTACT_LAG_S before first sight. Without spotting data the
   * first damage is the only moment known for sure.
   */
  const contactFrame = (r: RoundCtx, first: number, duel: Duel, pId: string, eId: string): number => {
    if (!r.hasSpotting) return Math.max(first, frameAt(r, duel.start));
    const tick = r.frames[first].tick;
    const from = tick - s2t(CONTACT_LAG_S);
    let c = first;
    for (let k = first; k >= 0 && r.frames[k].tick >= from; k--) if (sees(r, k, eId, pId)) c = k;
    const shot = (shotsBy.get(eId) ?? []).find((s) => s.roundNumber === r.number && s.tick >= from && s.tick <= tick);
    return shot ? Math.max(0, Math.min(c, frameAt(r, shot.tick))) : c;
  };

  for (const duel of duels) {
    const r = rounds.get(duel.round);
    if (!r || r.frames.length === 0) continue;
    for (const [pId, eId] of [[duel.a, duel.b], [duel.b, duel.a]] as const) {
      const p = out(pId);
      p.duels++;
      const modes = seenModes.get(pId) ?? new Set();
      modes.add(r.hasSpotting ? "spotted" : "fov");
      seenModes.set(pId, modes);

      // First sight: a visible frame at the duel start, then walk back.
      const i0 = frameAt(r, duel.start);
      let vis = -1;
      for (let k = Math.max(0, i0 - 1); k <= Math.min(r.frames.length - 1, i0 + 2); k++) {
        if (sees(r, k, pId, eId)) {
          vis = k;
          break;
        }
      }
      if (vis === -1) {
        // He opened the fight himself (a prefire, a shot through a wall): nothing took him by surprise.
        if (duel.opener !== pId) p.duelsUnseen++;
        continue;
      }
      const lookback = s2t(r.hasSpotting ? SPOT_LOOKBACK_S : FOV_LOOKBACK_S);
      let first = vis;
      while (first > 0 && r.frames[first - 1].tick >= duel.start - lookback && sees(r, first - 1, pId, eId)) first--;
      // Seen since before the window: the onset is unknown → no reaction time.
      const capped = first > 0 && r.frames[first - 1].tick < duel.start - lookback && sees(r, first - 1, pId, eId);
      const onsetKnown = r.hasSpotting && !capped;
      const spotTick = r.frames[first].tick;
      const P0 = r.index[first].get(pId)!;
      const E0 = r.index[first].get(eId)!;
      const lost = duel.died === pId;
      const won = duel.died === eId;

      // Crosshair placement.
      const err0 = aimError(P0, E0);
      push(crosshairs, pId, err0.total);
      if (err0.total > CROSSHAIR_BAD_DEG) p.crosshairBad++;
      if (err0.total > CROSSHAIR_BAD_DEG && lost && couldPreaim(r, first, pId, eId)) {
        addMoment(pId, {
          type: "crosshair",
          roundNumber: duel.round,
          tick: spotTick,
          roundTime: roundTime(duel.round, spotTick),
          value: Math.round(err0.total),
          detail: `${Math.round(Math.abs(err0.yaw))}° w poziomie od głowy wroga`,
          costly: true,
          enemy: eId,
        });
      }

      // Shots and damage by P after first sight.
      const pShots = (shotsBy.get(pId) ?? []).filter(
        (s) => s.roundNumber === duel.round && s.tick >= spotTick && s.tick <= duel.end + HIT_WINDOW_TICKS
      );
      const firstShot = pShots[0];
      // P's first gun hit on E inside this duel (never a later duel's hit).
      const firstDmg = gunDamage.find(
        (d) =>
          d.roundNumber === duel.round &&
          d.attackerSteamId === pId &&
          d.victimSteamId === eId &&
          d.tick >= Math.max(spotTick, duel.start) &&
          d.tick <= duel.end
      );

      // Reaction: first swing toward the enemy, or the first shot. A player who
      // was already turning toward the enemy at first sight reacted to
      // something earlier (sound, info): the onset is unknown, no sample.
      let alreadyTurning = false;
      if (first > 0) {
        const pPrev = r.index[first - 1].get(pId);
        const ePrev = r.index[first - 1].get(eId);
        if (pPrev && ePrev) {
          const turned = angleBetween(pPrev.yaw, pPrev.pitch, P0.yaw, P0.pitch);
          const closer = aimError(pPrev, ePrev).total - err0.total;
          alreadyTurning = turned >= REACT_MIN_DEG && closer >= REACT_MIN_DEG;
        }
      }
      let swingTick: number | null = null;
      for (let k = first + 1; k < r.frames.length && r.frames[k].tick <= spotTick + s2t(REACTION_MAX_S); k++) {
        const pPrev = r.index[k - 1].get(pId);
        const pCur = r.index[k].get(pId);
        const eCur = r.index[k].get(eId);
        const ePrev = r.index[k - 1].get(eId);
        if (!pPrev || !pCur || !eCur || !ePrev || !pCur.isAlive) break;
        const turned = angleBetween(pPrev.yaw, pPrev.pitch, pCur.yaw, pCur.pitch);
        const closer = aimError(pPrev, ePrev).total - aimError(pCur, eCur).total;
        if (turned >= REACT_MIN_DEG && closer >= REACT_MIN_DEG) {
          // The first frame where the swing is observed.
          swingTick = r.frames[k].tick;
          break;
        }
      }
      const shotTick = firstShot && firstShot.tick - spotTick <= s2t(REACTION_MAX_S) ? firstShot.tick : null;
      const reactTick = swingTick != null && shotTick != null ? Math.min(swingTick, shotTick) : swingTick ?? shotTick;
      const reactMs = reactTick != null ? ((reactTick - spotTick) / tickRate) * 1000 : null;
      if (onsetKnown && !alreadyTurning && reactMs != null && reactMs >= REACTION_MIN_MS) {
        const ms = reactMs;
        push(reactions, pId, ms);
        if (ms > 450 && lost) {
          addMoment(pId, {
            type: "reaction",
            roundNumber: duel.round,
            tick: spotTick,
            roundTime: roundTime(duel.round, spotTick),
            value: Math.round(ms),
            detail: "wolna reakcja na wroga, przegrany pojedynek",
            costly: true,
            enemy: eId,
          });
        }
      }
      if (onsetKnown && firstDmg && firstDmg.tick - spotTick <= s2t(TTD_MAX_S)) {
        push(ttds, pId, ((firstDmg.tick - spotTick) / tickRate) * 1000);
      }

      // Flick / tracking / pre-aim on the first hit; overflick before it.
      if (firstDmg) {
        const hitFrame = frameAt(r, firstDmg.tick);
        const startFrame = Math.max(first, frameAt(r, firstDmg.tick - s2t(FLICK_WINDOW_S)));
        const ps = r.index[startFrame]?.get(pId);
        const es = r.index[startFrame]?.get(eId);
        if (ps && es && hitFrame >= startFrame) {
          const errStart = aimError(ps, es).total;
          let peak = 0;
          for (let k = startFrame + 1; k <= hitFrame; k++) {
            const a = r.index[k - 1].get(pId);
            const b = r.index[k].get(pId);
            if (!a || !b) continue;
            const dt = (r.frames[k].tick - r.frames[k - 1].tick) / tickRate;
            if (dt > 0) peak = Math.max(peak, angleBetween(a.yaw, a.pitch, b.yaw, b.pitch) / dt);
          }
          if (errStart <= PREAIM_DEG && peak < FLICK_SPEED) p.preaims++;
          else if (errStart >= FLICK_MIN_DEG && peak >= FLICK_SPEED) p.flicks++;
          else p.trackings++;
        }
        // Overflick: the yaw error changes sign after a big swing and overshoots.
        let prevYaw: number | null = null;
        let maxBefore = 0;
        for (let k = first; k <= hitFrame && k < r.frames.length; k++) {
          const a = r.index[k].get(pId);
          const b = r.index[k].get(eId);
          if (!a || !b) continue;
          const e = aimError(a, b).yaw;
          if (prevYaw != null && Math.sign(e) !== Math.sign(prevYaw) && maxBefore >= FLICK_MIN_DEG && Math.abs(e) >= OVERFLICK_DEG) {
            p.overflicks++;
            addMoment(pId, {
              type: "overflick",
              roundNumber: duel.round,
              tick: r.frames[k].tick,
              roundTime: roundTime(duel.round, r.frames[k].tick),
              value: Math.round(Math.abs(e)),
              detail: `przestrzelony flick o ${Math.round(Math.abs(e))}°`,
              costly: lost,
              enemy: eId,
            });
            break;
          }
          maxBefore = Math.max(maxBefore, Math.abs(e));
          prevYaw = e;
        }
      }

      // Peeks: P was moving into the fight before the first contact.
      const contact = contactFrame(r, first, duel, pId, eId);
      const peekSpeed = pathSpeed(r, contact, pId);
      if (peekSpeed >= PEEK_MIN_SPEED) {
        // Lateral = perpendicular to the line P → E.
        const dx = E0.x - P0.x;
        const dy = E0.y - P0.y;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        const from = frameAt(r, spotTick - s2t(PEEK_BEFORE_S));
        const to = frameAt(r, spotTick + s2t(PEEK_AFTER_S));
        let minLat = Infinity;
        let maxLat = -Infinity;
        let dir0 = 0;
        let reversed = false;
        for (let k = Math.max(0, from); k <= to; k++) {
          const q = r.index[k].get(pId);
          if (!q || !q.isAlive) continue;
          const lat = q.x * nx + q.y * ny;
          minLat = Math.min(minLat, lat);
          maxLat = Math.max(maxLat, lat);
          const lv = q.velX * nx + q.velY * ny;
          if (Math.abs(lv) >= JIGGLE_SPEED) {
            if (dir0 === 0) dir0 = Math.sign(lv);
            else if (Math.sign(lv) !== dir0 && r.frames[k].tick >= spotTick) reversed = true;
          }
        }
        const pFired = pShots.some((s) => s.tick <= spotTick + s2t(PEEK_AFTER_S));
        const eFired = (shotsBy.get(eId) ?? []).some(
          (s) => s.roundNumber === duel.round && s.tick >= spotTick && s.tick <= spotTick + s2t(PEEK_AFTER_S)
        );
        let type: PeekType;
        if (reversed && !pFired) type = eFired ? "shoulder" : "jiggle";
        else if (maxLat - minLat >= WIDE_PEEK_UNITS) type = "wide";
        else type = "tight";

        p.peeks++;
        const t = p.peekTypes[type];
        t.count++;
        if (won) {
          t.won++;
          p.peeksWon++;
        }
        if (lost) t.lost++;

        // Dry peek: P walked out on an enemy who was set, and could have waited
        // for help. Two players running into each other, a trade attempt, a
        // flashed enemy or the last player alive are not a "peek without a flash".
        const team = P0.team;
        const mates = alive(r, first, team) - 1;
        const avoidable =
          pathSpeed(r, contact, eId) <= peekSpeed * HOLDER_PATH_SHARE &&
          blindLeft(r, first, eId) <= BLIND_S &&
          !killedMate(duel.round, pId, eId, spotTick, REFRAG_S) &&
          mates > 0;
        if ((type === "wide" || type === "tight") && avoidable) {
          const flashed = flashesBy.some(
            (f) =>
              f.roundNumber === duel.round &&
              f.tick >= spotTick - s2t(FLASH_SUPPORT_S) &&
              f.tick <= spotTick + s2t(0.3) &&
              teamOf(duel.round, f.throwerSteamId) === team
          );
          if (!flashed) {
            p.dryPeeks++;
            // A traded death is the team play the advice asks for.
            if (lost && !wasTraded(duel.round, pId)) {
              p.dryPeeksLost++;
              const cause = unusedHelp(r, first, contact, pId, eId);
              if (cause) addMoment(pId, {
                type: "dry_peek",
                roundNumber: duel.round,
                tick: spotTick,
                roundTime: roundTime(duel.round, spotTick),
                value: Math.round(peekSpeed),
                detail:
                  cause === "own_flash"
                    ? "wyjście bez flasha na ustawionego wroga, flash został w ekwipunku"
                    : "wyjście na ustawionego wroga, zanim spadł granat kolegi",
                costly: true,
                enemy: eId,
                advantage: mates + 1 > alive(r, first, team === "CT" ? "T" : "CT"),
                cause,
              });
            }
          }
        }
      }
    }
  }

  type Shot = AimShot & { gun: string; hit: boolean; victims: string[] };
  /** Tick at which the last enemy hit by this burst died; Infinity while one of them lives. */
  const lastVictimDeath = (burst: Shot[]): number => {
    let until = -Infinity;
    for (const id of new Set(burst.flatMap((s) => s.victims))) {
      const death = input.kills.find(
        (k) =>
          k.roundNumber === burst[0].roundNumber &&
          k.victimSteamId === id &&
          k.tick >= burst[0].tick &&
          k.tick <= burst[burst.length - 1].tick + HIT_WINDOW_TICKS
      );
      if (!death) return Infinity;
      until = Math.max(until, death.tick);
    }
    return until;
  };

  // ── Sprays (bullets 4+ of engagement bursts with automatic guns) ──
  for (const [id, list] of shotsBy) {
    const p = out(id);
    const inAir = (s: Shot) => {
      if (s.airborne != null) return s.airborne;
      if (Math.abs(s.velZ) <= AIRBORNE_SPEED) return false;
      const r = rounds.get(s.roundNumber);
      return !!r && airborneAtFrame(r.frames, frameAt(r, s.tick), id, tickRate);
    };
    // Shots in the air: one moment per burst, only in a fight and only when it
    // missed. A burst that already opened in the air or on the run is the
    // moving first shot of movement.ts, not a second mistake.
    const flushAir = (shots: Shot[]) => {
      const air = shots.filter(inAir);
      p.airShots += air.length;
      if (air.length === 0 || JUMP_ACCURATE.has(air[0].gun) || air.some((s) => s.hit)) return;
      const opener = shots[0];
      if (opener === air[0] || Math.hypot(opener.velX, opener.velY) > accurateSpeed(opener.gun)) return;
      const fighting =
        shots.some((s) => s.hit) ||
        gunDamage.some(
          (d) =>
            d.victimSteamId === id &&
            d.roundNumber === opener.roundNumber &&
            d.tick >= opener.tick - s2t(IN_FIGHT_S) &&
            d.tick <= shots[shots.length - 1].tick + HIT_WINDOW_TICKS
        );
      if (!fighting) return;
      addMoment(id, {
        type: "air_shot",
        roundNumber: air[0].roundNumber,
        tick: air[0].tick,
        roundTime: roundTime(air[0].roundNumber, air[0].tick),
        value: Math.round(Math.abs(air[0].velZ)),
        detail: `strzał w powietrzu (${air[0].gun})`,
        costly: false,
        weapon: air[0].gun,
      });
    };
    /**
     * A spray is a mistake when enough bullets from the 4th on went at an enemy
     * the shooter could see and (almost) none hit. Bullets through smoke or a
     * wall, blind, or without anyone near the crosshair are not judged, and a
     * burst that killed someone did its job.
     */
    const sprayMoment = (shots: Shot[]) => {
      const r = rounds.get(shots[0].roundNumber);
      if (!r?.hasSpotting || shots[0].tick > r.endTick) return;
      const endTick = shots[shots.length - 1].tick + HIT_WINDOW_TICKS;
      if (input.kills.some((k) => k.attackerSteamId === id && k.roundNumber === r.number && k.tick >= shots[0].tick && k.tick <= endTick)) return;
      const tail = shots.slice(SPRAY_FROM_BULLET - 1);
      const judged: Array<{ shot: Shot; target: string; distance: number }> = [];
      for (const s of tail) {
        const i = frameAt(r, s.tick);
        const me = r.index[i]?.get(id);
        if (!me || blindLeft(r, i, id) > BLIND_S) continue;
        let best: { target: string; distance: number; yaw: number } | null = null;
        for (const o of r.index[i].values()) {
          if (o.team === me.team || !sees(r, i, id, o.steamId)) continue;
          const yaw = Math.abs(aimError(me, o).yaw);
          if (yaw <= SPRAY_TARGET_DEG && (!best || yaw < best.yaw)) best = { target: o.steamId, distance: dist(me, o), yaw };
        }
        if (best) judged.push({ shot: s, ...best });
      }
      const hits = tail.filter((s) => s.hit).length;
      if (judged.length < SPRAY_MIN_JUDGED || judged.length * 2 < tail.length || hits > judged.length * SPRAY_MAX_HIT_SHARE) return;
      const mean = (f: (j: (typeof judged)[number]) => number) => judged.reduce((n, j) => n + f(j), 0) / judged.length;
      const cone = mean((j) => ((j.shot.inaccuracy ?? SPRAY_CONE_RAD) + (j.shot.spread ?? 0)) * j.distance);
      const running = mean((j) => speed2d(j.shot)) > accurateSpeed(shots[0].gun);
      const cause: AimMomentCause = running ? "moving" : cone >= PLATE_RADIUS ? "range" : "control";
      const why = { moving: "seria w ruchu", range: "za daleko na długą serię", control: "z bliska celownik uciekł z wroga" }[cause];
      addMoment(id, {
        type: "spray",
        roundNumber: r.number,
        tick: shots[0].tick,
        roundTime: roundTime(r.number, shots[0].tick),
        value: shots.length,
        detail: `${shots.length} kul do widocznego wroga, ${hits === 0 ? "żadne trafienie" : hits === 1 ? "1 trafienie" : `${hits} trafienia`} od ${SPRAY_FROM_BULLET}. kuli; ${why}`,
        costly: false,
        enemy: judged[0].target,
        cause,
      });
    };
    let burst: Shot[] = [];
    const flush = () => {
      if (burst.length >= SPRAY_FROM_BULLET && AUTOMATIC.has(burst[0].gun) && burst.some((s) => s.hit)) {
        // Bullets after the victim's death say nothing about spray control.
        const until = lastVictimDeath(burst);
        const tail = burst.slice(SPRAY_FROM_BULLET - 1).filter((s) => s.tick <= until);
        const hits = tail.filter((s) => s.hit).length;
        if (tail.length > 0) p.sprays++;
        p.sprayBullets += tail.length;
        p.sprayHits += hits;
      }
      if (burst.length >= SPRAY_FROM_BULLET && AUTOMATIC.has(burst[0].gun)) sprayMoment(burst);
      flushAir(burst);
      burst = [];
    };
    for (const s of list) {
      const prev = burst[burst.length - 1];
      if (prev && (prev.gun !== s.gun || prev.roundNumber !== s.roundNumber || s.tick - prev.tick > s2t(BURST_GAP_S))) flush();
      burst.push(s);
    }
    flush();
  }

  // ── Noise (running / jumping within earshot of an enemy) ──
  for (const r of rounds.values()) {
    const ids = new Set<string>();
    for (const m of r.index) for (const id of m.keys()) ids.add(id);
    for (const id of ids) {
      let runStart = -1;
      let runEnemy = "";
      // First frame of the run at which the team already knew the enemy: a run
      // is judged by what was known while running, not by spotting that only
      // happened later in it (the part before that was not a mistake).
      let runKnown = -1;
      const flushRun = (endIdx: number) => {
        if (runStart === -1) return;
        const startTick = r.frames[runStart].tick;
        const endTick = r.frames[endIdx].tick;
        if (endTick - startTick >= s2t(NOISE_MIN_S)) {
          const knownTick = runKnown !== -1 && runKnown <= endIdx ? r.frames[runKnown].tick : null;
          const knew = knownTick != null && endTick - knownTick >= s2t(NOISE_MIN_S);
          const costly = anyIn(damageTakenTicks.get(id), startTick, endTick + s2t(COSTLY_AFTER_S));
          if (knew || costly) {
            // A costly run counts from its start; a known-enemy run from the moment it was known.
            const from = costly ? startTick : knownTick!;
            const p = out(id);
            p.noiseEpisodes++;
            if (costly) p.noiseCostly++;
            addMoment(id, {
              type: "noise",
              roundNumber: r.number,
              tick: from,
              roundTime: roundTime(r.number, from),
              value: Math.round(((endTick - from) / tickRate) * 10) / 10,
              detail: costly ? "bieg słyszalny dla wroga, potem trafienie" : "bieg w zasięgu słuchu znanego wroga",
              costly,
              enemy: runEnemy,
            });
          }
        }
        runStart = -1;
        runKnown = -1;
      };
      for (let k = 0; k < r.frames.length; k++) {
        const me = r.index[k].get(id);
        const tick = r.frames[k].tick;
        let near: AimFramePlayer | null = null;
        if (me?.isAlive) {
          for (const o of r.index[k].values()) {
            if (o.team !== me.team && o.isAlive && dist(me, o) <= HEAR_RANGE && (!near || dist(me, o) < dist(me, near))) near = o;
          }
        }
        const noisy =
          !!me && me.isAlive && !!near &&
          speed2d(me) > maxSpeedOf(me.weapon) * NOISY_SPEED_FRACTION &&
          !anyIn(fightTicks.get(id), tick - s2t(IN_FIGHT_S), tick);
        if (noisy) {
          if (runStart === -1) {
            runStart = k;
            runEnemy = near!.steamId;
          }
          if (runKnown === -1 && teamKnew(r, k, me!.team, runEnemy) === true) runKnown = k;
        } else flushRun(Math.max(0, k - 1));

        // Jump take-off. Frame velocity is an average since the previous frame, so
        // a take-off between two frames reaches full speed only on the next one.
        const prev = k > 0 ? r.index[k - 1].get(id) : undefined;
        const next = r.index[k + 1]?.get(id);
        const rising = me && me.velZ > AIRBORNE_SPEED && Math.max(me.velZ, next?.velZ ?? 0) >= JUMP_VZ;
        if (me?.isAlive && prev?.isAlive && rising && Math.abs(prev.velZ) <= AIRBORNE_SPEED) {
          const p = out(id);
          p.jumps++;
          if (near) {
            const knew = teamKnew(r, k, me.team, near.steamId);
            const costly = anyIn(damageTakenTicks.get(id), tick, tick + s2t(COSTLY_AFTER_S));
            if (knew === true || costly) {
              p.jumpsNearEnemy++;
              addMoment(id, {
                type: "jump",
                roundNumber: r.number,
                tick,
                roundTime: roundTime(r.number, tick),
                value: Math.round(dist(me, near)),
                detail: costly ? "skok przy wrogu, potem trafienie" : "zbędny skok w zasięgu słuchu wroga",
                costly,
                enemy: near.steamId,
              });
            }
          }
        }
      }
      flushRun(r.frames.length - 1);
    }
  }

  // ── Reloads ──
  // ReloadEvent also holds grenade throws ("reloads" of a grenade): not reloads.
  // A reload is a mistake only when it cost something: enough bullets left to go
  // on fighting, and an enemy shot the player before it was done.
  const reloads = input.reloads.filter((rl) => normalizeWeapon(rl.weapon) != null);
  const hasReloads = reloads.length > 0;
  for (const rl of reloads) {
    const p = out(rl.steamId);
    p.reloads++;
    const mag = MAG_SIZE[normalizeWeapon(rl.weapon)!] ?? 30;
    const until = Math.min(rl.tick + s2t(RELOAD_RISK_S), rounds.get(rl.roundNumber)?.endTick ?? Infinity);
    if (rl.clip == null || rl.clip < mag * RELOAD_EARLY_FRACTION) continue;
    const hit = gunDamage.find((d) => d.victimSteamId === rl.steamId && d.tick >= rl.tick && d.tick <= until);
    if (!hit) continue;
    const died = input.kills.some((k) => k.victimSteamId === rl.steamId && k.tick >= rl.tick && k.tick <= until);
    p.badReloads++;
    addMoment(rl.steamId, {
      type: "reload",
      roundNumber: rl.roundNumber,
      tick: rl.tick,
      roundTime: roundTime(rl.roundNumber, rl.tick),
      value: rl.clip,
      detail: `${died ? "śmierć" : "trafiony"} w trakcie przeładowania, w magazynku było ${rl.clip}/${mag}`,
      costly: true,
      enemy: hit.attackerSteamId,
    });
  }

  // ── Summaries ──
  for (const p of players.values()) {
    p.reloadData = hasReloads;
    const modes = seenModes.get(p.steamId);
    p.visibility = !modes ? (input.rounds.some((r) => rounds.get(r.number)?.hasSpotting) ? "spotted" : "fov") : modes.size > 1 ? "mixed" : [...modes][0];
    const c = crosshairs.get(p.steamId) ?? [];
    p.crosshairSamples = c.length;
    p.crosshairAvgDeg = c.length ? round1(c.reduce((a, b) => a + b, 0) / c.length) : null;
    p.crosshairMedianDeg = c.length ? round1(median(c)) : null;
    const re = reactions.get(p.steamId) ?? [];
    p.reactionSamples = re.length;
    p.reactionMedianMs = re.length ? Math.round(median(re)) : null;
    const t = ttds.get(p.steamId) ?? [];
    p.ttdSamples = t.length;
    p.ttdMedianMs = t.length ? Math.round(median(t)) : null;
    p.moments.sort((a, b) => a.roundNumber - b.roundNumber || a.tick - b.tick);
  }

  return [...players.values()].sort((a, b) => b.duels - a.duels);
}

// ─── Metric verdicts (value, threshold, status) ──────────

export type MetricStatus = "good" | "warn" | "bad" | "none";

export interface AimMetric {
  key: string;
  label: string;
  value: number | null;
  unit: string;
  /** Human-readable threshold, e.g. "≤ 8°". */
  threshold: string;
  status: MetricStatus;
  /** Sample size behind the value. */
  samples: number;
  /** Moment type listing the cases behind this metric, if any. */
  moments: AimMomentType | null;
  hint: string;
}

/** Lower is better: good ≤ good, warn ≤ warn, otherwise bad. */
const lower = (v: number | null, good: number, warn: number): MetricStatus =>
  v == null ? "none" : v <= good ? "good" : v <= warn ? "warn" : "bad";
/** Higher is better. */
const higher = (v: number | null, good: number, warn: number): MetricStatus =>
  v == null ? "none" : v >= good ? "good" : v >= warn ? "warn" : "bad";
const share = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : null);

/**
 * Thresholds are starting points from public pro/FPL averages; spray, dry peek
 * and reload follow the stricter v6 rules (pro medians on the audit demos).
 */
export function aimMetrics(s: Omit<PlayerAim, "steamId" | "moments" | "peekTypes" | "visibility">): AimMetric[] {
  const sprayPct = share(s.sprayHits, s.sprayBullets);
  const dryLostPct = share(s.dryPeeksLost, s.dryPeeks);
  const overflickPct = share(s.overflicks, s.flicks + s.overflicks);
  const flickPct = share(s.flicks, s.flicks + s.trackings + s.preaims);
  const preaimPct = share(s.preaims, s.flicks + s.trackings + s.preaims);
  return [
    {
      key: "crosshair", label: "Celownik od głowy", value: s.crosshairMedianDeg, unit: "°",
      threshold: "≤ 6° dobrze, > 12° źle", status: lower(s.crosshairMedianDeg, 6, 12),
      samples: s.crosshairSamples, moments: "crosshair",
      hint: "Kąt między celownikiem a głową wroga w chwili, gdy wróg stał się widoczny (mediana).",
    },
    {
      key: "reaction", label: "Czas reakcji", value: s.reactionMedianMs, unit: "ms",
      threshold: "≤ 300 ms dobrze, > 450 ms źle", status: lower(s.reactionMedianMs, 300, 450),
      samples: s.reactionSamples, moments: "reaction",
      hint: "Od pojawienia się wroga do pierwszego ruchu celownika w jego stronę albo strzału.",
    },
    {
      key: "ttd", label: "Time to damage", value: s.ttdMedianMs, unit: "ms",
      threshold: "≤ 600 ms dobrze, > 900 ms źle", status: lower(s.ttdMedianMs, 600, 900),
      samples: s.ttdSamples, moments: null,
      hint: "Od pojawienia się wroga do pierwszych zadanych mu obrażeń.",
    },
    {
      key: "spray", label: "Kontrola sprayu", value: sprayPct, unit: "%",
      threshold: "≥ 35% dobrze, < 25% źle", status: higher(sprayPct, 35, 25),
      samples: s.sprayBullets, moments: "spray",
      hint: `Trafienia kulami od ${SPRAY_FROM_BULLET}. w seriach, które trafiły wroga (do jego śmierci).`,
    },
    {
      key: "preaim", label: "Trafienia z pre-aimu", value: preaimPct, unit: "%",
      threshold: "≥ 40% dobrze, < 20% źle", status: higher(preaimPct, 40, 20),
      samples: s.flicks + s.trackings + s.preaims, moments: null,
      hint: `Pierwsze trafienie bez dużej korekty (≤ ${PREAIM_DEG}°). Reszta: flick ${flickPct ?? "–"}%, tracking.`,
    },
    {
      key: "overflick", label: "Overflick", value: overflickPct, unit: "%",
      threshold: "≤ 25% dobrze, > 40% źle", status: lower(overflickPct, 25, 40),
      samples: s.flicks + s.overflicks, moments: "overflick",
      hint: `Flick, który minął głowę o co najmniej ${OVERFLICK_DEG}° i wymagał poprawki.`,
    },
    {
      key: "dry_peek", label: "Przegrane suche peeki", value: dryLostPct, unit: "%",
      threshold: "≤ 35% dobrze, > 55% źle", status: lower(dryLostPct, 35, 55),
      samples: s.dryPeeks, moments: "dry_peek",
      hint: `Wyszedłeś bez flasha kolegi (ostatnie ${FLASH_SUPPORT_S} s) na ustawionego wroga i zginąłeś bez odegrania.`,
    },
    {
      key: "noise", label: "Bieg przy wrogu", value: s.noiseEpisodes, unit: "",
      threshold: "0–7 dobrze, > 14 źle", status: lower(s.noiseEpisodes, 7, 14),
      samples: s.noiseEpisodes, moments: "noise",
      hint: `Bieg (kroki słychać) w zasięgu ${HEAR_RANGE} jednostek od wroga, o którym team wiedział. ${s.noiseCostly} skończyło się trafieniem.`,
    },
    {
      key: "jump", label: "Zbędne skoki", value: s.jumpsNearEnemy, unit: "",
      threshold: "0–3 dobrze, > 6 źle", status: lower(s.jumpsNearEnemy, 3, 6),
      samples: s.jumps, moments: "jump",
      hint: `Skoki w zasięgu słuchu wroga (lądowanie słychać). Wszystkich skoków: ${s.jumps}, strzałów w powietrzu: ${s.airShots}.`,
    },
    {
      key: "reload", label: "Reload w złym momencie", value: s.reloadData ? s.badReloads : null, unit: "",
      threshold: "0 dobrze, > 3 źle", status: s.reloadData ? lower(s.badReloads, 0.5, 3) : "none",
      samples: s.reloads, moments: "reload",
      hint: s.reloadData
        ? "Trafiony lub zabity z broni w trakcie przeładowania, gdy w magazynku było jeszcze co najmniej 30% kul."
        : "Brak danych o przeładowaniach dla tego meczu (mecz analizowany przed S9).",
    },
  ];
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function round1(x: number): number {
  return Math.round(x * 10) / 10;
}
