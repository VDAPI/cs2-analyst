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
  /** Null for everything without a row of its own. */
  place: string | null;
  kills: number;
  deaths: number;
  verdict: ZoneVerdict;
  /** On a spot where the player really stood, the closest one to the middle. */
  at: { x: number; y: number };
  /** Newest match first, a match's in round order. */
  moments: PlaceMoment[];
}

export interface PlaceBalance {
  /** More kills than deaths, the biggest difference first. */
  plus: Place[];
  minus: Place[];
  even: Place[];
  /** Rows over the limit and spots without a name. */
  rest: Place | null;
}

/** Moments kept per place; the counts are of all of them. */
export const PLACE_MOMENTS = 12;

const moment = ({ match, round, tick, kill, other, weapon, hs, x, y }: PlaceEvent): PlaceMoment => ({ match, round, tick, kill, other, weapon, hs, x, y });

function middle(events: PlaceEvent[]): { x: number; y: number } {
  const [cx, cy] = [events.reduce((s, e) => s + e.x, 0) / events.length, events.reduce((s, e) => s + e.y, 0) / events.length];
  const near = events.reduce((a, b) => (Math.hypot(b.x - cx, b.y - cy) < Math.hypot(a.x - cx, a.y - cy) ? b : a));
  return { x: near.x, y: near.y };
}

/** One map's duels. `events` newest match first; `shown` = rows per list, `Infinity` for every place. */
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
  const all = {
    plus: ranked.filter((p) => p.kills > p.deaths),
    minus: ranked.filter((p) => p.kills < p.deaths),
    even: ranked.filter((p) => p.kills === p.deaths),
  };
  const cut = { plus: all.plus.slice(0, shown), minus: all.minus.slice(0, shown), even: all.even };
  // Even places say the least: they only fill what the other two lists leave.
  cut.even = all.even.slice(0, Math.max(0, 2 * shown - cut.plus.length - cut.minus.length));
  const kept = new Set([...cut.plus, ...cut.minus, ...cut.even].map((p) => p.key));
  const left = events.filter((e) => !e.place || !kept.has(`${e.side}|${e.place.toLowerCase()}`));
  return {
    ...cut,
    rest:
      left.length > 0
        ? { key: "rest", side: null, place: null, kills: count(left, true), deaths: count(left, false), verdict: null, at: middle(left), moments: left.slice(0, PLACE_MOMENTS).map(moment) }
        : null,
  };
}

// ─── Labels on the radar ─────────────────────────────────

export interface LabelBox {
  /** Centre. */
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Moves labels apart until none covers another, inside a `w` × `h` picture; a free one stays where it is. */
export function spreadLabels(boxes: LabelBox[], w: number, h: number, gap = 3): Array<{ x: number; y: number }> {
  const out = boxes.map((b) => ({ ...b }));
  const inside = (b: LabelBox) => {
    b.x = Math.min(Math.max(b.x, b.w / 2), w - b.w / 2);
    b.y = Math.min(Math.max(b.y, b.h / 2), h - b.h / 2);
  };
  out.forEach(inside);
  for (let pass = 0; pass < 80; pass++) {
    let moved = false;
    for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) {
        const [a, b] = [out[i], out[j]];
        const dx = (a.w + b.w) / 2 + gap - Math.abs(b.x - a.x);
        const dy = (a.h + b.h) / 2 + gap - Math.abs(b.y - a.y);
        if (dx <= 0.5 || dy <= 0.5) continue;
        // Up and down first: labels are wide and low.
        if (dy <= dx) {
          const way = b.y === a.y ? 1 : Math.sign(b.y - a.y);
          a.y -= (way * dy) / 2;
          b.y += (way * dy) / 2;
        } else {
          const way = b.x === a.x ? 1 : Math.sign(b.x - a.x);
          a.x -= (way * dx) / 2;
          b.x += (way * dx) / 2;
        }
        inside(a);
        inside(b);
        moved = true;
      }
    }
    if (!moved) break;
  }
  return out.map(({ x, y }) => ({ x, y }));
}
