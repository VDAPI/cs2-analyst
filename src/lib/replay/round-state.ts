/**
 * The state of a round over time: who is alive until when, what every kill did
 * to the numbers, and which mistakes matter. Shared by the timeline, the
 * mistakes list and the kill list so they name the same moment the same way.
 * Players are matched by SteamID, never by nick. Pure, covered by
 * scripts/test-round-state.ts.
 */
import type { FindingSeverity } from "@/lib/findings/catalog";
import type { FindingView } from "@/lib/findings/view";
import { WEAPON_LABEL } from "@/lib/utils/weapons";
import { ROUND_S } from "./clock";
import { TICK_RATE, type KillEvent, type ReplayBombEvent, type RoundData, type Side, type TickFrame } from "./types";

/** A mistake this close before the player's death belongs to that death. */
const DEATH_WINDOW = 2 * TICK_RATE;
/** Beyond this disadvantage the round was lost anyway: no "!" on the timeline. */
const MAX_DISADVANTAGE = 2;
/** The bomb event can come a few ticks after the round's end. */
const END_SLACK = TICK_RATE / 2;

/** Samples are at most half a second apart, so "last seen alive" lags the event. */
const SAMPLE_SLACK = TICK_RATE;

const RANK: Record<FindingSeverity, number> = { high: 0, medium: 1, low: 2 };

export type Alive = Record<Side, number>;

// ─── Mistakes ────────────────────────────────────────────

/** One moment of one player: everything found at the same tick, or in the 2 s before they died. */
export interface Moment {
  /** Names the moment: the most serious mistake, nearest to the death when several are equally serious. */
  top: FindingView;
  /** Every finding of the moment, oldest first (`top` included). */
  items: FindingView[];
  /** The death it ended with, or null. */
  death: KillEvent | null;
}

/** Findings as moments, oldest first. Both lists may span one round or the whole match. */
export function moments(findings: FindingView[], kills: KillEvent[]): Moment[] {
  const deaths = new Map<string, KillEvent[]>();
  for (const k of kills) deaths.set(k.victimSteamId, [...(deaths.get(k.victimSteamId) ?? []), k]);

  const groups = new Map<string, { items: FindingView[]; death: KillEvent | null }>();
  for (const f of [...findings].sort((a, b) => a.tick - b.tick)) {
    const death = deaths.get(f.steamId)?.find((k) => f.tick <= k.tick && f.tick >= k.tick - DEATH_WINDOW) ?? null;
    const key = `${f.steamId}:${death ? `d${death.tick}` : f.tick}`;
    const group = groups.get(key);
    if (group) group.items.push(f);
    else groups.set(key, { items: [f], death });
  }
  return [...groups.values()].map(({ items, death }) => ({
    items,
    death,
    top: items.reduce((a, b) => (RANK[b.severity] < RANK[a.severity] || (death && b.severity === a.severity) ? b : a)),
  }));
}

/**
 * What the mistakes list shows with nothing filtered out: everything the
 * selected player did, else our players' mistakes, else (foreign match) everyone's.
 */
export function listedMoments(findings: FindingView[], kills: KillEvent[], ownSteamIds: string[], selected: string | null): Moment[] {
  const mine = (id: string) => (selected ? id === selected : ownSteamIds.length === 0 || ownSteamIds.includes(id));
  return moments(findings.filter((f) => mine(f.steamId)), kills);
}

// ─── Kills and numbers ───────────────────────────────────

export interface RoundKill extends KillEvent {
  victimSide: Side;
  /** Null when the world killed them. */
  attackerSide: Side | null;
  /** Players alive on both sides just before and after. */
  before: Alive;
  after: Alive;
}

export interface RoundPlayer {
  steamId: string;
  name: string;
  side: Side;
  /** Number in the roster and on the map: 1… within the side, in the frames' order. */
  slot: number;
}

/** Everyone who played the round, numbered the way the map and the rosters number them. */
export function roundPlayers(frames: TickFrame[]): RoundPlayer[] {
  const seen = new Map<string, RoundPlayer>();
  const count: Alive = { CT: 0, T: 0 };
  for (const f of frames) {
    for (const p of f.players) {
      if (!seen.has(p.steamId)) seen.set(p.steamId, { steamId: p.steamId, name: p.name, side: p.team, slot: ++count[p.team] });
    }
  }
  return [...seen.values()];
}

