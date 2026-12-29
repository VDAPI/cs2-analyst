/**
 * Tactics (S12): teamplay, economy and positions, from the data already in the
 * DB — kills, damage, bomb events, per-round economy snapshots (RoundPlayer)
 * and the sampled replay frames (RoundTicks). No .dem needed.
 *
 * What it finds, per player:
 * - untraded_death: left a teammate, or used a two-man advantage, to go at an
 *   enemy on his own and died where nobody could get to him or to the killer in
 *   time (walking distance). Holding a spot and losing the duel, joining a
 *   fight that is on, or an even exchange is never one,
 * - missed_trade: a teammate died close by and the player, healthy and free to
 *   act, had the killer in his own sight and didn't shoot. Without map
 *   geometry "he should have gone out" can't be told from holding an angle or
 *   a killer who backed off, so it isn't claimed. The `trades` metric counts
 *   wider: every chance within reach, taken or not,
 * - entry_death: first death of the round as T, alone and untraded,
 * - lurk_death: died far from the team as T before the plant, without impact,
 * - early_rotation: CT left the site that then got planted, on little info,
 * - postplant_death: T, a man up after the plant, left his position to look for a fight,
 * - retake_solo: CT went into the retake alone,
 * - clutch_decision: last alive and chose wrong (no save, no time play),
 * - bad_force: the team forced, lost, and could not full-buy next round,
 * - no_drop: rich player, broke teammate, no drop,
 * - death_with_money: died with a lot of money left unspent,
 * - predictable_position: CT held the same spot round after round and kept dying there,
 * - isolated_aggression (S31): CT alone on a bombsite left the spot to take a
 *   fight and died untraded, leaving the site empty. Staying passive there is
 *   fine (the job is not to give the site away), so only the push is judged.
 *
 * One death gives its victim at most one of these (money aside), so advice
 * never contradicts itself. The most specific situation wins, because its
 * advice says what to do: last alive (clutch) > after the plant (retake,
 * post-plant) > first contact (entry) > lurk > lone CT who pushed > the
 * general "nobody could trade you" > repeated CT spot, which is a habit seen
 * over a half rather than the reason for one death. A missed trade is about
 * the teammate's action, not about the death.
 *
 * Sides are per round (per half, see CLAUDE.md): read from the frames' team,
 * falling back to the regulation halves when a round has no frames. Every
 * judgement uses what the player could know: a teammate's death within
 * earshot, the team's own spotting (`spottedBy`) for rotations, the money on
 * the scoreboard for economy.
 *
 * Pure module (no DB), covered by `npm run test:tactics`.
 */

import { FULL_BUY_GEAR, lossBonusAfter, RIFLE_PRICE } from "./money";
import { NavGrid } from "./nav";
import { distToSite, mergeSites, siteCentresFromPlants, siteOfPlace, zoneOf, type SiteCentres } from "./sites";

/** Bump when detection or summary numbers change; stored rows are recomputed. */
export const TACTICS_VERSION = 11;

/** A kill of the killer within this many seconds trades the death. */
export const TRADE_WINDOW_S = 3;
/** Walking distance a teammate covers in the trade window plus the seconds the killer stays around (≈ 4 s of running). */
export const TRADE_REACH = 1000;
/** On foot this close a teammate still arrives inside the trade window (3 s of running). */
export const TRADE_RUN = 750;
/** This close in a straight line a teammate counts as near: he may see the fight across a gap or a window, whatever the walk. */
export const TRADE_RANGE = 700;
/** A route learned from one match can be this much longer than the real one: up to here "too far" is not certain. */
export const REACH_MARGIN = 1.1;
/** A teammate dying this close is heard and is the player's trade to take. */
export const MISSED_TRADE_RANGE = 900;
/** The killer dead within this many seconds: the team answered, only later. */
export const LATE_TRADE_S = 5;
/** Below this health going out for a trade is not worth the second death. */
export const TRADE_MIN_HP = 20;
/** Flash left at the kill that takes the trade away. */
export const TRADE_BLIND_S = 0.5;
/** The killer's next kill within this many seconds is the price of the missed trade. */
export const NEXT_KILL_S = 8;
/** A teammate who died this shortly before, this close: they fought together (or he was trading him). */
export const FOUGHT_TOGETHER_S = 4;
export const FOUGHT_TOGETHER_RANGE = 1000;
/** Missed-trade finding: below this health one rifle hit kills, so staying back is a fair choice. */
export const TRADE_FINDING_HP = 40;
/** The killer in the player's own sight for this long (the game refreshes spotting twice a second), and no shot. */
export const TRADE_SEEN_S = 0.5;
/** Around the kill: a grenade thrown or an enemy killed then had him busy; so does another enemy this close. */
export const TRADE_BUSY_S = 2;
export const TRADE_BUSY_RANGE = 500;
/** He got the killer himself, only later: he waited for his moment. */
export const OWN_ANSWER_S = 8;
/** With fewer players left (the victim included) nobody has a partner to stay with. */
export const UNTRADED_MIN_ALIVE = 3;
/** What the player did in the last seconds before the death decides whether he went there himself. */
export const WENT_S = 5;
export const WENT_MOVED = 300;
/** Closing in on the killer at least this much, and twice as much as the killer on him. */
export const WENT_CLOSER = 150;
/** With this many players more the team only loses by dying one at a time. */
export const CLEAR_ADVANTAGE = 2;
/** With this many players more in a round the team won, one death cost nothing but the gear. */
export const SAFE_LEAD = 3;
/** A teammate who fell this shortly before, this close: the player had not left his team, it had just fallen apart. */
export const FELL_WITH_S = 15;
export const FELL_WITH_RANGE = 1200;
/** A teammate dead this recently: the fight is on and going in is joining it. */
export const FIGHT_ON_S = 10;
/** A kill this shortly before the death: at worst an even exchange. */
export const EXCHANGE_S = 5;
/** With this much of the round gone a T has no time to wait for anybody. */
export const OUT_OF_TIME_S = 100;
/** Entry with a teammate this close has someone to trade it. */
export const ENTRY_SUPPORT = 500;
/** Two teammates within TRADE_RUN: they came as a group. */
export const ENTRY_GROUP = 2;
/** The team is still running out of spawn: a long shot across the map is not an entry. */
export const ENTRY_MIN_S = 8;
/** T this far from every teammate is lurking. */
export const LURK_RANGE = 1800;
/** With fewer players left (the lurker included) everyone is on his own: that is not a lurk. */
export const LURK_MIN_ALIVE = 3;
/** Deaths this soon after the plant are still the fight for the site. */
export const AFTER_PLANT_S = 5;
/** Moving this far in the last seconds before the death = went looking for the fight. */
export const POSTPLANT_MOVED = 300;
export const POSTPLANT_MOVE_S = 4;
/** With less time than this to the explosion a CT is running away, not retaking. */
export const RETAKE_MIN_LEFT_S = 10;
/** Clutch "save": alone from less than this before the explosion, and for long enough to decide. */
export const SAVE_LEFT_S = 10;
export const SAVE_MIN_SOLO_S = 3;
/** Clutch "time": alone long enough to hide, and moved out instead. */
export const TIME_MIN_SOLO_S = 4;
/** In a 1v1 taking the duel is a fair choice; against more enemies the clock is worth more. */
export const TIME_MIN_ENEMIES = 2;
export const TIME_MOVED = 200;
export const TIME_MOVE_S = 3;
/** A defuse takes at least this long: a T dying later than that before it finished had to come out. */
export const DEFUSE_S = 5;
/** CTs this far apart in a retake are not going in together. */
export const RETAKE_GROUP_RANGE = 1000;
export const BOMB_TIMER_S = 40;
/** CT setup spot = position this long after freeze end. */
export const ANCHOR_DELAY_S = 20;
/** Two setup spots this close are the same spot. */
export const SAME_SPOT = 350;
/** Setup spot this close to the plant = the player was holding that site. */
export const SITE_RANGE = 1000;
/** At the plant the player was this far from it = rotated away. */
export const ROTATED_AWAY = 1500;
/** Moving this far from the setup spot = left the spot. */
export const LEFT_SPOT = 600;
/** Enemies the team saw in this window before leaving count as info. */
export const INFO_WINDOW_S = 10;
/** Leaving the site earlier than this before the plant is a change of setup, not the rotation that cost the site. */
export const ROTATION_MAX_BEFORE_S = 20;
/** Seeing at least this many enemies justifies a rotation. */
export const ROTATE_INFO_ENEMIES = 3;
/** Rival report only (`team/antistrat.ts`); everything else uses `FULL_BUY_GEAR` per side. */
export const FULL_BUY_EQUIP = 4000;
/** Unspent money that should have become utility / armour. */
export const UNSPENT_MONEY = 3000;
/** In the last round of a half all money goes; more than this left is wasted. */
export const LAST_ROUND_UNSPENT = 1500;
/** A CT setup spot this far from every teammate is isolated (as roles.ts ISOLATED_RANGE). */
export const ISOLATED_SPOT = 1200;
/** Dying this much farther from the site than the setup spot = pushed out of the site. */
export const PUSHED_OUT = 300;
/** Coming this much closer to the other site = rotating, not pushing. */
export const ROTATED_CLOSER = 800;
/** On the bombsite itself, when the map has no callouts to say so. */
export const ON_SITE = 500;
/** One death on the usual spot proves nothing; from this many the enemy is waiting for it. */
export const PREDICTABLE_DEATHS = 2;

