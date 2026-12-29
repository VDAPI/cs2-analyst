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
import { SETUP_PROBE_S, versusFull } from "./antistrat";
import { ctZoneOf, placeKey, shortPlace, sideOfPlace } from "./map-lanes";
import { bestAttacks, biggest, groupBy, laneNames, median, moments, spotName } from "./prep";
import { coverName, ctSpotAt, setupSpots, setupZones } from "./plays";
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
  /** The same count on each map, for what is counted over all of them. */
  perMap?: Array<Share & { map: string }>;
  /** Rounds behind it, the best one to watch first. */
  rounds: RoundBreakdown[];
}

/** Which site they go for on full buys, and whether it works. */
export interface AimHabit extends Base {
  kind: "aim";
  site: Site;
  /** Rounds won there: against full buys, or all of them when it is the same. */
  won: Share;
  wonFull: boolean;
  lanes: string[];
  other: (Share & { won: number }) | null;
  /** Attacks on that site the defence stopped with three on it at 1:15, and with fewer. */
  held: { three: Share; fewer: Share } | null;
  /** They keep going there and lose, on every buy but the pistol, and win on the other site. */
  flop: { here: Share; there: Share; /** Where they fall on the way there in at least half of those lost rounds. */ dieAt: { place: string; n: number; rounds: number } | null } | null;
  answer: { key: "stack"; site: Site } | { key: "holdAt"; place: string } | null;
}
/** Seconds of every entry; `n` = entries after `EARLY_ENTRY_S` (before it, when they rush). */
export interface TempoHabit extends Base {
  kind: "tempo";
  pace: "slow" | "fast" | null;
  times: number[];
  answer: { key: "noEarlyRotation" } | null;
}
/** `who`: the one with the AWP on CT fulls. `attack`: T fulls without one. `none`: fulls of either side without one. */
export interface AwpHabit extends Base {
  kind: "awp";
  mode: "who" | "attack" | "none";
  steamId: string | null;
  /** His CT fulls with it, and the T fulls anybody had one. */
  defence: Share;
  attack: Share;
  /** Where he holds with it on the open map, when it is one place. */
  spot: (Share & { place: string }) | null;
  answer: null;
}
/** A CT smoke they always open with, gone at `clearS`, and nothing follows it. */
export interface WindowHabit extends Base {
  kind: "window";
  place: string;
  x: number;
  y: number;
  clearS: number;
  /** Rounds in which another smoke or a fire closed the gap. */
  fire: Share;
  /** One man holds the spot behind it. */
  alone: (Share & { spot: string }) | null;
  answer: { key: "goAfter"; place: string; s: number };
}
/** A grenade that gives the hit away (`SIGNS`). */
export interface SignHabit extends Base {
  kind: "sign";
  sign: SignId;
  without: Share;
  /** Where those rounds ended up. */
  then: Record<Site, number>;
  points: Array<{ x: number; y: number; from: { x: number; y: number } | null }>;
  /** Rounds in which it landed `SIGN_LEAD_S` before anybody was on the site. */
  before: Share;
  answer: { key: "infernoB" | "infernoBNow" } | null;
}
/** Early CT fights off the usual spots. */
export interface PushHabit extends Base {
  kind: "push";
  place: string;
  duels: Share;
  answer: { key: "pair"; place: string } | null;
}
/** T rounds: where they look for a frag at the start. `n` = duels won there until `beforeS`; `later` = after it. */
export interface OpeningHabit extends Base {
  kind: "opening";
  place: string;
  beforeS: number;
  later: Share;
  /** Where the shot comes from, when it is mostly one place. */
  from: { place: string; steamId: string | null; n: number } | null;
  answer: { key: "stayBack"; place: string; s: number };
}
/** CT fulls with two on a site and the AWP elsewhere, and it does not hold. */
export interface ThinHabit extends Base {
  kind: "thin";
  site: Site;
  /** Rounds won with two there, and with more. */
  won: Share;
  more: Share;
  /** Rounds the AWP stood somewhere else, of those with one. */
  awpAway: Share & { steamId: string };
  /** Who joins the two within ten seconds, and where he comes through: a smoke there cuts him off. */
  helper: (Share & { steamId: string; place: string }) | null;
  answer: { key: "cutOff"; site: Site; place: string } | null;
}
/** Smokes and fires on the other half of the map that say nothing about where they go: `n` = they went to `site` all the same. */
export interface FakeHabit extends Base {
  kind: "fake";
  site: Site;
  place: string;
  answer: { key: "stayOn"; site: Site } | null;
}
/** CT frags at one place at the very start. */
export interface PickHabit extends Base {
  kind: "pick";
  place: string;
  beforeS: number;
  duels: Share;
  from: { place: string; n: number } | null;
  answer: { key: "smokeFirst"; place: string } | null;
}
/** What they buy after a lost pistol; `both` = seen on both sides, so it belongs to neither. */
export interface BuyHabit extends Base {
  kind: "buy";
  both: boolean;
  buy: BuyKind;
  won: number;
  answer: null;
}
/** Last resort of a sheet with next to nothing in it. */
export interface PistolHabit extends Base {
  kind: "pistols";
  answer: null;
}
export type Habit = AimHabit | TempoHabit | AwpHabit | WindowHabit | SignHabit | OpeningHabit | ThinHabit | FakeHabit | PickHabit | PushHabit | BuyHabit | PistolHabit;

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
const NO_AWP_SHARE = 0.15;
const ONLY_CT_SHARE = 0.2;