/** Kills until the round's end with the numbers around them. Empty without frames (sides unknown). */
export function roundKills(round: Pick<RoundData, "frames" | "kills" | "endTick">): RoundKill[] {
  const players = roundPlayers(round.frames);
  const side = new Map(players.map((p) => [p.steamId, p.side]));
  const gone = goneAt(round.frames);
  const dead = new Set<string>();
  const count = (s: Side, tick: number) =>
    players.filter((p) => p.side === s && !dead.has(p.steamId) && (gone.get(p.steamId) ?? Infinity) > tick - SAMPLE_SLACK).length;
  const out: RoundKill[] = [];
  for (const k of [...round.kills].sort((a, b) => a.tick - b.tick)) {
    const victimSide = side.get(k.victimSteamId);
    if (k.tick > round.endTick || !victimSide || dead.has(k.victimSteamId)) continue;
    const after: Alive = { CT: count("CT", k.tick), T: count("T", k.tick) };
    const before = { ...after };
    // The victim counts as alive before, also when their last sample is older than the slack.
    if ((gone.get(k.victimSteamId) ?? Infinity) > k.tick - SAMPLE_SLACK) after[victimSide]--;
    else before[victimSide]++;
    dead.add(k.victimSteamId);
    out.push({ ...k, victimSide, attackerSide: side.get(k.attackerSteamId) ?? null, before, after });
  }
  return out;
}

/** Bullets only: not a grenade, fire, knife, fall or the bomb. */
export function isGunKill(weapon: string): boolean {
  return weapon.toLowerCase().replace(/^weapon_|_off$/g, "") in WEAPON_LABEL;
}

// ─── Guns ────────────────────────────────────────────────

const GUNS = new Set(Object.values(WEAPON_LABEL));

/** The guns one player had in hand. */
export interface GunLine {
  /** Every change of gun, oldest first. */
  drawn: { tick: number; weapon: string }[];
  /** What to name before the first of them; null when it can't be told. */
  first: string | null;
}

/** This close to a body its gun can be picked up, in game units. */
const PICKUP_U = 200;

/**
 * The stored frames know only what is in hand, not what is carried. So a gun
 * counts as carried from the moment it was first out, and before that only the
 * first gun drawn that wasn't picked up on the way. "Picked up" = somebody who
 * held the same gun had died before, and the player went past the body between
 * the death and the draw. A gun handed over by a living teammate, or bought in
 * the last seconds before it came out, can't be told apart. Once per round.
 */
export function roundGuns({ frames, kills }: Pick<RoundData, "frames" | "kills">): Map<string, GunLine> {
  const lines = new Map<string, GunLine>();
  for (const f of frames) {
    for (const p of f.players) {
      if (!p.isAlive || !GUNS.has(p.weapon)) continue;
      const line = lines.get(p.steamId) ?? { drawn: [], first: null };
      if (line.drawn.at(-1)?.weapon !== p.weapon) line.drawn.push({ tick: f.tick, weapon: p.weapon });
      lines.set(p.steamId, line);
    }
  }
  const pickedUp = (steamId: string, gun: GunLine["drawn"][number]) => {
    const bodies = kills.filter((k) => k.tick < gun.tick && lines.get(k.victimSteamId)?.drawn.some((d) => d.weapon === gun.weapon));
    return bodies.some((k) =>
      frames.some((f) => {
        if (f.tick < k.tick || f.tick > gun.tick) return false;
        const p = f.players.find((x) => x.steamId === steamId);
        return !!p && Math.hypot(p.x - k.victimX, p.y - k.victimY, p.z - k.victimZ) < PICKUP_U;
      })
    );
  };
  for (const [steamId, line] of lines) line.first = line.drawn.find((g) => !pickedUp(steamId, g))?.weapon ?? null;
  return lines;
}

/** The gun a living player plays with at `tick`; what is in hand when that isn't known. `out` = it is in hand now. */
export function gunAt(line: GunLine | undefined, tick: number, inHand: string): { weapon: string; out: boolean } {
  if (!line || GUNS.has(inHand)) return { weapon: inHand, out: true };
  const gun = line.drawn.findLast((d) => d.tick <= tick)?.weapon ?? line.first;
  return gun ? { weapon: gun, out: false } : { weapon: inHand, out: true };
}