type Side = "CT" | "T";

// ─── Inputs ──────────────────────────────────────────────

export interface TacticsFramePlayer {
  steamId: string;
  team: Side;
  x: number;
  y: number;
  z: number;
  velX: number;
  velY: number;
  isAlive: boolean;
  health?: number;
  /** Full length of the last flash (s), constant until the next one. */
  flashDuration?: number;
  /** Item in hand, when the frames have it. */
  weapon?: string;
  /** Who can see this player; undefined when the round has no spotting data. */
  spottedBy?: string[];
}

export interface TacticsFrame {
  tick: number;
  players: TacticsFramePlayer[];
}

export interface TacticsRound {
  number: number;
  startTick: number;
  endTick: number;
  winner: Side;
  winReason: string;
  /** Team scores after the round (teamA = side the team finished on is CT). */
  ctScore: number;
  tScore: number;
  frames: TacticsFrame[];
}

export interface TacticsKill {
  tick: number;
  roundNumber: number;
  attackerSteamId: string;
  victimSteamId: string;
  attackerPosX: number;
  attackerPosY: number;
  attackerPosZ: number;
  victimPosX: number;
  victimPosY: number;
  victimPosZ: number;
  /** Normalised weapon name (Kill.weapon); role detection counts AWP kills with it. */
  weapon?: string;
  throughSmoke?: boolean;
}

export interface TacticsDamage {
  tick: number;
  roundNumber: number;
  attackerSteamId: string | null;
  victimSteamId: string;
}

/** A `weapon_fire`: guns, knives and grenades alike. */
export interface TacticsShot {
  tick: number;
  roundNumber: number;
  steamId: string;
  weapon: string;
}

export interface TacticsReload {
  tick: number;
  roundNumber: number;
  steamId: string;
}

/** A smoke, from the tick it opened. */
export interface TacticsSmoke {
  tick: number;
  roundNumber: number;
  x: number;
  y: number;
  z: number;
}

export interface TacticsBomb {
  tick: number;
  roundNumber: number;
  type: string;
  playerSteamId: string;
  posX: number;
  posY: number;
  posZ: number;
  site: string | null;
}

/** Money and equipment after buying (RoundPlayer). */
export interface TacticsEcon {
  roundNumber: number;
  steamId: string;
  equipValue: number;
  money: number;
}

export interface TacticsPlayer {
  steamId: string;
  name: string;
  /** Side the player finished the match on (MatchPlayer.team). */
  team: Side;
}

export interface TacticsInput {
  tickRate: number;
  rounds: TacticsRound[];
  kills: TacticsKill[];
  damages: TacticsDamage[];
  bombs: TacticsBomb[];
  economy: TacticsEcon[];
  players: TacticsPlayer[];
  /** Shots, reloads and smokes excuse a missed trade; without them only the rest is checked. */
  shots?: TacticsShot[];
  reloads?: TacticsReload[];
  smokes?: TacticsSmoke[];
  /** Walking distances from the whole match; built from `rounds` when absent. */
  nav?: NavGrid;
  /**
   * Rounds in the whole match, when `rounds` is only part of it (the norms'
   * per-side runs); the regulation-half fallback for rounds without frames
   * needs it. Defaults to the last round's number.
   */
  totalRounds?: number;
}

// ─── Outputs ─────────────────────────────────────────────

export type TacticsMomentType =
  | "untraded_death"
  | "missed_trade"
  | "entry_death"
  | "lurk_death"
  | "early_rotation"
  | "postplant_death"
  | "retake_solo"
  | "clutch_decision"
  | "bad_force"
  | "no_drop"
  | "death_with_money"
  | "predictable_position"
  | "isolated_aggression";

export interface TacticsValue {
  label: string;
  value: number;
  unit: string;
  ref?: number;
}

export interface TacticsMoment {
  type: TacticsMomentType;
  /** Sub-case that changes the advice (clutch: "save" | "time"; money: "underbuy" | …). */
  variant?: string;
  roundNumber: number;
  tick: number;
  /** Seconds since round start (freeze time included). */
  roundTime: number;
  /** The main number of the moment, see `values[0]`. */
  value: number;
  values: TacticsValue[];
  /** Short facts in Polish. */
  detail: string;
  /** Did it cost something directly (a death, a free kill for the enemy, money)? */
  costly: boolean;
  /** The player's side lost the round. */
  lost: boolean;
  /** The enemy the moment is about (killer), if any. */
  enemy?: string;
  /** Missed trade: seconds until the killer killed another teammate, when within NEXT_KILL_S. */
  nextKillS?: number;
}

export interface PlayerTactics {
  steamId: string;
  rounds: number;
  deaths: number;
  tradedDeaths: number;
  /** Untraded deaths where no living teammate could have got there in time. */
  isolatedDeaths: number;
  /** Trades made, plus the teammates' deaths he was free and close enough to answer (the missed trades and failed tries). */
  tradeChances: number;
  tradesMade: number;
  openingDuels: number;
  openingWins: number;
  /** CT rounds with a setup spot, in halves with enough of them. */
  anchorRounds: number;
  /** …of which at the player's most used spot. */
  sameSpotRounds: number;
  forceRounds: number;
  badForces: number;
  moments: TacticsMoment[];
}

// ─── Helpers ─────────────────────────────────────────────

interface Vec {
  x: number;
  y: number;
  z: number;
}

export const dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const r1 = (v: number) => Math.round(v * 10) / 10;
const other = (s: Side): Side => (s === "CT" ? "T" : "CT");

/** Regulation half (0, 1) or overtime half (2, 3, …) of a round, MR12 / MR3. */
export function halfOf(round: number): number {
  if (round <= 12) return 0;
  if (round <= 24) return 1;
  return 2 + Math.floor((round - 25) / 3);
}

/** Last round of its half: money resets after it. */
export function isLastOfHalf(round: number): boolean {
  return round === 12 || round === 24 || (round > 24 && (round - 24) % 3 === 0);
}

/** One step of the loss bonus (1 → $1400 … 5+ → $3400). What a given round pays: `lossBonusAfter` in money.ts. */
export function lossBonus(streak: number): number {
  return Math.min(1400 + 500 * Math.max(0, streak - 1), 3400);
}

function frameAt(frames: TacticsFrame[], tick: number): TacticsFrame | null {
  if (frames.length === 0) return null;
  let lo = 0;
  let hi = frames.length - 1;
  if (tick <= frames[0].tick) return frames[0];
  if (tick >= frames[hi].tick) return frames[hi];
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].tick <= tick) lo = mid;
    else hi = mid;
  }
  return tick - frames[lo].tick <= frames[hi].tick - tick ? frames[lo] : frames[hi];
}

