/**
 * Data behind the utility target map: grenades of one or many matches grouped
 * by the place they landed in, who threw them from where, and what they cost.
 * Pure (no React, no canvas, no DB); used by /grenades and meant for the team
 * screens too. Covered by `npm run test:utility-verdict`.
 */
import type { GrenadeKind, Point3, ThrowTechnique } from "@/lib/analysis/utility";
import { isJudged, isWaste, needsChange, type ThrowVerdict } from "@/lib/analysis/utility-verdict";
import { matchLineups, type SeenThrow, type Way } from "@/lib/lineups/view";

/** One thrown grenade, ready to show: names, verdict and price already worked out. */
export interface UtilityEvent {
  id: string;
  matchId: string;
  type: GrenadeKind;
  round: number;
  side: "CT" | "T";
  steamId: string;
  player: string;
  /** Tick it went off. */
  tick: number;
  /** Tick it left the hand; null when unknown. */
  throwTick: number | null;
  /** Round clock at the throw, seconds left; null when unknown or after the plant. */
  clock: number | null;
  land: Point3;
  /** Callout of the landing; null when the map has no name there. */
  place: string | null;
  /** Where it was thrown from; null when the throw is unknown. */
  from: Point3 | null;
  fromPlace: string | null;
  /** The stored lineup group it belongs to (same start, view, technique and landing); null when it has none. */
  way: { id: string; technique: ThrowTechnique } | null;
  verdict: ThrowVerdict;
  /** Buy price, $. */
  cost: number;
  /** HP taken from enemies. */
  damage: number;
  kills: number;
  /** Enemies blind for ≥ 1 s, and their time together. */
  flashed: number;
  blindSec: number;
  teamHp: number;
  teamBlindSec: number;
}

/** From this many judged grenades a target or player gets a colour; below, only numbers. */
export const MIN_JUDGED = 5;
/** Landings without a callout this close together are one target (world units). */
const UNNAMED_RANGE = 350;

/** The order they were thrown in: a flash thrown after a smoke often goes off before it. */
export const byThrow = (a: Pick<UtilityEvent, "round" | "tick" | "throwTick">, b: Pick<UtilityEvent, "round" | "tick" | "throwTick">) =>
  a.round - b.round || (a.throwTick ?? a.tick) - (b.throwTick ?? b.tick);

export interface Tally {
  worked: number;
  wasted: number;
  team: number;
  /** worked + wasted + team. */
  judged: number;
  /** Smokes and everything else without a verdict. */
  neutral: number;
  /** $ of the judged grenades, and of those that gave nothing. */
  cost: number;
  wasteCost: number;
}

export function tally(events: readonly UtilityEvent[]): Tally {
  const t: Tally = { worked: 0, wasted: 0, team: 0, judged: 0, neutral: 0, cost: 0, wasteCost: 0 };
  for (const e of events) {
    if (!isJudged(e.verdict)) {
      t.neutral++;
      continue;
    }
    t.judged++;
    t.cost += e.cost;
    if (e.verdict === "worked") t.worked++;
    else if (e.verdict === "team") t.team++;
    else t.wasted++;
    if (isWaste(e.verdict)) t.wasteCost += e.cost;
  }
  return t;
}

/** Grenades that gave nothing. */
export const wasteOf = (t: Tally) => t.wasted + t.team;

/** The grenades a list shows: all of them, or in "no effect" only what gave nothing. */
export const listed = (events: readonly UtilityEvent[], waste: boolean) => (waste ? events.filter((e) => isWaste(e.verdict)) : [...events]);

export interface UtilityTarget extends Tally {
  key: string;
  /** Callout; null for a spot the map has no name for. */
  name: string | null;
  /** Middle landing: a real one, so the marker never sits in a wall. */
  at: Point3;
  events: UtilityEvent[];
  /** Key of the target this is only a part of (`splitTarget`). */
  parent?: string;
}

const d2 = (a: Point3, b: Point3) => Math.hypot(a.x - b.x, a.y - b.y);

/** The point closest to the middle of all of them. */
export function middlePoint(points: readonly Point3[]): Point3 {
  const mean = { x: 0, y: 0, z: 0 };
  for (const p of points) {
    mean.x += p.x / points.length;
    mean.y += p.y / points.length;
    mean.z += p.z / points.length;
  }
  return points.reduce((best, p) => (d2(p, mean) < d2(best, mean) ? p : best), points[0]);
}

