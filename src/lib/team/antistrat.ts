/**
 * Anti-strat (S17): what a rival team does, from every demo the team has of
 * them — T defaults, executes (site, pace, utility before the hit), CT setups
 * and stacks, early CT aggression, retakes, pistol and force-buy habits, and
 * each rival player's spots and role. Insights are short counter-strategy
 * facts with the numbers behind them.
 *
 * Inputs are the same DB data the S12 tactics use (RoundTicks frames, kills,
 * bomb events, freeze-end economy) plus grenade detonations. Sides are per
 * round: the stored winner + score deltas (`createSideResolver`), frames when
 * they disagree. Positions are named with the map's learned callouts and
 * grouped into zones (A / mid / B) around the bombsites' plant spots.
 *
 * Pure module (no DB), covered by `npm run test:team`.
 */
import { createSideResolver, type Side } from "@/lib/utils/sideSplit";
import { siteOfPlace, zoneOf as siteZone } from "@/lib/analysis/sites";
import {
  ANCHOR_DELAY_S,
  FULL_BUY_EQUIP,
  freezeEndTick,
  type TacticsBomb,
  type TacticsEcon,
  type TacticsFrame,
  TRADE_WINDOW_S,
  type TacticsKill,
  type TacticsRound,
} from "@/lib/analysis/tactics";
import { evenAtPlant, keyMoment, lossReason, TRADE_S } from "./loss-reason";
import { floorOf, type Floor } from "@/lib/canvas/radar";
import { radarConfigFor } from "@/lib/utils/maps";
import { flatPoint } from "./play-map";
import type { FinalSide } from "./roster";

/** Bump when the analysis or its output shape changes: cached reports are rebuilt. */
export const ANTISTRAT_VERSION = 18;

/** Routes of a T round with a hit are followed this long after it. */
export const PATH_AFTER_HIT_S = 8;
/** T default = rival positions this long after freeze end. */
export const DEFAULT_PROBE_S = 15;
/** CT setup = positions this long after freeze end (same as the S12 anchor). */
export const SETUP_PROBE_S = ANCHOR_DELAY_S;
/** Where the CTs are ten seconds later: who comes to help is on the way by then. */
export const SHIFT_PROBE_S = SETUP_PROBE_S + 10;
/**
 * On the site without callouts for the spot: this close to its plant spot.
 * Tight on purpose: Mirage's ramp exit is ~850 u from the A plant and jungle
 * ~950 u, and two Ts waiting there have not hit the site.
 */
export const SITE_RADIUS = 450;
/** Setup zone (who defends A / mid / B) on maps without named CT positions. */
export const SETUP_RADIUS = 800;
/** 1:15 on the clock: a CT setup has settled by then and most attacks have not started. */
export const SITE_PROBE_S = 40;
export { TRADE_S };
/** Route points are kept when the player moved this far since the last one. */
export const ROUTE_STEP = 200;
/** T players that must reach a site for it to count as hit without a plant. */
export const HIT_PLAYERS = 2;
/** Execute pace from freeze end to the hit: fast below, late above. */
export const FAST_HIT_S = 35;
export const LATE_HIT_S = 70;
/** Utility thrown this long before the hit belongs to the execute. */
export const EXECUTE_UTILITY_S = 20;
/** CT kills / deaths off-site in this window after freeze end = early aggression. */
export const AGGRESSION_WINDOW_S = 30;
/** CT utility thrown in this window after freeze end = early utility. */
export const EARLY_UTILITY_S = 25;
/** Average rival equipment below which a round is an eco. */
export const ECO_EQUIP = 1500;
/** A T this far from every rival teammate at the default probe is lurking. */
export const LURK_DISTANCE = 1500;
/** Equipment that has to include an AWP: rifle, armour, kit and every grenade cost less. */
export const AWP_EQUIP = 6400;
/** The cheapest loadout with one and armour: whoever started below it picked the AWP up during the round. */
const AWP_OWN_EQUIP = 5700;
/** Kill share with an AWP that makes a player the AWPer. */
export const AWP_SHARE = 0.35;
/** Smoke and fire are on the map this long after they land. */
const BURN_S: Record<string, number> = { SMOKE: 18, MOLOTOV: 7 };
/** Same CT spot this often = anchor. */
export const ANCHOR_SHARE = 0.6;
/** Rounds a player needs before a role is said out loud. */
export const MIN_ROLE_ROUNDS = 4;
const MAX_EXAMPLES = 4;

export type Zone = "A" | "B" | "mid";
export type Pace = "fast" | "default" | "late";
export type BuyKind = "pistol" | "eco" | "force" | "full";

export interface Point {
  x: number;
  y: number;
}
export interface Point3 extends Point {
  z: number;
}

// ─── Inputs ──────────────────────────────────────────────

export interface AntiStratGrenade {
  roundNumber: number;
  tick: number;
  throwerSteamId: string;
  type: string;
  landX: number;
  landY: number;
  landZ: number;
  /** Where it was thrown from (older callers may leave it out). */
  throwX?: number;
  throwY?: number;
  throwZ?: number;
}

export interface AntiStratPlayerLine {
  steamId: string;
  name: string;
  team: FinalSide;
  kills: number;
  deaths: number;
  adr: number;
  hltvRating: number;
  firstKills: number;
  firstDeaths: number;
}

export interface AntiStratMatch {
  matchId: string;
  map: string;
  date: string;
  tickRate: number;
  scoreCT: number;
  scoreT: number;
  /** Side the rival finished on. */
  rivalSide: FinalSide;
  rounds: TacticsRound[];
  kills: Array<TacticsKill & { weapon?: string }>;
  bombs: TacticsBomb[];
  grenades: AntiStratGrenade[];
  economy: TacticsEcon[];
  players: AntiStratPlayerLine[];
  /** Every AWP shot and every death with an AWP on the back, whoever's. */
  awpUse?: Array<{ roundNumber: number; steamId: string }>;
}

export interface AntiStratMapContext {
  /** Bombsite plant spots (mean of every plant on the map). */
  sites: Partial<Record<"A" | "B", Point3>>;
  /** Callout of a position (learned, S11), null when unknown. */
  place: (p: Point3) => string | null;
  /**
   * The demo's own callout when `place` also answers with admin-drawn zones
   * ("Ninja" inside "Bombsite A"): used to tell when a T reached the site.
   */
  demoPlace?: (p: Point3) => string | null;
  /**
   * The callout a grenade went off at: a flash bursts in the air, above every
   * callout, and takes the name of the ground under it. Absent = `place`.
   */
  landing?: (p: Point3) => string | null;
  /** The team's CT position a callout belongs to ("Window"), null off the usual spots; absent without a table. */
  ctSpot?: (place: string, level?: Floor) => string | null;
  /** Which bombsite that part of a CT setup guards, "mid" for what lies between; null = the table doesn't say. */
  ctSide?: (place: string, level?: Floor) => Zone | null;
  /** The bombsite a T at this callout is going for, null where both are open; absent = by distance to the sites. */
  side?: (place: string, level?: Floor) => "A" | "B" | null;
}

