/**
 * "Przed meczem": the rival on one map in the time before a match. Three
 * moments that open every half and decide it (pistol, the round after it,
 * full buys), on both sides: what they do, in how many of the rounds seen,
 * one round that shows it best and the grenades that come with it. Plus at
 * most three things to watch (a player, a weak spot).
 *
 * Built for few demos: every statement carries "n of N", nothing is claimed
 * from a single round, and a moment without enough rounds says so.
 *
 * Pure module, covered by `npm run test:team`.
 */
import type { AntiStratReport, BuyKind, RoundBreakdown } from "./antistrat";
import { EXECUTE_UTILITY_S, SETUP_PROBE_S } from "./antistrat";
import { siteOfPlace } from "@/lib/analysis/sites";
import { ctSpotOf, mapLanes, shortPlace } from "./map-lanes";
import { nadeSpots, playKey, playOf, setupSpots, type NadeSpot, type Play } from "./plays";
import { wilsonLow } from "./wilson";

export type PrepMoment = "pistol" | "afterLoss" | "afterWin" | "full";
export const PREP_MOMENTS: PrepMoment[] = ["pistol", "afterLoss", "afterWin", "full"];

/** Rounds of a moment needed before it says anything. */
export const MIN_PREP_ROUNDS = 2;
/** Rounds from which a share reads as a percentage; below it, "2 of 3". */
export const PERCENT_FROM = 8;

export interface PrepCell {
  moment: PrepMoment;
  side: "T" | "CT";
  /** Rounds of this moment and side. */
  of: number;
  /** Rounds won of `of`. */
  wins: number;
  /** T: rounds in which they reached a site at all; the rest were defaults that died before a hit. */
  hits: number;
  /** T: of the hits, the site they go to most; `won` of those `n` rounds. */
  site: { site: "A" | "B"; n: number; won: number } | null;
  /** T: the play itself (kind + lanes), its rounds and how many of them they won. */
  play: { play: Play; n: number; won: number; hitS: number | null } | null;
  /** CT: players on A / between / on B, the rounds with it and how many of them they won. */
  setup: { A: number; mid: number; B: number; n: number; won: number } | null;
  /** CT: a site they leave to one man or nobody in more rounds than the setup above covers. */
  lone: LoneSite[];
  /** What they buy (after a pistol). */
  buys: Array<{ buy: BuyKind; n: number }>;
  /** The most typical round: its routes / positions are what the small map draws. */
  sample: RoundBreakdown | null;
  /** Grenades in at least half of the rounds behind the statement (and ≥ 2); of a single round, that round's own. */
  nades: NadeSpot[];
  /** Rounds to watch, the typical one first. */
  rounds: RoundBreakdown[];
}

export interface LoneSite {
  site: "A" | "B";
  n: number;
  of: number;
}

/** Rounds with at most one man on `site`; the sheet's cell and the "watch" list count them the same way. */
const loneOn = (rounds: RoundBreakdown[], site: "A" | "B") => rounds.filter((r) => r.setup && r.setup[site] <= 1);

export function momentOf(r: RoundBreakdown, prev: RoundBreakdown | undefined): PrepMoment | null {
  if (r.buy === "pistol") return "pistol";
  if (prev?.buy === "pistol") return prev.won ? "afterWin" : "afterLoss";
  return r.buy === "full" ? "full" : null;
}

/** The moment of every round; rounds of two demos never follow each other. */
function moments(rounds: RoundBreakdown[]): Map<RoundBreakdown, PrepMoment | null> {
  const byRound = new Map(rounds.map((r) => [`${r.matchId}|${r.round}`, r]));
  return new Map(rounds.map((r) => [r, momentOf(r, byRound.get(`${r.matchId}|${r.round - 1}`))]));
}

const wonOf = (rounds: RoundBreakdown[]) => rounds.filter((r) => r.won).length;

function biggest<K, V>(m: Map<K, V[]>): [K, V[]] | null {
  let best: [K, V[]] | null = null;
  for (const e of m) if (!best || e[1].length > best[1].length) best = e;
  return best;
}

function groupBy<T, K>(xs: T[], key: (x: T) => K | null): Map<K, T[]> {
  const g = new Map<K, T[]>();
  for (const x of xs) {
    const k = key(x);
    if (k == null) continue;
    const list = g.get(k);
    if (list) list.push(x);
    else g.set(k, [x]);
  }
  return g;
}