/**
 * Fastest a player really moves (knife run ≈ 250 u/s, plus some slack). The
 * respawn teleport at round start reports thousands of u/s in the first
 * frames of freeze time; counting it as "moving" put freeze end ~20 s early,
 * so defaults and setups were read in spawn.
 */
export const MAX_PLAYER_SPEED = 400;

/** First frame where anyone moves: freeze time is over. */
export function freezeEndTick(round: Pick<TacticsRound, "startTick" | "frames">, tickRate: number): number {
  for (const f of round.frames) {
    if (
      f.players.some((p) => {
        const v = Math.hypot(p.velX, p.velY);
        return p.isAlive && v > 1 && v <= MAX_PLAYER_SPEED;
      })
    )
      return f.tick;
  }
  return round.startTick + 15 * tickRate;
}

/**
 * Every player's side in one round: frames first, then the regulation halves
 * (unknown in overtime matches). `finalSide` = the side each player finished on.
 */
export function roundSides(
  r: Pick<TacticsRound, "number" | "frames">,
  finalSide: Map<string, Side>,
  totalRounds: number
): Map<string, Side> {
  const sides = new Map<string, Side>();
  for (const f of r.frames) {
    for (const p of f.players) if (!sides.has(p.steamId)) sides.set(p.steamId, p.team);
    if (sides.size >= finalSide.size) break;
  }
  if (totalRounds <= 24) {
    for (const [id, team] of finalSide) {
      if (!sides.has(id)) sides.set(id, r.number <= 12 && totalRounds > 12 ? other(team) : team);
    }
  }
  return sides;
}

/** Seconds of the last flash still left at a tick (0 without flash data). */
export function blindLeft(frames: TacticsFrame[], steamId: string, tick: number, tickRate: number): number {
  const now = frameAt(frames, tick);
  if (!now) return 0;
  const flash = (f: TacticsFrame) => f.players.find((p) => p.steamId === steamId)?.flashDuration ?? 0;
  const length = flash(now);
  if (length <= 0) return 0;
  // The value stays after the flash is over, so its age is what counts: walk back to where it appeared.
  let start = now.tick;
  for (let i = frames.indexOf(now) - 1; i >= 0; i--) {
    if (Math.abs(flash(frames[i]) - length) >= 0.02 || (tick - frames[i].tick) / tickRate > length) break;
    start = frames[i].tick;
  }
  return Math.max(0, length - (tick - start) / tickRate);
}

const SMOKE_RADIUS = 140;
const SMOKE_S = 18;

/** Was there an open smoke on the line between two positions (top view, same floor)? */
export function smokeBetween(smokes: TacticsSmoke[], a: Vec, b: Vec, tick: number, tickRate: number): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy || 1;
  return smokes.some((s) => {
    if (tick < s.tick || tick > s.tick + SMOKE_S * tickRate) return false;
    if (Math.abs(s.z - (a.z + b.z) / 2) > 250) return false;
    const t = Math.max(0, Math.min(1, ((s.x - a.x) * dx + (s.y - a.y) * dy) / len2));
    return Math.hypot(a.x + t * dx - s.x, a.y + t * dy - s.y) < SMOKE_RADIUS;
  });
}

const GRENADE = /grenade|molotov|inferno|flashbang|decoy/i;
const KNIFE = /knife|bayonet/i;
/** In hand: a grenade or the bomb, so there is no gun to answer with. */
const NO_GUN = /grenade|molotov|flashbang|decoy|c4/i;

/** Nearest frame to a tick (binary search over frames sorted by tick). */
export { frameAt };

// ─── Analysis ────────────────────────────────────────────

interface RoundCtx {
  round: TacticsRound;
  kills: TacticsKill[];
  plant: TacticsBomb | null;
  freezeEnd: number;
  sideOf: Map<string, Side>;
  roster: Record<Side, string[]>;
  /** steamId → tick of death in this round. */
  deathTick: Map<string, number>;
  shots: TacticsShot[];
  reloads: TacticsReload[];
  smokes: TacticsSmoke[];
  damages: TacticsDamage[];
}

/** Findings about the player's own death; a death gets at most one of them (order: see the file header). */
const VICTIM_TYPES: ReadonlySet<TacticsMomentType> = new Set([
  "clutch_decision", "retake_solo", "postplant_death", "entry_death", "lurk_death", "isolated_aggression", "untraded_death",
]);

/** Can a player get somewhere within a walking distance? "unknown" never becomes a finding. */
type Reach = "yes" | "no" | "unknown";

const groupByRound = <T extends { roundNumber: number }>(rows: T[] | undefined): Map<number, T[]> => {
  const out = new Map<number, T[]>();
  for (const r of rows ?? []) {
    const list = out.get(r.roundNumber);
    if (list) list.push(r);
    else out.set(r.roundNumber, [r]);
  }
  return out;
};

function emptyPlayer(steamId: string): PlayerTactics {
  return {
    steamId,
    rounds: 0,
    deaths: 0,
    tradedDeaths: 0,
    isolatedDeaths: 0,
    tradeChances: 0,
    tradesMade: 0,
    openingDuels: 0,
    openingWins: 0,
    anchorRounds: 0,
    sameSpotRounds: 0,
    forceRounds: 0,
    badForces: 0,
    moments: [],
  };
}

export interface TacticsOptions {
  /** Bombsite centres of the map (sites.ts, from callouts); this match's plants fill in a missing one. */
  sites?: SiteCentres;
  /** Callout of a position, to tell the bombsite itself from the ground around it. */
  placeOf?: (p: Vec) => string | null;
}

