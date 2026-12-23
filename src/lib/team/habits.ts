/**
 * "Najważniejsze" on a rival's prep sheet: the few things their demos really
 * prove, strongest first. Some belong to one map (where they attack, when a
 * smoke runs out, what gives a hit away), some to the team on every map (how
 * early they go in, who has the AWP, what they buy after a lost pistol) and
 * are counted over all their reports.
 *
 * Every habit is a plain "n of `of`". `solid` = enough rounds to call it a
 * habit; the rest only fills a sheet made from few demos, as a fraction. Our
 * answer comes with a solid one whose own rounds back it: at least
 * `MIN_PROOF_OF` tries and more than half of them.
 *
 * Pure module, covered by `npm run test:team`.
 */
import type { AntiStratReport, BuyKind, RoundBreakdown } from "./antistrat";
import { SETUP_PROBE_S } from "./antistrat";
import { ctSpotOf, placeKey, shortPlace } from "./map-lanes";
import { biggest, groupBy, laneNames, median, moments, spotName, typicalSetup } from "./prep";
import { setupSpots } from "./plays";
import { wilsonLow } from "./wilson";

type Site = "A" | "B";
interface Share {
  n: number;
  of: number;
}

interface Base extends Share {
  /** The rival's side it is about. */
  side: "T" | "CT";
  /** Counted over all their maps, not just the open one. */
  everywhere: boolean;
  solid: boolean;
  /** Rounds behind it, the best one to watch first. */
  rounds: RoundBreakdown[];
}

/** Which site they go for on full buys, and whether it works. */
export interface AimHabit extends Base {
  kind: "aim";
  site: Site;
  won: number;
  lanes: string[];
  other: (Share & { won: number }) | null;
  answer: { key: "stack"; site: Site } | null;
}
/** Seconds of every entry; `n` = entries before `EARLY_ENTRY_S`. */
export interface TempoHabit extends Base {
  kind: "tempo";
  pace: "slow" | "fast" | null;
  times: number[];
  answer: { key: "noEarlyRotation" } | null;
}
/** The one with the AWP on CT full buys; `steamId` null = they hardly ever have one. */
export interface AwpHabit extends Base {
  kind: "awp";
  steamId: string | null;
  /** T full buys with an AWP, whoever had it: a second AWPer holds the same angles. */
  attack: Share;
  /** On T they hardly ever have one. */
  onlyCt: boolean;
  /** Where he holds with it on the open map, when it is one place. */
  spot: (Share & { place: string }) | null;
  answer: { key: "longAngles" } | null;
}
/** A CT smoke they always open with, gone at `clearS`. */
export interface WindowHabit extends Base {
  kind: "window";
  place: string;
  x: number;
  y: number;
  clearS: number;
  /** Rounds in which another one went up before the gap was worth using. */
  again: number;
  /** One man holds the spot behind it. */
  alone: (Share & { spot: string }) | null;
  answer: { key: "goAfter"; place: string; s: number } | null;
}
/** A grenade that gives the hit away (`SIGNS`). */
export interface SignHabit extends Base {
  kind: "sign";
  sign: SignId;
  without: Share;
  points: Array<{ x: number; y: number; from: { x: number; y: number } | null }>;
  answer: { key: SignId } | null;
}
/** Early CT fights off the usual spots. */
export interface PushHabit extends Base {
  kind: "push";
  place: string;
  duels: Share;
  answer: { key: "pair"; place: string } | null;
}
/** What they buy after a lost pistol. */
export interface BuyHabit extends Base {
  kind: "buy";
  buy: BuyKind;
  won: number;
  answer: null;
}
/** Last resort of a sheet with next to nothing in it. */
export interface PistolHabit extends Base {
  kind: "pistols";
  answer: null;
}
export type Habit = AimHabit | TempoHabit | AwpHabit | WindowHabit | SignHabit | PushHabit | BuyHabit | PistolHabit;

/** Tries before an answer counts as tested. */
export const MIN_PROOF_OF = 6;
/** Habits on the sheet; weak ones only fill it up to `MIN_SHOWN`. */
export const MAX_HABITS = 5;
export const MIN_SHOWN = 3;

/** Entries before 1:15 on the clock are early. */
export const EARLY_ENTRY_S = 40;
const MIN_ENTRIES = 10;
const SLOW_SHARE = 0.1;
const FAST_SHARE = 0.5;

