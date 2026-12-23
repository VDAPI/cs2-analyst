/**
 * "Analiza mapy": what one open view of the map analysis screen needs, cut
 * out of the anti-strat report. A report is ~100 KB per match and a map may
 * have 40 of them, so the browser only gets the open view: the list, one
 * typical picture per entry and the newest rounds behind it.
 *
 * Every view has the same shape (`ViewData`), so one list + one map show them
 * all: CT setups, T plays, grenades that repeat, duels per position, rounds.
 *
 * Pure module, covered by `scripts/team-tests/map.ts`.
 */
import type { MessageKey, TFunction } from "@/lib/i18n/translate";
import { playlistHref, MAX_PLAYLIST } from "@/lib/replay/playlist";
import { DEFAULT_PROBE_S, EARLY_UTILITY_S, EXECUTE_UTILITY_S, SETUP_PROBE_S, type AntiStratReport, type BuyKind, type RoundBreakdown, type RoundDuel } from "./antistrat";
import { namesFromReport, reportLanes, roundClock, utilName, type NameOf } from "./breakdown-text";
import { counted } from "./counted";
import { keyMoment, lossReason } from "./loss-reason";
import { ctSpotOf, mapLanes, shortPlace } from "./map-lanes";
import { roundName, roundView } from "./match-view";
import { laneRoutes } from "./play-map";
import { nadeSpots, playKey, playLanes, playName, playOf, setupSpots, type NadeSpot, type Play } from "./plays";
import { momentOf, typicalSetup } from "./prep";
import { spotVerdict } from "./spot-stats";
import { isUtilityKill, winShare } from "@/lib/analysis/duel-zones";

export const MAP_VIEWS = ["setups", "plays", "utility", "duels", "rounds"] as const;
export type MapView = (typeof MAP_VIEWS)[number];
export const BUY_FILTERS = ["pistol", "afterWin", "afterLoss", "eco", "force", "full"] as const;
export type BuyFilter = (typeof BUY_FILTERS)[number];
export const NADE_FILTERS = ["SMOKE", "MOLOTOV", "FLASH", "HE"] as const;
export type NadeFilter = (typeof NADE_FILTERS)[number];
export const LAST_OPTIONS = [3, 5, 10] as const;

type Side = "CT" | "T";

/** What the address says; anything unknown is dropped. */
export interface MapQuery {
  view: MapView;
  /** Setups are CT and plays T by definition; utility and duels always show one side. */
  side: Side | null;
  buy: BuyFilter | null;
  last: number | null;
  type: NadeFilter | null;
  player: string | null;
  first: boolean;
  awp: boolean;
  result: "won" | "lost" | null;
  bomb: "A" | "B" | "none" | null;
  play: string | null;
  page: number;
}

export type RawQuery = Record<string, string | string[] | undefined>;

export function parseMapQuery(raw: RawQuery): MapQuery {
  const one = (k: string) => (typeof raw[k] === "string" ? (raw[k] as string) : "");
  const pick = <T extends string>(k: string, all: readonly T[]): T | null => all.find((v) => v === one(k)) ?? null;
  const view = pick("view", MAP_VIEWS) ?? "setups";
  const side = pick("side", ["CT", "T"] as const);
  return {
    view,
    side: view === "setups" ? "CT" : view === "plays" ? "T" : view === "rounds" ? side : (side ?? (view === "utility" ? "T" : "CT")),
    buy: pick("buy", BUY_FILTERS),
    last: LAST_OPTIONS.find((n) => String(n) === one("last")) ?? null,
    type: pick("type", NADE_FILTERS),
    player: /^\d{1,20}$/.test(one("player")) ? one("player") : null,
    first: one("first") === "1",
    awp: one("awp") === "1",
    result: pick("result", ["won", "lost"] as const),
    bomb: pick("bomb", ["A", "B", "none"] as const),
    play: /^[a-z]+-(A|B|x)(-late)?$/.test(one("play")) ? one("play") : null,
    page: Math.max(1, Math.min(999, Number.parseInt(one("page"), 10) || 1)),
  };
}

/** Another map keeps the open view, not the filters: they belong to the demos of the old one. */
export function mapHref(path: string, map: string, raw: RawQuery): string {
  return `${path}?${new URLSearchParams({ map, view: parseMapQuery(raw).view })}`;
}

// ─── What goes to the browser ────────────────────────────

/** Tuples instead of objects: there are hundreds of them in a view. Points are world units, names and places indexes. */
export type PlayerMark = [x: number, y: number, name: number, dead: 0 | 1, enemy?: 1];
export interface RouteMark {
  /** Players this way; 0 = a faint line, not part of the hit. */
  n: number;
  pts: Array<[number, number]>;
}
export interface NadeMark {
  type: string;
  at: [number, number];
  /** Where the arcs start: the throw spots, most used first; none when the demo has none. */
  from?: Array<[number, number]>;
  place: number;
  /** Throw spots and throwers with their rounds: [place or name, rounds]. */
  origins: Array<[place: number, n: number]>;
  by: Array<[name: number, n: number]>;
  clock: string;
  /** "8/11" for a grenade counted over rounds. */
  share?: string;
}
/** Killer's spot, victim's spot, whether the analysed team won it. */
export type DuelMark = [kx: number, ky: number, vx: number, vy: number, won: 0 | 1];
/** Kill feed line: clock, killer (-1 = nobody), victim, whether the victim is ours, weapon. */
export type KillLine = [clock: string, killer: number, victim: number, ours: 0 | 1, weapon: string];

export interface Marks {
  p?: PlayerMark[];
  w?: RouteMark[];
  g?: NadeMark[];
  d?: DuelMark[];
  b?: [number, number];
  k?: KillLine[];
}

export interface Moment {
  /** Index in `ViewData.rounds`. */
  r: number;
  /** Tick the replay opens at, a few seconds before the picture. */
  tick: number;
  /** Round clock of the picture. */
  clock: string;
  /** Who went where, who shot whom: a line per duel. */
  note?: string;
  /** Duels: how it ended; elsewhere the chip shows the round's result. */
  duel?: 0 | 1;
  /** T plays: where they stood at 1:40, for the tactic board. */
  start?: PlayerMark[];
  marks: Marks;
}