/** How far apart two rounds' positions are: each player to the nearest free one of the other round. */
function setupDistance(a: RoundBreakdown, b: RoundBreakdown): number {
  const free = b.positions.filter((p) => p.x != null && p.y != null).map((p) => ({ x: p.x!, y: p.y! }));
  let sum = 0;
  for (const p of a.positions) {
    if (p.x == null || p.y == null) continue;
    let best = -1;
    let bestD = 3000;
    free.forEach((q, i) => {
      const d = Math.hypot(q.x - p.x!, q.y - p.y!);
      if (d < bestD) {
        best = i;
        bestD = d;
      }
    });
    sum += bestD;
    if (best >= 0) free.splice(best, 1);
  }
  return sum;
}

/** The round closest to all the others (its real positions, not an average nobody stood on). */
export function typicalSetup(rounds: RoundBreakdown[]): RoundBreakdown | null {
  let best: RoundBreakdown | null = null;
  let bestD = Infinity;
  for (const r of rounds) {
    const d = rounds.reduce((s, o) => s + (o === r ? 0 : setupDistance(r, o)), 0);
    if (d < bestD) {
      best = r;
      bestD = d;
    }
  }
  return best;
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1];
const first = <T>(x: T | null, xs: T[]): T[] => (x == null ? xs : [x, ...xs.filter((y) => y !== x)]);

function tCell(map: string, moment: PrepMoment, rounds: RoundBreakdown[]): Pick<PrepCell, "hits" | "site" | "play" | "sample" | "nades" | "rounds"> {
  const hits = rounds.filter((r) => r.site);
  const site = biggest(groupBy(hits, (r) => r.site));
  const pool = site && site[1].length * 2 > hits.length ? site[1] : hits.length > 0 ? hits : rounds;
  const plays = new Map(pool.map((r) => [r, playOf(map, r)]));
  const top = biggest(groupBy(pool, (r) => (plays.get(r)!.kind === "none" ? null : playKey(plays.get(r)!))));
  // A play counts as theirs when it came back; one round is only an example.
  const same = top && top[1].length >= MIN_PREP_ROUNDS ? top[1] : null;
  const shown = same ?? pool;
  const sample = [...shown].sort((a, b) => b.paths.filter((p) => p.onSite).length - a.paths.filter((p) => p.onSite).length)[0] ?? null;
  const nades = nadeSpots(map, shown, (g, r) => r.hitS == null || (g.s >= r.hitS - EXECUTE_UTILITY_S && g.s <= r.hitS + 3));
  return {
    hits: hits.length,
    site: site && site[1].length >= MIN_PREP_ROUNDS ? { site: site[0], n: site[1].length, won: wonOf(site[1]) } : null,
    play: same
      ? { play: plays.get(same[0])!, n: same.length, won: wonOf(same), hitS: median(same.flatMap((r) => (r.hitS == null ? [] : [r.hitS]))) ?? null }
      : null,
    sample,
    nades: repeated(nades, shown.length),
    rounds: first(sample, shown),
  };
}

function ctCell(map: string, rounds: RoundBreakdown[]): Pick<PrepCell, "setup" | "lone" | "sample" | "nades" | "rounds"> {
  const top = biggest(groupBy(rounds, (r) => (r.setup ? `${r.setup.A}|${r.setup.mid}|${r.setup.B}` : null)));
  const same = top && top[1].length >= MIN_PREP_ROUNDS ? top[1] : null;
  const shown = same ?? rounds.filter((r) => r.setup);
  const sample = typicalSetup(shown);
  const nades = nadeSpots(map, shown, (g) => g.s <= SETUP_PROBE_S + 5);
  const of = rounds.filter((r) => r.setup).length;
  const lone = (["A", "B"] as const).flatMap((site) => {
    const n = loneOn(rounds, site).length;
    // Their most common setup can be the minority: two on B in 12 of 30 rounds, one at most in 15.
    return n >= MIN_WATCH_N && n > (same?.length ?? 0) && n * 3 >= of ? [{ site, n, of }] : [];
  });
  return {
    lone,
    setup: same ? { ...same[0].setup!, n: same.length, won: wonOf(same) } : null,
    sample,
    nades: repeated(nades, shown.length),
    rounds: first(sample, shown),
  };
}

/** What blocks or clears a position says more about one round than flashes do. */
const NADE_ORDER = ["SMOKE", "MOLOTOV", "HE", "FLASH"];

