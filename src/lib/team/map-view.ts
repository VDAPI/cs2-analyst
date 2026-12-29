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
import { DEFAULT_PROBE_S, versusFull, EARLY_UTILITY_S, EXECUTE_UTILITY_S, SETUP_PROBE_S, type AntiStratReport, type BuyKind, type RoundBreakdown, type RoundDuel } from "./antistrat";
import { namesFromReport, reportLanes, roundClock, utilName, type NameOf } from "./breakdown-text";
import { counted } from "./counted";
import { aliveTimeline, bestLead, keyMoment, lossReason, type LossReason } from "./loss-reason";
import { mapLanes, shortPlace } from "./map-lanes";
import { roundName, roundView } from "./match-view";
import { laneRoutes } from "./play-map";
import { ctSpotAt, groupName, groupPaces, nadeNames, nadeSpots, nadeUse, playGroups, playLanes, playName, playOf, setupSpots, setupZones, type NadeSpot, type NadeUse, type Play, type PlayGroup } from "./plays";
import { momentOf, typicalSetup } from "./prep";
import { spotVerdict } from "./spot-stats";
import { isUtilityKill, MIN_DUELS, winShare } from "@/lib/analysis/duel-zones";
import { formatShortDate } from "@/lib/utils/formatters";

export const MAP_VIEWS = ["setups", "plays", "utility", "duels", "rounds"] as const;
export type MapView = (typeof MAP_VIEWS)[number];
export const BUY_FILTERS = ["pistol", "afterWin", "afterLoss", "eco", "force", "full"] as const;
export type BuyFilter = (typeof BUY_FILTERS)[number];
export const NADE_FILTERS = ["SMOKE", "MOLOTOV", "FLASH", "HE"] as const;
export type NadeFilter = (typeof NADE_FILTERS)[number];
export const LAST_OPTIONS = [3, 5, 10] as const;
const LOSS_REASONS = ["pistol", "afterPistol", "eco", "advantage", "postPlant", "retake", "opening", "time", "force", "other"] as const satisfies readonly LossReason[];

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
  /** Lost rounds with this reason only. */
  why: LossReason | null;
  /** Rounds: where the bomb went down. Plays: where they were going (`aim`). */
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
    why: pick("why", LOSS_REASONS),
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
  /** Thrown this many at once. */
  times?: number;
  /** Which landing of the entry it is, when it has several: the "b" of "2b", the same in every round. */
  key?: string;
}
/** Killer's spot, victim's spot, whether the analysed team won it. */
export type DuelMark = [kx: number, ky: number, vx: number, vy: number, won: 0 | 1];
/** One line of a round, in the order it happened: a kill (killer -1 = nobody), a grenade (its index in `g`), the plant. */
export type EventLine =
  | [kind: "kill", clock: string, killer: number, victim: number, ours: 0 | 1, weapon: string]
  | [kind: "nade", clock: string, index: number]
  | [kind: "plant", clock: string, site: string];

export interface Marks {
  p?: PlayerMark[];
  w?: RouteMark[];
  g?: NadeMark[];
  d?: DuelMark[];
  b?: [number, number];
  e?: EventLine[];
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
  /** T plays: where they stood at 1:40, for the tactic board. */
  start?: PlayerMark[];
  marks: Marks;
}

/** How a position does against the team's average: surely better, surely worse, nothing sure. */
export type ItemTone = "good" | "worse" | "even";

export interface ViewItem {
  id: string;
  title: string;
  sub?: string;
  /** Small words next to the title: the exact positions behind "2 Mid". */
  aside?: string;
  /** The part of the line under the title that matters: why the round was lost, what the grenade announces. */
  why?: string;
  side: Side;
  /** Grenades: the entry's number, the same on the list and on the map, and the types in it. */
  nr?: number;
  nades?: string[];
  tone?: ItemTone;
  /** Rounds view: the round's number and result instead of a swatch. */
  round?: [nr: number, won: 0 | 1];
  /** Numbers of the row, in the order of `ViewGroup.cols`. */
  cells: string[];
  /** A small line under a cell: the time is from "6/15" of the rounds. */
  notes?: Array<string | undefined>;
  /** Filled part of the row's bar, 0–1, and the average it is judged against. */
  bar?: number;
  mean?: number;
  /** Where the position's balance is written on the map (duels). */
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

/** One number to remember from the view; `item` = the entry it opens. */
export interface LeadFact {
  value: string;
  text: string;
  /** A second fact that only makes sense next to the first one. */
  sub?: string;
  item?: string;
}

export interface ViewData {
  /** What the view says in one line, at most three facts. */
  lead?: LeadFact[];
  names: string[];
  places: string[];
  matches: Array<{ id: string; label: string }>;
  /** `tag` = the buy of a round that was not full against full: "pist.", "vs eco". */
  rounds: Array<[match: number, nr: number, won: 0 | 1, tag?: string]>;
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
/** Grenades and positions shown before "Więcej". */
const NADES_SHOWN = 8;
const SPOTS_SHOWN = 7;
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
/** What closes or clears a position says more about a round than a flash. */
const NADE_ORDER = ["SMOKE", "MOLOTOV", "HE", "FLASH"];
const nadeRank = (type: string) => NADE_ORDER.indexOf(nadeType(type));

/** What the round was worth: a pistol, an eco or a force is no proof of how they play with full buys on both sides. */
type RoundWorth = "full" | "pistol" | "eco" | "force" | "vsEco" | "vsForce";
const WORTH_ORDER: RoundWorth[] = ["full", "vsForce", "vsEco", "force", "eco", "pistol"];
const worthOf = (r: RoundBreakdown): RoundWorth => (r.buy !== "full" ? r.buy : r.theirBuy === "eco" ? "vsEco" : r.theirBuy === "force" || r.theirBuy === "pistol" ? "vsForce" : "full");

/** "full vs full 2/3", "vs eco 1/1", "pistolet 0/1": rounds won of played per worth, adding up to all. */
export const worthRows = (t: TFunction, rounds: RoundBreakdown[]): Array<[string, string]> =>
  groupBy(rounds, worthOf)
    .sort((a, b) => WORTH_ORDER.indexOf(a[0] as RoundWorth) - WORTH_ORDER.indexOf(b[0] as RoundWorth))
    .map(([worth, rs]) => [t(worth === "full" ? "teamMap.worthBothFull" : `teamMap.worth_${worth as RoundWorth}`), won(rs)]);

/** What a row says about it: "vs full 2/3" (their full buy, whatever ours was, as in the lead), or that no round was one; empty when every round was. */
function worthLine(t: TFunction, rounds: RoundBreakdown[]): string {
  const full = rounds.filter(versusFull);
  return full.length === rounds.length ? "" : full.length > 0 ? `${t("teamMap.worth_full")} ${won(full)}` : t("teamMap.worthNone");
}

/** The whole split, for under the map; none when it has nothing to add to the row's line. */
function worthFacts(t: TFunction, rounds: RoundBreakdown[]): NonNullable<ViewItem["facts"]> {
  const rows = worthRows(t, rounds);
  return rows.length > 1 ? [{ title: t("teamMap.factWorth"), rows }] : [];
}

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

