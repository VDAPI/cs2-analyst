/**
 * What a round was, without words: the T play (rush / split / execute …, the
 * lanes and who took them), the CT setup by position, and the grenades that
 * keep landing on the same spot. Screens and texts name these with `t()`;
 * the prep sheet and the map analysis count them.
 *
 * Pure module, covered by `npm run test:team`.
 */
import type { TFunction } from "@/lib/i18n/translate";
import { getMapConfig } from "@/lib/utils/maps";
import { EXECUTE_UTILITY_S, HIT_PLAYERS, LATE_HIT_S, type RoundBreakdown } from "./antistrat";
import { ctSpotOf, ctZoneOf, ctZoneOrder, entryOf, mapLanes, placeKey, placeRole, shortPlace, sideOfPlace } from "./map-lanes";
import { radarPoint } from "./play-map";

/** A hit this fast is a rush. */
export const RUSH_S = 20;
/** Utility thrown for a single-lane hit that makes it an execute. */
export const EXEC_UTILITY = 3;

export type PlayKind = "rush" | "split" | "exec" | "hit" | "none";

export interface Play {
  /** `none` = they never got onto a bombsite; `site` then still says which one they were going for. */
  kind: PlayKind;
  /** The hit came late in the round, after a default. */
  late: boolean;
  /** The site hit, else the one the team was going for; null when it split up or stayed back. */
  site: "A" | "B" | null;
  /** Ways in, as the team calls them ("Lobby"), with the players who went in there, biggest first. */
  lanes: Array<{ lane: string; ids: string[] }>;
  /** Everyone else by the last place of their route. */
  rest: Array<{ place: string; ids: string[]; lurk: boolean }>;
  /** The other bombsite, when grenades flew there right before the hit and at most one player was there to follow them. */
  fake: "A" | "B" | null;
}

/** Whoever fell this long before the hit was not part of it any more. */
export const DIED_BEFORE_S = 15;
/** Whoever turned up this long after the first of a failed attack fell came another way, on his own. */
const LATE_ARRIVAL_S = 5;

function groupIds(entries: Array<[string, string]>): Array<[string, string[]]> {
  const g = new Map<string, string[]>();
  for (const [label, id] of entries) g.set(label, [...(g.get(label) ?? []), id]);
  return [...g.entries()].sort((a, b) => b[1].length - a[1].length);
}

type Path = RoundBreakdown["paths"][number];

/** On the way into `site`: on its side, or on ground open to both that is one of its ways in (CT Spawn on Inferno). */
function heads(map: string, place: string, site: "A" | "B"): boolean {
  const side = sideOfPlace(map, place);
  if (side) return side === site;
  const lane = placeRole(map, place)[site === "A" ? "laneA" : "laneB"];
  return lane !== "" && lane !== "Mid" && !mapLanes(map)?.pass?.some((p) => p === placeKey(place) || p === placeKey(lane));
}

/** Seconds at which he first came onto `site`'s side to stay off the other one's; null when he ended elsewhere. */
function arrival(map: string, p: Path, site: "A" | "B"): number | null {
  const on = p.path.map((place) => heads(map, place, site));
  if (!on[on.length - 1]) return null;
  const other = p.path.findLastIndex((place, i) => !on[i] && sideOfPlace(map, place) != null);
  return p.times?.[on.indexOf(true, other + 1)] ?? 0;
}