/** Grenades that come back; a single round shows its own, as part of the example. */
function repeated(nades: NadeSpot[], of: number): NadeSpot[] {
  if (of === 1) return [...nades].sort((a, b) => NADE_ORDER.indexOf(a.type) - NADE_ORDER.indexOf(b.type)).slice(0, 5);
  return nades.filter((n) => n.n >= 2 && n.n * 2 >= of).slice(0, 4);
}

export function buildPrep(report: AntiStratReport, map: string): PrepCell[] {
  const date = new Map(report.matches.map((m, i) => [m.matchId, i]));
  // Newest demo first: ties go to what they did last.
  const rounds = [...report.rounds].sort((a, b) => (date.get(a.matchId) ?? 0) - (date.get(b.matchId) ?? 0) || a.round - b.round);
  const moment = moments(rounds);
  const cells: PrepCell[] = [];
  for (const m of PREP_MOMENTS) {
    for (const side of ["T", "CT"] as const) {
      const mine = rounds.filter((r) => r.side === side && moment.get(r) === m);
      const buys = [...groupBy(mine, (r) => r.buy)].map(([buy, rs]) => ({ buy, n: rs.length })).sort((a, b) => b.n - a.n);
      const base: PrepCell = {
        moment: m,
        side,
        of: mine.length,
        wins: wonOf(mine),
        hits: 0,
        site: null,
        play: null,
        setup: null,
        lone: [],
        buys: m === "afterLoss" || m === "afterWin" ? buys : [],
        sample: null,
        nades: [],
        rounds: mine,
      };
      if (mine.length > 0) Object.assign(base, side === "T" ? tCell(map, m, mine) : ctCell(map, mine));
      cells.push(base);
    }
  }
  return cells;
}

/**
 * What a cell says in one line. `play` / `setup` / `site`: they did it in `n`
 * of `of`; `noHit`: they never reached a site; `example`: one round only;
 * `mixed`: rounds seen, nothing came back; `empty`: no round at all.
 */
export interface CellHead {
  kind: "play" | "site" | "setup" | "noHit" | "mixed" | "example" | "empty";
  n: number;
  of: number;
  /** Rounds won: of the `n` the line is about, of all `of` when nothing came back. */
  won: number;
}

export function cellHead(c: PrepCell): CellHead {
  if (c.of === 0) return { kind: "empty", n: 0, of: 0, won: 0 };
  if (c.of < MIN_PREP_ROUNDS) return { kind: "example", n: c.of, of: c.of, won: c.wins };
  const mixed: CellHead = { kind: "mixed", n: 0, of: c.of, won: c.wins };
  if (c.side === "CT") return c.setup ? { kind: "setup", n: c.setup.n, of: c.of, won: c.setup.won } : mixed;
  if (c.hits === 0) return { kind: "noHit", n: c.of, of: c.of, won: c.wins };
  const play: CellHead | null = c.play && { kind: "play", n: c.play.n, of: c.of, won: c.play.won };
  // A play they ran in few of the hits is a detail of the site they go to, not the headline.
  if (play && play.n * 3 >= c.hits) return play;
  if (c.site && c.site.n * 2 > c.hits) return { kind: "site", n: c.site.n, of: c.hits, won: c.site.won };
  return play ?? mixed;
}

/** Rounds worth ten minutes before the match: the typical one of every cell, then one per thing to watch. */
export function typicalRounds(cells: PrepCell[], watch: Watch[]): RoundBreakdown[] {
  const shown = cells.flatMap((c) => (c.sample && cellHead(c).kind !== "noHit" ? [c.sample] : []));
  return [...new Set([...shown, ...watch.flatMap((w) => w.rounds.slice(0, 1))])];
}

// ─── What to watch ───────────────────────────────────────

export interface Watch {
  /**
   * awp: `name` holds `place` with the AWP; alone: at most one man on `site`;
   * push: they fight at `place` early; retake: they lose retakes;
   * postPlant: they lose rounds with the bomb down.
   */
  kind: "awp" | "alone" | "push" | "retake" | "postPlant";
  side: "T" | "CT";
  params: { steamId?: string; place?: string; site?: "A" | "B" };
  n: number;
  of: number;
  /** A second number that says why it matters; the proof of our answer when there is one. */
  effect: WatchEffect | null;
  /** Their own rounds confirm our answer; without it the statement stays a fact. */
  proven: boolean;
  /** Points on the map: where the player shoots from, the victims, the lone defender. */
  rounds: RoundBreakdown[];
}

/**
 * opening: the AWPer's first kills of a round; kills: rounds with his AWP kill
 * from that spot; entries: rounds they lost after the other team got onto
 * `site`; duels: duels won at the place.
 */