// ─── What matters on the timeline ────────────────────────

/**
 * The few mistakes worth a "!" on the timeline, by victim (a player dies once
 * a round): the serious mistake one of our players made in the 2 s before an
 * enemy shot them, while the enemy had at most two players more.
 */
export function criticalMoments(findings: FindingView[], kills: RoundKill[], ownSteamIds: string[]): Map<string, FindingView> {
  const own = new Set(ownSteamIds);
  const byVictim = new Map(kills.map((k) => [k.victimSteamId, k]));
  const out = new Map<string, FindingView>();
  for (const m of moments(findings.filter((f) => own.has(f.steamId)), kills)) {
    const k = m.death && byVictim.get(m.death.victimSteamId);
    if (!k || m.top.severity !== "high" || !isGunKill(k.weapon)) continue;
    if (!k.attackerSide || k.attackerSide === k.victimSide) continue;
    if (k.before[k.attackerSide] - k.before[k.victimSide] <= MAX_DISADVANTAGE) out.set(k.victimSteamId, m.top);
  }
  return out;
}

/** The "!" that show: with a player selected only theirs, like the diamonds and the list. */
export function shownCritical(critical: Map<string, FindingView>, selected: string | null): Map<string, FindingView> {
  return selected ? new Map([...critical].filter(([victim]) => victim === selected)) : critical;
}

// ─── The whole round ─────────────────────────────────────

/** One player's life in the round. */
export interface PlayerLine extends RoundPlayer {
  /** Last tick alive: the death, or the round's end. */
  until: number;
  /** Null = survived, or left the server. */
  kill: RoundKill | null;
}

export type EndReason = "elimination" | "defused" | "exploded" | "time";

export interface RoundState {
  /** Ends of the timeline: freeze time's end → round's end. */
  start: number;
  end: number;
  /** Per side, first to die first; survivors last. */
  lines: Record<Side, PlayerLine[]>;
  kills: RoundKill[];
  /** Mistakes marked "!", by victim's SteamID. */
  critical: Map<string, FindingView>;
  plant: ReplayBombEvent | null;
  /** Null when it can't be told (surrender, missing data). */
  result: { reason: EndReason; winner: Side } | null;
}

export function buildRoundState(
  round: RoundData & { freezeEnd: number },
  /** Findings of this round. */
  findings: FindingView[],
  ownSteamIds: string[]
): RoundState {
  const { frames, endTick: end } = round;
  // A round can end inside its freeze time (surrender).
  const start = round.freezeEnd < end ? round.freezeEnd : Math.min(round.startTick, end);
  const kills = roundKills(round);
  const plant = round.bombEvents.find((b) => b.type === "PLANTED" && b.tick <= end) ?? null;

  const killOf = new Map(kills.map((k) => [k.victimSteamId, k]));
  const gone = goneAt(frames);
  const lines: Record<Side, PlayerLine[]> = { CT: [], T: [] };
  for (const p of roundPlayers(frames)) {
    const kill = killOf.get(p.steamId) ?? null;
    const until = kill?.tick ?? Math.min(end, gone.get(p.steamId) ?? end);
    if (!kill && until < start) continue; // never played the round
    lines[p.side].push({ ...p, kill, until: Math.max(start, until) });
  }
  for (const s of ["CT", "T"] as const) lines[s].sort((a, b) => a.until - b.until || Number(!a.kill) - Number(!b.kill));

  return { start, end, lines, kills, critical: criticalMoments(findings, kills, ownSteamIds), plant, result: roundResult(round, kills, plant) };
}

/** Last tick alive of everyone not alive in the last frame: died, left the server or never spawned (-Infinity). */
function goneAt(frames: TickFrame[]): Map<string, number> {
  const last = new Map<string, number>();
  for (const f of frames) {
    for (const p of f.players) {
      if (p.isAlive) last.set(p.steamId, f.tick);
      else if (!last.has(p.steamId)) last.set(p.steamId, -Infinity);
    }
  }
  const final = frames.at(-1)?.tick ?? 0;
  return new Map([...last].filter(([, tick]) => tick < final));
}