const AWP_ROUNDS = 6;
const AWP_SHARE = 0.6;
const NO_AWP_ROUNDS = 10;
const NO_AWP_SHARE = 0.2;

/** Smokes this close cover the same way; twice as far when they land at the same callout ("Banana"). */
const SAME_SMOKE_U = 450;
const SMOKE_S = 18;
/** A gap shorter than this is not worth waiting for. */
const GAP_S = 10;
const WINDOW_SHARE = 0.75;
const OPEN_SHARE = 0.8;

const MIN_SIGN_N = 4;
const SIGN_SHARE = 0.8;
const SIGN_LIFT = 0.5;

export const EARLY_DUEL_S = 30;
/** Rounds in which any team fights off its spots now and then. */
const USUAL_PUSH = 0.12;

const share = ({ n, of }: Share) => (of > 0 ? n / of : 0);
const proves = (n: number, of: number) => of >= MIN_PROOF_OF && n * 2 > of;
const isFull = (r: RoundBreakdown) => r.buy === "full";
const wonOf = (rounds: RoundBreakdown[]) => rounds.filter((r) => r.won).length;

// ─── One map ─────────────────────────────────────────────

function aimHabit(lanes: string, report: AntiStratReport): AimHabit | null {
  const moment = moments(report.rounds);
  const full = report.rounds.filter((r) => r.side === "T" && moment.get(r) === "full");
  const by = groupBy(full, (r) => r.aim);
  const top = biggest(by);
  if (!top || top[1].length < 2) return null;
  const [site, rounds] = top;
  const otherSite: Site = site === "A" ? "B" : "A";
  const rest = by.get(otherSite) ?? [];
  // Two sites as often as each other is no favourite.
  if (rest.length === rounds.length) return null;
  const won = wonOf(rounds);
  const tries = report.rounds.filter((r) => r.side === "T" && r.aim === site);
  const triesThere = report.rounds.filter((r) => r.side === "T" && r.aim === otherSite);
  const theirs = proves(rounds.length, full.length) && won * 2 > rounds.length;
  // They keep dying there and win their rounds through the other site.
  const wrong = proves(tries.length - wonOf(tries), tries.length) && rest.length >= 2 && wonOf(rest) * 2 > rest.length && wonOf(triesThere) * 2 > triesThere.length;
  return {
    kind: "aim",
    side: "T",
    everywhere: false,
    solid: full.length >= MIN_PROOF_OF,
    site,
    n: rounds.length,
    of: full.length,
    won,
    lanes: laneNames(lanes, site, rounds),
    other: rest.length > 0 ? { n: rest.length, of: full.length, won: wonOf(rest) } : null,
    answer: theirs ? { key: "stack", site } : wrong ? { key: "stack", site: otherSite } : null,
    // The hit we have to stop: a won one on the site the answer is about.
    rounds: [...(theirs || !wrong ? rounds : rest)].sort((a, b) => Number(b.won) - Number(a.won) || b.playersOnSite - a.playersOnSite),
  };
}

type Thrown = RoundBreakdown["thrown"][number];
export type SignId = "nukeSecret" | "infernoB";

/**
 * Signs worth shouting, by hand: grenades tried one by one on a single demo
 * find a "sign" by luck. `when` returns the throws that are the sign.
 */
const SIGNS: Array<{ id: SignId; map: string; when: (smokes: Thrown[], r: RoundBreakdown) => Thrown[] | null; means: (r: RoundBreakdown) => boolean }> = [
  {
    // Two smokes across Outside in the first 15 s (1:40) cover the way down to Secret.
    id: "nukeSecret",
    map: "de_nuke",
    when: (smokes) => {
      const out = smokes.filter((g) => placeKey(g.place) === "outside" && g.s <= 15.5);
      return out.length >= 2 ? out : null;
    },
    means: (r) => r.paths.some((p) => p.path.some((x) => placeKey(x) === "secret")),
  },
  {
    // The smoke that cuts CT off from B, before anyone is in: thrown after the hit it announces nothing.
    id: "infernoB",
    map: "de_inferno",
    when: (smokes, r) => {
      const ct = smokes.filter((g) => ["ruins", "ct"].includes(placeKey(g.place)) && g.s <= (r.hitS ?? Infinity));
      return ct.length > 0 ? ct : null;
    },
    means: (r) => r.aim === "B",
  },
];