/** Grenades by the place they landed in, busiest first; `byWaste` puts the most wasted first. */
export function groupTargets(events: readonly UtilityEvent[], byWaste = false): UtilityTarget[] {
  const groups = new Map<string, { name: string | null; events: UtilityEvent[] }>();
  const unnamed: Array<{ key: string; lead: Point3 }> = [];
  for (const e of [...events].sort(byThrow)) {
    let key: string;
    if (e.place) key = `place:${e.place}`;
    else {
      let spot = unnamed.find((u) => d2(u.lead, e.land) <= UNNAMED_RANGE && Math.abs(u.lead.z - e.land.z) <= UNNAMED_RANGE);
      if (!spot) {
        spot = { key: `at:${Math.round(e.land.x)}:${Math.round(e.land.y)}`, lead: e.land };
        unnamed.push(spot);
      }
      key = spot.key;
    }
    const g = groups.get(key);
    if (g) g.events.push(e);
    else groups.set(key, { name: e.place, events: [e] });
  }
  return [...groups]
    .map(([key, g]) => ({ key, ...g, at: middlePoint(g.events.map((e) => e.land)), ...tally(g.events) }))
    .sort(
      (a, b) =>
        (byWaste ? wasteOf(b) - wasteOf(a) || b.wasteCost - a.wasteCost : b.judged - a.judged) ||
        b.neutral - a.neutral ||
        a.key.localeCompare(b.key)
    );
}

/** Above this many grenades one ring would hide where in the place they really land. */
export const SPLIT_FROM = 30;
/** Parts of one target at most… */
const PARTS_MAX = 4;
/** …this far from each other (world units)… */
const PARTS_APART = 350;
/** …each with at least so many grenades. */
const PART_MIN = 3;

/**
 * A big target as 2–4 clusters of its real landings, or just itself when it is
 * small or everything lands in one spot. Every grenade is in exactly one part,
 * so the parts always add up to the target.
 */
export function splitTarget(target: UtilityTarget): UtilityTarget[] {
  if (target.events.length <= SPLIT_FROM) return [target];
  for (let n = PARTS_MAX; n > 1; n--) {
    const parts = clusters(target.events, n);
    const apart = parts.every((a, i) => parts.every((b, j) => i >= j || d2(a.at, b.at) >= PARTS_APART));
    if (parts.length < n || !apart || parts.some((p) => p.events.length < PART_MIN)) continue;
    return parts
      .map((p) => ({ ...p, ...tally(p.events), name: target.name, parent: target.key }))
      .sort((a, b) => b.judged - a.judged || b.neutral - a.neutral)
      .map((p, i) => ({ ...p, key: `${target.key}#${i}` }));
  }
  return [target];
}

/** k-means over the landings, started from points far from each other, so the result is always the same. */
function clusters(events: readonly UtilityEvent[], n: number): Array<{ at: Point3; events: UtilityEvent[] }> {
  const lands = events.map((e) => e.land);
  const middles = [middlePoint(lands)];
  const gap = (p: Point3) => Math.min(...middles.map((m) => d2(p, m)));
  while (middles.length < n) middles.push(lands.reduce((far, p) => (gap(p) > gap(far) ? p : far)));
  let groups: UtilityEvent[][] = [];
  for (let pass = 0; pass < 30; pass++) {
    groups = middles.map(() => []);
    for (const e of events) groups[middles.reduce((best, m, i) => (d2(e.land, m) < d2(e.land, middles[best]) ? i : best), 0)].push(e);
    groups.forEach((g, i) => {
      if (g.length > 0) middles[i] = { x: g.reduce((s, e) => s + e.land.x, 0) / g.length, y: g.reduce((s, e) => s + e.land.y, 0) / g.length, z: 0 };
    });
  }
  return groups.filter((g) => g.length > 0).map((g) => ({ at: middlePoint(g.map((e) => e.land)), events: g }));
}

export interface UtilityRoute {
  key: string;
  steamId: string;
  player: string;
  fromPlace: string | null;
  events: UtilityEvent[];
}

/** Who threw at a target and from where, most grenades first; of each, those that worked first, so a shortened list never hides them. */
export function throwerRoutes(events: readonly UtilityEvent[]): UtilityRoute[] {
  const out = new Map<string, UtilityRoute>();
  for (const e of events) {
    const key = `${e.steamId}|${e.fromPlace ?? ""}`;
    const r = out.get(key);
    if (r) r.events.push(e);
    else out.set(key, { key, steamId: e.steamId, player: e.player, fromPlace: e.fromPlace, events: [e] });
  }
  const empty = (e: UtilityEvent) => Number(e.verdict !== "worked");
  return [...out.values()]
    .sort((a, b) => b.events.length - a.events.length || a.events[0].round - b.events[0].round)
    .map((r) => ({ ...r, events: [...r.events].sort((a, b) => empty(a) - empty(b)) }));
}

export interface SourceBeam {
  key: string;
  name: string | null;
  at: Point3;
  count: number;
}