/** Smokes this close cover the same way; twice as far when they land at the same callout ("Banana"). */
const SAME_SMOKE_U = 450;
const SMOKE_S = 18;
/** Going in "at once" = this soon after the smoke is gone; a gap closed sooner is not worth waiting for. */
const RUSH_IN_S = 14;
const WINDOW_SHARE = 0.75;
const OPEN_SHARE = 0.8;

const MIN_SIGN_N = 4;
const SIGN_SHARE = 0.8;
const SIGN_LIFT = 0.5;
/** Sooner than this before the hit there is no time to rotate on it. */
const SIGN_LEAD_S = 5;

export const EARLY_DUEL_S = 30;
/** Rounds in which any team fights off its spots now and then. */
const USUAL_PUSH = 0.12;

const share = ({ n, of }: Share) => (of > 0 ? n / of : 0);
const proves = (n: number, of: number) => of >= MIN_PROOF_OF && n * 2 > of;
const wonOf = (rounds: RoundBreakdown[]) => rounds.filter((r) => r.won).length;
const wins = (rounds: RoundBreakdown[]): Share => ({ n: wonOf(rounds), of: rounds.length });
type Duel = RoundBreakdown["duels"][number];

// ─── One map ─────────────────────────────────────────────

/** Did three on the site stop them where two did not? Their attacks on `site`, by our men there at 1:15; an eco proves nothing. */
function heldBy(rounds: RoundBreakdown[], site: Site): AimHabit["held"] {
  const seen = rounds.filter((r) => r.aim === site && r.theirsOnSite && r.theirBuy !== "eco" && r.theirBuy !== "pistol");
  const stopped = (rs: RoundBreakdown[]): Share => ({ n: rs.length - wonOf(rs), of: rs.length });
  const three = stopped(seen.filter((r) => r.theirsOnSite![site] >= 3));
  const fewer = stopped(seen.filter((r) => r.theirsOnSite![site] < 3));
  return three.of >= 2 && fewer.of >= 3 && three.of + fewer.of >= MIN_PROOF_OF ? { three, fewer } : null;
}