function signHabit(map: string, report: AntiStratReport): SignHabit | null {
  const sign = SIGNS.find((s) => s.map === map);
  if (!sign) return null;
  const t = report.rounds.filter((r) => r.side === "T" && r.paths.length > 0 && r.buy !== "pistol");
  const shown = t.flatMap((r) => {
    const throws = sign.when(r.thrown.filter((g) => g.type === "SMOKE" && g.x != null), r);
    return throws ? [{ r, throws }] : [];
  });
  const hits = shown.filter((s) => sign.means(s.r));
  const quiet = t.filter((r) => !shown.some((s) => s.r === r));
  const without = { n: quiet.filter(sign.means).length, of: quiet.length };
  const here = { n: hits.length, of: shown.length };
  // Never a guess from fewer: a sign that fails sends two men to the wrong site.
  if (here.n < MIN_SIGN_N || share(here) < SIGN_SHARE || share(here) - share(without) < SIGN_LIFT) return null;
  const best = hits[0];
  return {
    kind: "sign",
    side: "T",
    everywhere: false,
    solid: true,
    sign: sign.id,
    ...here,
    without,
    points: best.throws.map((g) => ({ x: g.x!, y: g.y!, from: g.fx != null && g.fy != null ? { x: g.fx, y: g.fy } : null })),
    answer: proves(here.n, here.of) ? { key: sign.id } : null,
    rounds: hits.map((h) => h.r),
  };
}

interface SmokeGroup {
  x: number;
  y: number;
  place: string;
  hits: Array<{ r: RoundBreakdown; g: Thrown }>;
}

const covers = (c: Pick<SmokeGroup, "x" | "y" | "place">, g: Thrown) => {
  const d = Math.hypot((g.x ?? Infinity) - c.x, (g.y ?? Infinity) - c.y);
  return d < SAME_SMOKE_U * (g.place === c.place ? 2 : 1) ? d : null;
};

/** The first smoke of every round per spot. */
function firstSmokes(rounds: RoundBreakdown[]): SmokeGroup[] {
  const groups: SmokeGroup[] = [];
  for (const r of rounds)
    for (const g of [...r.thrown].sort((a, b) => a.s - b.s)) {
      if (g.type !== "SMOKE" || g.x == null || g.y == null || g.s > SETUP_PROBE_S) continue;
      const { x, y } = g;
      const near = groups.flatMap((c) => (covers(c, g) != null ? [{ c, d: covers(c, g)! }] : [])).sort((a, b) => a.d - b.d)[0];
      if (!near) groups.push({ x, y, place: g.place, hits: [{ r, g }] });
      else if (!near.c.hits.some((h) => h.r === r)) {
        near.c.hits.push({ r, g });
        near.c.x += (x - near.c.x) / near.c.hits.length;
        near.c.y += (y - near.c.y) / near.c.hits.length;
      }
    }
  return groups;
}

function windowHabit(lanes: string, report: AntiStratReport): WindowHabit | null {
  const full = report.rounds.filter((r) => r.side === "CT" && isFull(r));
  const moment = moments(report.rounds);
  const setups = report.rounds.filter((r) => r.side === "CT" && moment.get(r) === "full" && r.positions.length > 0).map((r) => setupSpots(lanes, r));
  const found = firstSmokes(full).flatMap((c): WindowHabit[] => {
    const n = c.hits.length;
    if (n < 2) return [];
    const again = c.hits.filter(({ r, g }) =>
      r.thrown.some((o) => o.type === "SMOKE" && o !== g && o.s >= g.s && o.s < g.s + SMOKE_S + GAP_S && covers(c, o) != null)
    ).length;
    // Named after the position it closes ("Ramp"), else after where it lands.
    const spot = biggest(groupBy(c.hits, (h) => ctSpotOf(lanes, h.g.place)))?.[0] ?? null;
    const between = spot && spot !== "A" && spot !== "B" ? spot : null;
    const place = between ?? shortPlace(lanes, biggest(groupBy(c.hits, (h) => h.g.place))![0]);
    const one = { n: setups.filter((s) => (s.find((x) => x.spot === between)?.ids.length ?? 0) === 1).length, of: setups.length };
    const clearS = median(c.hits.map((h) => h.g.s)) + SMOKE_S;
    const solid = full.length >= MIN_PROOF_OF && n >= full.length * WINDOW_SHARE;
    const open = n - again >= n * OPEN_SHARE;
    return [
      {
        kind: "window",
        side: "CT",
        everywhere: false,
        solid,
        place,
        x: Math.round(c.x),
        y: Math.round(c.y),
        n,
        of: full.length,
        clearS,
        again,
        alone: between && one.of >= MIN_PROOF_OF && share(one) >= WINDOW_SHARE ? { ...one, spot: between } : null,
        answer: solid && open ? { key: "goAfter", place, s: clearS } : null,
        rounds: c.hits.map((h) => h.r),
      },
    ];
  });
  const worth = (w: WindowHabit) => (w.answer ? 2 : 0) + (w.solid ? 1 : 0) + w.n / w.of;
  return found.sort((a, b) => worth(b) - worth(a) || a.again - b.again)[0] ?? null;
}