/** The places a target's grenades came from; grenades with an unknown throw are left out. */
export function sourceBeams(events: readonly UtilityEvent[]): SourceBeam[] {
  const known = events.filter((e): e is UtilityEvent & { from: Point3 } => e.from != null);
  const groups = groupTargets(known.map((e) => ({ ...e, land: e.from, place: e.fromPlace })));
  return groups.map((g) => ({ key: g.key, name: g.name, at: g.at, count: g.events.length }));
}

/** So many judged throws of one kind make it "repeated". */
const REPEATED_FROM = 3;

/** A throw of the same way in another match the viewer may open. */
export interface ThrowElsewhere {
  wayId: string;
  matchId: string;
  steamId: string;
  verdict: ThrowVerdict;
}

export interface Repeat {
  key: string;
  /** Who threw it, most throws first. */
  players: string[];
  type: GrenadeKind;
  fromPlace: string | null;
  place: string | null;
  /** The stored lineup group most of them belong to. */
  wayId: string | null;
  /** The judged throws in this match. */
  events: UtilityEvent[];
  worked: number;
  /** The same players' judged throws of this way in all of the viewer's matches; null = only this one. */
  total: { worked: number; judged: number; matches: number } | null;
  /** Enough throws for nothing to say so (`needsChange`). */
  change: boolean;
}

/**
 * Repeated throws with their plain result ("2/3"). What counts as repeated is
 * decided by the same function as on /lineups: thrown the same way, or by one
 * player from one place at one spot in different ways.
 */
export function repeatedThrows(events: readonly UtilityEvent[], elsewhere: readonly ThrowElsewhere[] = []): Repeat[] {
  const eventOf = new Map<Point3, UtilityEvent>();
  const ways = new Map<string, Way>();
  const seen = events.flatMap((e): SeenThrow[] => {
    if (!e.way || !e.from || e.throwTick == null) return [];
    const at = { ...e.from, land: e.land };
    // Only the type and technique matter for grouping; the view is already in the group.
    if (!ways.has(e.way.id)) ways.set(e.way.id, { key: e.way.id, type: e.type, technique: e.way.technique, ...at, pitch: 0, yaw: 0, landPlace: e.place, throwPlace: e.fromPlace });
    const t: SeenThrow = { ...at, groupId: e.way.id, matchId: e.matchId, steamId: e.steamId, side: e.side, round: e.round, tick: e.throwTick, clock: e.clock, verdict: e.verdict };
    eventOf.set(t, e);
    return [t];
  });
  const { repeated, mixed } = matchLineups(seen, ways, new Set(events.map((e) => e.matchId)), (p) => eventOf.get(p)?.fromPlace ?? null);
  const worked = (list: ReadonlyArray<{ verdict: ThrowVerdict }>) => list.filter((t) => t.verdict === "worked").length;
  return [...repeated.map((w) => ({ ...w, sameWay: true })), ...mixed.map((w) => ({ ...w, sameWay: false }))]
    .flatMap(({ key, throws, sameWay }): Repeat[] => {
      const judged = throws.flatMap((t) => eventOf.get(t) ?? []).filter((e) => isJudged(e.verdict));
      if (judged.length < REPEATED_FROM) return [];
      const who = new Set(judged.map((e) => e.steamId));
      const others = sameWay ? elsewhere.filter((t) => t.wayId === key && who.has(t.steamId) && isJudged(t.verdict)) : [];
      const all = [...judged, ...others];
      return [
        {
          key,
          players: byCount(judged.map((e) => e.player)),
          type: judged[0].type,
          fromPlace: byCount(judged.map((e) => e.fromPlace))[0],
          place: byCount(judged.map((e) => e.place))[0],
          wayId: byCount(judged.flatMap((e) => e.way?.id ?? []))[0] ?? null,
          events: judged,
          worked: worked(judged),
          total: others.length > 0 ? { worked: worked(all), judged: all.length, matches: new Set(all.map((t) => t.matchId)).size } : null,
          change: needsChange(all.map((t) => t.verdict)),
        },
      ];
    })
    .sort((a, b) => Number(b.change) - Number(a.change) || b.events.length - a.events.length || a.events[0].round - b.events[0].round);
}

/** Repeats that gave nothing at least once, those with the most empty throws first; "to change" stays on top. */
export function wastedRepeats(repeats: readonly Repeat[]): Repeat[] {
  const empty = (r: Repeat) => r.events.length - r.worked;
  return repeats.filter((r) => empty(r) > 0).sort((a, b) => Number(b.change) - Number(a.change) || empty(b) - empty(a) || a.events.length - b.events.length);
}

/** Different values, the most frequent first. */
function byCount<T>(values: readonly T[]): T[] {
  const n = new Map<T, number>();
  for (const v of values) n.set(v, (n.get(v) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]).map(([v]) => v);
}

export interface PlayerUtilityRow extends Tally {
  steamId: string;
  player: string;
  byType: Record<GrenadeKind, number>;
  flashed: number;
  damage: number;
}