export type ItemTone = "good" | "mistake" | "even" | "few";

export interface ViewItem {
  id: string;
  title: string;
  sub?: string;
  /** Rounds view: why the round was lost. */
  why?: string;
  side: Side;
  /** Swatch before the title. */
  nade?: string;
  tone?: ItemTone;
  /** Rounds view: the round's number and result instead of a swatch. */
  round?: [nr: number, won: 0 | 1];
  /** Numbers of the row, in the order of `ViewGroup.cols`. */
  cells: string[];
  /** Filled part of the row's bar, 0–1, and the average it is judged against. */
  bar?: number;
  mean?: number;
  /** Where the bubble with the balance sits (duels). */
  at?: [number, number];
  /** Facts under the map: label and number, under a heading that says what they are parts of. */
  facts?: Array<{ title?: string; rows: Array<[label: string, value: string]> }>;
  /** The typical picture over all its rounds; `moments[0]` is the round it comes from. */
  typical?: Omit<Moment, "r" | "tick">;
  /** The newest rounds, at most MAX_MOMENTS. */
  moments: Moment[];
  /** All rounds of the entry. */
  total: number;
  /** "Obejrzyj po kolei": the first MAX_PLAYLIST rounds. */
  playlist?: string;
}

export interface ViewGroup {
  title?: string;
  cols: string[];
  items: ViewItem[];
  /** Entries shown before "Więcej"; the rest (0 = the whole group) open on demand. */
  fold?: number;
}

export interface ViewData {
  names: string[];
  places: string[];
  matches: Array<{ id: string; label: string }>;
  rounds: Array<[match: number, nr: number, won: 0 | 1]>;
  groups: ViewGroup[];
}

export interface PeopleTable {
  cols: string[];
  /** Index of the "other" column. */
  rest?: number;
  rows: Array<{ name: string; awp: boolean; counts: number[]; of: number }>;
}

/** Rounds of an entry that come with their own picture. */
export const MAX_MOMENTS = 24;
/** Rounds per page of the rounds view, in whole matches (one match can be longer than a page). */
export const ROUNDS_PAGE = 75;
/** With more rounds than this on a page, only the newest match is open. */
const FOLD_FROM = 24;
/** Entries of a list; more than this is noise. */
const MAX_ITEMS = 30;
/** Grenades shown before "Więcej". */
const NADES_SHOWN = 8;
/** Setups and plays seen once that are still worth a row. */
const MAX_ONCE = 10;
/** Rows of "from where", the last one shared by the rest when they don't all fit. */
const MAX_AGAINST = 6;
/** Duel lines drawn for one position. */
const MAX_LINES = 40;
/** CS2 demos run at 64 ticks a second. */
const TICK_RATE = 64;
/** CT rounds: grenades this long before the moment shown belong to it. */
const NADES_BEFORE_S = 15;
/** CT duels off the usual spots this early are a push (same window as the report). */
const PUSH_S = 30;

/** Tick of a moment, from the tick and second the report keeps for the round. */
export function tickAt(r: RoundBreakdown, s: number): number {
  const known = r.side === "T" ? (r.hitS ?? DEFAULT_PROBE_S) : SETUP_PROBE_S;
  return Math.max(0, Math.round(r.tick + (Math.max(0, s) - known) * TICK_RATE));
}

/** Drops the points of a route that lie within `tol` units of the line without them. */
export function thinRoute(points: ReadonlyArray<readonly [number, number, ...number[]]>, tol = 60): Array<[number, number]> {
  if (points.length <= 2) return points.map((p) => [p[0], p[1]]);
  const [a, b] = [points[0], points[points.length - 1]];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  let far = 0;
  let at = 0;
  points.forEach((p, i) => {
    const d = len === 0 ? Math.hypot(p[0] - a[0], p[1] - a[1]) : Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / len;
    if (d > far) {
      far = d;
      at = i;
    }
  });
  if (far <= tol) return [[a[0], a[1]], [b[0], b[1]]];
  return [...thinRoute(points.slice(0, at + 1), tol).slice(0, -1), ...thinRoute(points.slice(at), tol)];
}

// ─── Filters ─────────────────────────────────────────────

const roundKey = (matchId: string, round: number) => `${matchId}|${round}`;

/** Newest match first, then by round. */
function newestFirst(report: AntiStratReport): RoundBreakdown[] {
  const order = new Map([...report.matches].sort((a, b) => b.date.localeCompare(a.date)).map((m, i) => [m.matchId, i]));
  return [...report.rounds].sort((a, b) => (order.get(a.matchId) ?? 0) - (order.get(b.matchId) ?? 0) || a.round - b.round);
}

function buyMatcher(report: AntiStratReport): (r: RoundBreakdown, buy: BuyFilter) => boolean {
  const all = new Map(report.rounds.map((r) => [roundKey(r.matchId, r.round), r]));
  return (r, buy) => (buy === "afterWin" || buy === "afterLoss" ? momentOf(r, all.get(roundKey(r.matchId, r.round - 1))) === buy : r.buy === buy);
}

export interface FilteredRounds {
  rounds: RoundBreakdown[];
  /** Rounds per buy with every other filter applied. */
  buys: Record<BuyFilter, number>;
  /** The same without a buy filter. */
  all: number;
}

export function filterRounds(report: AntiStratReport, q: Pick<MapQuery, "side" | "buy" | "last">): FilteredRounds {
  const matches = [...report.matches].sort((a, b) => b.date.localeCompare(a.date)).map((m) => m.matchId);
  const kept = new Set(q.last ? matches.slice(0, q.last) : matches);
  const isBuy = buyMatcher(report);
  const pool = newestFirst(report).filter((r) => kept.has(r.matchId) && (!q.side || r.side === q.side));
  const buys = Object.fromEntries(BUY_FILTERS.map((b) => [b, pool.filter((r) => isBuy(r, b)).length])) as Record<BuyFilter, number>;
  return { rounds: q.buy ? pool.filter((r) => isBuy(r, q.buy!)) : pool, buys, all: pool.length };
}

// ─── Shared building blocks ──────────────────────────────

export interface ViewContext {
  report: AntiStratReport;
  t: TFunction;
  /** Who they played in a match, when the team knows them. */
  opponents?: ReadonlyMap<string, string>;
}