function pushHabit(lanes: string, report: AntiStratReport): PushHabit | null {
  const ct = report.rounds.filter((r) => r.side === "CT" && r.buy !== "pistol");
  const top = biggest(groupBy(ct.flatMap((r) => [...new Set(r.aggression.map((a) => shortPlace(lanes, a.place)))].map((place) => ({ r, place }))), (x) => x.place));
  if (!top) return null;
  const [place] = top;
  const rounds = top[1].map((x) => x.r);
  const fights = rounds.flatMap((r) => r.duels.filter((d) => d.killer && d.s <= EARLY_DUEL_S && shortPlace(lanes, (d.ours ? d.vPlace : d.kPlace) ?? "") === place));
  const duels = { n: fights.filter((d) => !d.ours).length, of: fights.length };
  if (ct.length < MIN_PROOF_OF || rounds.length < 3 || wilsonLow(rounds.length, ct.length) <= USUAL_PUSH) return null;
  return {
    kind: "push",
    side: "CT",
    everywhere: false,
    solid: true,
    place,
    n: rounds.length,
    of: ct.length,
    duels,
    answer: proves(duels.n, duels.of) ? { key: "pair", place } : null,
    rounds,
  };
}

// ─── Every map ───────────────────────────────────────────

function tempoHabit(all: AntiStratReport[]): TempoHabit | null {
  const entries = all.flatMap((rep) => rep.rounds.filter((r) => r.side === "T" && r.buy !== "pistol" && r.hitS != null)).sort((a, b) => a.hitS! - b.hitS!);
  if (entries.length < 2) return null;
  const early = entries.filter((r) => r.hitS! < EARLY_ENTRY_S);
  const enough = entries.length >= MIN_ENTRIES && new Set(entries.map((r) => r.matchId)).size >= 2;
  const p = early.length / entries.length;
  const pace = !enough ? null : p <= SLOW_SHARE ? "slow" : p >= FAST_SHARE ? "fast" : null;
  return {
    kind: "tempo",
    side: "T",
    everywhere: true,
    solid: pace != null,
    pace,
    n: early.length,
    of: entries.length,
    times: entries.map((r) => r.hitS!),
    answer: pace === "slow" ? { key: "noEarlyRotation" } : null,
    // The earliest hit is the one to be ready for.
    rounds: entries,
  };
}

function awpHabit(all: AntiStratReport[], lanes: string | null, report: AntiStratReport | null): AwpHabit | null {
  const full = (side: "T" | "CT") => all.flatMap((rep) => rep.rounds.filter((r) => r.side === side && isFull(r)));
  const ct = full("CT");
  const t = full("T");
  const none = { n: [...ct, ...t].filter((r) => r.awp).length, of: ct.length + t.length };
  if (none.of >= NO_AWP_ROUNDS && share(none) <= NO_AWP_SHARE) {
    return { kind: "awp", side: "CT", everywhere: true, solid: true, steamId: null, ...none, attack: { n: 0, of: t.length }, onlyCt: false, spot: null, answer: { key: "longAngles" }, rounds: ct.slice(0, 1) };
  }
  const top = biggest(groupBy(ct, (r) => r.awp));
  if (!top || top[1].length < 2) return null;
  const [steamId, rounds] = top;
  const attack = { n: t.filter((r) => r.awp).length, of: t.length };
  const onlyCt = t.length >= NO_AWP_ROUNDS && share(attack) <= NO_AWP_SHARE;
  const solid = ct.length >= AWP_ROUNDS && rounds.length >= ct.length * AWP_SHARE;
  const here = lanes && report ? report.rounds.filter((r) => r.side === "CT" && isFull(r) && r.awp === steamId && r.positions.some((p) => p.steamId === steamId)) : [];
  const spot = lanes && here.length >= MIN_PROOF_OF ? biggest(groupBy(here, (r) => spotName(lanes, r.positions.find((p) => p.steamId === steamId)!.place))) : null;
  return {
    kind: "awp",
    side: "CT",
    everywhere: true,
    solid,
    steamId,
    n: rounds.length,
    of: ct.length,
    attack,
    onlyCt,
    spot: spot && spot[1].length >= here.length * WINDOW_SHARE ? { place: spot[0], n: spot[1].length, of: here.length } : null,
    answer: solid && onlyCt ? { key: "longAngles" } : null,
    rounds: [...rounds].sort((a, b) => b.awpKills.length - a.awpKills.length || Number(report?.rounds.includes(b)) - Number(report?.rounds.includes(a))),
  };
}