export interface WatchEffect {
  kind: "opening" | "kills" | "entries" | "duels";
  site?: "A" | "B";
  n: number;
  of: number;
}

/** Tries before an answer counts as tested; it has to work in more than half of them. */
export const MIN_PROOF_OF = 6;
const proves = (e: { n: number; of: number } | null) => e != null && e.of >= MIN_PROOF_OF && e.n * 2 > e.of;

/** Rounds a "watch" statement needs, and rounds behind it. */
export const MIN_WATCH_OF = 6;
export const MIN_WATCH_N = 3;
/** Seconds after freeze end that count as an early duel. */
export const EARLY_S = 30;

/** CT round: the other team got onto `site`, planted there or not (killed or died on it). */
function cameOnto(map: string, r: RoundBreakdown, site: "A" | "B"): boolean {
  if (r.plantSite) return r.plantSite === site;
  return r.duels.some((d) => {
    const place = (d.ours ? d.kPlace : d.vPlace) ?? "";
    return siteOfPlace(place) === site || shortPlace(map, place) === site;
  });
}

/** How the rounds in which the other team got onto `site` ended for them: `n` lost of `of`. */
function entries(map: string, rounds: RoundBreakdown[], site: "A" | "B"): WatchEffect | null {
  const hit = rounds.filter((r) => cameOnto(map, r, site));
  return hit.length > 0 ? { kind: "entries", site, n: hit.filter((r) => !r.won).length, of: hit.length } : null;
}

/** The bombsite a spot is on: "A", "Bombsite B"; null for anything between. */
const siteAt = (place: string) => (place === "A" || place === "B" ? place : siteOfPlace(place));

const isAwp = (weapon: string) => /awp/i.test(weapon);