function groupBy<T>(xs: T[], key: (x: T) => string | null): Array<[string, T[]]> {
  const g = new Map<string, T[]>();
  for (const x of xs) {
    const k = key(x);
    if (k == null) continue;
    const list = g.get(k);
    if (list) list.push(x);
    else g.set(k, [x]);
  }
  return [...g.entries()].sort((a, b) => b[1].length - a[1].length);
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1];
const won = (rounds: RoundBreakdown[]) => `${rounds.filter((r) => r.won).length}/${rounds.length}`;
const nadeType = (type: string) => (type === "INCENDIARY" ? "MOLOTOV" : type);

const BUY_LABEL: Record<BuyKind, MessageKey> = { pistol: "teamMap.buyPistol", eco: "teamMap.buyEco", force: "teamMap.buyForce", full: "teamMap.buyFull" };

/** Collects the names, places, matches and rounds the entries point at. */
class Builder {
  readonly map: string;
  readonly t: TFunction;
  readonly nameOf: NameOf;
  private readonly names = new Map<string, number>();
  private readonly places = new Map<string, number>();
  private readonly matches = new Map<string, number>();
  private readonly rounds = new Map<string, number>();
  private readonly roundRows: ViewData["rounds"] = [];

  constructor(private readonly ctx: ViewContext) {
    this.map = reportLanes(ctx.report);
    this.t = ctx.t;
    this.nameOf = namesFromReport(ctx.report);
  }

  private index(m: Map<string, number>, key: string): number {
    const i = m.get(key) ?? m.size;
    m.set(key, i);
    return i;
  }
  name(steamId: string) {
    return this.named(this.nameOf(steamId));
  }
  named(name: string) {
    return this.index(this.names, name);
  }
  short(place: string) {
    return shortPlace(this.map, place);
  }
  place(place: string) {
    return this.index(this.places, this.short(place));
  }
  round(r: RoundBreakdown): number {
    const key = roundKey(r.matchId, r.round);
    const known = this.rounds.get(key);
    if (known != null) return known;
    this.rounds.set(key, this.roundRows.length);
    this.roundRows.push([this.index(this.matches, r.matchId), r.round, r.won ? 1 : 0]);
    return this.roundRows.length - 1;
  }

  matchLabel(matchId: string): string {
    const m = this.ctx.report.matches.find((x) => x.matchId === matchId);
    if (!m) return "";
    const vs = this.ctx.opponents?.get(matchId);
    const day = `${Number(m.date.slice(8, 10))}.${m.date.slice(5, 7)}`;
    return [vs && `vs ${vs}`, `${m.rivalScore}:${m.oppScore}`, day].filter(Boolean).join(" · ");
  }

  players(r: RoundBreakdown): PlayerMark[] {
    return r.positions.flatMap((p): PlayerMark[] => (p.x == null || p.y == null ? [] : [[p.x, p.y, this.name(p.steamId), p.dead ? 1 : 0]]));
  }
  routes(play: Play, r: RoundBreakdown): RouteMark[] {
    return laneRoutes(play, r).map((w) => ({ n: w.badge ? Number(w.badge.slice(1)) : 0, pts: thinRoute(w.points) }));
  }
  nade(r: RoundBreakdown, g: RoundBreakdown["thrown"][number]): NadeMark[] {
    if (g.x == null || g.y == null || g.type === "DECOY") return [];
    return [
      {
        type: nadeType(g.type),
        at: [g.x, g.y],
        ...(g.fx != null && g.fy != null ? { from: [[g.fx, g.fy]] } : {}),
        place: this.place(g.place),
        origins: g.from ? [[this.place(g.from), 1]] : [],
        by: [[this.name(g.by), 1]],
        clock: roundClock(g.s, r.plantS),
      },
    ];
  }
  thrown(r: RoundBreakdown, keep: (g: { s: number }) => boolean): NadeMark[] {
    return r.thrown.filter(keep).flatMap((g) => this.nade(r, g));
  }
  /** `arcs`: throw spots drawn, most used first. */
  spot(n: NadeSpot, arcs = 1): NadeMark {
    return {
      type: nadeType(n.type),
      at: [n.x, n.y],
      ...(n.from ? { from: n.origins.slice(0, arcs).map((o): [number, number] => [o.x, o.y]) } : {}),
      place: this.place(n.place),
      origins: n.origins.map((o) => [this.place(o.place), o.n]),
      by: n.throwers.map((x) => [this.name(x.steamId), x.n]),
      clock: roundClock(n.s),
      share: `${n.n}/${n.of}`,
    };
  }
  /** Grenades seen in at least half of `rounds` (and twice), at most `max`. */
  usual(rounds: RoundBreakdown[], keep: Parameters<typeof nadeSpots>[2], max = 5): NadeMark[] {
    return nadeSpots(this.map, rounds, keep)
      .filter((n) => n.n >= 2 && n.n * 2 >= rounds.length)
      .slice(0, max)
      .map((n) => this.spot(n));
  }
  duel(d: RoundDuel): DuelMark[] {
    return d.k ? [[d.k[0], d.k[1], d.v[0], d.v[1], d.ours ? 0 : 1]] : [];
  }
  duelNote(d: RoundDuel): string {
    return `${this.nameOf(d.killer ?? "")} → ${this.nameOf(d.victim)} · ${weaponName(d.weapon)} · ${this.short(d.kPlace ?? "?")} → ${this.short(d.vPlace)}`;
  }

  /** `at` = the second the replay opens at. */
  playlist(rounds: RoundBreakdown[], at: (r: RoundBreakdown) => number): string | undefined {
    if (rounds.length < 2) return undefined;
    return playlistHref(
      rounds.slice(0, MAX_PLAYLIST).map((r) => ({ matchId: r.matchId, round: r.round, tick: tickAt(r, at(r)) })),
      0,
      true
    );
  }

  done(groups: ViewGroup[]): ViewData {
    const keys = (m: Map<string, number>) => [...m.keys()];
    // Labels last: `matches` is complete only after the entries are built.
    return {
      names: keys(this.names),
      places: keys(this.places),
      matches: keys(this.matches).map((id) => ({ id, label: this.matchLabel(id) })),
      rounds: this.roundRows,
      groups: groups.filter((g) => g.items.length > 0),
    };
  }
}

