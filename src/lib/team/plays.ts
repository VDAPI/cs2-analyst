/**
 * What a round was, without words: the T play (rush / split / execute …, the
 * lanes and who took them), the CT setup by position, and the grenades that
 * keep landing on the same spot. Screens and texts name these with `t()`;
 * the prep sheet and the map analysis count them.
 *
 * Pure module, covered by `npm run test:team`.
 */
import type { TFunction } from "@/lib/i18n/translate";
import { EXECUTE_UTILITY_S, LATE_HIT_S, type RoundBreakdown } from "./antistrat";
import { ctSpotOf, laneOf, mapLanes, shortPlace } from "./map-lanes";

/** A hit this fast is a rush. */
export const RUSH_S = 20;
/** Utility thrown for a single-lane hit that makes it an execute. */
export const EXEC_UTILITY = 3;

export type PlayKind = "rush" | "split" | "exec" | "hit" | "none";

export interface Play {
  kind: PlayKind;
  /** The hit came late in the round, after a default. */
  late: boolean;
  site: "A" | "B" | null;
  /** Lanes into the site with the players in each, biggest first. */
  lanes: Array<{ lane: string; ids: string[] }>;
  /** Everyone else by the last place of their route. */
  rest: Array<{ place: string; ids: string[]; lurk: boolean }>;
}

function groupIds(entries: Array<[string, string]>): Array<[string, string[]]> {
  const g = new Map<string, string[]>();
  for (const [label, id] of entries) g.set(label, [...(g.get(label) ?? []), id]);
  return [...g.entries()].sort((a, b) => b[1].length - a[1].length);
}

/** The play of a T round; `map` is the lanes key (`reportLanes`). */
export function playOf(map: string, r: RoundBreakdown): Play {
  const lastOf = (path: string[]) => shortPlace(map, path[path.length - 1] ?? "?");
  const site = r.site;
  if (!site || r.hitS == null)
    return {
      kind: "none",
      late: false,
      site: null,
      lanes: [],
      rest: groupIds(r.paths.map((p) => [lastOf(p.path), p.steamId])).map(([place, ids]) => ({ place, ids, lurk: false })),
    };
  const lanes: Array<[string, string]> = [];
  const lurk: Array<[string, string]> = [];
  const rest: Array<[string, string]> = [];
  for (const p of r.paths) {
    const lane = laneOf(map, site, p.path);
    if (p.onSite || (lane && lane !== "Mid")) lanes.push([lane ?? lastOf(p.path), p.steamId]);
    else (r.lurkers.includes(p.steamId) ? lurk : rest).push([lastOf(p.path), p.steamId]);
  }
  const byLane = groupIds(lanes).map(([lane, ids]) => ({ lane, ids }));
  const hitS = r.hitS;
  const utility = r.thrown.filter((g) => g.s >= hitS - EXECUTE_UTILITY_S && g.s <= hitS + 3).length;
  const kind: PlayKind =
    hitS <= RUSH_S ? "rush" : byLane.filter((l) => l.lane !== "Mid").length >= 2 ? "split" : utility >= EXEC_UTILITY ? "exec" : "hit";
  return {
    kind,
    late: hitS > LATE_HIT_S,
    site,
    lanes: byLane,
    rest: [
      ...groupIds(lurk).map(([place, ids]) => ({ place, ids, lurk: true })),
      ...groupIds(rest).map(([place, ids]) => ({ place, ids, lurk: false })),
    ],
  };
}

/** "Split A", "Rush B", "Default → Exec A", "Default bez wejścia". */
export function playName(t: TFunction, p: Pick<Play, "kind" | "late" | "site">): string {
  if (p.kind === "none" || !p.site) return t("teamDemo.tacticNoHit");
  const site = p.site;
  const name =
    p.kind === "rush"
      ? t("teamDemo.tacticRush", { site })
      : p.kind === "split"
        ? t("teamDemo.tacticSplit", { site })
        : p.kind === "exec"
          ? t("teamDemo.tacticExec", { site })
          : t("teamDemo.tacticHit", { site });
  return p.late ? t("teamDemo.tacticLate", { name }) : name;
}

/** The lanes of a play, alphabetical: "Con + Rampa". */
export const playLanes = (p: Play): string =>
  p.lanes
    .map((l) => l.lane)
    .sort()
    .join(" + ");

/** Same play = same kind, site and lanes; how many go each way varies round to round. */
export const playKey = (p: Play): string => `${p.kind}|${p.late ? "late" : ""}|${p.site ?? ""}|${playLanes(p)}`;