function roundResult(
  round: RoundData & { freezeEnd: number },
  kills: RoundKill[],
  plant: ReplayBombEvent | null
): RoundState["result"] {
  const bomb = round.bombEvents.find((b) => b.type !== "PLANTED" && b.tick <= round.endTick + END_SLACK);
  if (bomb) return bomb.type === "DEFUSED" ? { reason: "defused", winner: "CT" } : { reason: "exploded", winner: "T" };
  const alive = kills.at(-1)?.after;
  if (alive?.CT === 0) return { reason: "elimination", winner: "T" };
  if (alive?.T === 0) return { reason: "elimination", winner: "CT" };
  // One second of slack: the stored end can come just before 0:00.
  const ranOut = round.endTick >= round.freezeEnd + (ROUND_S - 1) * TICK_RATE;
  return !plant && ranOut ? { reason: "time", winner: "CT" } : null;
}

/** Last kill at or before `tick`, as an index into `kills` (-1 = none yet). */
export function lastKillIndex(kills: RoundKill[], tick: number): number {
  return kills.findLastIndex((k) => k.tick <= tick);
}

const livesAt = (state: RoundState, l: PlayerLine, tick: number) => tick < l.until || (l.until === state.end && !l.kill);

/** Players alive on both sides at `tick`. */
export function aliveAt(state: RoundState, tick: number): Alive {
  const count = (s: Side) => state.lines[s].filter((l) => livesAt(state, l, tick)).length;
  return { CT: count("CT"), T: count("T") };
}

/**
 * Is this player alive at `tick`? Ask this, never `isAlive` of the last sample:
 * it still says yes for a moment after the kill, and for good when the round ends with it.
 */
export function isLiving(state: RoundState, steamId: string, tick: number): boolean {
  return [...state.lines.CT, ...state.lines.T].some((l) => l.steamId === steamId && livesAt(state, l, tick));
}

// ─── Stepping from event to event ────────────────────────

/** Something worth stopping at: a death, the plant or a serious mistake. */
export interface RoundEvent {
  tick: number;
  /** Names it within the round, also when two happen on one tick. */
  key: string;
  /** The mistake to light up on the list and the map. */
  finding: FindingView | null;
}

export const deathKey = (victimSteamId: string): string => `d:${victimSteamId}`;
export const mistakeKey = (id: string): string => `f:${id}`;

/** Oldest first. A serious mistake that ended in a death is one event with it. */
export function roundEvents(state: RoundState, listed: Moment[]): RoundEvent[] {
  const serious = listed.filter((m) => m.top.severity === "high");
  const died = new Map(serious.flatMap((m) => (m.death ? [[m.death.victimSteamId, m.top] as const] : [])));
  const out: RoundEvent[] = state.kills.map((k) => ({ tick: k.tick, key: deathKey(k.victimSteamId), finding: died.get(k.victimSteamId) ?? null }));
  const dead = new Set(state.kills.map((k) => k.victimSteamId));
  for (const m of serious) {
    if (!m.death || !dead.has(m.death.victimSteamId)) out.push({ tick: m.top.tick, key: mistakeKey(m.top.id), finding: m.top });
  }
  if (state.plant) out.push({ tick: state.plant.tick, key: "plant", finding: null });
  return out.sort((a, b) => a.tick - b.tick);
}

/** Playing this long after a jump still counts as standing at its event, so quick presses move on. */
const STEP_GRACE = 1.5 * TICK_RATE;

/**
 * The next (+1) or previous (-1) event from `at`. Every event is opened `lead`
 * ticks before it happens; `aim` = the event jumped to last.
 */
export function stepEvent(events: RoundEvent[], at: number, dir: 1 | -1, lead: number, aim: string | null): RoundEvent | null {
  const i = events.findIndex((e) => e.key === aim);
  const since = i < 0 ? Infinity : at - (events[i].tick - lead);
  if (since >= -1 && since < STEP_GRACE) return events[i + dir] ?? null;
  return (dir > 0 ? events.find((e) => e.tick - lead > at + 1) : events.findLast((e) => e.tick - lead < at - 1)) ?? null;
}