/** "ak47" → "AK-47": only names a player would not recognise are spelled out. */
const WEAPON: Record<string, string> = {
  elite: "Dualies",
  cz75a: "CZ75",
  revolver: "R8",
  ump45: "UMP-45",
  mag7: "MAG-7",
  sawedoff: "Sawed-Off",
  nova: "Nova",
  bizon: "Bizon",
  negev: "Negev",
  planted_c4: "C4",
  world: "–",
  ak47: "AK-47",
  m4a1: "M4A4",
  m4a1_silencer: "M4A1-S",
  awp: "AWP",
  usp_silencer: "USP-S",
  hkp2000: "P2000",
  deagle: "Deagle",
  ssg08: "Scout",
  sg556: "SG 553",
  mp9: "MP9",
  mac10: "MAC-10",
  galilar: "Galil",
  famas: "FAMAS",
  glock: "Glock",
  fiveseven: "Five-SeveN",
  tec9: "Tec-9",
  hegrenade: "HE",
  inferno: "Molotov",
  taser: "Zeus",
};
export const weaponName = (weapon: string) => {
  const key = weapon.replace(/^weapon_/, "").replace(/_off$/, "");
  if (/knife|bayonet/.test(key)) return "knife";
  return WEAPON[key] ?? key.replaceAll("_", " ").toUpperCase();
};

/** What was played once is no habit: under its own heading, after what came back. */
function onceGroup(t: TFunction, cols: string[], groups: Array<[string, RoundBreakdown[]]>, item: (g: [string, RoundBreakdown[]]) => ViewItem): ViewGroup[] {
  const once = groups.filter(([, rs]) => rs.length === 1);
  return [{ title: once.length > MAX_ONCE ? `${t("teamMap.once")} · ${MAX_ONCE}/${once.length}` : t("teamMap.once"), cols, items: once.slice(0, MAX_ONCE).map(item) }];
}

const first = (typical: RoundBreakdown | null, rounds: RoundBreakdown[]) => (typical ? [typical, ...rounds.filter((r) => r !== typical)] : rounds);

// ─── 1. CT setups ────────────────────────────────────────

const SETUP_FROM_S = 5;

/** Spots of a setup beyond the two sites: "Con", "Short"; they tell apart setups with the same numbers. */
const offSite = (map: string, r: RoundBreakdown) => setupSpots(map, r).filter((s) => s.spot !== "A" && s.spot !== "B");

function setupsView(ctx: ViewContext, rounds: RoundBreakdown[]): ViewData {
  const b = new Builder(ctx);
  const { t, map } = b;
  const seen = rounds.filter((r) => r.setup);
  const setups = groupBy(seen, (r) => roundName(t, map, r));
  const item = ([title, rs]: [string, RoundBreakdown[]]): ViewItem => {
    const typical = typicalSetup(rs)!;
    const usual = groupBy(rs.flatMap((r) => offSite(map, r).map((s) => s.spot)), (spot) => spot).slice(0, 4);
    const names = usual.map(([spot, x]) => (rs.length > 1 ? `${spot} ${x.length}` : spot));
    return {
      id: title,
      title,
      sub: names.join(" · ") || groupBy(rs, (r) => r.buy).map(([buy, x]) => `${t(BUY_LABEL[buy as BuyKind]).toLowerCase()} ${x.length}`).join(" · "),
      side: "CT",
      cells: [`${rs.length}/${seen.length}`, won(rs)],
      bar: rs.length / seen.length,
      ...(rs.length > 1 ? { typical: { clock: roundClock(SETUP_PROBE_S), marks: { p: b.players(typical), g: b.usual(rs, (g) => g.s <= EARLY_UTILITY_S, 4) } } } : {}),
      moments: first(rs.length > 1 ? typical : null, rs)
        .slice(0, MAX_MOMENTS)
        .map((r) => ({
          r: b.round(r),
          tick: tickAt(r, SETUP_FROM_S),
          clock: roundClock(SETUP_PROBE_S),
          note: r.buy === "full" ? undefined : t(BUY_LABEL[r.buy]),
          marks: { p: b.players(r), g: b.thrown(r, (g) => g.s <= EARLY_UTILITY_S) },
        })),
      total: rs.length,
      playlist: b.playlist(rs, () => SETUP_FROM_S),
    };
  };

  const pushes = groupBy(
    rounds.flatMap((r) => [...new Set(r.aggression.map((a) => b.short(a.place)))].map((place) => ({ r, place }))),
    (x) => x.place
  ).slice(0, 8);
  const early = pushes.map(([place, xs]): ViewItem => {
    const duelsOf = (r: RoundBreakdown) => r.duels.filter((d) => d.killer && d.s <= PUSH_S && b.short((d.ours ? d.vPlace : d.kPlace) ?? "") === place);
    const kills = xs.reduce((n, x) => n + x.r.aggression.filter((a) => a.kill && b.short(a.place) === place).length, 0);
    const deaths = xs.reduce((n, x) => n + x.r.aggression.filter((a) => !a.kill && b.short(a.place) === place).length, 0);
    const who = groupBy(xs.flatMap((x) => duelsOf(x.r)), (d) => (d.ours ? d.victim : d.killer));
    return {
      id: `push:${place}`,
      title: place,
      sub: who.slice(0, 3).map(([id, ds]) => `${b.nameOf(id)} ${ds.length}`).join(" · ") || undefined,
      side: "CT",
      cells: [`${xs.length}/${rounds.length}`, `${kills}:${deaths}`],
      bar: xs.length / rounds.length,
      ...(xs.length > 1 ? { typical: { clock: "", marks: { d: xs.flatMap((x) => duelsOf(x.r).flatMap((d) => b.duel(d))).slice(0, MAX_LINES) } } } : {}),
      moments: xs.slice(0, MAX_MOMENTS).map(({ r }) => {
        const ds = duelsOf(r);
        return {
          r: b.round(r),
          tick: tickAt(r, (ds[0]?.s ?? SETUP_PROBE_S) - 5),
          clock: roundClock(ds[0]?.s ?? SETUP_PROBE_S),
          note: ds.map((d) => b.duelNote(d)).join("\n") || undefined,
          marks: { d: ds.flatMap((d) => b.duel(d)) },
        };
      }),
      total: xs.length,
      playlist: b.playlist(xs.map((x) => x.r), (r) => (duelsOf(r)[0]?.s ?? SETUP_PROBE_S) - 5),
    };
  });
  const cols = [t("teamMap.colRounds"), t("teamMap.colWon")];
  return b.done([
    { cols, items: setups.filter(([, rs]) => rs.length > 1).map(item) },
    ...onceGroup(t, cols, setups, item),
    { title: t("teamMap.pushes"), cols: [t("teamMap.colRounds"), t("teamMap.colDuels")], items: early },
  ]);
}