export function playerRows(events: readonly UtilityEvent[], byWaste = false): PlayerUtilityRow[] {
  const by = new Map<string, UtilityEvent[]>();
  for (const e of events) by.set(e.steamId, [...(by.get(e.steamId) ?? []), e]);
  return [...by]
    .map(([steamId, list]) => {
      const byType: Record<GrenadeKind, number> = { SMOKE: 0, FLASH: 0, HE: 0, MOLOTOV: 0, DECOY: 0 };
      let flashed = 0;
      let damage = 0;
      for (const e of list) {
        byType[e.type]++;
        flashed += e.flashed;
        damage += e.damage;
      }
      return { steamId, player: list[0].player, byType, flashed, damage, ...tally(list) };
    })
    .sort((a, b) => (byWaste ? b.wasteCost - a.wasteCost : b.worked - a.worked) || b.judged - a.judged || a.steamId.localeCompare(b.steamId));
}

// ─── Marker layout ───────────────────────────────────────

export interface Circle {
  x: number;
  y: number;
  r: number;
}

/** A marker is never drawn further than this many of its radii from where the grenade landed. */
const MAX_SHIFT = 2;

/** A circle after spreading: `home` is the true point it was moved away from. */
export type Spread<T extends Circle> = T & { home: { x: number; y: number } };

/** Pushed further than its own radius: the drawing ties it to `home` with a line. */
export const needsLeader = (c: Spread<Circle>) => Math.hypot(c.x - c.home.x, c.y - c.home.y) > c.r;

/**
 * Pushes circles apart until they are `gap` from each other and inside the
 * picture, but never further than `MAX_SHIFT` radii from their true point:
 * past that they overlap instead of showing a wrong place.
 */
export function spreadCircles<T extends Circle>(circles: readonly T[], gap: number, size: number): Spread<T>[] {
  const out = circles.map((c): Spread<T> => ({ ...c, home: { x: c.x, y: c.y } }));
  for (let pass = 0; pass < 80; pass++) {
    let moved = false;
    for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) {
        const a = out[i];
        const b = out[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y || 0.1;
        const d = Math.hypot(dx, dy);
        const want = a.r + b.r + gap;
        if (d >= want) continue;
        const k = (want - d) / 2 / d;
        a.x -= dx * k;
        a.y -= dy * k;
        b.x += dx * k;
        b.y += dy * k;
        moved = true;
      }
    }
    for (const c of out) {
      const dx = c.x - c.home.x;
      const dy = c.y - c.home.y;
      const over = Math.hypot(dx, dy) / (c.r * MAX_SHIFT);
      if (over <= 1) continue;
      c.x = c.home.x + dx / over;
      c.y = c.home.y + dy / over;
    }
    if (!moved) break;
  }
  for (const c of out) {
    c.x = Math.min(size - c.r, Math.max(c.r, c.x));
    c.y = Math.min(size - c.r, Math.max(c.r, c.y));
  }
  return out;
}

type Box = [x0: number, y0: number, x1: number, y1: number];

const hits = (a: Box, b: Box) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
const gapTo = (b: Box, c: Circle) => Math.hypot(Math.max(b[0] - c.x, 0, c.x - b[2]), Math.max(b[1] - c.y, 0, c.y - b[3])) - c.r;

/**
 * A free place for a `w` × `h` caption next to its circle: below it when it
 * can, otherwise around it, never on another marker or caption and never
 * closer to a neighbour than to its own. Null when there is none. Adds the
 * box to `taken`.
 */
export function placeCaption(own: Circle, w: number, h: number, others: readonly Circle[], taken: Box[], size: number, reach: number): Box | null {
  let best: { box: Box; cost: number } | null = null;
  for (let d = reach * 0.08; d <= reach; d += reach * 0.12) {
    for (let i = 0; i < 24; i++) {
      const a = Math.PI / 2 + (i * Math.PI) / 12;
      const x = own.x + Math.cos(a) * (own.r + d + w / 2);
      const y = own.y + Math.sin(a) * (own.r + d + h / 2);
      const box: Box = [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
      if (box[0] < 2 || box[1] < 2 || box[2] > size - 2 || box[3] > size - 2 || taken.some((t) => hits(t, box))) continue;
      const mine = gapTo(box, own);
      if (mine < 0) continue;
      const near = Math.min(Infinity, ...others.map((o) => gapTo(box, o)));
      if (near < mine + reach * 0.06) continue;
      const slanted = Math.abs(Math.cos(a)) > 0.2 && Math.abs(Math.sin(a)) > 0.2;
      const cost = mine / reach + (slanted ? 0.12 : 0) + (Math.sin(a) < 0 ? 0.04 : 0);
      if (!best || cost < best.cost) best = { box, cost };
    }
  }
  if (!best) return null;
  taken.push(best.box);
  return best.box;
}