/** Who went at `site` together: not the ones who fell on the way long before, not the one who came round later. */
function together(map: string, r: RoundBreakdown, site: "A" | "B"): Path[] {
  const fell = new Map<string, number>();
  for (const d of r.duels) if (d.ours && !fell.has(d.victim)) fell.set(d.victim, d.s);
  // One man planting at the end of a lost fight is not the moment the team went in.
  if (r.hitS != null && r.site === site && r.playersOnSite >= HIT_PLAYERS) {
    const hitS = r.hitS;
    return r.paths.filter((p) => (fell.get(p.steamId) ?? Infinity) >= hitS - DIED_BEFORE_S && (p.onSite || arrival(map, p, site) != null));
  }
  const over = r.plantS ?? r.endS;
  const went = r.paths.flatMap((p) => {
    const from = arrival(map, p, site);
    return from == null ? [] : [{ p, from, to: Math.min(fell.get(p.steamId) ?? Infinity, over) }];
  });
  // Without a plant, whoever lived to the end says nothing about when the attack fell.
  const falls = went.map((w) => w.to).filter((to) => r.plantS != null || to < over).sort((a, b) => a - b);
  const main = went.filter((w) => w.to >= (falls[falls.length >> 1] ?? over) - DIED_BEFORE_S);
  const contact = Math.min(...main.map((w) => w.to));
  return main.filter((w) => w.from <= contact + LATE_ARRIVAL_S).map((w) => w.p);
}

/** Grenades on one side of the map that make it a fake. */
const FAKE_UTILITY = 2;

/** Where they threw as if they were coming: `FAKE_UTILITY` grenades on the other site's side in the seconds before the hit, and nobody but one man over there. */
function fakeOf(map: string, r: RoundBreakdown): Play["fake"] {
  if (!r.site || r.hitS == null) return null;
  const other = r.site === "A" ? "B" : "A";
  const [from, to] = [r.hitS - EXECUTE_UTILITY_S, r.hitS];
  const thrown = r.thrown.filter((g) => g.s >= from && g.s <= to && sideOfPlace(map, g.place, floorAt(map, g)) === other);
  if (thrown.length < FAKE_UTILITY) return null;
  const there = r.paths.filter((p) => !p.onSite && sideOfPlace(map, p.path[p.path.length - 1] ?? "") === other);
  return there.length <= 1 ? other : null;
}

/** The play of a T round; `map` is the lanes key (`reportLanes`). */
export function playOf(map: string, r: RoundBreakdown): Play {
  const lastOf = (path: string[]) => shortPlace(map, path[path.length - 1] ?? "?");
  const site = r.site ?? r.aim;
  const went = new Set(site ? together(map, r, site) : []);
  const lanes: Array<[string, string]> = [];
  const lurk: Array<[string, string]> = [];
  const rest: Array<[string, string]> = [];
  for (const p of r.paths) {
    const entry = site && went.has(p) ? entryOf(map, site, p.path) : null;
    if (site && went.has(p) && (p.onSite || (entry && !entry.open))) lanes.push([entry?.room ?? lastOf(p.path), p.steamId]);
    else (r.lurkers.includes(p.steamId) ? lurk : rest).push([lastOf(p.path), p.steamId]);
  }
  const byLane = groupIds(lanes).map(([lane, ids]) => ({ lane, ids }));
  const others = [
    ...groupIds(lurk).map(([place, ids]) => ({ place, ids, lurk: true })),
    ...groupIds(rest).map(([place, ids]) => ({ place, ids, lurk: false })),
  ];
  const hitS = r.hitS;
  if (!r.site || hitS == null) return { kind: "none", late: false, site, lanes: byLane, rest: others, fake: null };
  const utility = r.thrown.filter((g) => g.s >= hitS - EXECUTE_UTILITY_S && g.s <= hitS + 3).length;
  const kind: PlayKind = hitS <= RUSH_S ? "rush" : byLane.length >= 2 ? "split" : utility >= EXEC_UTILITY ? "exec" : "hit";
  return { kind, late: hitS > LATE_HIT_S, site, lanes: byLane, rest: others, fake: fakeOf(map, r) };
}