// ─── 2. T plays ──────────────────────────────────────────

const BEFORE_HIT_S = 15;
const playFrom = (r: RoundBreakdown) => (r.hitS == null ? 0 : r.hitS - BEFORE_HIT_S);
const inHit = (g: { s: number }, r: RoundBreakdown) => (r.hitS == null ? g.s <= 45 : g.s >= r.hitS - EXECUTE_UTILITY_S && g.s <= r.hitS + 3);

/** Address value of a kind of play: "split-A", "exec-B-late", "none-x". */
export const playParam = (p: Pick<Play, "kind" | "site" | "late">) => `${p.kind}-${p.site ?? "x"}${p.late ? "-late" : ""}`;

function playMoment(b: Builder, r: RoundBreakdown, play: Play): Moment {
  return {
    r: b.round(r),
    tick: tickAt(r, playFrom(r)),
    clock: roundClock(r.hitS ?? DEFAULT_PROBE_S),
    note: play.lanes.map((l) => `${l.lane}: ${l.ids.map(b.nameOf).join(", ")}`).join(" · ") || undefined,
    start: b.players(r),
    marks: {
      w: b.routes(play, r),
      g: b.thrown(r, (g) => inHit(g, r)),
      ...(r.plantAt ? { b: r.plantAt } : {}),
    },
  };
}

function playsView(ctx: ViewContext, rounds: RoundBreakdown[]): ViewData {
  const b = new Builder(ctx);
  const { t, map } = b;
  const plays = new Map(rounds.map((r) => [r, playOf(map, r)]));
  const hits = rounds.filter((r) => plays.get(r)!.kind !== "none" && r.paths.length > 0);
  const groups = groupBy(hits, (r) => playKey(plays.get(r)!));
  const nameOf = (rs: RoundBreakdown[]) => playName(t, plays.get(rs[0])!);
  const twins = new Set(groups.map(([, rs]) => nameOf(rs)).filter((x, i, all) => all.indexOf(x) !== i));
  const item = ([key, rs]: [string, RoundBreakdown[]]): ViewItem => {
    // The round where most of them got in shows the whole play.
    const sample = [...rs].sort((x, y) => y.paths.filter((p) => p.onSite).length - x.paths.filter((p) => p.onSite).length)[0];
    const play = plays.get(sample)!;
    const again = rs.length > 1;
    const lanes = playLanes(play);
    const inName = !!lanes && twins.has(nameOf(rs));
    return {
      id: key,
      // Two plays of one name differ by the ways in: the name says which.
      title: inName ? `${playName(t, play)} · ${lanes}` : playName(t, play),
      sub: (!inName && lanes) || undefined,
      side: "T",
      cells: [`${rs.length}/${rounds.length}`, roundClock(median(rs.map((r) => r.hitS!))), won(rs)],
      bar: rs.length / rounds.length,
      ...(again ? { typical: { clock: roundClock(median(rs.map((r) => r.hitS!))), start: b.players(sample), marks: { w: b.routes(play, sample), g: b.usual(rs, inHit) } } } : {}),
      moments: first(again ? sample : null, rs)
        .slice(0, MAX_MOMENTS)
        .map((r) => playMoment(b, r, plays.get(r)!)),
      total: rs.length,
      playlist: b.playlist(rs, playFrom),
    };
  };

  const none = rounds.filter((r) => plays.get(r)!.kind === "none");
  const typicalDefault = typicalSetup(none.filter((r) => r.positions.length > 0));
  const defaults: ViewItem[] =
    none.length === 0
      ? []
      : [
          {
            id: "none",
            title: t("teamMap.default"),
            sub: topPlaces(b, none, 2).join(" · ") || undefined,
            side: "T",
            cells: [`${none.length}/${rounds.length}`, "–", won(none)],
            bar: none.length / rounds.length,
            ...(typicalDefault && none.length > 1
              ? { typical: { clock: roundClock(DEFAULT_PROBE_S), marks: { p: b.players(typicalDefault), g: b.usual(none, (g) => g.s <= DEFAULT_PROBE_S + 5, 4) } } }
              : {}),
            moments: first(none.length > 1 ? typicalDefault : null, none)
              .slice(0, MAX_MOMENTS)
              .map((r) => ({
                r: b.round(r),
                tick: tickAt(r, 0),
                clock: roundClock(DEFAULT_PROBE_S),
                marks: { p: b.players(r), w: b.routes(plays.get(r)!, r) },
              })),
            total: none.length,
            playlist: b.playlist(none, () => 0),
          },
        ];
  const cols = [t("teamMap.colRounds"), t("teamMap.colHit"), t("teamMap.colWon")];
  return b.done([
    { cols, items: groups.filter(([, rs]) => rs.length > 1).slice(0, MAX_ITEMS).map(item) },
    { title: t("teamMap.noHit"), cols, items: defaults },
    ...onceGroup(t, cols, groups, item),
  ]);
}

function topPlaces(b: Builder, rounds: RoundBreakdown[], n: number): string[] {
  return groupBy(
    rounds.flatMap((r) => [...new Set(r.positions.map((p) => b.short(p.place)))]),
    (p) => p
  )
    .slice(0, n)
    .map(([place, xs]) => `${place} ${xs.length}/${rounds.length}`);
}

// ─── 3. Grenades that repeat ─────────────────────────────

/** Arcs drawn to one landing; the list has every throw spot. */
const MAX_ARCS = 5;