/** Up to three things to watch, at most one of a kind and one about a player; fewer when the numbers don't hold. */
export function buildWatch(report: AntiStratReport, map: string): Watch[] {
  const ct = report.rounds.filter((r) => r.side === "CT" && r.buy !== "pistol");
  const tRounds = report.rounds.filter((r) => r.side === "T");
  const out: Array<Watch & { score: number }> = [];
  const push = (w: Watch, usual: number) => {
    if (w.of < MIN_WATCH_OF || w.n < MIN_WATCH_N) return;
    const over = wilsonLow(w.n, w.of) - usual;
    if (over > 0) out.push({ ...w, score: over + (w.effect && w.effect.of >= MIN_WATCH_N ? w.effect.n / w.effect.of / 4 : 0) });
  };

  // The AWPer's spot on full buys: the same rounds as the sheet's "full" cells.
  const moment = moments(report.rounds);
  const full = ct.filter((r) => moment.get(r) === "full");
  const awpKills = new Map<string, number>();
  for (const r of ct) for (const d of r.duels) if (!d.ours && d.killer && isAwp(d.weapon)) awpKills.set(d.killer, (awpKills.get(d.killer) ?? 0) + 1);
  const awper = [...awpKills.entries()].sort((a, b) => b[1] - a[1])[0];
  if (awper && awper[1] >= 4) {
    const [steamId] = awper;
    const here = full.flatMap((r) => {
      const p = r.positions.find((x) => x.steamId === steamId);
      return p ? [{ r, spot: ctSpotOf(map, p.place) ?? shortPlace(map, p.place) }] : [];
    });
    const spot = biggest(groupBy(here, (h) => h.spot));
    if (spot) {
      const place = spot[0];
      const rounds = spot[1].map((h) => h.r);
      const open = here.filter(({ r }) => {
        const first = r.duels.find((d) => d.killer);
        return first?.killer === steamId && isAwp(first.weapon);
      });
      const opening: WatchEffect | null = open.length > 0 ? { kind: "opening", n: open.length, of: here.length } : null;
      const site = siteAt(place);
      const proof = site
        ? entries(map, rounds, site === "A" ? "B" : "A")
        : { kind: "kills" as const, n: rounds.filter((r) => r.duels.some((d) => d.killer === steamId && isAwp(d.weapon) && (ctSpotOf(map, d.kPlace ?? "") ?? shortPlace(map, d.kPlace ?? "")) === place)).length, of: rounds.length };
      const proven = proves(proof);
      push(
        {
          kind: "awp",
          side: "CT",
          params: { steamId, place },
          n: rounds.length,
          of: here.length,
          effect: proven ? proof : opening,
          proven,
          rounds: [...rounds].sort((a, b) => awpCount(b, steamId) - awpCount(a, steamId)),
        },
        0.4
      );
    }
  }

  // At most one man on a site, and what happens when it is hit.
  for (const site of ["A", "B"] as const) {
    const alone = loneOn(full, site);
    const effect = entries(map, alone, site);
    const hit = alone.filter((r) => cameOnto(map, r, site));
    push(
      {
        kind: "alone",
        side: "CT",
        params: { site },
        n: alone.length,
        of: full.filter((r) => r.setup).length,
        effect,
        proven: proves(effect),
        rounds: [...hit.filter((r) => !r.won), ...alone.filter((r) => !hit.includes(r) || r.won)],
      },
      0.35
    );
  }

  // Early duels off the usual spots.
  const pushes = biggest(
    groupBy(
      ct.flatMap((r) => [...new Set(r.aggression.map((a) => shortPlace(map, a.place)))].map((place) => ({ r, place }))),
      (x) => x.place
    )
  );
  if (pushes) {
    const rounds = pushes[1].map((x) => x.r);
    const duels = rounds.flatMap((r) => r.duels.filter((d) => d.killer && d.s <= EARLY_S && shortPlace(map, (d.ours ? d.vPlace : d.kPlace) ?? "") === pushes[0]));
    const effect: WatchEffect | null = duels.length > 0 ? { kind: "duels", n: duels.filter((d) => !d.ours).length, of: duels.length } : null;
    push(
      {
        kind: "push",
        side: "CT",
        params: { place: pushes[0] },
        n: rounds.length,
        of: ct.length,
        effect,
        proven: proves(effect),
        rounds,
      },
      0.12
    );
  }

  const retakes = ct.filter((r) => r.retake && r.retake.result !== "saved" && r.retake.alive >= 2);
  const lostRetakes = retakes.filter((r) => !r.won);
  push({ kind: "retake", side: "CT", params: {}, n: lostRetakes.length, of: retakes.length, effect: null, proven: proves({ n: lostRetakes.length, of: retakes.length }), rounds: lostRetakes }, 0.6);
  const plants = tRounds.filter((r) => r.plantS != null);
  const lostPlants = plants.filter((r) => !r.won);
  push({ kind: "postPlant", side: "T", params: {}, n: lostPlants.length, of: plants.length, effect: null, proven: proves({ n: lostPlants.length, of: plants.length }), rounds: lostPlants }, 0.3);

  const seen = new Set<string>();
  return out
    .sort((a, b) => b.score - a.score)
    .filter((w) => (seen.has(w.kind) ? false : (seen.add(w.kind), true)))
    .slice(0, 3)
    .map(({ kind, side, params, n, of, effect, proven, rounds }) => ({ kind, side, params, n, of, effect, proven, rounds }));
}

/**
 * Our answer to a "watch", for the match plan, or null when their own rounds
 * don't confirm it. Only what follows from the kind and the place itself;
 * names of lanes come from the map's table.
 */
export type WatchAnswer =
  | { key: "smoke" | "pair"; place: string }
  | { key: "goSite"; site: "A" | "B" }
  | { key: "fastSite"; site: "A" | "B"; via: string | null }
  | { key: "playTime" | "retake" };

export function watchAnswer(map: string, w: Watch): WatchAnswer | null {
  if (!w.proven) return null;
  const place = w.params.place ?? "";
  switch (w.kind) {
    case "awp": {
      // A smoke takes a mid angle away; an AWP on a site is avoided.
      const site = siteAt(place);
      return site ? { key: "goSite", site: site === "A" ? "B" : "A" } : { key: "smoke", place };
    }
    case "alone": {
      const site = w.params.site ?? "B";
      const via = (mapLanes(map)?.lanes[site] ?? []).map((l) => l.name).filter((n) => n !== "Mid");
      return { key: "fastSite", site, via: via.length >= 2 ? via.slice(0, 2).join(" + ") : null };
    }
    case "push":
      return { key: "pair", place };
    case "retake":
      return { key: "playTime" };
    case "postPlant":
      return { key: "retake" };
  }
}

const awpCount = (r: RoundBreakdown, steamId: string) => r.duels.filter((d) => d.killer === steamId && isAwp(d.weapon)).length;

/** CT positions of a cell's typical round, for its caption: "2 A · Window · 2 B". */
export const cellSpots = (map: string, cell: PrepCell) => (cell.sample && cell.side === "CT" ? setupSpots(map, cell.sample) : []);
