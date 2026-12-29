/**
 * Where a player wins and loses duels, place by place: the balance of kills
 * and deaths with the latest moments behind it. A place is called better or
 * worse only by `spotVerdict`, the app's one rule.
 *
 * Pure (no DB), covered by `npm run test:findings`.
 */
import { spotVerdict } from "@/lib/team/spot-stats";
import { winShare, type ZoneVerdict } from "@/lib/analysis/duel-zones";
import type { Side } from "@/lib/utils/sideSplit";

export interface PlaceMoment {
  /** The match it comes from (id). */
  match: string;
  round: number;
  tick: number;
  kill: boolean;
  /** The other player of the duel. */
  other: string;
  weapon: string;
  hs: boolean;
  /** Where the player stood, radar pixels. */
  x: number;
  y: number;
}

export interface PlaceEvent extends PlaceMoment {
  side: Side;
  /** Null off every named place. */
  place: string | null;
}

export interface Place {
  key: string;
  side: Side | null;
  /** Null for the groups without a place: `rest` of a side and `unnamed`. */
  place: string | null;
  kills: number;
  deaths: number;
  verdict: ZoneVerdict;
  /** On a spot where the player really stood, the closest one to the middle. */
  at: { x: number; y: number };
  /** Newest match first, a match's in round order. */
  moments: PlaceMoment[];
  /** The places a `rest` group adds up, the worst balance first. */
  parts?: Array<{ place: string; kills: number; deaths: number }>;
}

export interface PlaceBalance {
  /** More kills than deaths, the biggest difference first. */
  plus: Place[];
  minus: Place[];
  even: Place[];
  /** Named places over the limit or with a single duel, one group per side. */
  rest: Place[];
  /** Duels on spots no callout names. */
  unnamed: Place | null;
}

/** One duel somewhere says nothing: such places have no row while others have more. */
const ROW_DUELS = 2;
/** Moments kept per place; the counts are of all of them. */
export const PLACE_MOMENTS = 12;

const moment = ({ match, round, tick, kill, other, weapon, hs, x, y }: PlaceEvent): PlaceMoment => ({ match, round, tick, kill, other, weapon, hs, x, y });

function middle(events: PlaceEvent[]): { x: number; y: number } {
  const [cx, cy] = [events.reduce((s, e) => s + e.x, 0) / events.length, events.reduce((s, e) => s + e.y, 0) / events.length];
  const near = events.reduce((a, b) => (Math.hypot(b.x - cx, b.y - cy) < Math.hypot(a.x - cx, a.y - cy) ? b : a));
  return { x: near.x, y: near.y };
}