/** The place on the way in where a lost attack usually dies: worth holding, they walk into it again and again. */
function graveOf(lanes: string, lost: RoundBreakdown[]): { place: string; n: number; rounds: number } | null {
  const deaths = lost.flatMap((r) => r.duels.filter((d) => d.ours && d.killer).map((d) => ({ r, place: shortPlace(lanes, d.vPlace) })));
  const top = [...groupBy(deaths, (x) => (/^[AB]$/.test(x.place) ? null : x.place))]
    .map(([place, xs]) => ({ place, n: xs.length, rounds: new Set(xs.map((x) => x.r)).size }))
    .sort((a, b) => b.rounds - a.rounds || b.n - a.n)[0];
  return top && top.rounds >= 3 && top.rounds * 2 >= lost.length ? top : null;
}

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
  const vsFull = rounds.filter(versusFull);
  const wonFull = vsFull.length > 0 && vsFull.length < rounds.length;
  const won = wins(wonFull ? vsFull : rounds);
    // Three men there need a reason: they mostly go there and it works, and three have not failed where two held.
  const played = report.rounds.filter((r) => r.side === "T" && r.buy !== "pistol");
  const here = wins(played.filter((r) => r.aim === site));
  const there = wins(played.filter((r) => r.aim === otherSite));
  const held = heldBy(played, site);
  const flop =
    here.of >= MIN_PROOF_OF && here.n * 4 <= here.of && there.of >= 3 && there.n * 2 > there.of
      ? { here, there, dieAt: graveOf(lanes, played.filter((r) => r.buy === "full" && r.aim === site && !r.won)) }
      : null;
  const theirs = proves(rounds.length, full.length) && won.n * 2 > won.of && (!held || share(held.three) > share(held.fewer));
  return {
    kind: "aim",
    side: "T",
    everywhere: false,
    solid: full.length >= MIN_PROOF_OF,
    site,
    n: rounds.length,
    of: full.length,
    won,
    wonFull,
    lanes: laneNames(lanes, rounds),
    other: rest.length > 0 ? { n: rest.length, of: full.length, won: wonOf(rest) } : null,
    // Worth saying only when three on the site did better.
    held: held && share(held.three) > share(held.fewer) ? held : null,
    flop,
    answer: theirs ? { key: "stack", site } : flop?.dieAt ? { key: "holdAt", place: flop.dieAt.place } : null,
    rounds: bestAttacks(rounds),
  };
}

type Thrown = RoundBreakdown["thrown"][number];
export type SignId = "nukeSecret" | "infernoB";

/**
 * Signs worth shouting, by hand: grenades tried one by one on a single demo
 * find a "sign" by luck. `when` returns the throws that are the sign.
 */
const SIGNS: Array<{ id: SignId; map: string; when: (smokes: Thrown[]) => Thrown[] | null; means: (r: RoundBreakdown) => boolean }> = [
  {
    // Two smokes across Outside in the first 15 s (1:40) cover the way down to Secret.
    id: "nukeSecret",
    map: "de_nuke",
    when: (smokes) => {
      const out = smokes.filter((g) => placeKey(g.place) === "outside" && g.s <= 15.5);
      // The second one is the sign: the picture shows those two.
      return out.length >= 2 ? [...out].sort((a, b) => a.s - b.s).slice(0, 2) : null;
    },
    means: (r) => r.paths.some((p) => p.path.some((x) => placeKey(x) === "secret")),
  },
  {
    // The smoke that cuts CT off from B. Thrown from the site itself it only guards a plant.
    id: "infernoB",
    map: "de_inferno",
    when: (smokes) => {
      const ct = smokes.filter((g) => ["ruins", "ct"].includes(placeKey(g.place)) && placeKey(g.from ?? "") === "banana");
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
    const throws = sign.when(r.thrown.filter((g) => g.type === "SMOKE" && g.x != null));
    return throws ? [{ r, throws }] : [];
  });
  const hits = shown.filter((s) => sign.means(s.r));
  const quiet = t.filter((r) => !shown.some((s) => s.r === r));
  const without = { n: quiet.filter(sign.means).length, of: quiet.length };
  const here = { n: hits.length, of: shown.length };
  // Never a guess from fewer: a sign that fails sends two men to the wrong site.
  if (here.n < MIN_SIGN_N || share(here) < SIGN_SHARE || share(here) - share(without) < SIGN_LIFT) return null;
  const best = hits[0];
  const before = { n: hits.filter((h) => h.r.hitS == null || h.r.hitS - Math.min(...h.throws.map((g) => g.s)) >= SIGN_LEAD_S).length, of: hits.length };
  const to = (site: Site) => hits.filter((h) => h.r.aim === site).length;
  return {
    kind: "sign",
    side: "T",
    everywhere: false,
    solid: true,
    sign: sign.id,
    ...here,
    without,
    then: { A: to("A"), B: to("B") },
    points: best.throws.map((g) => ({ x: g.x!, y: g.y!, from: g.fx != null && g.fy != null ? { x: g.fx, y: g.fy } : null })),
    before,
    // Rounds without it are tries too: they went somewhere else. Two smokes Outside open three ways at once: no two men cover them.
    answer: sign.id === "infernoB" && here.of + without.of >= MIN_PROOF_OF ? { key: before.n * 2 > before.of ? "infernoB" : "infernoBNow" } : null,
    rounds: hits.map((h) => h.r),
  };
}