export interface AntiStratInput {
  rival: string[];
  matches: AntiStratMatch[];
  maps: Record<string, AntiStratMapContext>;
}

// ─── Outputs ─────────────────────────────────────────────

export interface Example {
  matchId: string;
  round: number;
  tick: number;
}

export interface Rate {
  n: number;
  of: number;
}

export interface PlaceShare {
  place: string;
  /** Rounds with a rival there / rounds of that side. */
  rounds: number;
  of: number;
  /** The map a player's spot is on (player lines only). */
  map?: string;
}

export interface UtilityUse {
  type: string;
  place: string;
  /** Rounds it was thrown in. */
  rounds: number;
}

export interface ExecuteGroup {
  site: "A" | "B";
  pace: Pace;
  rounds: number;
  wins: number;
  /** Mean seconds from freeze end to the hit. */
  hitS: number;
  planted: number;
  /** Mean rival T on the site at the hit. */
  players: number;
  utility: UtilityUse[];
  examples: Example[];
}

export interface CtSetup {
  /** Players on A / mid / B at the setup probe, e.g. { A: 2, mid: 1, B: 2 }. */
  A: number;
  mid: number;
  B: number;
  rounds: number;
  wins: number;
  examples: Example[];
}

export interface BoardToken {
  steamId: string;
  name: string;
  x: number;
  y: number;
}

export interface MapAntiStrat {
  map: string;
  matches: number;
  t: {
    rounds: number;
    wins: number;
    /** Hits per site; `none` = no site reached (saves, picks only). */
    sites: { A: number; B: number; none: number };
    paces: Record<Pace, number>;
    executes: ExecuteGroup[];
    defaults: PlaceShare[];
    /** Callouts where the rival's first kill / first death of the round happened. */
    openings: Array<{ place: string; kills: number; deaths: number }>;
    byBuy: Record<
      BuyKind,
      { rounds: number; wins: number; A: number; B: number }
    >;
    lurkRounds: number;
    /** Median default positions of the most common setup, world units. */
    board: BoardToken[];
  };
  ct: {
    rounds: number;
    wins: number;
    setups: CtSetup[];
    positions: PlaceShare[];
    /** Rounds with a stack (≥ 3 on one site at the probe). */
    stacks: { A: number; B: number };
    aggression: {
      rounds: number;
      places: Array<{ place: string; kills: number; deaths: number }>;
    };
    utility: UtilityUse[];
    /** Plants with at least as many of ours alive as of them (`evenAtPlant`); `rounds` leaves the saves out. */
    retakes: {
      rounds: number;
      won: number;
      saved: number;
      aliveAtPlant: number;
    };
    board: BoardToken[];
  };
  pistols: { t: Rate & { A: number; B: number }; ct: Rate };
  /** Rival buy in the round after losing a pistol. */
  afterPistolLoss: { eco: number; force: number; full: number };
}

export interface RivalPlayer {
  steamId: string;
  name: string;
  matches: number;
  kills: number;
  deaths: number;
  adr: number;
  rating: number;
  firstKills: number;
  firstDeaths: number;
  awpKills: number;
  ctSpot: PlaceShare | null;
  tSpot: PlaceShare | null;
  roles: Array<"awp" | "entry" | "lurk" | "anchor">;
}

/** A kill of the round, from either side (team kills and suicides have no `killer`). */
export interface RoundDuel {
  /** Seconds after freeze end. */
  s: number;
  killer: string | null;
  victim: string;
  /** The analysed team lost this player. */
  ours: boolean;
  weapon: string;
  /** Killer's and victim's positions, world units. */
  k: [number, number] | null;
  v: [number, number];
  kPlace: string | null;
  vPlace: string;
  /** The killer died within TRADE_WINDOW_S, as in the player's report. */
  traded: boolean;
}

export type RetakeResult = "won" | "lost" | "saved";

/** The round at its key moment (`keyMoment`): one instant, both teams. */
export interface RoundMoment {
  s: number;
  /** Everyone alive then and where, flat points; `ours` = the analysed team. */
  alive: Array<{ steamId: string; x: number; y: number; ours: boolean }>;
  /** Smokes and fires on the map then, either team's. */
  nades: Array<{ type: string; x: number; y: number }>;
}

/** One round of the rival, as played (the single-demo team breakdown). */
export interface RoundBreakdown {
  matchId: string;
  round: number;
  side: Side;
  buy: BuyKind;
  /** The other team's buy, by the same rules; null when their money isn't stored. */
  theirBuy: BuyKind | null;
  won: boolean;
  /** Tick to open the 2D replay at (the hit on T, the setup probe on CT). */
  tick: number;
  /** Rival players and their callout at the probe (T default / CT setup). */
  positions: Array<{ steamId: string; place: string; x?: number; y?: number; /** CT: died before the probe, this is where they last stood. */ dead?: boolean }>;
  /** CT: where those still alive are at SHIFT_PROBE_S. */
  shifted?: Array<{ steamId: string; place: string }>;
  /** Utility thrown for the hit (T) or early in the round (CT). */
  utility: Array<{ type: string; place: string }>;
  /** Every rival grenade of the round: type, landing callout, seconds after freeze end. */
  thrown: Array<{ type: string; place: string; s: number; by: string; from: string | null; x?: number; y?: number; fx?: number; fy?: number }>;
  /**
   * T: each rival player's route this round, callouts in visiting order (no
   * repeats) from freeze end to the hit, or to the plant / the end without one, and
   * whether they reached the hit site. The breakdown turns these into
   * "Split A: 3 Con, 2 Ramp" with the map's lanes (src/lib/team/map-lanes.ts).
   */
  paths: Array<{ steamId: string; path: string[]; /** Seconds after freeze end each of them was entered at. */ times?: number[]; onSite: boolean; /** The same route as points [x, y, seconds], ≥ ROUTE_STEP apart. */ points: Array<[number, number, number]> }>;
  /** Rival kills with an AWP this round: who, from where, seconds after freeze end. */
  awpKills: Array<{ steamId: string; place: string; s: number }>;
  /** Who of them played the AWP: fired it, killed with it or died with it; else had the money of one on them. */
  awp: string | null;
  /**
   * T: where the team was really going, planted or not: the last callout of
   * each player on a site's side until death, plant or the round's end; at
   * least two players and more than on the other side. The last one alive
   * planting somewhere else doesn't change it.
   */
  aim: "A" | "B" | null;
  /** T: site hit (two of them on it, or a plant that wasn't the last man's away from `aim`), pace, seconds to the hit, plant, players on site, lurkers. */
  site: "A" | "B" | null;
  pace: Pace | null;
  hitS: number | null;
  planted: boolean;
  /** Seconds from freeze end to the plant, either side; the C4 clock starts here, not at the hit. */
  plantS: number | null;
  /** Where the bomb went down, world units. */
  plantAt: [number, number] | null;
  plantSite: "A" | "B" | null;
  /** Players alive on both sides when the bomb went down. */
  aliveAtPlant: { ours: number; theirs: number } | null;
  playersOnSite: number;
  lurkers: string[];
  /** T: opponents alive on each bombsite and right around it at SITE_PROBE_S; null when the round was over or the bomb down by then. */
  theirsOnSite: { A: number; B: number } | null;
  /** Seconds from freeze end to the round's end, and how it ended (Round.winReason). */
  endS: number;
  endReason: string;
  /** Every kill of the round in order, none from after its end. */
  duels: RoundDuel[];
  /** Score after the round, the analysed team first. */
  score: [number, number];
  /**
   * CT: players per side of the map at the probe, early off-site duels, retake.
   * To say a setup out loud use `setupZones` (plays.ts): "mid" here is
   * Outside on Nuke, and Ramp counts to B.
   */
  setup: { A: number; mid: number; B: number } | null;
  aggression: Array<{ place: string; kill: boolean }>;
  retake: { alive: number; result: RetakeResult } | null;
  /** Absent when the round's positions are not stored. */
  moment?: RoundMoment;
}