  private readonly called = new Map<Side, Map<RoundBreakdown["thrown"][number], string>>();
  /** Names of a side's grenades, from every round of the report: the same one has one name in each view, whatever is filtered. */
  nadeNames(side: Side) {
    const names = this.called.get(side) ?? nadeNames(this.map, this.ctx.report.rounds.filter((r) => r.side === side));
    this.called.set(side, names);
    return names;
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
    const worth = worthOf(r);
    this.roundRows.push([this.index(this.matches, r.matchId), r.round, r.won ? 1 : 0, worth === "full" ? undefined : this.t(`teamMap.tag_${worth}`)]);
    return this.roundRows.length - 1;
  }

  matchLabel(matchId: string): string {
    const m = this.ctx.report.matches.find((x) => x.matchId === matchId);
    if (!m) return "";
    const vs = this.ctx.opponents?.get(matchId);
    return [vs && `vs ${vs}`, `${m.rivalScore}:${m.oppScore}`, formatShortDate(m.date)].filter(Boolean).join(" · ");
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
        place: this.place(this.nadeNames(r.side).get(g) ?? g.place),
        origins: g.from ? [[this.place(g.from), 1]] : [],
        by: [[this.name(g.by), 1]],
        clock: roundClock(g.s, r.plantS),
      },
    ];
  }
  thrown(r: RoundBreakdown, keep: (g: RoundBreakdown["thrown"][number]) => boolean): NadeMark[] {
    return r.thrown.filter(keep).flatMap((g) => this.nade(r, g));
  }
  /** `arcs`: throw spots drawn, most used first. */
  spot(n: NadeSpot, arcs = 1, of = n.of): NadeMark {
    return {
      type: nadeType(n.type),
      at: [n.x, n.y],
      ...(n.from ? { from: n.origins.slice(0, arcs).map((o): [number, number] => [o.x, o.y]) } : {}),
      place: this.place(n.place),
      origins: n.origins.map((o) => [this.place(o.place), o.n]),
      by: n.throwers.map((x) => [this.name(x.steamId), x.n]),
      clock: roundClock(n.s),
      share: `${n.n}/${of}`,
    };
  }
  /** Grenades of at least half of `rounds` (and two), counted as on the Utility view; what closes a view first. `early` = thrown by then as a rule. */
  usual(rounds: RoundBreakdown[], max: number, early = Infinity): NadeMark[] {
    return nadeUse(this.map, rounds, undefined, this.nadeNames(rounds[0].side))
      .filter((n) => n.n >= 2 && n.n * 2 >= rounds.length && n.s <= early)
      .sort((x, y) => nadeRank(x.type) - nadeRank(y.type) || y.n - x.n || x.s - y.s)
      .slice(0, max)
      .map((n) => ({ ...this.spot(n), ...(n.perRound > 1 ? { times: n.perRound } : {}) }));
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

  done(groups: ViewGroup[], lead: Array<LeadFact | null> = []): ViewData {
    const keys = (m: Map<string, number>) => [...m.keys()];
    // Labels last: `matches` is complete only after the entries are built.
    const facts = lead.flatMap((x) => x ?? []).slice(0, 3);
    return {
      ...(facts.length > 0 ? { lead: facts } : {}),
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

/** What was played once is no habit: one line with how many, open only when nothing came back. */
function onceGroup<G>(t: TFunction, cols: string[], groups: G[], roundsOf: (g: G) => RoundBreakdown[], item: (g: G) => ViewItem): ViewGroup {
  const once = groups.filter((g) => roundsOf(g).length === 1).slice(0, MAX_ITEMS);
  return { title: t("teamMap.once"), cols, items: once.map(item), ...(once.length < groups.length ? { fold: 0 } : {}) };
}

const first = (typical: RoundBreakdown | null, rounds: RoundBreakdown[]) => (typical ? [typical, ...rounds.filter((r) => r !== typical)] : rounds);

// ─── 1. CT setups ────────────────────────────────────────

const SETUP_FROM_S = 5;
/** A fact about how they stand needs this many rounds and this share of them. */
const HABIT_ROUNDS = 6;
const HABIT_SHARE = 0.75;

/** Players of a setup per place, most first: "2 A · 2 Outside · 1 Ramp". */
const spelled = (spots: Array<[name: string, n: number]>) => spots.flatMap(([name, n]) => (n > 0 ? [`${n} ${name}`] : [])).join(" · ");

/** "3 A · 2 B", "2 A · 2 Outside · 1 Ramp". */
export const setupTitle = (map: string, r: RoundBreakdown) => spelled(setupZones(map, r).map((z) => [z.zone, z.ids.length]));

/** Positions that say more than the title does: "Con", "Short" behind "2 mid". */
function finer(map: string, r: RoundBreakdown): Array<[spot: string, n: number]> {
  const zones = new Set(setupZones(map, r).map((z) => z.zone));
  return setupSpots(map, r).flatMap((s): Array<[string, number]> => (zones.has(s.spot) ? [] : [[s.spot, s.ids.length]]));
}

/** The position they man the same way almost every round: "Ramp: 1 gracz 9/10". */
function constantSpot(t: TFunction, map: string, rounds: RoundBreakdown[]): LeadFact | null {
  if (rounds.length < HABIT_ROUNDS) return null;
  const counts = groupBy(
    rounds.flatMap((r) => setupSpots(map, r).filter((s) => s.usual).map((s) => ({ spot: s.spot, n: s.ids.length }))),
    (x) => `${x.spot}|${x.n}`
  );
  const best = counts.filter(([, xs]) => xs.length >= rounds.length * HABIT_SHARE)[0]?.[1];
  return best ? { value: `${best.length}/${rounds.length}`, text: t(`teamMap.leadSpot_${best[0].n === 1 ? "one" : "many"}`, { place: best[0].spot, n: best[0].n }) } : null;
}

/** Players who stand in one place almost every round, the surest first. */
function anchorFacts(b: Builder, rounds: RoundBreakdown[]): LeadFact[] {
  const seen = groupBy(rounds.flatMap((r) => r.positions), (p) => p.steamId).map(([id, ps]) => {
    const [spot, own] = groupBy(ps, (p) => ctSpotAt(b.map, p) ?? b.short(p.place))[0];
    return { id, spot, n: own.length, of: ps.length };
  });
  return seen
    .filter((x) => x.of >= HABIT_ROUNDS && x.n >= x.of * HABIT_SHARE)
    .sort((x, y) => y.n / y.of - x.n / x.of)
    .map((x) => ({ value: `${x.n}/${x.of}`, text: b.t("teamMap.leadAnchor", { name: b.nameOf(x.id), place: x.spot }) }));
}

/**
 * The round that shows a setup best: everybody where he usually stands. The
 * one closest to the other rounds can still have the AWPer at a spot he took
 * once; a man already dead is no picture of how they stand either.
 */
export function usualRound(map: string, rounds: RoundBreakdown[], all: RoundBreakdown[]): RoundBreakdown | null {
  const spotOf = (r: RoundBreakdown, p: RoundBreakdown["positions"][number]) => (r.side === "CT" ? ctSpotAt(map, p) : null) ?? shortPlace(map, p.place);
  const stood = new Map(groupBy(all.flatMap((r) => r.positions.map((p) => ({ id: p.steamId, spot: spotOf(r, p) }))), (x) => x.id));
  const full = Math.max(0, ...rounds.map((r) => r.positions.length));
  const fit = (r: RoundBreakdown) =>
    r.positions.reduce((sum, p) => {
      const own = stood.get(p.steamId) ?? [];
      const n = own.filter((x) => x.spot === spotOf(r, p)).length;
      return sum + Math.log((n / Math.max(1, own.length)) * (p.dead ? 0.5 : 1) || UNSEEN);
    }, (full - r.positions.length) * Math.log(UNSEEN));
  const fits = rounds.map(fit);
  const best = Math.max(...fits);
  return typicalSetup(rounds.filter((_, i) => fits[i] > best - 1e-9));
}
/** Share of a player with no position in the round. */
const UNSEEN = 0.05;

/** Where the bomb went down against a setup: "plant A 1 · plant B 3". */
const plantsOf = (t: TFunction, rounds: RoundBreakdown[]) =>
  (["A", "B"] as const).flatMap((site) => {
    const n = rounds.filter((r) => r.plantS != null && r.plantSite === site).length;
    return n > 0 ? [t("teamMap.plants", { site, n })] : [];
  });

function setupsView(ctx: ViewContext, rounds: RoundBreakdown[]): ViewData {
  const b = new Builder(ctx);
  const { t, map } = b;
  const seen = rounds.filter((r) => r.setup);
  const setups = groupBy(seen, (r) => setupTitle(map, r));
  const item = ([title, rs]: [string, RoundBreakdown[]]): ViewItem => {
    // How they stand with rifles; a pistol round only when there is nothing else.
    const full = rs.filter((r) => r.buy === "full");
    const typical = usualRound(map, full.length > 0 ? full : rs, seen)!;
    // The usual manning, in players: rounds next to a title in players would read as five people Outside.
    const usual = groupBy(rs, (r) => spelled(finer(map, r)))[0];
    // Below half of the rounds it is one way of several, not how they stand.
    const off = usual[0] && usual[1].length * 2 > rs.length && (usual[1].length < rs.length ? `${usual[0]} (${usual[1].length}/${rs.length})` : usual[0]);
    const split = worthFacts(t, rs);
    return {
      id: title,
      title,
      aside: off || undefined,
      sub: [worthLine(t, rs), ...plantsOf(t, rs)].filter(Boolean).join(" · ") || undefined,
      side: "CT",
      cells: [`${rs.length}/${seen.length}`, won(rs)],
      bar: rs.length / seen.length,
      ...(split.length > 0 ? { facts: split } : {}),
      ...(rs.length > 1 ? { typical: { clock: roundClock(SETUP_PROBE_S), marks: { p: b.players(typical), g: b.usual(rs, 4, EARLY_UTILITY_S) } } } : {}),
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
  const top = setups[0];
  const versus = seen.filter(versusFull);
  return b.done(
    [
      { cols, items: setups.filter(([, rs]) => rs.length > 1).map(item) },
      onceGroup(t, cols, setups, ([, rs]) => rs, item),
      { title: t("teamMap.pushes"), cols: [t("teamMap.colRounds"), t("teamMap.colDuels")], items: early },
    ],
    [
      versus.length >= HABIT_ROUNDS && versus.length < seen.length ? { value: won(versus), text: t("teamMap.leadVsFull") } : null,
      // Below half of the rounds the first row says it well enough.
      top && top[1].length > 1 && top[1].length * 2 >= seen.length ? { value: `${top[1].length}/${seen.length}`, text: top[0], item: top[0] } : null,
      constantSpot(t, map, seen),
      ...anchorFacts(b, seen),
    ]
  );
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
    note: [...play.lanes.map((l) => `${l.lane}: ${l.ids.map(b.nameOf).join(", ")}`), play.fake && b.t("teamMap.fake", { site: play.fake })].filter(Boolean).join(" · ") || undefined,
    start: b.players(r),
    marks: {
      w: b.routes(play, r),
      g: b.thrown(r, (g) => inHit(g, r)),
      ...(r.plantAt ? { b: r.plantAt } : {}),
    },
  };
}

/** Where they were going, and how those rounds ended; `none` = neither site. */
export type Aims = Record<"A" | "B" | "none", { n: number; won: number; /** The same against full buys. */ full: { n: number; won: number } }>;

export function aimsOf(rounds: RoundBreakdown[]): Aims {
  const of = (site: "A" | "B" | null) => {
    const rs = rounds.filter((r) => (r.aim ?? null) === site);
    const count = (xs: RoundBreakdown[]) => ({ n: xs.length, won: xs.filter((r) => r.won).length });
    return { ...count(rs), full: count(rs.filter(versusFull)) };
  };
  return { A: of("A"), B: of("B"), none: of(null) };
}

/** Grenades on the picture of a play: the routes are the point of it. */
const MAX_PLAY_NADES = 4;
/** Hits this far apart say something about the play: shown as a range. */
const HIT_SPREAD_S = 10;

function playsView(ctx: ViewContext, pool: RoundBreakdown[], site: MapQuery["bomb"]): ViewData {
  const b = new Builder(ctx);
  const { t, map } = b;
  const rounds = site ? pool.filter((r) => (r.aim ?? "none") === site) : pool;
  const plays = new Map(rounds.map((r) => [r, playOf(map, r)]));
  // An attack that died on the way is still that attack; what is left went nowhere in particular.
  const attacks = rounds.filter((r) => plays.get(r)!.site && r.paths.length > 0);
  const groups = playGroups(map, attacks);
  const item = (g: PlayGroup): ViewItem => {
    const rs = g.rounds;
    // The round where most of them got in shows the whole play; of equals, one that worked.
    const inside = (r: RoundBreakdown) => plays.get(r)!.lanes.reduce((n, l) => n + l.ids.length, 0);
    // When most of them died on the way, an arrow onto the site would say the opposite.
    const got = rs.filter((r) => r.hitS != null);
    const usual = got.length * 2 >= rs.length ? got : rs.filter((r) => r.hitS == null);
    const sample = [...usual].sort((x, y) => inside(y) - inside(x) || Number(y.won) - Number(x.won))[0];
    const again = rs.length > 1;
    const times = rs.flatMap((r) => r.hitS ?? []).sort((x, y) => x - y);
    const hit = times.length > 0 ? roundClock(median(times)) : "–";
    // The numbers of the rounds are on the tiles; of several demos they would mean nothing here.
    const fakes = groupBy(rs, (r) => plays.get(r)!.fake).map(([site, xs]): [string, string] => [t("teamMap.fake", { site }), `${xs.length}/${rs.length}`]);
    const entry: Array<[string, string]> = [
      ...(times.length > 1 && times[times.length - 1] - times[0] >= HIT_SPREAD_S ? [[t("teamMap.factHits"), `${roundClock(times[0])}–${roundClock(times[times.length - 1])}`] as [string, string]] : []),
      ...fakes,
    ];
    const facts: ViewItem["facts"] = [
      ...(g.paces.length > 1 ? [{ title: t("teamMap.factPace"), rows: g.paces.map(({ pace, rounds: xs }): [string, string] => [t(`teamDemo.pace.${pace}`), won(xs)]) }] : []),
      ...worthFacts(t, rs),
      ...(entry.length > 0 ? [{ title: t("teamMap.colHit"), rows: entry }] : []),
    ];
    return {
      id: g.key,
      title: groupName(t, g),
      sub: [groupPaces(t, g), worthLine(t, rs)].filter(Boolean).join(" · "),
      side: "T",
      cells: [`${rs.length}/${rounds.length}`, hit, won(rs)],
      ...(times.length > 0 && times.length < rs.length ? { notes: [undefined, `${times.length}/${rs.length}`] } : {}),
      bar: rs.length / rounds.length,
      ...(again && facts.length > 0 ? { facts } : {}),
      ...(again ? { typical: { clock: hit, start: b.players(sample), marks: { w: b.routes(plays.get(sample)!, sample), g: b.usual(rs, MAX_PLAY_NADES) } } } : {}),
      moments: first(again ? sample : null, rs)
        .slice(0, MAX_MOMENTS)
        .map((r) => playMoment(b, r, plays.get(r)!)),
      total: rs.length,
      playlist: b.playlist(rs, playFrom),
    };
  };

  const none = rounds.filter((r) => !attacks.includes(r));
  const typicalDefault = usualRound(map, none.filter((r) => r.positions.length > 0), pool);
  const defaultFacts = worthFacts(t, none);
  const defaults: ViewItem[] =
    none.length === 0
      ? []
      : [
          {
            id: "none",
            title: t("teamMap.default"),
            sub: [...(none.length > 1 ? topPlaces(b, none, 2) : []), worthLine(t, none)].filter(Boolean).join(" · ") || undefined,
            ...(none.length > 1 && defaultFacts.length > 0 ? { facts: defaultFacts } : {}),
            side: "T",
            cells: [`${none.length}/${rounds.length}`, "–", won(none)],
            bar: none.length / rounds.length,
            ...(typicalDefault && none.length > 1
              ? { typical: { clock: roundClock(DEFAULT_PROBE_S), marks: { p: b.players(typicalDefault), g: b.usual(none, 4, DEFAULT_PROBE_S + 5) } } }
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
    { cols, items: groups.filter((g) => g.rounds.length > 1).slice(0, MAX_ITEMS).map(item) },
    { title: t("teamMap.noHit"), cols, items: defaults },
    onceGroup(t, cols, groups, (g) => g.rounds, item),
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

/** Landings of one grenade on the map; the rest are one-offs. */
const MAX_LANDINGS = 3;
/** A grenade announces a site: seen this often, right this often, and this much more often than without it. */
const SIGN_FROM = 4;
const SIGN_SHARE = 0.8;
const SIGN_LIFT = 0.5;
const SIGN_WITHOUT = 3;

/** The site a grenade announces: every round it was thrown in counts, also the ones where they were there already. */
export function signOf(use: Pick<NadeUse, "type" | "place" | "rounds" | "first">, all: RoundBreakdown[]): { site: "A" | "B"; n: number; of: number } | null {
  const warned = use.first.filter(({ r, g }) => g.s < (r.hitS ?? r.plantS ?? Infinity)).map((f) => f.r);
  const without = all.filter((r) => !use.rounds.includes(r));
  if (warned.length < SIGN_FROM || without.length < SIGN_WITHOUT) return null;
  const share = (rs: RoundBreakdown[], site: "A" | "B") => rs.filter((r) => r.aim === site).length / rs.length;
  for (const site of ["A", "B"] as const) {
    // On the site itself it is the hit, not a warning.
    if (use.place === site) continue;
    if (Math.min(share(use.rounds, site), share(warned, site)) >= SIGN_SHARE && share(use.rounds, site) - share(without, site) >= SIGN_LIFT)
      return { site, n: use.rounds.filter((r) => r.aim === site).length, of: use.rounds.length };
  }
  return null;
}

/** Entries this many before a time from the grenade to the entry is a habit. */
const AFTER_FROM = 3;

/**
 * How long there is after a grenade: the median from its landing to the entry,
 * and in how many rounds it only came down when they were in already. Both are
 * null below AFTER_FROM rounds.
 */
export function timeToHit(first: NadeUse["first"]): { s: number | null; late: { n: number; of: number } | null } {
  const gaps = first.flatMap(({ r, g }) => (r.hitS == null ? [] : [r.hitS - g.s]));
  const before = gaps.filter((s) => s > 0);
  const late = gaps.length - before.length;
  return { s: before.length >= AFTER_FROM ? Math.round(median(before)) : null, late: late >= AFTER_FROM ? { n: late, of: gaps.length } : null };
}

/** Landing "a", "b", "c" of one entry. */
const letter = (k: number) => String.fromCharCode(97 + (k % 26));

/** Thrown when they are already on the site in half of the rounds: it warns nobody. */
const comesLate = (n: NadeUse): boolean => {
  const { late } = timeToHit(n.first);
  return late != null && late.n * 2 >= late.of;
};

function utilityView(ctx: ViewContext, rounds: RoundBreakdown[], side: Side, type: NadeFilter | null): ViewData {
  const b = new Builder(ctx);
  const { t, map } = b;
  const keep = (g: { type: string }) => !type || nadeType(g.type) === type;
  const signed = nadeUse(map, rounds, keep, rounds.length > 0 ? b.nadeNames(side) : undefined)
    .filter((n) => n.n > 1)
    .slice(0, MAX_ITEMS)
    .map((n) => ({ n, sign: side === "T" && !comesLate(n) ? signOf(n, rounds) : null }))
    // What gives them away comes first; of equals the earlier one, a warning is worth more the sooner it comes.
    .sort((x, y) => (y.sign?.n ?? 0) - (x.sign?.n ?? 0) || (x.sign ? x.n.s - y.n.s : 0));
  const uses = signed.map((x) => x.n);
  const signs = signed.map((x) => x.sign);
  const hits = uses.map((n) => (side === "T" ? timeToHit(n.first) : { s: null, late: null }));
  const items = uses.map((n, i): ViewItem => {
    const sign = signs[i];
    const got = n.rounds.filter((r) => r.hitS != null);
    const clock = roundClock(n.s);
    const throwsOf = (r: RoundBreakdown) => n.hits.filter((h) => h.r === r).map((h) => h.g);
    const at = new Map(n.first.map((f) => [f.r, f.g.s]));
    const spots = nadeSpots(map, n.rounds, (g, r) => throwsOf(r).includes(g))
      .filter((x, k) => k === 0 || x.n > 1)
      .slice(0, Math.max(MAX_LANDINGS, n.perRound));
    const keyOf = (g: RoundBreakdown["thrown"][number]) => {
      const k = spots.findIndex((x) => x.hits.some((h) => h.g === g));
      return spots.length > 1 && k >= 0 ? { key: letter(k) } : {};
    };
    const { s: after, late } = hits[i];
    const share = (k: number) => `${k}/${n.n}`;
    return {
      id: `${nadeType(n.type)}:${n.place}`,
      title: `${utilName(t, nadeType(n.type))} ${n.place}`,
      why: sign ? t("teamMap.sign", { site: sign.site, n: `${sign.n}/${sign.of}` }) : undefined,
      sub: [
        n.perRound > 1 && t("teamMap.atOnce", { n: n.perRound }),
        // One name and one spot: everyone else is under the map.
        counted(n.throwers.slice(0, 1).map((x) => [b.nameOf(x.steamId), x.n]), n.n),
        n.from && n.from.place !== n.place && t("teamMap.from", { place: counted([[n.from.place, n.from.n]], n.n) }),
      ]
        .filter(Boolean)
        .join(" · "),
      side,
      nr: i + 1,
      nades: [nadeType(n.type)],
      cells: [`${n.n}/${rounds.length}`, clock, won(n.rounds)],
      bar: n.n / rounds.length,
      facts: [
        { title: t("teamMap.factWho"), rows: n.throwers.map((x) => [b.nameOf(x.steamId), share(x.n)]) },
        ...(n.origins.length > 0 ? [{ title: t("teamMap.factFrom"), rows: n.origins.map((o): [string, string] => [o.place, share(o.n)]) }] : []),
        {
          title: t("teamMap.factAfter"),
          rows: [
            ...(side === "T" ? (["A", "B"] as const).flatMap((site): Array<[string, string]> => (n.rounds.some((r) => r.aim === site) ? [[t("teamMap.factWent", { site }), share(n.rounds.filter((r) => r.aim === site).length)]] : [])) : []),
            ...(side === "T" ? [[t("teamMap.factGotIn"), share(got.length)] as [string, string]] : []),
            ...(after != null ? [[t("teamMap.factAfterS"), `${after} s`] as [string, string]] : []),
            ...(late ? [[t("teamMap.factLate"), `${late.n}/${late.of}`] as [string, string]] : []),
            [t("teamMap.factWon"), won(n.rounds)],
            ...(n.rounds.some((r) => !versusFull(r)) && n.rounds.some(versusFull) ? [[t("teamMap.factWonFull"), won(n.rounds.filter(versusFull))] as [string, string]] : []),
          ],
        },
      ],
      typical: { clock, marks: { g: spots.map((x, k) => ({ ...b.spot({ ...x, place: n.place }, 1), share: share(x.n), ...(spots.length > 1 ? { key: letter(k) } : {}) })) } },
      moments: n.rounds.slice(0, MAX_MOMENTS).map((r) => ({
        r: b.round(r),
        tick: tickAt(r, at.get(r)! - 6),
        clock: roundClock(at.get(r)!, r.plantS),
        marks: { g: throwsOf(r).flatMap((g) => b.nade(r, g).map((m) => ({ ...m, ...keyOf(g) }))) },
      })),
      total: n.rounds.length,
      playlist: b.playlist(n.rounds, (r) => at.get(r)! - 6),
    };
  });
  const [sign] = signs;
  // The one they throw most is always there; next to it what closes a view says more than a flash.
  const often = items.map((x, i) => ({ x, n: uses[i].n, i })).filter(({ n, i }) => !(sign && i === 0) && n >= HABIT_ROUNDS).sort((p, q) => q.n - p.n);
  const facts = [...often.slice(0, 1), ...often.slice(1).sort((p, q) => nadeRank(p.x.nades![0]) - nadeRank(q.x.nades![0]))].slice(0, sign ? 2 : 3).sort((p, q) => q.n - p.n);
  // The clock, then how long until they come: or that they are there by then.
  const when = (i: number) => {
    const { s, late } = hits[i];
    const more = late && late.n * 2 >= late.of ? t("teamMap.leadLate", { n: `${late.n}/${late.of}` }) : s != null && t("teamMap.leadAfterS", { s });
    return [items[i].cells[1], more].filter(Boolean).join(" · ");
  };
  const telling = items.filter((_, i) => signs[i]);
  const rest = items.filter((_, i) => !signs[i]);
  const cols = [t("teamMap.colRounds"), t("teamMap.colClock"), t("teamMap.colWon")];
  const shown = Math.max(2, NADES_SHOWN - telling.length);
  return b.done(
    [
      { title: t("teamMap.telling"), cols, items: telling },
      { ...(telling.length > 0 ? { title: t("teamMap.often") } : {}), cols, items: rest, ...(rest.length > shown + 2 ? { fold: shown } : {}) },
    ],
    [
      sign ? { value: `${sign.n}/${sign.of}`, text: t("teamMap.leadSign", { name: items[0].title, site: sign.site }), sub: when(0), item: items[0].id } : null,
      ...facts.map(({ x, i }) => ({ value: x.cells[0], text: x.title, sub: when(i), item: x.id })),
    ]
  );
}

// ─── 4. Duels per position ───────────────────────────────

const TONE_RANK: Record<ItemTone, number> = { worse: 0, good: 1, even: 2 };
const toneOf = (verdict: ReturnType<typeof spotVerdict>): ItemTone => (verdict === "good" ? "good" : verdict === "bad" ? "worse" : "even");
/** Players named in a position's line; the others share one entry, so the balances add up. */
const MAX_NAMED = 2;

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

/** Rounds won with and without the first kill, for under the table of players. */
export function afterOpening(t: TFunction, rounds: RoundBreakdown[]): string | null {
  const openings = ownDuels(rounds, { player: null, first: true, awp: false });
  const [good, bad] = [openings.filter((x) => !x.d.ours), openings.filter((x) => x.d.ours)];
  return openings.length >= HABIT_ROUNDS && good.length > 0 && bad.length > 0 ? t("teamMap.afterOpening", { won: won(good.map((x) => x.r)), lost: won(bad.map((x) => x.r)) }) : null;
}

/** Who wins the first contact, who has the best balance, how they do where they lose or die most. */
function duelFacts(b: Builder, rounds: RoundBreakdown[], all: OwnDuel[], items: Array<ViewItem & { tone: ItemTone }>, q: Pick<MapQuery, "player" | "first" | "awp">): Array<LeadFact | null> {
  const { t } = b;
  const openings = ownDuels(rounds, { ...q, first: true });
  const best = q.player ? undefined : byBalance(all).find((x) => x.xs.length >= MIN_DUELS);
  const deaths = all.filter((x) => x.d.ours);
  // The place that is surely worse than the others; without one, simply where they die most.
  const [most, there] = groupBy(deaths, (x) => b.short(x.place))[0] ?? [];
  const often = there && there.length >= SIGN_FROM && there.length * 3 >= deaths.length && items.length > 1;
  const place = items.find((x) => x.tone === "worse") ?? (often ? items.find((x) => x.id === most) : undefined);
  return [
    openings.length >= HABIT_ROUNDS ? { value: `${openings.filter((x) => !x.d.ours).length}/${openings.length}`, text: t("teamMap.leadOpening") } : null,
    best ? { value: balance(best.xs), text: b.nameOf(best.steamId), sub: t("teamMap.leadBest") } : null,
    place ? { value: place.cells[0], text: t("teamMap.leadPlace", { place: place.title }), item: place.id } : null,
  ];
}

/** Players by how their duels go, best first. */
const byBalance = (all: OwnDuel[]) =>
  groupBy(all, (x) => x.who)
    .map(([steamId, xs]) => ({ steamId, xs, kills: xs.filter((x) => !x.d.ours).length }))
    .sort((x, y) => winShare(y.kills, y.xs.length - y.kills) - winShare(x.kills, x.xs.length - x.kills) || y.kills - x.kills);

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
    // How many died untraded is left out: it is 87-90% for every team, so it tells nobody apart.
    const opened = deaths.filter((x) => x.first).length;
    if (opened + awp > 0) {
      const part = (n: number) => `${n}/${deaths.length}`;
      facts.push({
        title: t("teamMap.factDeaths", { n: deaths.length }),
        rows: [...(opened > 0 ? [[t("teamMap.factFirst"), part(opened)] as [string, string]] : []), ...(awp > 0 ? [[t("teamMap.factAwp"), part(awp)] as [string, string]] : [])],
      });
    }
    // Whose balance here is furthest from even: that is who to go for, or to avoid.
    const lead = (ys: OwnDuel[]) => Math.abs(ys.filter((y) => !y.d.ours).length * 2 - ys.length);
    const people = groupBy(xs, (x) => x.who).sort((p, q) => lead(q[1]) - lead(p[1]) || q[1].length - p[1].length);
    const named = people.length > MAX_NAMED + 1 ? people.slice(0, MAX_NAMED) : people;
    const crowd = people.slice(named.length).flatMap(([, ys]) => ys);
    return {
      id: place,
      title: place,
      why: verdict === "good" ? t("teamMap.spotBetter") : verdict === "bad" ? t("teamMap.spotWorse") : undefined,
      sub: q.player
        ? undefined
        : [...named.map(([id, ys]) => `${b.nameOf(id)} ${balance(ys)}`), ...(crowd.length ? [`${t("teamMap.others")} ${balance(crowd)}`] : [])].join(" · "),
      side,
      tone: toneOf(verdict),
      cells: [balance(xs)],
      bar: kills.length / xs.length,
      mean,
      at: medoid(mine),
      facts,
      // Where people fell on both sides; who shot whom only for one round, forty lines are a ball of wool.
      typical: {
        clock: "",
        marks: { p: xs.slice(0, MAX_LINES).map((x): PlayerMark => (x.d.ours ? [x.d.v[0], x.d.v[1], -1, 1] : [x.d.v[0], x.d.v[1], -1, 1, 1])) },
      },
      moments: byRound.slice(0, MAX_MOMENTS).map((r) => {
        const ds = of(r);
        return {
          r: b.round(r),
          tick: tickAt(r, ds[0].s - 5),
          clock: roundClock(ds[0].s, r.plantS),
          note: ds.map((d) => b.duelNote(d)).join("\n"),
          marks: { d: ds.flatMap((d) => b.duel(d)) },
        };
      }),
      total: byRound.length,
      playlist: b.playlist(byRound, (r) => of(r)[0].s - 5),
    };
  });
  // What is surely better or worse first; the rest by how often they fight there.
  items.sort((x, y) => TONE_RANK[x.tone] - TONE_RANK[y.tone]);
  return b.done(
    [{ title: t("teamMap.spotsMean", { mean: Math.round(mean * 100) }), cols: [t("teamMap.colKd")], items, ...(items.length > SPOTS_SHOWN + 2 ? { fold: SPOTS_SHOWN } : {}) }],
    duelFacts(b, rounds, all, items, q)
  );
}

// ─── 5. Every round ──────────────────────────────────────

export interface RoundsView {
  data: ViewData;
  total: number;
  pages: number;
  /** Kinds of play in the rounds (without the play filter), most played first. */
  plays: Array<{ value: string; label: string; n: number }>;
  /** Won, lost and why, with every other filter applied. */
  results?: { won: number; lost: number; whys: Array<{ value: LossReason; label: string; n: number }> };
  /** "Obejrzyj po kolei" from the first round shown, and how many rounds it holds. */
  playlist?: string;
  watch: number;
  /** The lost ones of them, from the newest: what there is to watch when nothing is filtered. */
  lost?: { playlist: string; n: number };
}

/** Rounds match by match, in the order they come. */
function matchesOf(rounds: RoundBreakdown[]): RoundBreakdown[][] {
  const g = new Map<string, RoundBreakdown[]>();
  for (const r of rounds) g.set(r.matchId, [...(g.get(r.matchId) ?? []), r]);
  return [...g.values()];
}

/** The C4 needs this long; a death with no killer after it was the bomb, before it a fall. */
const C4_S = 38;

/** Kills, the plant and the grenades on the picture, in the order they happened. */
function roundEvents(b: Builder, r: RoundBreakdown, inPicture: (g: RoundBreakdown["thrown"][number]) => boolean): EventLine[] {
  const clock = (s: number) => roundClock(s, r.plantS);
  const weapon = (d: RoundDuel) => (/^(weapon_)?(world|worldent|planted_c4)$/.test(d.weapon) ? b.t(r.plantS != null && d.s >= r.plantS + C4_S ? "teamMap.byBomb" : "teamMap.byFall") : weaponName(d.weapon));
  const events: Array<[s: number, line: EventLine]> = r.duels.map((d) => [d.s, ["kill", clock(d.s), d.killer ? b.name(d.killer) : -1, b.name(d.victim), d.ours ? 1 : 0, weapon(d)]]);
  // The same grenades, in the same order, as `thrown()` puts on the map.
  r.thrown.filter((g) => inPicture(g) && g.x != null && g.y != null && g.type !== "DECOY").forEach((g, i) => events.push([g.s, ["nade", clock(g.s), i]]));
  if (r.plantS != null) events.push([r.plantS, ["plant", roundClock(r.plantS), r.plantSite ?? ""]]);
  return events.sort((x, y) => x[0] - y[0]).map(([, line]) => line);
}

/** How a won round ended; a lost one says why instead. */
function wonHow(t: TFunction, r: RoundBreakdown): string {
  if (r.retake?.result === "won") return t("teamMap.retake_won", { n: r.retake.alive });
  const left = aliveTimeline(r).at(-1)?.us ?? 5;
  const end = /defused/i.test(r.endReason) ? "endDefused" : /exploded/i.test(r.endReason) ? "endExploded" : /time|saved/i.test(r.endReason) ? "endTime" : "endWiped";
  return [t(`teamMatch.${end}`), t("teamMap.left", { n: left })].join(" · ");
}

/** Rounds they were ahead in players for a moment, and what became of them next to the others. */
function leadHeld(t: TFunction, rounds: RoundBreakdown[]): LeadFact | null {
  const ahead = rounds.filter((r) => bestLead(r));
  if (ahead.length < HABIT_ROUNDS) return null;
  const rest = rounds.filter((r) => !bestLead(r));
  return { value: won(ahead), text: t("teamMap.leadHeld"), ...(rest.length > 0 ? { sub: t("teamMap.leadNotHeld", { n: won(rest) }) } : {}) };
}

function roundsView(ctx: ViewContext, pool: RoundBreakdown[], q: Pick<MapQuery, "result" | "why" | "bomb" | "play" | "page">): RoundsView {
  const b = new Builder(ctx);
  const { t, map } = b;
  const kinds = groupBy(pool.filter((r) => r.side === "T"), (r) => playParam(playOf(map, r)));
  const all = new Map(ctx.report.rounds.map((r) => [roundKey(r.matchId, r.round), r]));
  const reasonOf = new Map(pool.map((r) => [r, lossReason(r, (n) => all.get(roundKey(r.matchId, n)))]));
  const played = pool.filter(
    (r) =>
      (!q.bomb || (q.bomb === "none" ? r.plantS == null : r.plantSite === q.bomb)) &&
      (!q.play || (r.side === "T" && playParam(playOf(map, r)) === q.play))
  );
  const rounds = played.filter((r) => (!q.result || r.won === (q.result === "won")) && (!q.why || reasonOf.get(r) === q.why));
  const whys = groupBy(played, (r) => reasonOf.get(r) ?? null)
    .map(([value, rs]) => ({ value: value as LossReason, label: t(`teamMatch.why.${value as LossReason}`), n: rs.length }))
    .sort((x, y) => Number(x.value === "other") - Number(y.value === "other") || y.n - x.n);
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
  const item = (r: RoundBreakdown): ViewItem => {
    // The match screen tells the same round: one reason, one moment to look at.
    const reason = reasonOf.get(r) ?? null;
    const v = roundView(t, ctx.report, r, { tickRate: TICK_RATE, reason });
    const play = r.side === "T" ? playOf(map, r) : null;
    const keyS = keyMoment(r, reason).s;
    // Whoever is in the duel is drawn there, not at his setup spot as well.
    const players = v.map.players.filter((p, i, all) => !p.name || all.findIndex((x) => x.name === p.name) === i);
    const inPicture = (g: RoundBreakdown["thrown"][number]) => (play ? inHit(g, r) : g.s >= keyS - NADES_BEFORE_S && g.s <= keyS);
    const g = b.thrown(r, inPicture);
    const marks: Marks = {
      p: players.map((p) => [p.x, p.y, p.name ? b.named(p.name) : -1, p.state ? 1 : 0, ...(p.side === r.side ? [] : [1])] as PlayerMark),
      w: v.map.routes.map((w) => ({ n: w.faint ? 0 : Number(w.badge?.slice(1) ?? 1), pts: thinRoute(w.points) })),
      g,
      d: v.map.lines.map((d) => [...d.from, ...d.to, d.tone === "good" ? 1 : 0]),
      ...(r.plantAt && (play || (r.plantS != null && keyS >= r.plantS)) ? { b: r.plantAt } : {}),
      e: roundEvents(b, r, inPicture),
    };
    const retake = r.retake && t(`teamMap.retake_${r.retake.result}`, { n: r.retake.alive });
    const isWhy = reason === "retake";
    // The last one alive put it down where he could: the round was about the other site.
    const stray = r.aim && r.plantSite && r.aim !== r.plantSite && t("teamMap.stray", { aim: r.aim, site: r.plantSite });
    // A full buy is what a round is: only another one is news, and not when the reason has just named it.
    const buy = r.buy !== "full" && reason !== "pistol" && reason !== "eco" && reason !== "force" && t(BUY_LABEL[r.buy]);
    return {
      id: roundKey(r.matchId, r.round),
      title: (r.side === "CT" ? setupTitle(map, r) : roundName(t, map, r)) || t("teamDemo.noPositions"),
      sub: upperFirst([buy, stray, play && playLanes(play), play?.fake && t("teamMap.fake", { site: play.fake }), r.won ? wonHow(t, r) : !isWhy && retake].filter(Boolean).join(" · ")) || undefined,
      why: isWhy && retake ? upperFirst(retake) : v.why || undefined,
      side: r.side,
      round: [r.round, r.won ? 1 : 0],
      cells: r.plantS != null ? [t("teamMap.plant", { site: r.plantSite ?? "", clock: roundClock(r.plantS) })] : [],
      moments: [{ r: b.round(r), tick: v.key.tick, clock: v.key.clock, marks }],
      total: 1,
    };
  };
  const lost = rounds.filter((r) => !r.won);
  const lostList = b.playlist(lost, () => 0);
  return {
    data: b.done(matchesOf(shown).map((rs, i) => ({ title: b.matchLabel(rs[0].matchId), cols: [], items: rs.map(item), ...(i > 0 && shown.length > FOLD_FROM ? { fold: 0 } : {}) })), [leadHeld(t, played)]),
    total: rounds.length,
    pages,
    results: { won: played.filter((r) => r.won).length, lost: played.filter((r) => !r.won).length, whys },
    plays: kinds.map(([value, rs]) => ({ value, label: playName(t, playOf(map, rs[0])), n: rs.length })),
    playlist: b.playlist(rounds.slice(from), () => 0),
    watch: Math.min(rounds.length - from, MAX_PLAYLIST),
    ...(lostList ? { lost: { playlist: lostList, n: Math.min(lost.length, MAX_PLAYLIST) } } : {}),
  };
}

// ─── Entry points ────────────────────────────────────────

export function buildView(ctx: ViewContext, rounds: RoundBreakdown[], q: MapQuery): RoundsView {
  const plain = (data: ViewData): RoundsView => ({ data, total: rounds.length, pages: 1, plays: [], watch: 0 });
  if (q.view === "setups") return plain(setupsView(ctx, rounds));
  if (q.view === "plays") return plain(playsView(ctx, rounds, q.bomb));
  if (q.view === "utility") return plain(utilityView(ctx, rounds, q.side ?? "T", q.type));
  if (q.view === "duels") return plain(duelsView(ctx, rounds, q.side ?? "CT", q));
  return roundsView(ctx, rounds, q);
}

/** Columns of the player × position table: where the team stands most, up to this many; the rest are one "other" column. */
const PEOPLE_COLS = 6;

/** Rounds each player stood at each position: the CT setup at 1:35, the T default at 1:40. */
export function peopleTable(report: AntiStratReport, rounds: RoundBreakdown[], side: Side, other: string): PeopleTable {
  const map = reportLanes(report);
  const nameOf = namesFromReport(report);
  const seen = rounds.flatMap((r) => r.positions.map((p) => ({ id: p.steamId, spot: (side === "CT" ? ctSpotAt(map, p) : null) ?? shortPlace(map, p.place) })));
  const spots = groupBy(seen, (s) => s.spot).map(([spot]) => spot);
  const order = side === "CT" ? (mapLanes(map)?.ctSpots.map((s) => s.name) ?? []) : [];
  // A player's own spot has a column even when only he uses it; a tie is no spot of his own.
  const own = groupBy(seen, (s) => s.id).flatMap(([, xs]) => {
    const his = groupBy(xs, (s) => s.spot);
    return his[0][1].length > (his[1]?.[1].length ?? 0) && his[0][1].length > 1 ? [his[0][0]] : [];
  });
  const picked = new Set(own);
  for (const s of spots) if (picked.size < PEOPLE_COLS) picked.add(s);
  // One spot left over needs no "other": the column can carry its name.
  const top = picked.size + 1 >= spots.length ? spots : spots.filter((s) => picked.has(s));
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

export interface DuelPlayer {
  steamId: string;
  name: string;
  kills: number;
  deaths: number;
  /** Opening duels of the round: won and lost. */
  first: [won: number, lost: number];
  /** Rounds with the AWP in hand, of all rounds. */
  awp: number;
  of: number;
  /** Surely better or worse than the team: the same rule as a position's. */
  tone: ItemTone;
}

/** Who wins their duels, best balance first: all of them, the first of the round, with an AWP. */
export function duelPlayers(report: AntiStratReport, rounds: RoundBreakdown[]): DuelPlayer[] {
  const nameOf = namesFromReport(report);
  const all = ownDuels(rounds, { player: null, first: false, awp: false });
  const lost = all.filter((x) => x.d.ours).length;
  const mean = winShare(all.length - lost, lost);
  return byBalance(all).map(({ steamId, xs, kills }): DuelPlayer => {
    const first = xs.filter((x) => x.first);
    return {
      steamId,
      name: nameOf(steamId),
      kills,
      deaths: xs.length - kills,
      first: [first.filter((x) => !x.d.ours).length, first.filter((x) => x.d.ours).length],
      awp: rounds.filter((r) => r.awp === steamId).length,
      of: rounds.length,
      tone: toneOf(spotVerdict({ kills, deaths: xs.length - kills }, mean)),
    };
  });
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

const upperFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