/** "Split A", "Rush B", "Default → Exec A", "B: bez wejścia", "Split B: bez wejścia", "Default bez wejścia". */
export function playName(t: TFunction, p: Pick<Play, "kind" | "late" | "site"> & { lanes?: Play["lanes"] }): string {
  if (!p.site) return t("teamDemo.tacticNoHit");
  const site = p.site;
  if (p.kind === "none") return `${(p.lanes?.length ?? 0) >= 2 ? t("teamDemo.tacticSplit", { site }) : site}: ${t("teamMap.noHit").toLowerCase()}`;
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

/**
 * Same play = same site through the same ways in. How many go each way, how
 * much they throw first, when they go and whether they got in varies round to
 * round; only a rush is a play of its own.
 */
export const playKey = (p: Play): string => `${p.kind === "rush" ? "rush" : ""}|${p.site ?? ""}|${playLanes(p)}`;

const size = (p: Play) => p.lanes.reduce((n, l) => n + l.ids.length, 0);

/**
 * How one round of a group went: in before `LATE_HIT_S` ("bez defaultu"),
 * in after it ("po defaulcie", the rounds called "Default → …"), or never in.
 */
export type PlayPace = "early" | "late" | "none";
export const paceOfPlay = (p: Pick<Play, "kind" | "late">): PlayPace => (p.kind === "none" ? "none" : p.late ? "late" : "early");

/** The rounds of one `playKey`: what they share is the way in, so that is the group's name; how each went is in `paces`. */
export interface PlayGroup {
  key: string;
  /** Ways in of the round where most of them went; for its lanes and site, not for a name (`groupName`). */
  play: Play;
  rounds: RoundBreakdown[];
  /** Early, late, none, in this order; only the ones that happened. They add up to `rounds`. */
  paces: Array<{ pace: PlayPace; rounds: RoundBreakdown[] }>;
}

/** The T rounds of `rounds` by play, most rounds first. */
export function playGroups(map: string, rounds: RoundBreakdown[]): PlayGroup[] {
  const groups = new Map<string, Array<{ r: RoundBreakdown; play: Play }>>();
  for (const r of rounds) {
    if (r.side !== "T") continue;
    const play = playOf(map, r);
    const key = playKey(play);
    groups.set(key, [...(groups.get(key) ?? []), { r, play }]);
  }
  return [...groups]
    .map(([key, xs]): PlayGroup => ({
      key,
      play: commonPlay(xs.map((x) => x.play)),
      rounds: xs.map((x) => x.r),
      paces: (["early", "late", "none"] as const)
        .map((pace) => ({ pace, rounds: xs.filter((x) => paceOfPlay(x.play) === pace).map((x) => x.r) }))
        .filter((p) => p.rounds.length > 0),
    }))
    .sort((a, b) => b.rounds.length - a.rounds.length);
}

/** "B przez Banana", "A przez Lobby + Mini", "Rush B": true of every round of the group, whatever its pace. */
export function groupName(t: TFunction, g: Pick<PlayGroup, "play">): string {
  const { play } = g;
  const lanes = playLanes(play);
  if (!play.site || (!lanes && play.kind === "none")) return playName(t, play);
  const site = play.kind === "rush" ? t("teamDemo.tacticRush", { site: play.site }) : play.site;
  return lanes ? t("teamDemo.groupVia", { site, lanes }) : site;
}

/** "bez defaultu 3 · po defaulcie 4 · nie weszli 2"; one kind only and more rounds: just its word. */
export const groupPaces = (t: TFunction, g: Pick<PlayGroup, "paces">): string =>
  g.paces.map((p) => (g.paces.length === 1 ? t(`teamDemo.pace.${p.pace}`) : `${t(`teamDemo.pace.${p.pace}`)} ${p.rounds.length}`)).join(" · ");

/** Rounds of one `playKey` as one play: the ways in of the round where most of them went, with the kind most of the rounds have. Don't call the group by it: `groupName`. */
export function commonPlay(plays: Play[]): Play {
  const full = [...plays].sort((a, b) => size(b) - size(a))[0];
  const got = plays.filter((p) => p.kind !== "none");
  const usual = topOf(got.map((p) => p.kind))?.key ?? "none";
  return { ...full, kind: usual as PlayKind, late: got.filter((p) => p.late).length * 2 > got.length };
}

/**
 * The floor of a point as reports keep it (`flatPoint`): Nuke and Vertigo draw
 * the lower one beside the upper one. Undefined on a map with one floor.
 */
function floorAt(map: string, p: { x?: number; y?: number }): "upper" | "lower" | undefined {
  const name = map.split("@")[0];
  const box = getMapConfig(name)?.lower?.box;
  if (!box || p.x == null || p.y == null) return undefined;
  const [x, y] = radarPoint(name)(p.x, p.y);
  return x >= box.x - 8 && x <= box.x + box.w + 8 && y >= box.y - 8 && y <= box.y + box.h + 8 ? "lower" : "upper";
}

/** The CT position somebody of a report stood on: Vents on Nuke is A at the top and B at the bottom. */
export const ctSpotAt = (map: string, p: { place: string; x?: number; y?: number }) => ctSpotOf(map, p.place, floorAt(map, p));

/** A CT smoke by the position it closes ("Ramp", also when it lands on Trophy), as some of its landings tell; else by its callout. */
export function coverName(map: string, places: Array<{ place: string; x?: number; y?: number }>): string {
  const own = new Set(mapLanes(map)?.ctSpots.map((s) => s.name));
  const covers = (p: (typeof places)[number]) => {
    const zone = ctZoneOf(map, p.place, floorAt(map, p))?.name;
    return ctSpotAt(map, p) ?? (zone && own.has(zone) ? zone : []);
  };
  const spot = topOf(places.flatMap(covers))?.key;
  return spot && spot !== "A" && spot !== "B" ? spot : shortPlace(map, topOf(places.map((p) => p.place))?.key ?? "");
}

/**
 * A CT setup the way a team says it: "3 A · 2 B" on Inferno, "2 A · 2 Outside
 * · 1 Ramp" on Nuke, "2 A · 1 Mid · 2 B" on Mirage. Someone off every part of
 * the map we know is listed under the callout.
 */
export function setupZones(map: string, r: Pick<RoundBreakdown, "positions">): Array<{ zone: string; ids: string[] }> {
  const order = ctZoneOrder(map);
  const rank = (z: string) => (order.includes(z) ? order.indexOf(z) : order.length);
  return groupIds(r.positions.map((p) => [ctZoneOf(map, p.place, floorAt(map, p))?.name ?? shortPlace(map, p.place), p.steamId]))
    .map(([zone, ids]) => ({ zone, ids }))
    .sort((a, b) => rank(a.zone) - rank(b.zone) || a.zone.localeCompare(b.zone));
}

/** CT players per position in the map's order, places off the usual spots last. */
export function setupSpots(map: string, r: RoundBreakdown): Array<{ spot: string; ids: string[]; usual: boolean }> {
  const order = mapLanes(map)?.ctSpots.map((s) => s.name) ?? [];
  const named = groupIds(r.positions.map((p) => [ctSpotAt(map, p) ?? shortPlace(map, p.place), p.steamId]));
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

/** Throw spots by callout, in most rounds first. */
const originsOf = (map: string, hits: Array<{ g: Thrown; r: RoundBreakdown }>): NadeSpot["origins"] =>
  perRound(hits, (h) => (h.g.from && h.g.fx != null && h.g.fy != null ? shortPlace(map, h.g.from) : null)).map((x) => ({ place: x.key, n: x.n, x: x.one.g.fx!, y: x.one.g.fy! }));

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
      const origins = originsOf(map, c.hits);
      return {
        type: c.type,
        x: Math.round(c.x),
        y: Math.round(c.y),
        place: c.type === "SMOKE" && c.hits.every((h) => h.r.side === "CT") ? coverName(map, c.hits.map((h) => h.g)) : shortPlace(map, topOf(c.hits.map((h) => h.g.place))!.key),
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

// ─── Grenades by place: one number on every screen ───────

/** Throws of the same grenade this soon after the first one belong together: "2× smoke Outside". */
export const AT_ONCE_S = 10;

/**
 * One grenade of the team: a type and a place, however many exact spots it
 * lands on. Counted in rounds, by the first throw of each: `throwers`,
 * `origins`, `s` and `by` are about that one, so none of them adds up to more
 * than `n`. `x`, `y` = the landing most rounds have.
 */
export interface NadeUse extends NadeSpot {
  /** The spots it lands on, in most rounds first. */
  landings: Array<{ x: number; y: number; n: number }>;
  /** How many of them they usually throw at once (`AT_ONCE_S`). */
  perRound: number;
  /** The first throw of each round. */
  first: Array<{ r: RoundBreakdown; g: Thrown }>;
}

/** What a team calls the place a grenade goes to; null where the map has no name. A CT smoke is called by the position it closes. */
export function nadePlace(map: string, side: RoundBreakdown["side"], g: Pick<Thrown, "type" | "place" | "x" | "y">): string | null {
  if (g.place === "?") return null;
  return g.type === "SMOKE" && side === "CT" ? coverName(map, [g]) : shortPlace(map, g.place);
}

/**
 * The name of every throw. One landing spot on the edge of two callouts is one
 * grenade: it goes by the name most of its throws have. Over a few rounds that
 * can be another name than over all of them, so a screen that counts parts of a
 * side's rounds takes the names from the whole side and hands them to `nadeUse`.
 */
export function nadeNames(map: string, rounds: RoundBreakdown[], keep: (g: Thrown, r: RoundBreakdown) => boolean = () => true): Map<Thrown, string> {
  const names = new Map<Thrown, string>();
  for (const spot of nadeSpots(map, rounds, keep)) {
    const top = topOf(spot.hits.flatMap(({ r, g }) => nadePlace(map, r.side, g) ?? []));
    if (top) for (const { g } of spot.hits) names.set(g, top.key);
  }
  return names;
}

/**
 * The grenades of `rounds` by type and place, in most rounds first. This is
 * the only count screens may show: "Smoke CT 7/7" is the same everywhere for
 * the same rounds. `keep` leaves throws out (a type, one player), it is not
 * for a window around the hit. `names` = `nadeNames` of more rounds than these.
 */
export function nadeUse(map: string, rounds: RoundBreakdown[], keep: (g: Thrown, r: RoundBreakdown) => boolean = () => true, names: ReadonlyMap<Thrown, string> = nadeNames(map, rounds, keep)): NadeUse[] {
  const groups = new Map<string, { type: string; place: string; hits: Array<{ r: RoundBreakdown; g: Thrown }> }>();
  for (const r of rounds)
    for (const g of r.thrown) {
      const place = g.type === "DECOY" || !keep(g, r) ? null : (names.get(g) ?? nadePlace(map, r.side, g));
      if (!place) continue;
      const key = `${g.type}|${place}`;
      const group = groups.get(key) ?? { type: g.type, place, hits: [] };
      groups.set(key, group);
      group.hits.push({ r, g });
    }
  return [...groups.values()]
    .map(({ type, place, hits }): NadeUse => {
      const used = [...new Set(hits.map((h) => h.r))];
      const first = used.map((r) => hits.filter((h) => h.r === r).reduce((a, b) => (b.g.s < a.g.s ? b : a)));
      const throwers = perRound(first, (h) => h.g.by).map((x) => ({ steamId: x.key, n: x.n }));
      const origins = originsOf(map, first);
      const landings = nadeSpots(map, used, (g, r) => hits.some((h) => h.r === r && h.g === g)).map(({ x, y, n }) => ({ x, y, n }));
      return {
        type,
        place,
        x: landings[0]?.x ?? 0,
        y: landings[0]?.y ?? 0,
        n: used.length,
        of: rounds.length,
        s: mid(first.map((h) => h.g.s)),
        throwers,
        by: throwers[0],
        origins,
        from: origins[0] ?? null,
        rounds: used,
        hits,
        first,
        landings,
        perRound: mid(first.map((f) => hits.filter((h) => h.r === f.r && h.g.s <= f.g.s + AT_ONCE_S).length)),
      };
    })
    .sort((a, b) => b.n - a.n || a.s - b.s);
}