interface SmokeGroup {
  x: number;
  y: number;
  place: string;
  hits: Array<{ r: RoundBreakdown; g: Thrown }>;
}

const covers = (c: Pick<SmokeGroup, "x" | "y" | "place">, g: Pick<Thrown, "place" | "x" | "y">) => {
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
  const moment = moments(report.rounds);
  // The rounds of the full-buy cell: the same smoke never has two counts on one sheet.
  const full = report.rounds.filter((r) => r.side === "CT" && moment.get(r) === "full");
  const setups = full.filter((r) => r.positions.length > 0).map((r) => setupSpots(lanes, r));
  const found = firstSmokes(full).flatMap((c): WindowHabit[] => {
    const n = c.hits.length;
    if (full.length < MIN_PROOF_OF || n < full.length * WINDOW_SHARE) return [];
    const spot = biggest(groupBy(c.hits, (h) => ctSpotAt(lanes, h.g)))?.[0] ?? null;
    const there = (p: { place: string; x: number; y: number }) => (spot != null && ctSpotAt(lanes, p) === spot) || covers(c, p) != null;
    const died = (d: Duel) => d.killer != null && there({ place: d.vPlace, x: d.v[0], y: d.v[1] });
    // Each round by its own smoke: a late one opens a late gap.
    const after = c.hits.map(({ r, g }) => {
      const gone = g.s + SMOKE_S;
      const closed = r.thrown.some((o) => o !== g && o.x != null && o.y != null && (o.type === "SMOKE" ? o.s >= g.s : o.type === "MOLOTOV" && o.s >= gone - 3) && o.s < gone + RUSH_IN_S && there({ place: o.place, x: o.x, y: o.y }));
      const early = r.duels.filter((d) => died(d) && d.s >= gone - 2 && d.s <= gone + RUSH_IN_S);
      const rushed = early.filter((d) => !d.ours).length;
      const lost = early.length - rushed;
      return { r, closed, rushed, lost };
    });
    const fire = { n: after.filter((a) => a.closed).length, of: n };
    const fell = { in: after.reduce((x, a) => x + a.rushed, 0), out: after.reduce((x, a) => x + a.lost, 0) };
    const open = n - fire.n >= n * OPEN_SHARE && fell.in <= fell.out;
    // One man can only be alone on a position of its own, never on a site.
    const between = spot && spot !== "A" && spot !== "B" ? spot : null;
    const one = { n: setups.filter((s) => (s.find((x) => x.spot === between)?.ids.length ?? 0) === 1).length, of: setups.length };
    const alone = between && one.of >= MIN_PROOF_OF && share(one) >= WINDOW_SHARE ? { ...one, spot: between } : null;
    if (!open) return [];
    const place = coverName(lanes, c.hits.map((h) => h.g));
    const clearS = median(c.hits.map((h) => h.g.s)) + SMOKE_S;
    return [
      {
        kind: "window",
        side: "CT",
        everywhere: false,
        solid: true,
        place,
        x: Math.round(c.x),
        y: Math.round(c.y),
        n,
        of: full.length,
        clearS,
        fire,
        alone,
        answer: { key: "goAfter", place, s: clearS },
        rounds: c.hits.map((h) => h.r),
      },
    ];
  });
  return found.sort((a, b) => b.n / b.of - a.n / a.of || a.fire.n - b.fire.n)[0] ?? null;
}

/** Duels later than this are not "at the start" any more. */
const OPENING_S = 30;
const LATER_SHARE = 1 / 3;
const roundUp = (s: number) => Math.min(OPENING_S, Math.ceil(s / 5) * 5);
/** The part of the map someone stood in, as a team says it: Catwalk on Nuke is Outside. */
const partOf = (map: string, place: string) => ctZoneOf(map, place)?.name ?? shortPlace(map, place);