export function analyzeTactics(input: TacticsInput, opts: TacticsOptions = {}): PlayerTactics[] {
  const { tickRate } = input;
  const sites = mergeSites(opts.sites, siteCentresFromPlants(input.bombs));
  const out = new Map<string, PlayerTactics>(input.players.map((p) => [p.steamId, emptyPlayer(p.steamId)]));
  const nameOf = new Map(input.players.map((p) => [p.steamId, p.name]));
  const finalSide = new Map(input.players.map((p) => [p.steamId, p.team]));
  const rounds = [...input.rounds].sort((a, b) => a.number - b.number);
  const totalRounds = input.totalRounds ?? rounds.at(-1)?.number ?? 0;
  const push = (steamId: string, m: TacticsMoment) => out.get(steamId)?.moments.push(m);
  const roundTime = (r: TacticsRound, tick: number) => r1((tick - r.startTick) / tickRate);
  const seconds = (ticks: number) => r1(ticks / tickRate);

  const killsBy = groupByRound(input.kills);
  const damagesBy = groupByRound(input.damages);
  const shotsBy = groupByRound(input.shots);
  const reloadsBy = groupByRound(input.reloads);
  const smokesBy = groupByRound(input.smokes);
  const nav = input.nav ?? new NavGrid(rounds, tickRate);
  const econBy = new Map<number, Map<string, TacticsEcon>>();
  for (const e of input.economy) {
    const m = econBy.get(e.roundNumber) ?? new Map<string, TacticsEcon>();
    m.set(e.steamId, e);
    econBy.set(e.roundNumber, m);
  }

  const sidesFor = (r: TacticsRound) => roundSides(r, finalSide, totalRounds);

  const ctxs: RoundCtx[] = rounds.map((round) => {
    const sideOf = sidesFor(round);
    const roster: Record<Side, string[]> = { CT: [], T: [] };
    // A coach is listed as a player, but he is only there in freeze time: he
    // can't trade, clutch, take a drop or be "the nearest teammate".
    const freezeEnd = freezeEndTick(round, tickRate);
    const played = new Set<string>();
    for (const f of round.frames) if (f.tick > freezeEnd) for (const p of f.players) if (p.isAlive) played.add(p.steamId);
    for (const [id, side] of sideOf) if (out.has(id) && (played.size === 0 || played.has(id))) roster[side].push(id);
    // Exit frags after the round end (savers hunted) are not part of the round's play.
    const kills = (killsBy.get(round.number) ?? [])
      .filter((k) => k.tick <= round.endTick)
      .filter((k) => {
        const a = sideOf.get(k.attackerSteamId);
        const v = sideOf.get(k.victimSteamId);
        return a != null && v != null && a !== v && out.has(k.attackerSteamId) && out.has(k.victimSteamId);
      })
      .sort((a, b) => a.tick - b.tick);
    const deathTick = new Map<string, number>();
    for (const k of (killsBy.get(round.number) ?? []).sort((a, b) => a.tick - b.tick)) {
      if (!deathTick.has(k.victimSteamId)) deathTick.set(k.victimSteamId, k.tick);
    }
    const plant =
      input.bombs
        .filter((b) => b.roundNumber === round.number && b.type === "PLANTED")
        .sort((a, b) => a.tick - b.tick)[0] ?? null;
    const n = round.number;
    return {
      round, kills, plant, freezeEnd, sideOf, roster, deathTick,
      shots: shotsBy.get(n) ?? [], reloads: reloadsBy.get(n) ?? [], smokes: smokesBy.get(n) ?? [], damages: damagesBy.get(n) ?? [],
    };
  });

  const alive = (c: RoundCtx, id: string, tick: number) => {
    const d = c.deathTick.get(id);
    if (d != null) return d > tick;
    // No death stored: he still has to be there (a player who left the server is not).
    return c.round.frames.length === 0 || frameAt(c.round.frames, tick)!.players.some((p) => p.steamId === id && p.isAlive);
  };
  const aliveOn = (c: RoundCtx, side: Side, tick: number, except?: string) =>
    c.roster[side].filter((id) => id !== except && alive(c, id, tick));
  const playerAt = (c: RoundCtx, id: string, tick: number): TacticsFramePlayer | null =>
    frameAt(c.round.frames, tick)?.players.find((q) => q.steamId === id) ?? null;
  const posAt = (c: RoundCtx, id: string, tick: number): Vec | null => {
    const p = playerAt(c, id, tick);
    return p ? { x: p.x, y: p.y, z: p.z } : null;
  };
  /** How far (top view) the player moved himself in the seconds before a tick; 0 when unknown. */
  const movedIn = (c: RoundCtx, id: string, tick: number, sec: number): number => {
    const from = posAt(c, id, tick - sec * tickRate);
    const to = posAt(c, id, tick);
    return from && to ? Math.hypot(from.x - to.x, from.y - to.y) : 0;
  };
  const reach = (from: Vec, to: Vec, limit = TRADE_REACH): Reach => {
    // A walk is never shorter than the straight line, so this needs no route.
    if (dist(from, to) > limit) return "no";
    const d = nav.route(from, to, limit * REACH_MARGIN);
    if (d !== null && d <= limit) return "yes";
    return d === Infinity && dist(from, to) >= TRADE_RANGE ? "no" : "unknown";
  };
  const killedWithin = (c: RoundCtx, id: string, tick: number, before: number, after = 0) =>
    c.kills.some((q) => q.attackerSteamId === id && q.tick >= tick - before * tickRate && q.tick <= tick + after * tickRate);

  /**
   * Why the player's untraded death is his own doing: he walked at the enemy
   * (not the enemy at him) and either left a teammate who was in reach
   * seconds before ("left"), or his team was CLEAR_ADVANTAGE up and had no
   * need for a duel ("up"). Null when neither: then the death is a lost duel.
   */
  const wentAlone = (c: RoundCtx, id: string, side: Side, k: TacticsKill, pos: Vec, mates: string[]): "left" | "up" | null => {
    if (mates.length + 1 < UNTRADED_MIN_ALIVE) return null;
    if (side === "T" && k.tick - c.freezeEnd >= OUT_OF_TIME_S * tickRate) return null;
    if (killedWithin(c, id, k.tick, EXCHANGE_S)) return null;
    if (c.kills.some((q) => q.tick < k.tick && q.tick >= k.tick - FIGHT_ON_S * tickRate && c.sideOf.get(q.victimSteamId) === side)) return null;
    const before = k.tick - WENT_S * tickRate;
    const from = posAt(c, id, before);
    const enemyFrom = posAt(c, k.attackerSteamId, before);
    if (!from || !enemyFrom || before < c.freezeEnd) return null;
    const killerPos = { x: k.attackerPosX, y: k.attackerPosY, z: k.attackerPosZ };
    const closer = dist(from, killerPos) - dist(pos, killerPos);
    const came = dist(enemyFrom, pos) - dist(killerPos, pos);
    if (movedIn(c, id, k.tick, WENT_S) < WENT_MOVED || closer < WENT_CLOSER || closer < 2 * came) return null;
    // Everyone's way has to be known: a teammate who might have been there in time clears it.
    const late = (m: string) => {
      const p = posAt(c, m, k.tick);
      return p != null && reach(p, pos, TRADE_RUN) === "no" && reach(p, killerPos, TRADE_RUN) === "no";
    };
    if (!mates.every(late)) return null;
    if (mates.length + 1 - aliveOn(c, other(side), k.tick - 1).length >= CLEAR_ADVANTAGE) return "up";
    const left = mates.some((m) => {
      const then = posAt(c, m, before);
      const now = posAt(c, m, k.tick);
      return then != null && now != null && dist(then, from) <= TRADE_REACH && dist(now, pos) - dist(now, from) >= WENT_MOVED;
    });
    return left ? "left" : null;
  };

  /** Someone of the player's side fell next to him just before he did. */
  const foughtTogether = (c: RoundCtx, id: string, side: Side, tick: number, pos: Vec, sec = FOUGHT_TOGETHER_S, range = FOUGHT_TOGETHER_RANGE) =>
    c.kills.some(
      (q) =>
        q.victimSteamId !== id &&
        c.sideOf.get(q.victimSteamId) === side &&
        q.tick <= tick &&
        q.tick >= tick - sec * tickRate &&
        dist({ x: q.victimPosX, y: q.victimPosY, z: q.victimPosZ }, pos) <= range
    );
  /** A CT who died before the plant about where he set up, on a bombsite: he was holding it, which is his job. */
  const heldSite = (c: RoundCtx, id: string, tick: number, pos: Vec): boolean => {
    if (c.plant && c.plant.tick <= tick) return false;
    const zone = zoneOf(pos, opts.placeOf?.(pos), sites);
    if (zone !== "A" && zone !== "B") return false;
    const setup = posAt(c, id, Math.min(tick, c.freezeEnd + ANCHOR_DELAY_S * tickRate));
    return setup != null && dist(setup, pos) <= LEFT_SPOT;
  };
  /** Was `killer` killed by `side` within `sec` after `tick`? */
  const tradedBy = (c: RoundCtx, killer: string, side: Side, tick: number, sec = TRADE_WINDOW_S) =>
    c.kills.find(
      (k) =>
        k.victimSteamId === killer &&
        c.sideOf.get(k.attackerSteamId) === side &&
        k.tick > tick &&
        k.tick <= tick + sec * tickRate
    ) ?? null;

  /**
   * Did the player have a real chance to answer the kill `k`?
   * - "none": no, whatever he did: the killer out of reach (or nobody knows),
   *   too hurt, blind, killed through a smoke or with a grenade, under fire
   *   or reloading himself, or the team answered within LATE_TRADE_S,
   * - "tried": he could and he fought in the window (shot, hit the killer, died trying),
   * - "missed": he could and did nothing.
   */
  const tradeChance = (c: RoundCtx, mate: string, k: TacticsKill, side: Side): "none" | "tried" | "missed" => {
    const me = playerAt(c, mate, k.tick);
    if (!me) return "none";
    const within = (tick: number, from: number, to: number) => tick >= k.tick + from * tickRate && tick <= k.tick + to * tickRate;
    const victimPos = { x: k.victimPosX, y: k.victimPosY, z: k.victimPosZ };
    const killerPos = { x: k.attackerPosX, y: k.attackerPosY, z: k.attackerPosZ };
    if ((me.health ?? 100) < TRADE_MIN_HP) return "none";
    if (blindLeft(c.round.frames, mate, k.tick, tickRate) >= TRADE_BLIND_S) return "none";
    if (k.throughSmoke || GRENADE.test(k.weapon ?? "")) return "none";
    if (smokeBetween(c.smokes, killerPos, victimPos, k.tick, tickRate)) return "none";
    if (c.reloads.some((s) => s.steamId === mate && within(s.tick, -2, 0.5))) return "none";
    if (tradedBy(c, k.attackerSteamId, side, k.tick, LATE_TRADE_S)) return "none";
    if (reach(me, killerPos) !== "yes") return "none";
    const fought =
      c.shots.some(
        (s) => s.steamId === mate && !GRENADE.test(s.weapon) && !KNIFE.test(s.weapon) && within(s.tick, -0.5, TRADE_WINDOW_S)
      ) ||
      c.damages.some((d) => d.attackerSteamId === mate && d.victimSteamId === k.attackerSteamId && d.tick > k.tick && within(d.tick, 0, TRADE_WINDOW_S)) ||
      (c.deathTick.get(mate) ?? Infinity) <= k.tick + TRADE_WINDOW_S * tickRate;
    if (fought) return "tried";
    if (c.damages.some((d) => d.victimSteamId === mate && d.attackerSteamId != null && within(d.tick, -1, TRADE_WINDOW_S))) return "none";
    return "missed";
  };

  /**
   * A missed chance (see `tradeChance`) nobody has to defend: for how many
   * seconds of the trade window he had the killer in his own sight and didn't
   * shoot. Null when it was a glimpse or something excuses him.
   */
  const sawKiller = (c: RoundCtx, mate: string, k: TacticsKill, side: Side): number | null => {
    const at = playerAt(c, mate, k.tick);
    if (!at || (at.health ?? 100) < TRADE_FINDING_HP) return null;
    // The last one alive has nobody to play with: when to fight is his call.
    if (aliveOn(c, side, k.tick).length < 2) return null;
    // Fighting somebody else just now, or he got the killer himself a moment later.
    if (killedWithin(c, mate, k.tick, TRADE_BUSY_S, OWN_ANSWER_S)) return null;
    // A grenade or the bomb in his hands.
    if (NO_GUN.test(at.weapon ?? "")) return null;
    if (c.shots.some((s) => s.steamId === mate && GRENADE.test(s.weapon) && Math.abs(s.tick - k.tick) <= TRADE_BUSY_S * tickRate)) return null;
    let seen = 0;
    let prev = k.tick;
    for (const f of c.round.frames) {
      if (f.tick <= k.tick) continue;
      if (f.tick > k.tick + TRADE_WINDOW_S * tickRate) break;
      const dt = Math.min(0.25, (f.tick - prev) / tickRate);
      prev = f.tick;
      const me = f.players.find((p) => p.steamId === mate);
      if (!me) continue;
      for (const p of f.players) {
        if (!p.isAlive || c.sideOf.get(p.steamId) === side) continue;
        const inSight = p.spottedBy?.includes(mate) === true;
        if (p.steamId === k.attackerSteamId) seen += inSight ? dt : 0;
        else if (inSight || dist(p, me) <= TRADE_BUSY_RANGE) return null; // a second enemy to deal with
      }
    }
    for (let s = 1; s <= TRADE_WINDOW_S; s++) {
      if (blindLeft(c.round.frames, mate, k.tick + s * tickRate, tickRate) >= TRADE_BLIND_S) return null;
    }
    return seen >= TRADE_SEEN_S ? r1(seen) : null;
  };

  /**
   * S31: a CT alone on a bombsite (setup spot ANCHOR_DELAY_S after freeze end,
   * no teammate within ISOLATED_SPOT) who died before the plant away from
   * that spot and farther from the site than he stood: he went for a fight
   * instead of holding. Null when the death doesn't fit.
   */
  const isolatedPush = (c: RoundCtx, id: string, deathTick: number, deathPos: Vec) => {
    if (c.plant && c.plant.tick <= deathTick) return null;
    const setupTick = c.freezeEnd + ANCHOR_DELAY_S * tickRate;
    if (setupTick >= deathTick) return null;
    const f = frameAt(c.round.frames, setupTick);
    if (!f || Math.abs(f.tick - setupTick) > tickRate) return null;
    const me = f.players.find((p) => p.steamId === id && p.isAlive);
    if (!me) return null;
    const site = zoneOf(me, null, sites);
    if (site !== "A" && site !== "B") return null;
    let mate = Infinity;
    for (const q of f.players) {
      if (q.steamId !== id && q.isAlive && c.sideOf.get(q.steamId) === "CT") mate = Math.min(mate, dist(me, q));
    }
    if (mate < ISOLATED_SPOT) return null;
    const out = dist(me, deathPos);
    const setupToSite = distToSite(me, site, sites);
    const deathToSite = distToSite(deathPos, site, sites);
    if (out < LEFT_SPOT || setupToSite == null || deathToSite == null || deathToSite < setupToSite + PUSHED_OUT) return null;
    const otherSite = site === "A" ? "B" : "A";
    const deathZone = zoneOf(deathPos, null, sites);
    if (deathZone === otherSite) return null; // rotated to the other site
    const setupToOther = distToSite(me, otherSite, sites);
    const deathToOther = distToSite(deathPos, otherSite, sites);
    if (setupToOther != null && deathToOther != null && setupToOther - deathToOther > ROTATED_CLOSER) return null; // on his way there
    // Fighting on the bombsite itself is defending it, wherever on it he stood.
    if (opts.placeOf ? siteOfPlace(opts.placeOf(deathPos)) === site : deathToSite <= ON_SITE) return null;
    // Somebody else of the team holding the site: it was not left empty.
    const at = frameAt(c.round.frames, deathTick);
    const empty = !(at?.players ?? []).some(
      (q) => q.steamId !== id && q.isAlive && c.sideOf.get(q.steamId) === "CT" && zoneOf(q, null, sites) === site
    );
    if (!empty) return null;
    return { site, out: Math.round(out), mate: Number.isFinite(mate) ? Math.round(mate) : 0 };
  };

  for (const c of ctxs) {
    const { round } = c;
    for (const id of [...c.roster.CT, ...c.roster.T]) out.get(id)!.rounds++;

    const opening = c.kills[0];
    if (opening) {
      out.get(opening.attackerSteamId)!.openingDuels++;
      out.get(opening.attackerSteamId)!.openingWins++;
      out.get(opening.victimSteamId)!.openingDuels++;
    }

    const killsOf = (id: string, before: number) => c.kills.filter((k) => k.attackerSteamId === id && k.tick < before).length;
    const lostBy = (side: Side) => round.winner !== side;

    for (const k of c.kills) {
      const victim = k.victimSteamId;
      const killer = k.attackerSteamId;
      const side = c.sideOf.get(victim)!;
      const stats = out.get(victim)!;
      stats.deaths++;
      const trade = tradedBy(c, killer, side, k.tick);
      if (trade) stats.tradedDeaths++;
      const mates = aliveOn(c, side, k.tick, victim);
      const victimPos = posAt(c, victim, k.tick) ?? { x: k.victimPosX, y: k.victimPosY, z: k.victimPosZ };
      const killerPos = { x: k.attackerPosX, y: k.attackerPosY, z: k.attackerPosZ };
      const mateDist = mates
        .map((id) => ({ id, pos: posAt(c, id, k.tick) }))
        .filter((m): m is { id: string; pos: Vec } => m.pos != null)
        .map((m) => ({ id: m.id, d: dist(m.pos, victimPos) }))
        .sort((a, b) => a.d - b.d);
      const nearest = mateDist[0] ?? null;

      // ── Missed trade: the nearest teammate in earshot did nothing about a killer within reach ──
      if (nearest && nearest.d <= MISSED_TRADE_RANGE) {
        const mate = nearest.id;
        const mateStats = out.get(mate)!;
        if (trade?.attackerSteamId === mate) {
          mateStats.tradeChances++;
          mateStats.tradesMade++;
        } else if (!trade) {
          const chance = tradeChance(c, mate, k, side);
          if (chance !== "none") mateStats.tradeChances++;
          const seen = chance === "missed" ? sawKiller(c, mate, k, side) : null;
          if (seen !== null) {
            const matePos = posAt(c, mate, k.tick)!;
            const next = c.kills.filter(
              (q) => q.attackerSteamId === killer && q.tick > k.tick && c.sideOf.get(q.victimSteamId) === side
            );
            const nextS = next.length > 0 ? seconds(next[0].tick - k.tick) : null;
            const walk = Math.round(nav.route(matePos, killerPos, TRADE_REACH) ?? dist(matePos, killerPos));
            push(mate, {
              type: "missed_trade",
              roundNumber: round.number,
              tick: k.tick,
              roundTime: roundTime(round, k.tick),
              value: Math.round(nearest.d),
              values: [
                { label: "Do kolegi", value: Math.round(nearest.d), unit: "u", ref: MISSED_TRADE_RANGE },
                { label: "Droga do zabójcy", value: walk, unit: "u", ref: TRADE_REACH },
                { label: "Zabójca na widoku", value: seen, unit: "s" },
              ],
              detail:
                `${nameOf.get(victim) ?? "kolega"} zginął ${Math.round(nearest.d)} u od ciebie, ` +
                `zabójcę miałeś na widoku przez ${seen} s i nie strzeliłeś` +
                (nextS != null && nextS <= NEXT_KILL_S
                  ? `, a on po ${nextS} s zabił kolejnego`
                  : next.length > 0
                  ? `, potem zabił jeszcze ${next.length}`
                  : ""),
              costly: next.length > 0,
              lost: lostBy(side),
              enemy: killer,
              ...(nextS != null && nextS <= NEXT_KILL_S ? { nextKillS: nextS } : {}),
            });
          }
        }
      }

      if (trade) continue;
      if (mates.length === 0) continue; // last alive: clutch, judged below
      // Nobody could have answered: every living teammate is certainly too far from him and from the killer.
      const alone =
        mateDist.length > 0 &&
        mates.every((id) => {
          const p = posAt(c, id, k.tick);
          return p != null && reach(p, victimPos) === "no" && reach(p, killerPos) === "no";
        });
      if (alone) stats.isolatedDeaths++;

      const base = {
        roundNumber: round.number,
        tick: k.tick,
        roundTime: roundTime(round, k.tick),
        costly: lostBy(side) || aliveOn(c, side, k.tick - 1).length - aliveOn(c, other(side), k.tick - 1).length < SAFE_LEAD,
        lost: lostBy(side),
        enemy: killer,
      };
      const nearValues: TacticsValue[] = nearest
        ? [{ label: "Najbliższy kolega", value: Math.round(nearest.d), unit: "u", ref: TRADE_RANGE }]
        : [];
      const plant = c.plant && c.plant.tick < k.tick ? c.plant : null;

      if (plant && side === "CT") {
        // Right after the plant it is still the defence of the site; near (or after) the explosion he is running, not retaking.
        const since = (k.tick - plant.tick) / tickRate;
        const retaking = since >= AFTER_PLANT_S && BOMB_TIMER_S - since >= RETAKE_MIN_LEFT_S;
        if (retaking && nearest && nearest.d >= RETAKE_GROUP_RANGE && !foughtTogether(c, victim, side, k.tick, victimPos)) {
          push(victim, {
            ...base,
            type: "retake_solo",
            value: Math.round(nearest.d),
            values: nearValues,
            detail: `retake po plancie: zginąłeś sam, najbliższy CT ${Math.round(nearest.d)} u dalej`,
          });
        }
        continue;
      }
      if (plant && side === "T") {
        const tAlive = aliveOn(c, "T", k.tick - 1).length;
        const ctAlive = aliveOn(c, "CT", k.tick - 1).length;
        const left = BOMB_TIMER_S - (k.tick - plant.tick) / tickRate;
        const moved = movedIn(c, victim, k.tick, POSTPLANT_MOVE_S);
        // Holding a spot and losing the duel is the job; leaving it to look for one, a man up, is the mistake.
        if (
          tAlive > ctAlive && left >= 15 && BOMB_TIMER_S - left >= AFTER_PLANT_S && moved >= POSTPLANT_MOVED &&
          !foughtTogether(c, victim, side, k.tick, victimPos)
        ) {
          push(victim, {
            ...base,
            type: "postplant_death",
            value: Math.round(left),
            values: [
              { label: "Do wybuchu", value: Math.round(left), unit: "s" },
              { label: "Przewaga", value: tAlive - ctAlive, unit: "" },
              { label: `Ruch w ${POSTPLANT_MOVE_S} s`, value: Math.round(moved), unit: "u", ref: POSTPLANT_MOVED },
            ],
            detail: `po plancie ${tAlive}v${ctAlive}, ${Math.round(left)} s do wybuchu: zszedłeś z pozycji i zginąłeś bez trade'u`,
          });
        }
        continue;
      }
      if (k === opening && side === "T") {
        const group = mates.filter((id) => {
          const p = posAt(c, id, k.tick);
          return p != null && reach(p, victimPos, TRADE_RUN) === "yes";
        }).length;
        const early = k.tick - c.freezeEnd < ENTRY_MIN_S * tickRate && round.frames.length > 0;
        const supported = (nearest != null && nearest.d < ENTRY_SUPPORT) || group >= ENTRY_GROUP;
        if (!early && !supported) push(victim, {
          ...base,
          type: "entry_death",
          value: nearest ? Math.round(nearest.d) : 0,
          values: nearValues,
          detail: nearest
            ? `pierwsza śmierć rundy, najbliższy kolega ${Math.round(nearest.d)} u za tobą, nikt nie odegrał`
            : "pierwsza śmierć rundy bez trade'u",
        });
        continue;
      }
      if (side === "T" && nearest && nearest.d >= LURK_RANGE && killsOf(victim, k.tick) === 0) {
        // A teammate who fell beside him just before: they were there together.
        if (mates.length + 1 >= LURK_MIN_ALIVE && !foughtTogether(c, victim, side, k.tick, victimPos)) push(victim, {
          ...base,
          type: "lurk_death",
          value: Math.round(nearest.d),
          values: nearValues,
          detail: `lurk: zginąłeś ${Math.round(nearest.d)} u od drużyny przed plantem, bez zabójstwa w tej rundzie`,
        });
        continue;
      }
      if (side === "CT" && round.frames.length > 0) {
        const pushed = isolatedPush(c, victim, k.tick, victimPos);
        if (pushed) {
          const plantedThere = c.plant != null && c.plant.site === pushed.site;
          push(victim, {
            ...base,
            type: "isolated_aggression",
            value: pushed.out,
            values: [
              { label: "Od pozycji", value: pushed.out, unit: "u", ref: LEFT_SPOT },
              { label: "Najbliższy kolega", value: pushed.mate, unit: "u", ref: ISOLATED_SPOT },
            ],
            detail:
              `sam na ${pushed.site}: wyszedłeś ${pushed.out} u z pozycji i zginąłeś bez trade'u, na ${pushed.site} nie został nikt` +
              (plantedThere ? `, T podłożyli tam bombę` : ""),
          });
          continue;
        }
      }
      const why = nearest && !tradedBy(c, killer, side, k.tick, LATE_TRADE_S) ? wentAlone(c, victim, side, k, victimPos, mates) : null;
      const together = foughtTogether(c, victim, side, k.tick, victimPos, FELL_WITH_S, FELL_WITH_RANGE);
      if (nearest && why && !together && !(side === "CT" && heldSite(c, victim, k.tick, victimPos))) {
        const walk = Math.round(
          Math.min(...mates.map((id) => nav.route(posAt(c, id, k.tick) ?? victimPos, victimPos, 6000) ?? Infinity))
        );
        const away = Number.isFinite(walk) ? Math.max(walk, Math.round(nearest.d)) : Math.round(nearest.d);
        // No known way and a straight line he runs inside the window: nobody can say he was too far.
        if (away <= TRADE_RUN) continue;
        push(victim, {
          ...base,
          type: "untraded_death",
          value: away,
          values: [
            { label: "Droga kolegi", value: away, unit: "u", ref: TRADE_RUN },
            { label: "Dobieg kolegi", value: r1(away / 250), unit: "s", ref: TRADE_WINDOW_S },
          ],
          detail:
            (k === opening ? "pierwsza śmierć rundy, " : "") +
            (why === "up"
              ? `przy ${mates.length + 1}v${aliveOn(c, other(side), k.tick - 1).length} poszedłeś sam na wroga`
              : "odszedłeś od kolegi i poszedłeś sam na wroga") +
            `: najbliższy kolega miał do ciebie ${away} u drogi (ok. ${r1(away / 250)} s biegu)`,
        });
      }
    }

    // ── Clutch decisions ──
    for (const side of ["CT", "T"] as Side[]) {
      const roster = c.roster[side];
      if (roster.length < 2) continue;
      // Every death counts here, not only enemy kills: a mate who dies to the
      // bomb, a fall or a team kill (stored as Kill rows with attacker = victim
      // or a same-side attacker) leaves the player alone just the same.
      const deathsOnSide = [...c.deathTick]
        .filter(([id, tick]) => c.sideOf.get(id) === side && roster.includes(id) && tick <= round.endTick)
        .map(([, tick]) => tick)
        .sort((a, b) => a - b);
      // The moment one player is left alone.
      const soloStart = deathsOnSide.find((tick) => aliveOn(c, side, tick).length === 1);
      if (soloStart == null) continue;
      const solo = aliveOn(c, side, soloStart)[0];
      if (!solo) continue;
      const enemiesAt = (tick: number) => aliveOn(c, other(side), tick).length;
      if (enemiesAt(soloStart) === 0) continue;
      const soloDeath = c.deathTick.get(solo);
      const plant = c.plant;

      if (side === "CT" && plant && soloDeath != null && soloDeath > plant.tick) {
        const left = BOMB_TIMER_S - (soloDeath - plant.tick) / tickRate;
        const enemies = enemiesAt(soloDeath - 1);
        const killer = c.kills.find((k) => k.victimSteamId === solo);
        const leftAtStart = BOMB_TIMER_S - (soloStart - plant.tick) / tickRate;
        // Alone with time for a defuse, he was right to try; alone for a moment, he had nothing to decide.
        const decided = leftAtStart < SAVE_LEFT_S && soloDeath - soloStart >= SAVE_MIN_SOLO_S * tickRate;
        // left <= 0: killed after the bomb went off (hunted while saving) — he did save.
        if (left > 0 && decided && enemies >= 1 && killer) {
          push(solo, {
            type: "clutch_decision",
            variant: "save",
            roundNumber: round.number,
            tick: soloDeath,
            roundTime: roundTime(round, soloDeath),
            value: r1(left),
            values: [
              { label: "Do wybuchu", value: r1(left), unit: "s", ref: SAVE_LEFT_S },
              { label: "Wrogów", value: enemies, unit: "" },
            ],
            detail: `1v${enemies} po plancie, ${r1(left)} s do wybuchu: rozbrojenie było już niemożliwe${left >= 5 ? " bez zestawu" : ""}, a zginąłeś z bronią`,
            costly: true,
            lost: lostBy(side),
            enemy: killer.attackerSteamId,
          });
        }
      }
      // Alone without a plant when the time ran out: he lived, so he saved. Not a mistake (the old "no_plant" case).
      if (side === "T" && plant && soloDeath != null && soloDeath > plant.tick && round.winReason === "BOMB_DEFUSED") {
        const left = BOMB_TIMER_S - (soloDeath - plant.tick) / tickRate;
        const killer = c.kills.find((k) => k.victimSteamId === solo);
        const hadTime =
          soloDeath - plant.tick >= AFTER_PLANT_S * tickRate &&
          soloDeath - soloStart >= TIME_MIN_SOLO_S * tickRate &&
          round.endTick - soloDeath >= DEFUSE_S * tickRate; // later the CTs were defusing: he had to come out
        // Found in his hiding place = nothing to fix; walking out of it = the mistake.
        const enemies = enemiesAt(soloDeath - 1);
        if (
          left >= 15 && killer && hadTime && movedIn(c, solo, soloDeath, TIME_MOVE_S) >= TIME_MOVED &&
          enemies >= TIME_MIN_ENEMIES && !killedWithin(c, solo, soloDeath, EXCHANGE_S)
        ) {
          push(solo, {
            type: "clutch_decision",
            variant: "time",
            roundNumber: round.number,
            tick: soloDeath,
            roundTime: roundTime(round, soloDeath),
            value: Math.round(left),
            values: [
              { label: "Do wybuchu", value: Math.round(left), unit: "s" },
              { label: "Wrogów", value: enemies, unit: "" },
            ],
            detail: `1v${enemies} po plancie, ${Math.round(left)} s do wybuchu: zginąłeś w walce, a bomba została rozbrojona`,
            costly: true,
            lost: true,
            enemy: killer.attackerSteamId,
          });
        }
      }
    }

    // ── Early rotation (CT left the site that got planted, on little info) ──
    if (c.plant && round.frames.length > 0) {
      const plant = c.plant;
      const plantPos = { x: plant.posX, y: plant.posY, z: plant.posZ };
      const anchorTick = c.freezeEnd + ANCHOR_DELAY_S * tickRate;
      if (anchorTick < plant.tick) {
        for (const id of c.roster.CT) {
          if (!alive(c, id, plant.tick)) continue;
          const anchor = posAt(c, id, anchorTick);
          const atPlant = posAt(c, id, plant.tick);
          if (!anchor || !atPlant) continue;
          if (dist(anchor, plantPos) > SITE_RANGE || dist(atPlant, plantPos) < ROTATED_AWAY) continue;
          const span = round.frames.filter((f) => f.tick >= anchorTick && f.tick <= plant.tick);
          let leftAt: number | null = null;
          for (const f of span) {
            const p = f.players.find((q) => q.steamId === id);
            if (!p) continue;
            if (dist(p, anchor) <= LEFT_SPOT) leftAt = null;
            else if (leftAt == null) leftAt = f.tick;
          }
          if (leftAt == null || plant.tick - leftAt > ROTATION_MAX_BEFORE_S * tickRate) continue;
          // What the team knew when the player left: enemies its own players had seen.
          const window = round.frames.filter(
            (f) => f.tick >= leftAt! - INFO_WINDOW_S * tickRate && f.tick <= leftAt!
          );
          if (window.length === 0 || window.some((f) => f.players.some((p) => p.spottedBy === undefined))) continue;
          const seen = new Set<string>();
          for (const f of window) {
            for (const p of f.players) {
              if (c.sideOf.get(p.steamId) !== "T" || !p.isAlive) continue;
              if (p.spottedBy!.some((s) => c.sideOf.get(s) === "CT")) seen.add(p.steamId);
            }
          }
          if (seen.size >= ROTATE_INFO_ENEMIES) continue;
          const before = seconds(plant.tick - leftAt);
          push(id, {
            type: "early_rotation",
            roundNumber: round.number,
            tick: leftAt,
            roundTime: roundTime(round, leftAt),
            value: before,
            values: [
              { label: "Przed plantem", value: before, unit: "s" },
              { label: "Widziani wrogowie", value: seen.size, unit: "", ref: ROTATE_INFO_ENEMIES },
            ],
            detail:
              `zszedłeś z pozycji ${before} s przed plantem${plant.site ? ` na ${plant.site}` : ""}, ` +
              `a team widział wtedy ${seen.size} ${seen.size === 1 ? "wroga" : "wrogów"}`,
            costly: true,
            lost: lostBy("CT"),
          });
        }
      }
    }
  }

  // ── Economy ──
  const ctxByNumber = new Map(ctxs.map((c) => [c.round.number, c]));
  for (const c of ctxs) {
    const n = c.round.number;
    const econ = econBy.get(n);
    if (!econ || econ.size === 0) continue;
    const pistol = n === 1 || n === 13;
    const freezeTime = roundTime(c.round, c.freezeEnd);
    for (const side of ["CT", "T"] as Side[]) {
      const team = c.roster[side].filter((id) => econ.has(id));
      if (team.length === 0) continue;
      const lost = c.round.winner !== side;
      const avgEquip = team.reduce((s, id) => s + econ.get(id)!.equipValue, 0) / team.length;

      // Force buy that cost the next full buy.
      if (!pistol && n < 24 && !isLastOfHalf(n)) {
        const prev = ctxByNumber.get(n - 1)?.round;
        const matchPoint = prev ? Math.max(prev.ctScore, prev.tScore) >= 12 : false;
        const nextEcon = econBy.get(n + 1);
        const nextCtx = ctxByNumber.get(n + 1);
        const fullBuy = FULL_BUY_GEAR[side];
        const forced = avgEquip >= 1500 && avgEquip < fullBuy;
        if (forced) for (const id of team) if (econ.get(id)!.equipValue >= 1500) out.get(id)!.forceRounds++;
        if (forced && lost && !matchPoint && nextEcon && nextCtx && halfOf(n + 1) === halfOf(n)) {
          const nextTeam = nextCtx.roster[side].filter((id) => nextEcon.has(id));
          const nextAvg = nextTeam.length
            ? nextTeam.reduce((s, id) => s + nextEcon.get(id)!.equipValue, 0) / nextTeam.length
            : fullBuy;
          const half: boolean[] = [];
          for (let r = n - 1; r >= 1 && halfOf(r) === halfOf(n); r--) {
            const pr = ctxByNumber.get(r)?.round;
            if (!pr) break;
            half.unshift(pr.winner === side);
          }
          const saved = team.reduce((s, id) => s + econ.get(id)!.money + econ.get(id)!.equipValue, 0) +
            team.length * lossBonusAfter(half);
          if (nextAvg < fullBuy && saved >= team.length * fullBuy) {
            for (const id of team) {
              if (econ.get(id)!.equipValue < 1500) continue;
              out.get(id)!.badForces++;
              push(id, {
                type: "bad_force",
                roundNumber: n,
                tick: c.freezeEnd,
                roundTime: freezeTime,
                value: Math.round(avgEquip),
                values: [
                  { label: "Sprzęt teamu (śr.)", value: Math.round(avgEquip), unit: "$", ref: fullBuy },
                  { label: "Następna runda (śr.)", value: Math.round(nextAvg), unit: "$" },
                  { label: "Po save (szac.)", value: Math.round(saved / team.length), unit: "$" },
                ],
                detail:
                  `force (śr. ${Math.round(avgEquip)} $ sprzętu) przegrany, a w rundzie ${n + 1} team kupił tylko ` +
                  `za ${Math.round(nextAvg)} $; po save miałby ok. ${Math.round(saved / team.length)} $ na gracza`,
                costly: true,
                lost,
              });
            }
          }
        }
      }

      if (pistol) continue;
      // No drop: rich player, broke teammate, team buying.
      const broke = team.filter((id) => econ.get(id)!.equipValue < 2000 && econ.get(id)!.money < 2000);
      const dropped = new Set<string>();
      if (avgEquip >= 3000 && broke.length > 0) {
        for (const id of team) {
          const e = econ.get(id)!;
          if (broke.includes(id) || e.equipValue < 3700 || e.money < RIFLE_PRICE[side]) continue;
          const mate = broke[0];
          dropped.add(id);
          push(id, {
            type: "no_drop",
            roundNumber: n,
            tick: c.freezeEnd,
            roundTime: freezeTime,
            value: e.money,
            values: [
              { label: "Twoja kasa", value: e.money, unit: "$", ref: RIFLE_PRICE[side] },
              { label: "Sprzęt kolegi", value: econ.get(mate)!.equipValue, unit: "$" },
            ],
            detail:
              `po zakupach zostało ci ${e.money} $, a ${nameOf.get(mate) ?? "kolega"} grał za ` +
              `${econ.get(mate)!.equipValue} $ sprzętu`,
            costly: lost,
            lost,
          });
        }
      }

      // Died with money that should have been utility or armour.
      for (const id of team) {
        const e = econ.get(id)!;
        const died = c.deathTick.get(id);
        if (died == null || dropped.has(id)) continue;
        const lastRound = isLastOfHalf(n);
        if (!(lastRound ? e.money >= LAST_ROUND_UNSPENT : e.money >= UNSPENT_MONEY && e.equipValue < 5000)) continue;
        // The match's final round: no side change follows, the money is simply worth nothing after it.
        const matchEnd = lastRound && n >= totalRounds;
        push(id, {
          type: "death_with_money",
          variant: matchEnd ? "match_end" : lastRound ? "last_round" : "underbuy",
          roundNumber: n,
          tick: died,
          roundTime: roundTime(c.round, died),
          value: e.money,
          values: [
            { label: "Niewydane", value: e.money, unit: "$", ref: lastRound ? LAST_ROUND_UNSPENT : UNSPENT_MONEY },
            { label: "Sprzęt", value: e.equipValue, unit: "$" },
          ],
          detail: matchEnd
            ? `ostatnia runda meczu: zginąłeś z ${e.money} $, które po meczu nic nie były warte`
            : lastRound
            ? `ostatnia runda połowy: zginąłeś z ${e.money} $, które po zmianie stron przepadły`
            : `zginąłeś z ${e.money} $ niewydanymi przy sprzęcie za ${e.equipValue} $`,
          costly: true,
          lost,
          enemy: c.kills.find((k) => k.victimSteamId === id)?.attackerSteamId,
        });
      }
    }
  }

  // ── Predictable CT setup spot ──
  const halves = new Map<number, RoundCtx[]>();
  for (const c of ctxs) {
    const list = halves.get(halfOf(c.round.number)) ?? [];
    list.push(c);
    halves.set(halfOf(c.round.number), list);
  }
  for (const player of input.players) {
    const stats = out.get(player.steamId)!;
    for (const list of halves.values()) {
      const anchors: Array<{ c: RoundCtx; pos: Vec; tick: number }> = [];
      for (const c of list) {
        if (c.sideOf.get(player.steamId) !== "CT" || c.round.frames.length === 0) continue;
        const tick = c.freezeEnd + ANCHOR_DELAY_S * tickRate;
        if (tick >= c.round.endTick || !alive(c, player.steamId, tick)) continue;
        if (c.plant && c.plant.tick <= tick) continue;
        const pos = posAt(c, player.steamId, tick);
        if (pos) anchors.push({ c, pos, tick });
      }
      if (anchors.length < 5) continue;
      let best: typeof anchors = [];
      for (const a of anchors) {
        const near = anchors.filter((b) => dist(a.pos, b.pos) <= SAME_SPOT);
        if (near.length > best.length) best = near;
      }
      stats.anchorRounds += anchors.length;
      stats.sameSpotRounds += best.length;
      if (best.length < 4 || best.length / anchors.length < 0.7) continue;

      const share = Math.round((best.length / anchors.length) * 100);
      const repeated = best.slice(3);
      const punished = repeated.filter(({ c, pos }) => {
        const d = c.deathTick.get(player.steamId);
        if (d == null) return false;
        const at = posAt(c, player.steamId, d);
        return at != null && dist(at, pos) <= LEFT_SPOT;
      });
      // Holding one spot is only predictable once the enemy keeps coming for it.
      if (punished.length < PREDICTABLE_DEATHS) continue;
      for (const { c } of punished) {
        const died = c.deathTick.get(player.steamId)!;
        // One death, one finding: the situation of this death was already judged above.
        if (stats.moments.some((m) => VICTIM_TYPES.has(m.type) && m.roundNumber === c.round.number && m.tick === died)) continue;
        const nth = best.findIndex((b) => b.c === c) + 1;
        push(player.steamId, {
          type: "predictable_position",
          roundNumber: c.round.number,
          tick: died,
          roundTime: roundTime(c.round, died),
          value: share,
          values: [
            { label: "Ta sama pozycja", value: share, unit: "%", ref: 70 },
            { label: "Rund z rzędu", value: nth, unit: "" },
          ],
          detail:
            `${nth}. raz w tej połowie na tej samej pozycji (${best.length} z ${anchors.length} rund jako CT), wróg cię tam zabił`,
          costly: true,
          lost: c.round.winner !== "CT",
          enemy: c.kills.find((k) => k.victimSteamId === player.steamId)?.attackerSteamId,
        });
      }
    }
  }

  for (const p of out.values()) p.moments.sort((a, b) => a.roundNumber - b.roundNumber || a.tick - b.tick);
  return [...out.values()];
}

// ─── Metrics ─────────────────────────────────────────────

export type TacticsSummary = Omit<PlayerTactics, "steamId" | "moments">;