function utilityView(ctx: ViewContext, rounds: RoundBreakdown[], side: Side, type: NadeFilter | null): ViewData {
  const b = new Builder(ctx);
  const { t, map } = b;
  const keep = (g: { type: string }) => !type || nadeType(g.type) === type;
  const spots = nadeSpots(map, rounds, keep)
    .filter((n) => n.n > 1)
    .slice(0, MAX_ITEMS);
  const titleOf = (n: NadeSpot) => `${utilName(t, n.type)} ${b.short(n.place)}`;
  const twins = new Set(spots.map(titleOf).filter((x, i, all) => all.indexOf(x) !== i));
  const items = spots.map((n, i): ViewItem => {
    const hitsOf = (r: RoundBreakdown) => n.hits.filter((h) => h.r === r).map((h) => h.g);
    const seenAt = (r: RoundBreakdown) => hitsOf(r)[0].s;
    const twice = n.rounds.filter((r) => hitsOf(r).length > 1).length;
    const share = (x: { n: number }) => `${x.n}/${n.n}`;
    // The landing is the entry; a throw spot joins its name only to tell two apart, and only when every one came from there.
    const only = twins.has(titleOf(n)) && n.from?.n === n.n && n.origins.length === 1 ? n.from.place : null;
    return {
      id: `${nadeType(n.type)}:${n.x}:${n.y}:${i}`,
      title: only ? `${titleOf(n)} ${t("teamMap.from", { place: only })}` : titleOf(n),
      sub:
        only || n.origins.length === 0
          ? counted(n.throwers.map((x) => [b.nameOf(x.steamId), x.n]), n.n)
          : t("teamMap.from", { place: counted(n.origins.map((o) => [o.place, o.n]), n.n) }),
      side,
      nade: nadeType(n.type),
      cells: [`${n.n}/${n.of}`, roundClock(n.s)],
      bar: n.n / n.of,
      typical: { clock: roundClock(n.s), marks: { g: [b.spot(n, MAX_ARCS)] } },
      moments: n.rounds.slice(0, MAX_MOMENTS).map((r) => ({
        r: b.round(r),
        tick: tickAt(r, seenAt(r) - 6),
        clock: roundClock(seenAt(r), r.plantS),
        marks: { g: hitsOf(r).flatMap((g) => b.nade(r, g)) },
      })),
      total: n.n,
      facts: [
        ...(n.origins.length > 0 ? [{ title: t("teamMap.factFrom"), rows: n.origins.map((o): [string, string] => [o.place, share(o)]) }] : []),
        {
          title: t("teamMap.factWho"),
          // Without it the rows add up to more than the rounds for no visible reason.
          rows: [...n.throwers.map((x): [string, string] => [b.nameOf(x.steamId), share(x)]), ...(twice > 0 ? [[t("teamMap.factTwice"), `${twice}/${n.n}`] as [string, string]] : [])],
        },
      ],
      playlist: b.playlist(n.rounds, (r) => seenAt(r) - 6),
    };
  });
  return b.done([{ cols: [t("teamMap.colRounds"), t("teamMap.colClock")], items, ...(items.length > NADES_SHOWN + 2 ? { fold: NADES_SHOWN } : {}) }]);
}

// ─── 4. Duels per position ───────────────────────────────

const TONE_ORDER: ItemTone[] = ["mistake", "good", "even", "few"];
const TONE_KEY: Record<ItemTone, MessageKey> = { mistake: "teamMap.spotsLost", good: "teamMap.spotsWon", even: "teamMap.spotsEven", few: "teamMap.spotsFew" };

interface OwnDuel {
  r: RoundBreakdown;
  d: RoundDuel;
  /** Ours in it, and the enemy's place. */
  who: string;
  place: string;
  enemy: string;
  first: boolean;
}

/** The point closest to all the others: a mean of two corners of a place can lie inside a wall. */
function medoid(points: Array<[number, number]>): [number, number] {
  const far = (p: [number, number]) => points.reduce((s, q) => s + Math.hypot(p[0] - q[0], p[1] - q[1]), 0);
  const [x, y] = points.map((p) => ({ p, d: far(p) })).reduce((a, b) => (b.d < a.d ? b : a)).p;
  return [Math.round(x), Math.round(y)];
}

/** "36:9": duels won and lost. */
const balance = (xs: Array<{ d: RoundDuel }>) => `${xs.filter((x) => !x.d.ours).length}:${xs.filter((x) => x.d.ours).length}`;

/** Every duel of the team: no grenades, no team kills. */
export function ownDuels(rounds: RoundBreakdown[], q: Pick<MapQuery, "player" | "first" | "awp">): OwnDuel[] {
  return rounds.flatMap((r) => {
    const opening = r.duels.find((d) => d.killer);
    return r.duels.flatMap((d): OwnDuel[] => {
      if (!d.killer || !d.k || isUtilityKill(d.weapon)) return [];
      const who = d.ours ? d.victim : d.killer;
      if ((q.player && who !== q.player) || (q.first && d !== opening) || (q.awp && !/awp/i.test(d.weapon))) return [];
      return [{ r, d, who, place: (d.ours ? d.vPlace : d.kPlace) ?? "?", enemy: (d.ours ? d.kPlace : d.vPlace) ?? "?", first: d === opening }];
    });
  });
}