/** One map's duels. `events` newest match first; `shown` = rows per list, `Infinity` for every place, single duels too. */
export function placeBalance(events: PlaceEvent[], shown = Infinity): PlaceBalance {
  const count = (list: PlaceEvent[], kill: boolean) => list.filter((e) => e.kill === kill).length;
  const mean = (side: Side) => {
    const on = events.filter((e) => e.side === side && e.place);
    return winShare(count(on, true), count(on, false));
  };
  const means = { CT: mean("CT"), T: mean("T") };
  const groups = new Map<string, PlaceEvent[]>();
  for (const e of events) {
    if (!e.place) continue;
    const key = `${e.side}|${e.place.toLowerCase()}`;
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  const places = [...groups].map(([key, list]): Place => {
    const [kills, deaths, side] = [count(list, true), count(list, false), list[0].side];
    return { key, side, place: list[0].place, kills, deaths, verdict: spotVerdict({ kills, deaths }, means[side]), at: middle(list), moments: list.slice(0, PLACE_MOMENTS).map(moment) };
  });
  const diff = (p: Place) => Math.abs(p.kills - p.deaths);
  const ranked = places.sort((a, b) => diff(b) - diff(a) || b.kills + b.deaths - (a.kills + a.deaths) || a.key.localeCompare(b.key));
  const often = shown === Infinity ? [] : ranked.filter((p) => p.kills + p.deaths >= ROW_DUELS);
  const rows = often.length > 0 ? often : ranked;
  const all = {
    plus: rows.filter((p) => p.kills > p.deaths),
    minus: rows.filter((p) => p.kills < p.deaths),
    even: rows.filter((p) => p.kills === p.deaths),
  };
  const cut = { plus: all.plus.slice(0, shown), minus: all.minus.slice(0, shown), even: all.even };
  // Even places say the least: they only fill what the other two lists leave.
  cut.even = all.even.slice(0, Math.max(0, 2 * shown - cut.plus.length - cut.minus.length));
  const kept = new Set([...cut.plus, ...cut.minus, ...cut.even].map((p) => p.key));
  const group = (key: string, list: PlaceEvent[], side: Side | null = null): Place | null =>
    list.length > 0
      ? { key, side, place: null, kills: count(list, true), deaths: count(list, false), verdict: null, at: middle(list), moments: list.slice(0, PLACE_MOMENTS).map(moment) }
      : null;
  return {
    ...cut,
    rest: (["CT", "T"] as const).flatMap((side) => {
      const left = group(`rest-${side}`, events.filter((e) => e.side === side && e.place && !kept.has(`${e.side}|${e.place.toLowerCase()}`)), side);
      const parts = ranked.filter((p) => p.side === side && !kept.has(p.key)).sort((a, b) => a.kills - a.deaths - (b.kills - b.deaths));
      return left ? { ...left, parts: parts.map((p) => ({ place: p.place!, kills: p.kills, deaths: p.deaths })) } : [];
    }),
    unnamed: group("unnamed", events.filter((e) => !e.place)),
  };
}

// ─── Labels on the radar ─────────────────────────────────

/** A dot on the picture and the size of its label. */
export interface LabelSpot {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Point {
  x: number;
  y: number;
}
type Box = [left: number, top: number, right: number, bottom: number];

/** A dot with the ring around it. */
const DOT = 6;
/** Space between two labels. */
const APART = 4;
const DIRECTIONS = Array.from({ length: 16 }, (_, i) => (i * Math.PI) / 8);
/** Tried from the closest one out, times the wished distance. */
const STEPS = [1, 1.5, 2.2, 3.2, 4.5, 6.5];

const overlaps = (a: Box, b: Box, by = 0) => a[0] < b[2] + by && a[2] > b[0] - by && a[1] < b[3] + by && a[3] > b[1] - by;
const boxAt = ({ x, y }: Point, { w, h }: LabelSpot): Box => [x - w / 2, y - h / 2, x + w / 2, y + h / 2];

/** Does the line a–b go through the box? (Liang–Barsky) */
function crosses(a: Point, b: Point, [left, top, right, bottom]: Box): boolean {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  let [from, to] = [0, 1];
  for (const [p, q] of [[-dx, a.x - left], [dx, right - a.x], [-dy, a.y - top], [dy, bottom - a.y]]) {
    if (p === 0) {
      if (q < 0) return false;
      continue;
    }
    if (p < 0) from = Math.max(from, q / p);
    else to = Math.min(to, q / p);
  }
  return from < to;
}

/**
 * Centres of the labels: each stands `gap` off its dot, further out where it is
 * crowded, so that no dot, no other label and no line to one is covered and
 * everything stays inside the `w` × `h` picture. Several orders are tried and
 * the tidiest result wins.
 */
export function placeLabels(spots: LabelSpot[], w: number, h: number, gap = 16): Point[] {
  const dots = spots.map(({ x, y }): Box => [x - DOT, y - DOT, x + DOT, y + DOT]);
  const near = (s: LabelSpot) => spots.reduce((sum, o) => sum + 1 / (20 + Math.hypot(o.x - s.x, o.y - s.y)), 0);
  const all = spots.map((_, i) => i);
  const orders = [all, [...all].sort((a, b) => near(spots[b]) - near(spots[a])), [...all].sort((a, b) => spots[a].y - spots[b].y), [...all].sort((a, b) => spots[b].y - spots[a].y)];

  let best: { cost: number; at: Point[] } | null = null;
  for (const order of orders) {
    const at: Point[] = [];
    const done: number[] = [];
    let total = 0;
    for (const i of order) {
      const s = spots[i];
      let pick: { cost: number; x: number; y: number } | null = null;
      for (const step of STEPS) {
        for (const angle of DIRECTIONS) {
          const [ux, uy] = [Math.cos(angle), Math.sin(angle)];
          const side = (u: number) => Math.max(-1, Math.min(1, u * 1.5));
          const c = { x: s.x + ux * gap * step + (side(ux) * s.w) / 2, y: s.y + uy * gap * step + (side(uy) * s.h) / 2 };
          const box = boxAt(c, s);
          if (box[0] < 1 || box[1] < 1 || box[2] > w - 1 || box[3] > h - 1) continue;
          const bad =
            dots.filter((d) => overlaps(box, d)).length * 3 +
            done.filter((j) => overlaps(box, boxAt(at[j], spots[j]), APART)).length * 3 +
            dots.filter((d, j) => j !== i && !overlaps(d, dots[i]) && crosses(s, c, d)).length * 2 +
            done.filter((j) => crosses(spots[j], at[j], box) || crosses(s, c, boxAt(at[j], spots[j]))).length * 2;
          const cost = bad * 1000 + step * gap;
          if (!pick || cost < pick.cost) pick = { cost, ...c };
        }
        // Further out is only for a label that had no free place yet.
        if (pick && pick.cost < 1000) break;
      }
      at[i] = pick ?? { x: s.x, y: s.y };
      total += pick?.cost ?? 9000;
      done.push(i);
    }
    if (!best || total < best.cost) best = { cost: total, at };
  }
  return best!.at.map(({ x, y }) => ({ x, y }));
}