function buyHabit(all: AntiStratReport[]): BuyHabit | null {
  const rounds = all.flatMap((rep) => {
    const moment = moments(rep.rounds);
    return rep.rounds.filter((r) => moment.get(r) === "afterLoss");
  });
  const top = biggest(groupBy(rounds, (r) => r.buy));
  if (!top) return null;
  return {
    kind: "buy",
    side: top[1][0].side,
    everywhere: true,
    solid: rounds.length >= 4 && top[1].length >= rounds.length * WINDOW_SHARE,
    buy: top[0],
    n: top[1].length,
    of: rounds.length,
    won: wonOf(top[1]),
    answer: null,
    rounds: top[1],
  };
}

function pistolHabit(all: AntiStratReport[]): PistolHabit | null {
  const rounds = all.flatMap((rep) => rep.rounds.filter((r) => r.buy === "pistol"));
  if (rounds.length === 0) return null;
  const won = rounds.filter((r) => r.won);
  return { kind: "pistols", side: rounds[0].side, everywhere: true, solid: false, n: won.length, of: rounds.length, answer: null, rounds: [...won, ...rounds.filter((r) => !r.won)] };
}

// ─── The list ────────────────────────────────────────────

/** How much of a match a habit decides: the site they hit is every T round, a push is a few. */
const WEIGHT: Record<Habit["kind"], number> = { aim: 4, tempo: 1, sign: 1, window: 1, awp: 0.9, push: 0.8, buy: 0.7, pistols: 0 };

function strength(h: Habit): number {
  // "Never before 1:15" is as strong as the rounds they did not.
  const n = h.kind === "tempo" && h.pace !== "fast" ? h.of - h.n : h.kind === "awp" && !h.steamId ? h.of - h.n : h.n;
  return (h.answer ? 10 : h.solid ? 5 : 0) + WEIGHT[h.kind] * wilsonLow(n, h.of);
}

export interface HabitInput {
  /** Every map's report, the open one included. */
  all: AntiStratReport[];
  /** The open map; null = a map they have no demo on, only what holds everywhere. */
  open: { map: string; lanes: string; report: AntiStratReport } | null;
}

export interface Habits {
  /** What the captain says out loud, strongest first. */
  top: Habit[];
  /** Said under the pistols, wherever else it is. */
  buy: BuyHabit | null;
}

export function buildHabits({ all, open }: HabitInput): Habits {
  const buy = buyHabit(all);
  const asked: Array<Habit | null> = [
    ...(open ? [aimHabit(open.lanes, open.report), signHabit(open.map, open.report), windowHabit(open.lanes, open.report), pushHabit(open.lanes, open.report)] : []),
    tempoHabit(all),
    awpHabit(all, open?.lanes ?? null, open?.report ?? null),
    // Next to the pistols it is already said.
    ...(open ? [] : [buy]),
  ];
  const found = asked.flatMap((h) => h ?? []).sort((a, b) => strength(b) - strength(a));
  const solid = found.filter((h) => h.solid).slice(0, MAX_HABITS);
  const weak = found.filter((h) => !h.solid).slice(0, Math.max(0, MIN_SHOWN - solid.length));
  const top: Habit[] = [...solid, ...weak];
  const last = top.length === 0 ? pistolHabit(all) : null;
  return { top: last ? [last] : top, buy };
}

/** The setup that shows a lone defender best, for the picture. */
export const habitRound = (h: Habit): RoundBreakdown => (h.kind === "window" && h.alone ? (typicalSetup(h.rounds) ?? h.rounds[0]) : h.rounds[0]);