/** CT players per position in the map's order, places off the usual spots last. */
export function setupSpots(map: string, r: RoundBreakdown): Array<{ spot: string; ids: string[]; usual: boolean }> {
  const order = mapLanes(map)?.ctSpots.map((s) => s.name) ?? [];
  const named = groupIds(r.positions.map((p) => [ctSpotOf(map, p.place) ?? shortPlace(map, p.place), p.steamId]));
  const rank = (s: string) => (order.includes(s) ? order.indexOf(s) : order.length);
  return named
    .map(([spot, ids]) => ({ spot, ids, usual: order.includes(spot) }))
    .sort((a, b) => rank(a.spot) - rank(b.spot) || a.spot.localeCompare(b.spot));
}

// ─── Grenades that repeat ────────────────────────────────

/** Two grenades of a type this close together are the same one. */
export const SAME_NADE_U = 250;

export interface NadeSpot {
  type: string;
  /** Mean landing point and its callout (short name). */
  x: number;
  y: number;
  place: string;
  /** Rounds it was thrown in, of the rounds looked at. */
  n: number;
  of: number;
  /** Median seconds after freeze end. */
  s: number;
  /** Who throws it, in how many of the rounds, most first. Two in one round both count, so these can add up to more than `n`. */
  throwers: Array<{ steamId: string; n: number }>;
  by: { steamId: string; n: number };
  /** Where it is thrown from: callout, rounds and the point of one such throw. The landing is what makes it "the same", so there can be several. */
  origins: Array<{ place: string; n: number; x: number; y: number }>;
  /** The most usual throw spot, when known. */
  from: { place: string; n: number; x: number; y: number } | null;
  rounds: RoundBreakdown[];
  /** The throws behind it, in the order of `rounds`. */
  hits: Array<{ r: RoundBreakdown; g: Thrown }>;
}

type Thrown = RoundBreakdown["thrown"][number];

const mid = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1];

function topOf(xs: string[]): { key: string; n: number } | null {
  const c = new Map<string, number>();
  for (const x of xs) c.set(x, (c.get(x) ?? 0) + 1);
  const best = [...c.entries()].sort((a, b) => b[1] - a[1])[0];
  return best ? { key: best[0], n: best[1] } : null;
}

/** Rounds per key, most first: a key seen twice in one round counts once. */
function perRound<T extends { r: RoundBreakdown }>(xs: T[], key: (x: T) => string | null): Array<{ key: string; n: number; one: T }> {
  const seen = new Map<string, { one: T; rounds: Set<RoundBreakdown> }>();
  for (const x of xs) {
    const k = key(x);
    if (k == null) continue;
    const e = seen.get(k) ?? { one: x, rounds: new Set() };
    e.rounds.add(x.r);
    seen.set(k, e);
  }
  return [...seen].map(([k, e]) => ({ key: k, n: e.rounds.size, one: e.one })).sort((a, b) => b.n - a.n);
}

/** Grenades of `rounds` grouped by type and landing point, in most rounds first. `keep` filters throws (a time window, a side …). */
export function nadeSpots(map: string, rounds: RoundBreakdown[], keep: (g: Thrown, r: RoundBreakdown) => boolean = () => true): NadeSpot[] {
  const groups: Array<{ type: string; x: number; y: number; hits: Array<{ g: Thrown; r: RoundBreakdown }> }> = [];
  for (const r of rounds) {
    for (const g of r.thrown) {
      if (g.type === "DECOY" || g.x == null || g.y == null || !keep(g, r)) continue;
      const { x, y } = g;
      let best: (typeof groups)[number] | null = null;
      let bestD = SAME_NADE_U;
      for (const c of groups) {
        if (c.type !== g.type) continue;
        const d = Math.hypot(c.x - x, c.y - y);
        if (d < bestD) {
          best = c;
          bestD = d;
        }
      }
      if (!best) {
        groups.push({ type: g.type, x, y, hits: [{ g, r }] });
        continue;
      }
      best.hits.push({ g, r });
      best.x += (x - best.x) / best.hits.length;
      best.y += (y - best.y) / best.hits.length;
    }
  }
  return groups
    .map((c) => {
      const used = [...new Set(c.hits.map((h) => h.r))];
      const throwers = perRound(c.hits, (h) => h.g.by).map((x) => ({ steamId: x.key, n: x.n }));
      const origins = perRound(c.hits, (h) => (h.g.from && h.g.fx != null && h.g.fy != null ? shortPlace(map, h.g.from) : null)).map((x) => ({ place: x.key, n: x.n, x: x.one.g.fx!, y: x.one.g.fy! }));
      return {
        type: c.type,
        x: Math.round(c.x),
        y: Math.round(c.y),
        place: shortPlace(map, topOf(c.hits.map((h) => h.g.place))!.key),
        n: used.length,
        of: rounds.length,
        s: mid(c.hits.map((h) => h.g.s)),
        throwers,
        by: throwers[0],
        origins,
        from: origins[0] ?? null,
        rounds: used,
        hits: c.hits,
      };
    })
    .sort((a, b) => b.n - a.n || a.s - b.s);
}