export interface AntiStratReport {
  version: number;
  matches: Array<{
    matchId: string;
    map: string;
    date: string;
    rivalScore: number;
    oppScore: number;
  }>;
  maps: MapAntiStrat[];
  players: RivalPlayer[];
  rounds: RoundBreakdown[];
  /** Nick of everyone in `rounds`: stand-ins and opponents too. */
  names: Record<string, string>;
  /** Set per viewer, not stored: see reportLanes. */
  lanesKey?: string;
}

// ─── Helpers ─────────────────────────────────────────────

const dist2 = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
/** 3D: on Nuke the sites are stacked, only the height tells them apart. */
const dist3 = (a: Point3, b: Point3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const r1 = (v: number) => Math.round(v * 10) / 10;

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
  return tick - frames[lo].tick <= frames[hi].tick - tick
    ? frames[lo]
    : frames[hi];
}

/** The bombsite a position is on: its callout when the spot has one, else close to the plant spot. */
export function siteAt(p: Point3, ctx: AntiStratMapContext): "A" | "B" | null {
  const name = (ctx.demoPlace ?? ctx.place)(p);
  if (name) return siteOfPlace(name);
  return nearSite(p, ctx, SITE_RADIUS);
}

function nearSite(p: Point3, ctx: AntiStratMapContext, radius: number): "A" | "B" | null {
  let best: "A" | "B" | null = null;
  let bestD = radius;
  for (const site of ["A", "B"] as const) {
    const s = ctx.sites[site];
    if (!s) continue;
    const d = dist3(p, s);
    if (d < bestD) {
      bestD = d;
      best = site;
    }
  }
  return best;
}

/**
 * A, B or mid for a defender: what the map's table says about the callout,
 * else the team's own CT position ("A", "B", anything else is between them),
 * else on the site or within SETUP_RADIUS of it.
 */
export function zoneOf(p: Point3, ctx: AntiStratMapContext, level?: Floor): Zone {
  const place = ctx.place(p);
  const side = place ? ctx.ctSide?.(place, level) : null;
  if (side) return side;
  const spot = place ? ctx.ctSpot?.(place, level) : null;
  if (spot) return spot === "A" || spot === "B" ? spot : "mid";
  return siteAt(p, ctx) ?? nearSite(p, ctx, SETUP_RADIUS) ?? "mid";
}

/** Players alive at `tick` where the frames of the last second have them; `dead` settles who fell in that very moment. */
function aliveIn(frames: TacticsFrame[], tick: number, tickRate: number, dead: Set<string>) {
  const out = new Map<string, TacticsFrame["players"][number]>();
  for (const f of frames) {
    if (f.tick < tick - tickRate) continue;
    if (f.tick > tick) break;
    for (const q of f.players) if (q.isAlive && !dead.has(q.steamId)) out.set(q.steamId, q);
  }
  return [...out.values()];
}

/**
 * Rival buy from the average equipment at freeze end. The round after a won
 * pistol is the winners' full buy (SMGs and armour are all they can and need
 * to buy), never a force, whatever the equipment value says.
 */
export function buyKind(roundNumber: number, avgEquip: number, wonPistol = false): BuyKind {
  if (roundNumber === 1 || roundNumber === 13) return "pistol";
  if (wonPistol && (roundNumber === 2 || roundNumber === 14)) return "full";
  if (avgEquip < ECO_EQUIP) return "eco";
  if (avgEquip < FULL_BUY_EQUIP) return "force";
  return "full";
}

/** They had bought in full: the rounds a win or a loss says something about the play. */
export const versusFull = (r: Pick<RoundBreakdown, "theirBuy">): boolean => r.theirBuy === "full";

export function paceOf(hitS: number): Pace {
  return hitS < FAST_HIT_S ? "fast" : hitS > LATE_HIT_S ? "late" : "default";
}