/** One part of the map where they win the first duels and lose the later ones: standing still at the start costs nothing there. */
function openingHabit(lanes: string, report: AntiStratReport): OpeningHabit | null {
  const t = report.rounds.filter((r) => r.side === "T" && r.buy !== "pistol");
  const fights = t.flatMap((r) => r.duels.filter((d) => d.killer).flatMap((d) => [...new Set([partOf(lanes, d.vPlace), partOf(lanes, d.kPlace ?? "")])].map((place) => ({ r, d, place }))));
  const found = [...groupBy(fights, (f) => f.place || null)].flatMap(([place, all]): OpeningHabit[] => {
    const got = all.filter((f) => !f.d.ours && f.d.s <= OPENING_S);
    const rounds = [...new Set(got.map((f) => f.r))];
    if (rounds.length < 3) return [];
    const beforeS = roundUp(Math.max(...got.map((f) => f.d.s)));
    const count = (fs: typeof all): Share => ({ n: fs.filter((f) => !f.d.ours).length, of: fs.length });
    const early = count(all.filter((f) => f.d.s <= beforeS));
    const later = count(all.filter((f) => f.d.s > beforeS));
    if (!proves(early.n, early.of) || later.of < 4 || share(later) > LATER_SHARE) return [];
    const from = biggest(groupBy(got, (f) => shortPlace(lanes, f.d.kPlace ?? "?")));
    const shooters = new Set(from?.[1].map((f) => f.d.killer));
    return [
      {
        kind: "opening",
        side: "T",
        everywhere: false,
        solid: true,
        ...early,
        place,
        beforeS,
        later,
        from: from && from[1].length >= 2 && from[0] !== place ? { place: from[0], steamId: shooters.size === 1 ? [...shooters][0] : null, n: from[1].length } : null,
        answer: { key: "stayBack", place, s: beforeS },
        rounds: rounds.sort((a, b) => Number(b.won) - Number(a.won)),
      },
    ];
  });
  return found.sort((a, b) => b.of - a.of)[0] ?? null;
}

/** The AWP holder's part of the map says which site has to live without it. */
function thinHabit(lanes: string, report: AntiStratReport): ThinHabit | null {
  const moment = moments(report.rounds);
  const full = report.rounds.filter((r) => r.side === "CT" && moment.get(r) === "full" && r.positions.length > 0 && r.theirBuy !== "eco");
  const zones = new Map(full.map((r) => [r, setupZones(lanes, r)]));
  const armed = full.filter((r) => r.awp && r.positions.some((p) => p.steamId === r.awp));
  const holder = biggest(groupBy(armed, (r) => r.awp));
  if (!holder || armed.length < MIN_PROOF_OF) return null;
  const found = (["A", "B"] as const).flatMap((site): ThinHabit[] => {
    const men = (r: RoundBreakdown) => zones.get(r)!.find((z) => z.zone === site)?.ids.length ?? 0;
    const two = full.filter((r) => men(r) <= 2);
    const won = wins(two);
    const more = wins(full.filter((r) => men(r) > 2));
    const away = { n: armed.filter((r) => !zones.get(r)!.find((z) => z.zone === site)?.ids.includes(r.awp!)).length, of: armed.length };
    // It has to cost them: they mostly stand like that, lose half of it or more, and do better with a third man.
    if (!proves(two.length, full.length) || won.n * 2 > won.of || more.of < 2 || share(more) <= share(won) || share(away) < WINDOW_SHARE) return [];
    const lost = two.filter((r) => !r.won);
    const there = (place: string) => ctZoneOf(lanes, place)?.name === site || sideOfPlace(lanes, place) === site || placeKey(place) === "ctspawn";
    const coming = two.flatMap((r) => (r.shifted ?? []).filter((p) => there(p.place) && !zones.get(r)!.find((z) => z.zone === site)?.ids.includes(p.steamId)).map((p) => ({ r, ...p })));
    const come = biggest(groupBy(coming, (p) => p.steamId));
    const through = come && biggest(groupBy(come[1], (p) => shortPlace(lanes, p.place)));
    const helper = come && through && come[1].length * 2 > two.length ? { n: come[1].length, of: two.length, steamId: come[0], place: placeKey(come[1][0].place) === "ctspawn" ? "CT" : through[0] } : null;
    return [{ kind: "thin", side: "CT", everywhere: false, solid: true, site, n: two.length, of: full.length, won, more, awpAway: { ...away, steamId: holder[0] }, helper, answer: helper && !/^[AB]$/.test(helper.place) ? { key: "cutOff", site, place: helper.place } : null, rounds: [...lost.filter((r) => r.plantSite === site), ...lost.filter((r) => r.plantSite !== site), ...two.filter((r) => r.won)] }];
  });
  return found.sort((a, b) => b.n - a.n)[0] ?? null;
}