function duelsView(ctx: ViewContext, rounds: RoundBreakdown[], side: Side, q: Pick<MapQuery, "player" | "first" | "awp">): ViewData {
  const b = new Builder(ctx);
  const { t } = b;
  const all = ownDuels(rounds, q);
  // A position is judged against the average of the duels on the list, as on the heatmaps.
  const lost = all.filter((x) => x.d.ours).length;
  const mean = winShare(all.length - lost, lost);
  const spots = groupBy(all, (x) => b.short(x.place)).slice(0, MAX_ITEMS);
  const items = spots.map(([place, xs]): ViewItem & { tone: ItemTone } => {
    const kills = xs.filter((x) => !x.d.ours);
    const deaths = xs.filter((x) => x.d.ours);
    const verdict = spotVerdict({ kills: kills.length, deaths: deaths.length }, mean);
    const mine = xs.map((x) => (x.d.ours ? x.d.v : x.d.k!));
    const byRound = [...new Set(xs.map((x) => x.r))];
    const of = (r: RoundBreakdown) => xs.filter((x) => x.r === r).map((x) => x.d);
    const awp = deaths.filter((x) => /awp/i.test(x.d.weapon)).length;
    const against = groupBy(xs, (x) => b.short(x.enemy));
    const top = against.length > MAX_AGAINST ? MAX_AGAINST - 1 : against.length;
    const others = against.slice(top).flatMap(([, ys]) => ys);
    const facts: ViewItem["facts"] = [
      { title: t("teamMap.factAgainst"), rows: [...against.slice(0, top), ...(others.length ? [[t("teamMap.other"), others] as const] : [])].map(([enemy, ys]) => [enemy, balance(ys)]) },
    ];
    if (deaths.length > 0) {
      const of = (n: number) => `${n}/${deaths.length}`;
      facts.push({
        title: t("teamMap.factDeaths", { n: deaths.length }),
        rows: [
          [t("teamMap.factFirst"), of(deaths.filter((x) => x.first).length)],
          ...(awp > 0 ? [[t("teamMap.factAwp"), of(awp)] as [string, string]] : []),
          [t("teamMap.factUntraded"), of(deaths.filter((x) => !x.d.traded).length)],
        ],
      });
    }
    return {
      id: place,
      title: place,
      sub: q.player
        ? undefined
        : groupBy(xs, (x) => x.who)
            .slice(0, 3)
            .map(([id, ys]) => `${b.nameOf(id)} ${balance(ys)}`)
            .join(" · "),
      side,
      tone: verdict === "good" ? "good" : verdict === "bad" ? "mistake" : xs.length >= 10 ? "even" : "few",
      cells: [balance(xs)],
      bar: kills.length / xs.length,
      mean,
      at: medoid(mine),
      facts,
      typical: { clock: "", marks: { d: xs.slice(0, MAX_LINES).flatMap((x) => b.duel(x.d)) } },
      moments: byRound.slice(0, MAX_MOMENTS).map((r) => {
        const ds = of(r);
        return {
          r: b.round(r),
          tick: tickAt(r, ds[0].s - 5),
          clock: roundClock(ds[0].s, r.plantS),
          note: ds.map((d) => b.duelNote(d)).join("\n"),
          duel: ds.filter((d) => !d.ours).length * 2 >= ds.length ? 1 : 0,
          marks: { d: ds.flatMap((d) => b.duel(d)) },
        };
      }),
      total: byRound.length,
      playlist: b.playlist(byRound, (r) => of(r)[0].s - 5),
    };
  });
  const clear = items.some((i) => i.tone !== "few");
  return b.done(
    TONE_ORDER.map((tone) => ({ title: t(TONE_KEY[tone], { mean: Math.round(mean * 100) }), cols: [t("teamMap.colKd")], items: items.filter((i) => i.tone === tone), ...(tone === "few" && clear ? { fold: 0 } : {}) }))
  );
}

// ─── 5. Every round ──────────────────────────────────────

export interface RoundsView {
  data: ViewData;
  total: number;
  pages: number;
  /** Kinds of play in the rounds (without the play filter), most played first. */
  plays: Array<{ value: string; label: string; n: number }>;
  /** "Obejrzyj po kolei" from the first round shown, and how many rounds it holds. */
  playlist?: string;
  watch: number;
}

/** Rounds match by match, in the order they come. */
function matchesOf(rounds: RoundBreakdown[]): RoundBreakdown[][] {
  const g = new Map<string, RoundBreakdown[]>();
  for (const r of rounds) g.set(r.matchId, [...(g.get(r.matchId) ?? []), r]);
  return [...g.values()];
}

function roundsView(ctx: ViewContext, pool: RoundBreakdown[], q: Pick<MapQuery, "result" | "bomb" | "play" | "page">): RoundsView {
  const b = new Builder(ctx);
  const { t, map } = b;
  const kinds = groupBy(pool.filter((r) => r.side === "T"), (r) => playParam(playOf(map, r)));
  const rounds = pool.filter(
    (r) =>
      (!q.result || r.won === (q.result === "won")) &&
      (!q.bomb || (q.bomb === "none" ? r.plantS == null : r.plantSite === q.bomb)) &&
      (!q.play || (r.side === "T" && playParam(playOf(map, r)) === q.play))
  );
  // A page ends where a match does.
  const cuts: RoundBreakdown[][] = [];
  for (const rs of matchesOf(rounds)) {
    const page = cuts.at(-1);
    if (page && page.length + rs.length <= ROUNDS_PAGE) page.push(...rs);
    else cuts.push([...rs]);
  }
  const pages = Math.max(1, cuts.length);
  const at = Math.min(q.page, pages) - 1;
  const shown = cuts[at] ?? [];
  const from = cuts.slice(0, at).reduce((n, p) => n + p.length, 0);
  const all = new Map(ctx.report.rounds.map((r) => [roundKey(r.matchId, r.round), r]));
  const item = (r: RoundBreakdown): ViewItem => {
    // The match screen tells the same round: one name, one reason, one moment to look at.
    const reason = lossReason(r, (n) => all.get(roundKey(r.matchId, n)));
    const v = roundView(t, ctx.report, r, { tickRate: TICK_RATE, reason });
    const play = r.side === "T" ? playOf(map, r) : null;
    const keyS = keyMoment(r, reason).s;
    // Whoever is in the duel is drawn there, not at his setup spot as well.
    const players = v.map.players.filter((p, i, all) => !p.name || all.findIndex((x) => x.name === p.name) === i);
    const marks: Marks = {
      p: players.map((p) => [p.x, p.y, p.name ? b.named(p.name) : -1, p.state ? 1 : 0, ...(p.side === r.side ? [] : [1])] as PlayerMark),
      w: v.map.routes.map((w) => ({ n: w.faint ? 0 : Number(w.badge?.slice(1) ?? 1), pts: thinRoute(w.points) })),
      g: b.thrown(r, (g) => (play ? inHit(g, r) : g.s >= keyS - NADES_BEFORE_S && g.s <= keyS)),
      d: v.map.lines.map((d) => [...d.from, ...d.to, d.tone === "good" ? 1 : 0]),
      ...(r.plantAt && (play || (r.plantS != null && keyS >= r.plantS)) ? { b: r.plantAt } : {}),
      k: r.duels.map((d) => [roundClock(d.s, r.plantS), d.killer ? b.name(d.killer) : -1, b.name(d.victim), d.ours ? 1 : 0, weaponName(d.weapon)]),
    };
    const retake = r.retake && t(`teamMap.retake_${r.retake.result}`, { n: r.retake.alive });
    const isWhy = reason === "retake";
    // A full buy is what a round is: only another one is news, and not when the reason has just named it.
    const buy = r.buy !== "full" && reason !== "pistol" && reason !== "eco" && reason !== "force" && t(BUY_LABEL[r.buy]);
    return {
      id: roundKey(r.matchId, r.round),
      title: roundName(t, map, r) || t("teamDemo.noPositions"),
      sub: [buy, play && playLanes(play), !isWhy && retake].filter(Boolean).join(" · ") || undefined,
      why: isWhy && retake ? retake[0].toUpperCase() + retake.slice(1) : v.why || undefined,
      side: r.side,
      round: [r.round, r.won ? 1 : 0],
      cells: r.plantS != null ? [t("teamMap.plant", { site: r.plantSite ?? "", clock: roundClock(r.plantS) })] : [],
      moments: [{ r: b.round(r), tick: v.key.tick, clock: v.key.clock, marks }],
      total: 1,
    };
  };
  return {
    data: b.done(matchesOf(shown).map((rs, i) => ({ title: b.matchLabel(rs[0].matchId), cols: [], items: rs.map(item), ...(i > 0 && shown.length > FOLD_FROM ? { fold: 0 } : {}) }))),
    total: rounds.length,
    pages,
    plays: kinds.map(([value, rs]) => ({ value, label: playName(t, playOf(map, rs[0])), n: rs.length })),
    playlist: b.playlist(rounds.slice(from), () => 0),
    watch: Math.min(rounds.length - from, MAX_PLAYLIST),
  };
}