const median = (xs: number[]) => {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

class Counter<K> {
  readonly m = new Map<K, number>();
  add(k: K, n = 1) {
    this.m.set(k, (this.m.get(k) ?? 0) + n);
  }
  get(k: K) {
    return this.m.get(k) ?? 0;
  }
  top(n: number): Array<[K, number]> {
    return [...this.m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
  }
}

/** A player's spot counter on one map. */
function spotCounter(byMap: Map<string, Counter<string>>, map: string): Counter<string> {
  const c = byMap.get(map) ?? new Counter<string>();
  byMap.set(map, c);
  return c;
}

/** The most repeated spot over the maps: its rounds and the rounds seen on that map. */
function topSpot(byMap: Map<string, Counter<string>>): PlaceShare | null {
  let best: PlaceShare | null = null;
  for (const [map, c] of byMap) {
    const top = c.top(1)[0];
    if (!top) continue;
    const of = [...c.m.values()].reduce((a, b) => a + b, 0);
    if (!best || top[1] > best.rounds) best = { place: top[0], rounds: top[1], of, map };
  }
  return best;
}

const utilityKind = (type: string) =>
  type === "INCENDIARY" ? "MOLOTOV" : type;

/** Where each T last stood on a site's side; the site more of them (≥ 2) went for. */
function aimOf(frames: TacticsFrame[], span: { from: number; to: number }, team: Set<string>, ctx: AntiStratMapContext, levelOf: (z: number) => Floor | undefined): "A" | "B" | null {
  const last = new Map<string, "A" | "B">();
  for (const f of frames) {
    if (f.tick < span.from || f.tick > span.to) continue;
    for (const q of f.players) {
      if (!team.has(q.steamId) || !q.isAlive || q.team !== "T") continue;
      const place = ctx.side ? ctx.place(q) : null;
      const zone = place && ctx.side ? ctx.side(place, levelOf(q.z)) : siteZone(q, ctx.place(q), ctx.sites);
      if (zone === "A" || zone === "B") last.set(q.steamId, zone);
    }
  }
  const n = { A: 0, B: 0 };
  for (const site of last.values()) n[site]++;
  const site = n.A >= n.B ? "A" : "B";
  return n[site] >= HIT_PLAYERS && n.A !== n.B ? site : null;
}

/** Who of `team` played the AWP in a round: used it most, else carried equipment only an AWP explains. */
function awpOf(m: AntiStratMatch, round: number, team: Set<string>, kills: RoundBreakdown["awpKills"], econ: TacticsEcon[]): string | null {
  const used = new Counter<string>();
  for (const u of m.awpUse ?? []) if (u.roundNumber === round && team.has(u.steamId)) used.add(u.steamId);
  for (const k of kills) used.add(k.steamId);
  const own = (steamId: string) => (econ.find((e) => e.steamId === steamId)?.equipValue || AWP_OWN_EQUIP) >= AWP_OWN_EQUIP;
  const top = used.top(5).find(([steamId]) => own(steamId));
  if (top) return top[0];
  const rich = econ.filter((e) => e.equipValue >= AWP_EQUIP).sort((a, b) => b.equipValue - a.equipValue);
  return rich[0]?.steamId ?? null;
}

// ─── Per-round facts ─────────────────────────────────────

interface Spot {
  p: Point3;
  /** The same point where the map draws it. */
  at: [number, number];
  place: string;
  level?: Floor;
  dead?: boolean;
}

interface TRoundFact {
  ex: Example;
  won: boolean;
  site: "A" | "B" | null;
  pace: Pace | null;
  hitS: number | null;
  planted: boolean;
  playersOnSite: number;
  utility: Set<string>; // "TYPE|place"
  defaults: Set<string>;
  positions: Map<string, Spot>;
  buy: BuyKind;
  lurkers: string[];
}

interface CtRoundFact {
  ex: Example;
  won: boolean;
  setup: { A: number; mid: number; B: number } | null;
  positions: Map<string, Spot>;
  aggression: Array<{ place: string; kill: boolean }>;
  utility: Set<string>;
  retake: { alive: number; result: RetakeResult } | null;
  /** The numbers at the plant left a retake to play. */
  even: boolean;
  buy: BuyKind;
}

interface MapAcc {
  map: string;
  matches: Set<string>;
  t: TRoundFact[];
  ct: CtRoundFact[];
  openings: Map<string, { kills: number; deaths: number }>;
  pistolsT: { n: number; of: number; A: number; B: number };
  pistolsCt: Rate;
  afterPistolLoss: { eco: number; force: number; full: number };
}

// ─── Analysis ────────────────────────────────────────────

export function analyzeRival(input: AntiStratInput): AntiStratReport {
  const rival = new Set(input.rival);
  const accs = new Map<string, MapAcc>();
  const players = new Map<
    string,
    RivalPlayer & {
      adrSum: number;
      ratingSum: number;
      /** Spots per map: "A" on Mirage and "A" on Inferno are two places. */
      ct: Map<string, Counter<string>>;
      tc: Map<string, Counter<string>>;
      tRounds: number;
      lurk: number;
      entries: number;
    }
  >();
  const reportMatches: AntiStratReport["matches"] = [];
  const roundLog: RoundBreakdown[] = [];
  const names: Record<string, string> = {};
  const noPlace = () => null;

  for (const m of [...input.matches].sort((a, b) =>
    b.date.localeCompare(a.date),
  )) {
    const ctx = input.maps[m.map] ?? { sites: {}, place: noPlace };
    const radar = radarConfigFor(m.map);
    const levelOf = (z: number) => (radar?.lower ? floorOf(radar, z) : undefined);
    const placeOf = (p: Point3) => ctx.place(p) ?? zoneLabel(zoneOf(p, ctx, levelOf(p.z)));
    const landedAt = (g: AntiStratGrenade) => {
      const p = { x: g.landX, y: g.landY, z: g.landZ };
      return ctx.landing ? (ctx.landing(p) ?? "?") : placeOf(p);
    };
    const fresh: MapAcc = {
      map: m.map,
      matches: new Set<string>(),
      t: [],
      ct: [],
      openings: new Map(),
      pistolsT: { n: 0, of: 0, A: 0, B: 0 },
      pistolsCt: { n: 0, of: 0 },
      afterPistolLoss: { eco: 0, force: 0, full: 0 },
    };
    const flat = flatPoint(m.map);
    const acc = accs.get(m.map) ?? fresh;
    accs.set(m.map, acc);
    acc.matches.add(m.matchId);
    const rivalScore = m.rivalSide === "CT" ? m.scoreCT : m.scoreT;
    const oppScore = m.rivalSide === "CT" ? m.scoreT : m.scoreCT;
    reportMatches.push({
      matchId: m.matchId,
      map: m.map,
      date: m.date,
      rivalScore,
      oppScore,
    });

    // Player lines (scoreboard).
    for (const p of m.players) {
      if (!rival.has(p.steamId) || p.team !== m.rivalSide) continue;
      const s = players.get(p.steamId) ?? {
        steamId: p.steamId,
        name: p.name,
        matches: 0,
        kills: 0,
        deaths: 0,
        adr: 0,
        rating: 0,
        firstKills: 0,
        firstDeaths: 0,
        awpKills: 0,
        ctSpot: null,
        tSpot: null,
        roles: [],
        adrSum: 0,
        ratingSum: 0,
        ct: new Map(),
        tc: new Map(),
        tRounds: 0,
        lurk: 0,
        entries: 0,
      };
      players.set(p.steamId, s);
      s.matches++;
      s.kills += p.kills;
      s.deaths += p.deaths;
      s.adrSum += p.adr;
      s.ratingSum += p.hltvRating;
      s.firstKills += p.firstKills;
      s.firstDeaths += p.firstDeaths;
    }
    // The five who played, stand-ins included: a round is the whole team's.
    // Player lines and roles stay with the known roster.
    const inRival = new Set(m.players.filter((p) => p.team === m.rivalSide).map((p) => p.steamId));
    const against = new Set(m.players.filter((p) => p.team !== m.rivalSide).map((p) => p.steamId));
    for (const p of m.players) names[p.steamId] ??= p.name;
    const bump = (s: RivalPlayer | undefined) => {
      if (s) s.awpKills++;
    };
    for (const k of m.kills)
      if (inRival.has(k.attackerSteamId) && /awp/i.test(k.weapon ?? ""))
        bump(players.get(k.attackerSteamId));

    const sideOf = createSideResolver(m.rounds);
    const rounds = [...m.rounds].sort((a, b) => a.number - b.number);
    const prevWon = new Map<number, boolean>();
    const logged = new Map<number, RoundBreakdown>();

    for (const round of rounds) {
      if (round.winner !== "CT" && round.winner !== "T") continue;
      let side: Side = sideOf(m.rivalSide, round.number);
      // Frames are the live team_num: trust them over the score inference.
      const live =
        round.frames[0]?.players
          .filter((p) => inRival.has(p.steamId))
          .map((p) => p.team) ?? [];
      if (live.length > 0)
        side =
          live.filter((s) => s === "CT").length * 2 >= live.length ? "CT" : "T";
      const won = round.winner === side;
      prevWon.set(round.number, won);
      const freezeEnd = freezeEndTick(round, m.tickRate);
      const sec = (tick: number) => (tick - freezeEnd) / m.tickRate;
      const ex = (tick: number): Example => ({
        matchId: m.matchId,
        round: round.number,
        tick,
      });

      // Frags in the seconds after the result decide nothing any more.
      const allKills = m.kills.filter((k) => k.roundNumber === round.number).sort((a, b) => a.tick - b.tick);
      const kills = allKills.filter((k) => k.tick <= round.endTick);
      const awpKills = kills
        .filter((k) => inRival.has(k.attackerSteamId) && /awp/i.test(k.weapon ?? ""))
        .map((k) => ({
          steamId: k.attackerSteamId,
          place: placeOf({ x: k.attackerPosX, y: k.attackerPosY, z: k.attackerPosZ }),
          s: Math.max(0, Math.round(sec(k.tick))),
        }));
      const deathTick = new Map<string, number>();
      for (const k of kills)
        if (!deathTick.has(k.victimSteamId))
          deathTick.set(k.victimSteamId, k.tick);
      const plant =
        m.bombs
          .filter((b) => b.roundNumber === round.number && b.type === "PLANTED")
          .sort((a, b) => a.tick - b.tick)[0] ?? null;
      const money = m.economy.filter((e) => e.roundNumber === round.number);
      const econ = money.filter((e) => inRival.has(e.steamId));
      const theirEcon = money.filter((e) => against.has(e.steamId));
      const equip = (es: TacticsEcon[]) => es.reduce((s, e) => s + e.equipValue, 0) / es.length;
      const buy = buyKind(round.number, econ.length ? equip(econ) : FULL_BUY_EQUIP, prevWon.get(round.number - 1) === true);
      const theirBuy = theirEcon.length ? buyKind(round.number, equip(theirEcon), prevWon.get(round.number - 1) === false) : null;
      const grenades = m.grenades.filter(
        (g) => g.roundNumber === round.number && g.tick <= round.endTick && inRival.has(g.throwerSteamId),
      );
      const thrown = [...grenades]
        .sort((a, b) => a.tick - b.tick)
        .map((g) => {
          const landed = flat(g.landX, g.landY, g.landZ);
          const thrownFrom = g.throwX != null && g.throwY != null ? flat(g.throwX, g.throwY, g.throwZ) : null;
          return {
            type: utilityKind(g.type),
            place: landedAt(g),
            s: Math.max(0, Math.round(sec(g.tick))),
            by: g.throwerSteamId,
            x: landed[0],
            y: landed[1],
            ...(thrownFrom ? { fx: thrownFrom[0], fy: thrownFrom[1] } : {}),
            from: g.throwX != null && g.throwY != null && g.throwZ != null ? placeOf({ x: g.throwX, y: g.throwY, z: g.throwZ }) : null,
          };
        });

      const duels = kills.map((k): RoundDuel => {
        const ours = inRival.has(k.victimSteamId);
        // Bomb, falls, suicides and team kills are deaths nobody on the other side earned.
        const enemy = !!k.attackerSteamId && k.attackerSteamId !== k.victimSteamId && inRival.has(k.attackerSteamId) !== ours;
        const kp = { x: k.attackerPosX, y: k.attackerPosY, z: k.attackerPosZ };
        const vp = { x: k.victimPosX, y: k.victimPosY, z: k.victimPosZ };
        const revenge = enemy ? allKills.find((x) => x.victimSteamId === k.attackerSteamId)?.tick : undefined;
        return {
          s: r1(Math.max(0, sec(k.tick))),
          killer: enemy ? k.attackerSteamId : null,
          victim: k.victimSteamId,
          ours,
          weapon: k.weapon ?? "",
          k: enemy ? flat(kp.x, kp.y, kp.z) : null,
          v: flat(vp.x, vp.y, vp.z),
          kPlace: enemy ? placeOf(kp) : null,
          vPlace: placeOf(vp),
          traded: revenge != null && revenge >= k.tick && revenge - k.tick <= TRADE_WINDOW_S * m.tickRate,
        };
      });
      const plantSite = plant
        ? plant.site === "A" || plant.site === "B"
          ? plant.site
          : nearSite({ x: plant.posX, y: plant.posY, z: plant.posZ }, ctx, Infinity)
        : null;
      const standing = (ids: Iterable<string>, tick: number) => Math.min(5, [...ids].filter((id) => (deathTick.get(id) ?? Infinity) > tick).length);
      const common = {
        theirBuy,
        awpKills,
        awp: awpOf(m, round.number, inRival, awpKills, econ),
        aliveAtPlant: plant ? { ours: standing(inRival, plant.tick), theirs: standing(against, plant.tick) } : null,
        plantS: plant ? r1(Math.max(0, sec(plant.tick))) : null,
        plantAt: plant ? flat(plant.posX, plant.posY, plant.posZ) : null,
        plantSite,
        endS: r1(Math.max(0, sec(round.endTick))),
        endReason: round.winReason,
        duels,
        // ctScore / tScore belong to the teams that finished on CT / T.
        score: (m.rivalSide === "CT" ? [round.ctScore, round.tScore] : [round.tScore, round.ctScore]) as [number, number],
      };

      // The round after a lost pistol.
      if (
        (round.number === 2 || round.number === 14) &&
        prevWon.get(round.number - 1) === false
      ) {
        acc.afterPistolLoss[
          buy === "full" ? "full" : buy === "force" ? "force" : "eco"
        ]++;
      }

      // Opening duel of the round, if the rival was in it.
      const first = kills[0];
      if (first) {
        const killer = inRival.has(first.attackerSteamId);
        const victim = inRival.has(first.victimSteamId);
        if (killer !== victim) {
          const p = killer
            ? {
                x: first.attackerPosX,
                y: first.attackerPosY,
                z: first.attackerPosZ,
              }
            : { x: first.victimPosX, y: first.victimPosY, z: first.victimPosZ };
          if (side === "T") {
            const place = placeOf(p);
            const o = acc.openings.get(place) ?? { kills: 0, deaths: 0 };
            acc.openings.set(place, o);
            if (killer) o.kills++;
            else o.deaths++;
          }
          if (side === "T") {
            const who = killer ? first.attackerSteamId : first.victimSteamId;
            const s = players.get(who);
            if (s) s.entries++;
          }
        }
      }

      const spotOf = ({ x, y, z }: Point3): Spot => ({ p: { x, y, z }, at: flat(x, y, z), place: placeOf({ x, y, z }), level: levelOf(z) });
      const positionsAt = (tick: number) => {
        const out = new Map<string, Spot>();
        const f = frameAt(round.frames, tick);
        if (!f) return out;
        for (const q of f.players) {
          if (!inRival.has(q.steamId) || !q.isAlive || q.team !== side)
            continue;
          out.set(q.steamId, spotOf(q));
        }
        return out;
      };
      /** Setup or default: whoever died before the probe counts where they last stood, so it is always the full five. */
      const setupAt = (tick: number) => {
        const out = positionsAt(tick);
        for (let i = round.frames.length - 1; i >= 0; i--) {
          const f = round.frames[i];
          if (f.tick > tick) continue;
          if (f.tick < freezeEnd) break;
          for (const q of f.players) {
            if (!inRival.has(q.steamId) || !q.isAlive || q.team !== side || out.has(q.steamId)) continue;
            out.set(q.steamId, { ...spotOf(q), dead: true });
          }
          if (out.size >= inRival.size) break;
        }
        return out;
      };

      /** Opponents alive on or right around each bombsite. */
      const onSites = (s: number, until: number): RoundBreakdown["theirsOnSite"] => {
        const tick = freezeEnd + s * m.tickRate;
        const f = tick < until ? frameAt(round.frames, tick) : null;
        if (!f) return null;
        const on = { A: 0, B: 0 };
        for (const q of f.players) {
          if (!against.has(q.steamId) || !q.isAlive) continue;
          const site = siteAt(q, ctx) ?? nearSite(q, ctx, SETUP_RADIUS);
          if (site) on[site]++;
        }
        return on;
      };

      if (side === "T") {
        // Hit: the first frame with HIT_PLAYERS of them on the site, or the plant if that came first.
        let site: "A" | "B" | null = null;
        let hitTick: number | null = null;
        let playersOnSite = 0;
        const aim =
          aimOf(round.frames, { from: freezeEnd, to: plant?.tick ?? round.endTick }, inRival, ctx, levelOf) ?? (round.frames.length === 0 ? plantSite : null);
        // The last one alive putting the bomb down somewhere is not where the team went in.
        const lone = plant != null && aim != null && plantSite !== aim && common.aliveAtPlant!.ours <= 1;
        if (plant && !lone) {
          site = plantSite;
          hitTick = plant.tick;
        }
        /** Without a plant of theirs only the bombsite they were going for can be the one they hit. */
        const goal = site ?? aim;
        for (const f of round.frames) {
          if (f.tick < freezeEnd || (plant && f.tick > plant.tick))
            continue;
          const on = { A: 0, B: 0 };
          for (const q of f.players) {
            if (!inRival.has(q.steamId) || !q.isAlive || q.team !== "T")
              continue;
            const z = siteAt(q, ctx);
            if (z) on[z]++;
          }
          const z: "A" | "B" = on.A >= on.B ? "A" : "B";
          if (on[z] >= HIT_PLAYERS && (goal == null || goal === z)) {
            site = z;
            hitTick = Math.min(hitTick ?? f.tick, f.tick);
            playersOnSite = on[z];
            break;
          }
        }
        if (plant && site && playersOnSite === 0) {
          const f = frameAt(round.frames, plant.tick);
          playersOnSite =
            f?.players.filter(
              (q) =>
                inRival.has(q.steamId) &&
                q.isAlive &&
                q.team === "T" &&
                siteAt(q, ctx) === site,
            ).length ?? 0;
        }
        const hitS = hitTick != null ? Math.max(0, sec(hitTick)) : null;

        // Routes: callouts each rival T passed through until shortly after
        // the hit (players of a split arrive a few seconds after the first).
        const pathEnd = hitTick != null ? hitTick + PATH_AFTER_HIT_S * m.tickRate : (plant?.tick ?? round.endTick);
        const routes = new Map<string, { path: string[]; times: number[]; onSite: boolean; points: Array<[number, number, number]> }>();
        for (const f of round.frames) {
          if (f.tick < freezeEnd || f.tick > pathEnd) continue;
          for (const q of f.players) {
            if (!inRival.has(q.steamId) || !q.isAlive || q.team !== "T") continue;
            const r = routes.get(q.steamId) ?? { path: [], times: [], onSite: false, points: [] };
            routes.set(q.steamId, r);
            const last = r.points[r.points.length - 1];
            const [x, y] = flat(q.x, q.y, q.z);
            if (!last || Math.hypot(x - last[0], y - last[1]) >= ROUTE_STEP)
              r.points.push([x, y, Math.round(sec(f.tick))]);
            if (r.onSite) continue;
            const place = placeOf(q);
            if (r.path[r.path.length - 1] !== place) {
              r.path.push(place);
              r.times.push(Math.round(sec(f.tick)));
            }
            if (site && siteAt(q, ctx) === site) r.onSite = true;
          }
        }
        const paths = [...routes].map(([steamId, r]) => ({ steamId, ...r }));

        const utility = new Set<string>();
        if (hitTick != null) {
          for (const g of grenades) {
            if (
              g.tick < hitTick - EXECUTE_UTILITY_S * m.tickRate ||
              g.tick > hitTick + 3 * m.tickRate
            )
              continue;
            utility.add(
              `${utilityKind(g.type)}|${landedAt(g)}`,
            );
          }
        }
        const probe = freezeEnd + DEFAULT_PROBE_S * m.tickRate;
        const positions = positionsAt(probe);
        // The dead still had a place in the default; lurking is only for the living.
        const stood = setupAt(probe);
        for (const [id, v] of stood) {
          const s = players.get(id);
          if (s) spotCounter(s.tc, m.map).add(v.place);
        }
        const defaults = new Set<string>();
        for (const v of positions.values()) defaults.add(v.place);
        const lurkers: string[] = [];
        if (positions.size >= 3) {
          for (const [id, v] of positions) {
            const near = [...positions]
              .filter(([o]) => o !== id)
              .map(([, o]) => dist2(o.p, v.p));
            if (Math.min(...near) > LURK_DISTANCE) lurkers.push(id);
          }
        }
        for (const id of positions.keys()) {
          const s = players.get(id);
          if (!s) continue;
          s.tRounds++;
          if (lurkers.includes(id)) s.lurk++;
        }
        roundLog.push({
          ...emptyBreakdown(ex(hitTick ?? probe), side, buy, won, stood, utility, thrown, common),
          paths,
          aim,
          site,
          pace: hitS != null ? paceOf(hitS) : null,
          hitS: hitS != null ? r1(hitS) : null,
          planted: !!plant,
          playersOnSite,
          lurkers,
          theirsOnSite: onSites(SITE_PROBE_S, plant?.tick ?? round.endTick),
        });
        acc.t.push({
          ex: ex(hitTick ?? probe),
          won,
          site,
          pace: hitS != null ? paceOf(hitS) : null,
          hitS,
          planted: !!plant,
          playersOnSite,
          utility,
          defaults,
          positions,
          buy,
          lurkers,
        });
        if (buy === "pistol") {
          acc.pistolsT.of++;
          if (won) acc.pistolsT.n++;
          if (site) acc.pistolsT[site]++;
        }
      } else {
        const probe = freezeEnd + SETUP_PROBE_S * m.tickRate;
        const positions = setupAt(probe);
        let setup: CtRoundFact["setup"] = null;
        if (positions.size >= 3) {
          setup = { A: 0, mid: 0, B: 0 };
          for (const v of positions.values()) setup[zoneOf(v.p, ctx, v.level)]++;
        }
        for (const [id, v] of positions) {
          const s = players.get(id);
          if (!s) continue;
          // "Stairs" and "A" are one position to the team: counted apart, nobody would have a usual one.
          spotCounter(s.ct, m.map).add(ctx.ctSpot?.(v.place, v.level) ?? v.place);
        }
        const aggression: CtRoundFact["aggression"] = [];
        for (const k of kills) {
          if (sec(k.tick) > AGGRESSION_WINDOW_S) break;
          const killer = inRival.has(k.attackerSteamId);
          const victim = inRival.has(k.victimSteamId);
          if (killer === victim) continue;
          const p = killer
            ? { x: k.attackerPosX, y: k.attackerPosY, z: k.attackerPosZ }
            : { x: k.victimPosX, y: k.victimPosY, z: k.victimPosZ };
          const place = placeOf(p);
          if (ctx.ctSpot ? ctx.ctSpot(place, levelOf(p.z)) != null : zoneOf(p, ctx) !== "mid") continue;
          aggression.push({ place, kill: killer });
        }
        const utility = new Set<string>();
        for (const g of grenades) {
          const s = sec(g.tick);
          if (s < 0 || s > EARLY_UTILITY_S) continue;
          utility.add(
            `${utilityKind(g.type)}|${landedAt(g)}`,
          );
        }
        let retake: CtRoundFact["retake"] = null;
        if (plant) {
          const alive = [...inRival].filter(
            (id) => (deathTick.get(id) ?? Infinity) > plant.tick,
          ).length;
          const survivors = [...inRival].filter((id) => !deathTick.has(id)).length;
          // Nobody fought after the plant and people lived: a save, not a failed retake.
          const fought = kills.some((k) => k.tick > plant.tick && inRival.has(k.attackerSteamId) !== inRival.has(k.victimSteamId));
          if (alive > 0) retake = { alive, result: won ? "won" : survivors > 0 && !fought ? "saved" : "lost" };
        }
        const fact = { ...emptyBreakdown(ex(probe), side, buy, won, positions, utility, thrown, common), setup, aggression, retake, shifted: [...positionsAt(freezeEnd + SHIFT_PROBE_S * m.tickRate)].map(([steamId, v]) => ({ steamId, place: v.place })) };
        roundLog.push(fact);
        acc.ct.push({
          ex: ex(probe),
          won,
          setup,
          positions,
          aggression,
          utility,
          retake,
          even: evenAtPlant(fact),
          buy,
        });
        if (buy === "pistol") {
          acc.pistolsCt.of++;
          if (won) acc.pistolsCt.n++;
        }
      }

      const last = roundLog[roundLog.length - 1];
      logged.set(last.round, last);
      const { s } = keyMoment(last, lossReason(last, (n) => logged.get(n)));
      const alive = aliveIn(round.frames, freezeEnd + s * m.tickRate, m.tickRate, new Set(duels.filter((d) => d.s <= s).map((d) => d.victim)));
      if (alive.length > 0)
        last.moment = {
          s,
          alive: alive.map((q) => {
            const [x, y] = flat(q.x, q.y, q.z);
            return { steamId: q.steamId, x, y, ours: inRival.has(q.steamId) };
          }),
          nades: m.grenades.flatMap((g) => {
            const type = utilityKind(g.type);
            const age = s - sec(g.tick);
            if (g.roundNumber !== round.number || age < 0 || age > (BURN_S[type] ?? 0)) return [];
            const [x, y] = flat(g.landX, g.landY, g.landZ);
            return [{ type, x, y }];
          }),
        };
    }
  }

  // ─── Summaries ────────────────────────────────────────
  const maps: MapAntiStrat[] = [...accs.values()]
    .sort(
      (a, b) => b.matches.size - a.matches.size || a.map.localeCompare(b.map),
    )
    .map((acc) => summarizeMap(acc, names));

  const playerList: RivalPlayer[] = [...players.values()]
    .map((s) => {
      const ctSpot = topSpot(s.ct);
      const roles: RivalPlayer["roles"] = [];
      if (s.kills > 0 && s.awpKills / s.kills >= AWP_SHARE) roles.push("awp");
      if (s.tRounds >= MIN_ROLE_ROUNDS && s.entries / s.tRounds >= 0.3)
        roles.push("entry");
      if (s.tRounds >= MIN_ROLE_ROUNDS && s.lurk / s.tRounds >= 0.4)
        roles.push("lurk");
      if (
        ctSpot &&
        ctSpot.of >= MIN_ROLE_ROUNDS &&
        ctSpot.rounds / ctSpot.of >= ANCHOR_SHARE
      )
        roles.push("anchor");
      return {
        steamId: s.steamId,
        name: s.name,
        matches: s.matches,
        kills: s.kills,
        deaths: s.deaths,
        adr: s.matches ? r1(s.adrSum / s.matches) : 0,
        rating: s.matches
          ? Math.round((s.ratingSum / s.matches) * 100) / 100
          : 0,
        firstKills: s.firstKills,
        firstDeaths: s.firstDeaths,
        awpKills: s.awpKills,
        ctSpot,
        tSpot: topSpot(s.tc),
        roles,
      };
    })
    .sort((a, b) => b.matches - a.matches || b.rating - a.rating);

  return {
    version: ANTISTRAT_VERSION,
    matches: reportMatches,
    maps,
    players: playerList,
    names,
    rounds: roundLog.sort((a, b) => a.matchId.localeCompare(b.matchId) || a.round - b.round),
  };
}

function emptyBreakdown(
  ex: Example,
  side: Side,
  buy: BuyKind,
  won: boolean,
  positions: Map<string, Spot>,
  utility: Set<string>,
  thrown: RoundBreakdown["thrown"],
  common: Pick<RoundBreakdown, "theirBuy" | "awp" | "awpKills" | "aliveAtPlant" | "plantS" | "plantAt" | "plantSite" | "endS" | "endReason" | "duels" | "score">,
): RoundBreakdown {
  return {
    matchId: ex.matchId,
    round: ex.round,
    side,
    buy,
    won,
    tick: ex.tick,
    positions: [...positions].map(([steamId, v]) => ({ steamId, place: v.place, x: v.at[0], y: v.at[1], ...(v.dead ? { dead: true } : {}) })),
    utility: [...utility].map((k) => {
      const [type, place] = k.split("|");
      return { type, place };
    }),
    thrown,
    aim: null,
    ...common,
    paths: [],
    site: null,
    pace: null,
    hitS: null,
    planted: false,
    playersOnSite: 0,
    lurkers: [],
    theirsOnSite: null,
    setup: null,
    aggression: [],
    retake: null,
  };
}

/** Label used when a position has no learned callout. */
export const zoneLabel = (z: Zone) => (z === "mid" ? "Mid" : `${z} site`);

function utilityTop(sets: Array<Set<string>>, n: number): UtilityUse[] {
  const c = new Counter<string>();
  for (const s of sets) for (const k of s) c.add(k);
  return c.top(n).map(([k, rounds]) => {
    const [type, place] = k.split("|");
    return { type, place, rounds };
  });
}

function placeShares(
  sets: Array<Set<string>>,
  of: number,
  n: number,
): PlaceShare[] {
  const c = new Counter<string>();
  for (const s of sets) for (const k of s) c.add(k);
  return c.top(n).map(([place, rounds]) => ({ place, rounds, of }));
}

/** Median position of each player over the given rounds (top 5 by rounds seen). */
function boardTokens(
  rounds: Array<{ positions: Map<string, Spot> }>,
  nameOf: (id: string) => string,
): BoardToken[] {
  const xs = new Map<string, Array<[number, number]>>();
  for (const r of rounds) {
    for (const [id, v] of r.positions) {
      const list = xs.get(id) ?? [];
      list.push(v.at);
      xs.set(id, list);
    }
  }
  return [...xs.entries()]
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, 5)
    .map(([id, ps]) => ({
      steamId: id,
      name: nameOf(id),
      x: Math.round(median(ps.map((p) => p[0]))),
      y: Math.round(median(ps.map((p) => p[1]))),
    }));
}

function summarizeMap(
  acc: MapAcc,
  names: Record<string, string>,
): MapAntiStrat {
  const nameOf = (id: string) => names[id] ?? id;
  const t = acc.t;
  const ct = acc.ct;

  const groups = new Map<string, TRoundFact[]>();
  for (const r of t) {
    if (!r.site || !r.pace) continue;
    const key = `${r.site}|${r.pace}`;
    const list = groups.get(key) ?? [];
    list.push(r);
    groups.set(key, list);
  }
  const executes: ExecuteGroup[] = [...groups.entries()]
    .map(([key, rs]) => {
      const [site, pace] = key.split("|") as ["A" | "B", Pace];
      return {
        site,
        pace,
        rounds: rs.length,
        wins: rs.filter((r) => r.won).length,
        hitS: r1(rs.reduce((s, r) => s + (r.hitS ?? 0), 0) / rs.length),
        planted: rs.filter((r) => r.planted).length,
        players: r1(rs.reduce((s, r) => s + r.playersOnSite, 0) / rs.length),
        utility: utilityTop(
          rs.map((r) => r.utility),
          5,
        ),
        examples: rs.slice(0, MAX_EXAMPLES).map((r) => r.ex),
      };
    })
    .sort((a, b) => b.rounds - a.rounds || b.wins - a.wins);

  const byBuy: MapAntiStrat["t"]["byBuy"] = {
    pistol: { rounds: 0, wins: 0, A: 0, B: 0 },
    eco: { rounds: 0, wins: 0, A: 0, B: 0 },
    force: { rounds: 0, wins: 0, A: 0, B: 0 },
    full: { rounds: 0, wins: 0, A: 0, B: 0 },
  };
  for (const r of t) {
    const b = byBuy[r.buy];
    b.rounds++;
    if (r.won) b.wins++;
    if (r.site) b[r.site]++;
  }

  const setupKey = (s: { A: number; mid: number; B: number }) =>
    `${s.A}|${s.mid}|${s.B}`;
  const setupGroups = new Map<string, CtRoundFact[]>();
  for (const r of ct) {
    if (!r.setup) continue;
    const list = setupGroups.get(setupKey(r.setup)) ?? [];
    list.push(r);
    setupGroups.set(setupKey(r.setup), list);
  }
  const setups: CtSetup[] = [...setupGroups.values()]
    .map((rs) => ({
      ...rs[0].setup!,
      rounds: rs.length,
      wins: rs.filter((r) => r.won).length,
      examples: rs.slice(0, MAX_EXAMPLES).map((r) => r.ex),
    }))
    .sort((a, b) => b.rounds - a.rounds);
  const topSetup = setups[0];
  const topSetupRounds = topSetup
    ? (setupGroups.get(setupKey(topSetup)) ?? [])
    : [];

  const aggro = new Map<string, { kills: number; deaths: number }>();
  for (const r of ct) {
    for (const a of r.aggression) {
      const o = aggro.get(a.place) ?? { kills: 0, deaths: 0 };
      aggro.set(a.place, o);
      if (a.kill) o.kills++;
      else o.deaths++;
    }
  }
  const plants = ct.filter((r) => r.retake && r.even);
  const retakeRounds = plants.filter((r) => r.retake!.result !== "saved");

  // Most common T default: rounds whose spots match the most frequent site/pace group.
  const topExec = executes[0];
  const tBoardRounds = topExec
    ? t.filter((r) => r.site === topExec.site && r.pace === topExec.pace)
    : t;

  const ctPlaces = ct.map(
    (r) => new Set([...r.positions.values()].map((v) => v.place)),
  );

  return {
    map: acc.map,
    matches: acc.matches.size,
    t: {
      rounds: t.length,
      wins: t.filter((r) => r.won).length,
      sites: {
        A: t.filter((r) => r.site === "A").length,
        B: t.filter((r) => r.site === "B").length,
        none: t.filter((r) => !r.site).length,
      },
      paces: {
        fast: t.filter((r) => r.pace === "fast").length,
        default: t.filter((r) => r.pace === "default").length,
        late: t.filter((r) => r.pace === "late").length,
      },
      executes,
      defaults: placeShares(
        t.map((r) => r.defaults),
        t.length,
        8,
      ),
      openings: [...acc.openings.entries()]
        .map(([place, o]) => ({ place, ...o }))
        .sort((a, b) => b.kills + b.deaths - (a.kills + a.deaths))
        .slice(0, 6),
      byBuy,
      lurkRounds: t.filter((r) => r.lurkers.length > 0).length,
      board: boardTokens(tBoardRounds, nameOf),
    },
    ct: {
      rounds: ct.length,
      wins: ct.filter((r) => r.won).length,
      setups: setups.slice(0, 5),
      positions: placeShares(ctPlaces, ct.length, 8),
      stacks: {
        A: ct.filter((r) => r.setup && r.setup.A >= 3).length,
        B: ct.filter((r) => r.setup && r.setup.B >= 3).length,
      },
      aggression: {
        rounds: ct.filter((r) => r.aggression.length > 0).length,
        places: [...aggro.entries()]
          .map(([place, o]) => ({ place, ...o }))
          .sort((a, b) => b.kills + b.deaths - (a.kills + a.deaths))
          .slice(0, 5),
      },
      utility: utilityTop(
        ct.map((r) => r.utility),
        6,
      ),
      retakes: {
        rounds: retakeRounds.length,
        won: retakeRounds.filter((r) => r.won).length,
        saved: plants.length - retakeRounds.length,
        aliveAtPlant: retakeRounds.length
          ? r1(
              retakeRounds.reduce((s, r) => s + r.retake!.alive, 0) /
                retakeRounds.length,
            )
          : 0,
      },
      board: boardTokens(topSetupRounds.length ? topSetupRounds : ct, nameOf),
    },
    pistols: { t: acc.pistolsT, ct: acc.pistolsCt },
    afterPistolLoss: acc.afterPistolLoss,
  };
}