const PICK_SHARE = 0.3;
const PICK_WON = 0.75;

/** The start of a CT round: a spot they shoot into before anybody has settled. */
function pickHabit(lanes: string, report: AntiStratReport): PickHabit | null {
  const ct = report.rounds.filter((r) => r.side === "CT" && r.buy !== "pistol");
  const early = ct.flatMap((r) => r.duels.filter((d) => d.killer && d.s <= OPENING_S).map((d) => ({ r, d, place: shortPlace(lanes, (d.ours ? d.kPlace : d.vPlace) ?? "?") })));
  const found = [...groupBy(early.filter((x) => !x.d.ours), (x) => x.place)].flatMap(([place, kills]): PickHabit[] => {
    const rounds = [...new Set(kills.map((k) => k.r))];
    const duels = { n: kills.length, of: early.filter((x) => x.place === place).length };
    if (ct.length < MIN_PROOF_OF || rounds.length < 4 || rounds.length < ct.length * PICK_SHARE || share(duels) < PICK_WON) return [];
    const from = biggest(groupBy(kills, (k) => shortPlace(lanes, k.d.kPlace ?? "?")));
    return [
      {
        kind: "pick",
        side: "CT",
        everywhere: false,
        solid: true,
        place,
        n: rounds.length,
        of: ct.length,
        beforeS: roundUp(median(kills.map((k) => k.d.s))),
        duels,
        from: from && from[0] !== place && from[1].length * 2 >= kills.length ? { place: from[0], n: from[1].length } : null,
        answer: proves(duels.n, duels.of) ? { key: "smokeFirst", place } : null,
        rounds,
      },
    ];
  });
  return found.sort((a, b) => b.n - a.n)[0] ?? null;
}

/** Grenades on one half of the map before this many of them say "we are coming". */
const FAKE_NADES = 2;

/** He got to the site through the other half of the map: nothing between them but the way round behind it. */
function cameThrough(lanes: string, path: string[], other: Site): boolean {
  const last = path.findLastIndex((p) => sideOfPlace(lanes, p) === other);
  return last >= 0 && path.slice(last + 1).every((p) => placeKey(p) === "ctspawn" || sideOfPlace(lanes, p) != null);
}