// ─── Entry points ────────────────────────────────────────

export function buildView(ctx: ViewContext, rounds: RoundBreakdown[], q: MapQuery): RoundsView {
  const plain = (data: ViewData): RoundsView => ({ data, total: rounds.length, pages: 1, plays: [], watch: 0 });
  if (q.view === "setups") return plain(setupsView(ctx, rounds));
  if (q.view === "plays") return plain(playsView(ctx, rounds));
  if (q.view === "utility") return plain(utilityView(ctx, rounds, q.side ?? "T", q.type));
  if (q.view === "duels") return plain(duelsView(ctx, rounds, q.side ?? "CT", q));
  return roundsView(ctx, rounds, q);
}

/** Columns of the player × position table: every player's own most usual spot (all of them on a tie), then the team's, up to this many; the rest are one "other" column. */
const PEOPLE_COLS = 5;

/** Rounds each player stood at each position: the CT setup at 1:35, the T default at 1:40. */
export function peopleTable(report: AntiStratReport, rounds: RoundBreakdown[], side: Side, other: string): PeopleTable {
  const map = reportLanes(report);
  const nameOf = namesFromReport(report);
  const spotOf = (place: string) => (side === "CT" ? ctSpotOf(map, place) : null) ?? shortPlace(map, place);
  const seen = rounds.flatMap((r) => r.positions.map((p) => ({ id: p.steamId, spot: spotOf(p.place) })));
  const spots = groupBy(seen, (s) => s.spot).map(([spot]) => spot);
  const order = side === "CT" ? (mapLanes(map)?.ctSpots.map((s) => s.name) ?? []) : [];
  const own = new Set(
    groupBy(seen, (s) => s.id).flatMap(([, xs]) => {
      const his = groupBy(xs, (s) => s.spot);
      return his.filter(([, ys]) => ys.length === his[0][1].length).map(([spot]) => spot);
    })
  );
  const more = spots.filter((s) => !own.has(s)).slice(0, Math.max(0, PEOPLE_COLS - own.size));
  // One spot left over needs no "other": the column can carry its name.
  const top = own.size + more.length + 1 >= spots.length ? spots : spots.filter((s) => own.has(s) || more.includes(s));
  const rank = (s: string) => (order.includes(s) ? order.indexOf(s) : order.length);
  const cols = order.length ? [...top].sort((a, b) => rank(a) - rank(b)) : top;
  const awpers = new Set(report.players.filter((p) => p.roles.includes("awp")).map((p) => p.steamId));
  const rest = spots.length > top.length;
  return {
    cols: rest ? [...cols, other] : cols,
    ...(rest ? { rest: cols.length } : {}),
    rows: groupBy(seen, (s) => s.id).map(([id, xs]) => {
      const counts = cols.map((c) => xs.filter((x) => x.spot === c).length);
      return { name: nameOf(id), awp: awpers.has(id), counts: rest ? [...counts, xs.length - counts.reduce((a, b) => a + b, 0)] : counts, of: xs.length };
    }),
  };
}

/** Players of the analysed team in the duels of `rounds`, with their balance. */
export function duelPlayers(report: AntiStratReport, rounds: RoundBreakdown[], q: Pick<MapQuery, "first" | "awp">): Array<{ steamId: string; name: string; kills: number; deaths: number }> {
  const nameOf = namesFromReport(report);
  return groupBy(ownDuels(rounds, { ...q, player: null }), (x) => x.who).map(([steamId, xs]) => ({
    steamId,
    name: nameOf(steamId),
    kills: xs.filter((x) => !x.d.ours).length,
    deaths: xs.filter((x) => x.d.ours).length,
  }));
}

/**
 * Who the analysed team played in each match, by the names the team knows:
 * itself and its rivals. ≥ 3 of a known roster on the other side.
 */
export function opponentNames(
  matches: Array<{ matchId: string; players: string[] }>,
  known: Array<{ name: string; steamIds: string[] }>
): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of matches) {
    const best = known
      .map((k) => ({ name: k.name, n: k.steamIds.filter((id) => m.players.includes(id)).length }))
      .sort((a, b) => b.n - a.n)[0];
    if (best && best.n >= 3) out.set(m.matchId, best.name);
  }
  return out;
}