/** Do smokes and fires on the other half of the map (mid counts to A on Inferno) mean they come there? */
function fakeHabit(lanes: string, report: AntiStratReport): FakeHabit | null {
  const t = report.rounds.filter((r) => r.side === "T" && r.buy !== "pistol" && r.buy !== "eco" && r.aim);
  const wentTo = (rs: RoundBreakdown[], site: Site): Share => ({ n: rs.filter((r) => r.aim === site).length, of: rs.length });
  const found = (["A", "B"] as const).flatMap((site): FakeHabit[] => {
    const other: Site = site === "A" ? "B" : "A";
    const loud = t.flatMap((r) => {
      const thrown = r.thrown.filter((g) => (g.type === "SMOKE" || g.type === "MOLOTOV") && g.s < (r.hitS ?? r.plantS ?? r.endS) && sideOfPlace(lanes, g.place) === other);
      return thrown.length >= FAKE_NADES ? [{ r, thrown }] : [];
    });
    // Two of them really there is a split, not a fake.
    const fooled = loud.filter(({ r }) => r.aim === site && r.paths.filter((p) => cameThrough(lanes, p.path, other)).length <= 1);
    // They go there more often without them: then the grenades do say something.
    const quiet = wentTo(t.filter((r) => !loud.some((l) => l.r === r)), site);
    if (!proves(fooled.length, loud.length) || share(quiet) > share(wentTo(loud.map((l) => l.r), site))) return [];
    const place = biggest(groupBy(fooled.flatMap((x) => x.thrown), (g) => shortPlace(lanes, g.place)))![0];
    return [{ kind: "fake", side: "T", everywhere: false, solid: true, site, place, n: fooled.length, of: loud.length, answer: { key: "stayOn", site }, rounds: fooled.map((x) => x.r) }];
  });
  return found[0] ?? null;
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

/** `n` of `of` map by map; a map without a single try is left out. */
const perMap = (all: AntiStratReport[], count: (rounds: RoundBreakdown[], rep: AntiStratReport) => Share) =>
  all.flatMap((rep) => {
    const map = rep.matches[0]?.map;
    const one = count(rep.rounds, rep);
    return map && one.of > 0 ? [{ map, ...one }] : [];
  });

function tempoHabit(all: AntiStratReport[]): TempoHabit | null {
  const entriesOf = (rounds: RoundBreakdown[]) => rounds.filter((r) => r.side === "T" && r.buy !== "pistol" && r.hitS != null);
  const entries = all.flatMap((rep) => entriesOf(rep.rounds)).sort((a, b) => a.hitS! - b.hitS!);
  if (entries.length < 2) return null;
  const early = entries.filter((r) => r.hitS! < EARLY_ENTRY_S);
  const enough = entries.length >= MIN_ENTRIES && new Set(entries.map((r) => r.matchId)).size >= 2;
  const p = early.length / entries.length;
  const pace = !enough ? null : p <= SLOW_SHARE ? "slow" : p >= FAST_SHARE ? "fast" : null;
  const isEarly = (r: RoundBreakdown) => r.hitS! < EARLY_ENTRY_S;
  return {
    kind: "tempo",
    side: "T",
    everywhere: true,
    solid: pace != null,
    pace,
    n: pace === "slow" ? entries.length - early.length : early.length,
    perMap: perMap(all, (rounds) => ({ n: entriesOf(rounds).filter((r) => isEarly(r) !== (pace === "slow")).length, of: entriesOf(rounds).length })),
    of: entries.length,
    times: entries.map((r) => r.hitS!),
    answer: pace === "slow" ? { key: "noEarlyRotation" } : null,
    // The earliest hit is the one to be ready for.
    rounds: entries,
  };
}

function awpHabit(all: AntiStratReport[], lanes: string | null, report: AntiStratReport | null): AwpHabit | null {
  // The full buys of the sheet: the round after a won pistol is another moment there too.
  const fulls = (rounds: RoundBreakdown[], side?: "T" | "CT") => {
    const moment = moments(rounds);
    return rounds.filter((r) => moment.get(r) === "full" && (!side || r.side === side));
  };
  const ct = all.flatMap((rep) => fulls(rep.rounds, "CT"));
  const t = all.flatMap((rep) => fulls(rep.rounds, "T"));
  const bare = (rounds: RoundBreakdown[]) => rounds.filter((r) => !r.awp);
  const attack = { n: t.length - bare(t).length, of: t.length };
  const base = { kind: "awp", side: "T", everywhere: true, solid: true, attack, spot: null, answer: null } as const;
  const none = { n: bare([...ct, ...t]).length, of: ct.length + t.length };
  if (none.of >= NO_AWP_ROUNDS && t.length > 0 && share(none) >= 1 - NO_AWP_SHARE) {
    return { ...base, mode: "none", steamId: null, defence: { n: ct.length - bare(ct).length, of: ct.length }, ...none, perMap: perMap(all, (rounds) => ({ n: bare(fulls(rounds)).length, of: fulls(rounds).length })), rounds: bare(t) };
  }
  const top = biggest(groupBy(ct, (r) => r.awp));
  const [steamId, rounds] = top ?? [null, []];
  const defence = { n: rounds.length, of: ct.length };
  const solid = ct.length >= AWP_ROUNDS && rounds.length >= ct.length * AWP_SHARE;
  // Nobody is their AWP on defence: then the news is that the attack has none.
  if (!solid && t.length >= NO_AWP_ROUNDS && share(attack) <= ONLY_CT_SHARE) {
    return { ...base, mode: "attack", steamId: null, defence, n: attack.of - attack.n, of: attack.of, perMap: perMap(all, (rs) => ({ n: bare(fulls(rs, "T")).length, of: fulls(rs, "T").length })), rounds: bare(t) };
  }
  if (rounds.length < 2) return null;
  const byKills = [...rounds].sort((a, b) => b.awpKills.length - a.awpKills.length || Number(report?.rounds.includes(b)) - Number(report?.rounds.includes(a)));
  const here = lanes && report ? fulls(report.rounds, "CT").filter((r) => r.awp === steamId && r.positions.some((p) => p.steamId === steamId)) : [];
  const spot = lanes && here.length >= MIN_PROOF_OF ? biggest(groupBy(here, (r) => spotName(lanes, r.positions.find((p) => p.steamId === steamId)!))) : null;
  return {
    ...base,
    mode: "who",
    side: "CT",
    solid,
    steamId,
    defence,
    ...defence,
    perMap: perMap(all, (rs) => ({ n: fulls(rs, "CT").filter((r) => r.awp === steamId).length, of: fulls(rs, "CT").length })),
    spot: spot && spot[1].length >= here.length * WINDOW_SHARE ? { place: spot[0], n: spot[1].length, of: here.length } : null,
    rounds: byKills,
  };
}

function buyHabit(all: AntiStratReport[]): BuyHabit | null {
  const lostPistol = (rounds: RoundBreakdown[]) => {
    const moment = moments(rounds);
    return rounds.filter((r) => moment.get(r) === "afterLoss");
  };
  const rounds = all.flatMap((rep) => lostPistol(rep.rounds));
  const top = biggest(groupBy(rounds, (r) => r.buy));
  if (!top) return null;
  return {
    kind: "buy",
    side: top[1][0].side,
    both: top[1].some((r) => r.side !== top[1][0].side),
    everywhere: true,
    solid: rounds.length >= 4 && top[1].length >= rounds.length * WINDOW_SHARE,
    buy: top[0],
    n: top[1].length,
    of: rounds.length,
    won: wonOf(top[1]),
    perMap: perMap(all, (rs) => ({ n: lostPistol(rs).filter((r) => r.buy === top[0]).length, of: lostPistol(rs).length })),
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
const WEIGHT: Record<Habit["kind"], number> = { aim: 4, thin: 2, opening: 1.6, window: 1.2, sign: 1.1, tempo: 1, fake: 1.4, pick: 1.2, awp: 0.9, push: 0.8, buy: 0.7, pistols: 0 };

function strength(h: Habit): number {
  return (h.answer ? 10 : h.solid ? 5 : 0) + WEIGHT[h.kind] * wilsonLow(h.n, h.of);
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
  const pick = open ? pickHabit(open.lanes, open.report) : null;
  const push = open ? pushHabit(open.lanes, open.report) : null;
  const asked: Array<Habit | null> = [
    ...(open ? [aimHabit(open.lanes, open.report), thinHabit(open.lanes, open.report), openingHabit(open.lanes, open.report), signHabit(open.map, open.report), fakeHabit(open.lanes, open.report), windowHabit(open.lanes, open.report)] : []),
    pick,
    // The same place twice is one habit.
    push?.place === pick?.place && pick ? null : push,
    tempoHabit(all),
    awpHabit(all, open?.lanes ?? null, open?.report ?? null),
    // Next to the pistols it is already said.
    ...(open ? [] : [buy]),
  ];
  const found = asked.flatMap((h) => h ?? []).sort((a, b) => strength(b) - strength(a));
  const sure = found.filter((h) => h.solid);
  // Both of our halves are played: when all of it is about one side, the last line goes to the other.
  const other = sure.slice(MAX_HABITS).find((h) => sure.slice(0, MAX_HABITS).every((x) => x.side !== h.side));
  const solid = other ? [...sure.slice(0, MAX_HABITS - 1), other] : sure.slice(0, MAX_HABITS);
  const weak = found.filter((h) => !h.solid).slice(0, Math.max(0, MIN_SHOWN - solid.length));
  const top: Habit[] = [...solid, ...weak];
  const last = top.length === 0 ? pistolHabit(all) : null;
  return { top: last ? [last] : top, buy };
}
