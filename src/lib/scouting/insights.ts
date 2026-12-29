/**
 * What a scouting report means for the match: which map to ban when there is
 * still a veto, and who to watch, pick on and play around on a given map.
 * Pure; runs on the client because the player can switch sides and maps.
 *
 * FACEIT matches teams by ELO, so winrates sit near 50% and small gaps are
 * noise: everything here has a floor below which it says nothing.
 */
import { MIN_REGION_DUELS, winShare, type Region, type RegionBalance, type Side } from "@/lib/analysis/duel-zones";
import { wilsonLow } from "@/lib/team/wilson";
import type { DemoScout, PlayStyle, ScoutPlayer, ScoutTeam, Tally } from "./analysis";

/** A ban needs this gap in winrate… */
export const BAN_GAP = 0.05;
/** …and this many matches of each team on the map. */
export const BAN_MIN_MATCHES = 800;
/** …played by this many of its players: one veteran's winrate says nothing about the other four. */
const BAN_MIN_PLAYERS = 3;
/** Below this a winrate isn't shown at all. */
const SHOWN_MIN_MATCHES = 50;
/** Matches of the player's overall K/D mixed into a map's K/D. */
const KD_PRIOR_MATCHES = 20;
/** What 100 ELO above the lobby adds to a player's threat, in K/D. */
const ELO_WEIGHT = 0.03;
/** How far one match's K/D falls from the player's usual one: a K/D from n matches is unsure by this over √n. */
const KD_MATCH_SD = 0.5;
/** Distance from the team's middle player that makes someone the one to watch or pick on. */
const THREAT_GAP = 0.1;
/** A worst K/D closer than this to the next one is nothing to say. */
const FACT_GAP = 0.05;
/** The K/D quoted next to the advice has to back it up. */
const DANGER_KD = 1.1;
const WEAK_KD = 1;
/** Last-20 K/D this far from the overall one is form, not noise: 2.3 standard errors, as any of five players may show it. */
const FORM_GAP = 0.26;
/** …with this many matches; fewer need a wider gap. */
const FORM_FULL_MATCHES = 20;
const FORM_MIN_MATCHES = 10;
/** Share of sniper kills that makes an AWPer. */
const AWP_SHARE = 0.2;
/** …and the share under which nobody of the team carries one. */
const NO_AWP_SHARE = 0.08;
/** ELO above the lobby's average that makes someone stand out: FACEIT expects them to win about 3 of 4 matches one against one. */
const ELO_GAP = 200;
/** Fewer matches on the map than this = barely plays it. */
export const NEW_TO_MAP = 10;
/** Common matches (out of the last 20) that make a party. */
const TOGETHER_MIN = 5;
/** First duels a share needs: about ±8 pp of noise. */
const ENTRY_MIN = 100;
/** A smaller gap between two shares isn't worth changing who does what. */
const SHARE_GAP = 0.04;
/** CT rounds in one spot before the plan acts on it. */
const HABIT_SURE = 8;

// ─── Maps ──────────────────────────────────────────────────

export interface MapRow {
  map: string;
  /** Appearances of the opponents' players on the map in their last matches. */
  played: number;
  ours: number | null;
  theirs: number | null;
  /** ours − theirs, null without enough matches on both sides. */
  gap: number | null;
  /** The gap that chance alone rarely gives, with the worst of seven maps picked. */
  chance: number;
}

export interface MapChoice {
  /** The opponents' most played map first. */
  rows: MapRow[];
  /** The opponents' last matches counted (5 players × 20). */
  total: number;
  ban: string | null;
  /** FACEIT answered about all ten players: without one of them no ban can be judged. */
  known: boolean;
  /** False when no map has enough matches to compare: "no ban" would be a guess. */
  compared: boolean;
  /** Every opponent's last matches are known, so 0 appearances means "they don't play it". */
  complete: boolean;
}

export function chooseMaps(us: ScoutTeam, them: ScoutTeam): MapChoice {
  const ours = new Map(us.maps.map((m) => [m.map, m]));
  const regulars = (team: ScoutTeam, map: string) =>
    team.players.filter((p) => p.maps.some((m) => m.map === map && m.matches >= SHOWN_MIN_MATCHES)).length;
  const rows = them.maps
    .map((t): MapRow => {
      const o = ours.get(t.map);
      const enough =
        (o?.matches ?? 0) >= BAN_MIN_MATCHES && t.matches >= BAN_MIN_MATCHES && [us, them].every((team) => regulars(team, t.map) >= BAN_MIN_PLAYERS);
      return {
        map: t.map,
        played: t.recentMatches,
        ours: o && o.matches >= SHOWN_MIN_MATCHES ? o.winRate : null,
        theirs: t.matches >= SHOWN_MIN_MATCHES ? t.winRate : null,
        gap: enough ? o!.winRate! - t.winRate! : null,
        chance: enough ? 2.5 * Math.hypot(0.5 / Math.sqrt(o!.matches), 0.5 / Math.sqrt(t.matches)) : 0,
      };
    })
    .sort((a, b) => b.played - a.played || a.map.localeCompare(b.map));
  const complete = (team: ScoutTeam) => team.players.length > 0 && team.players.every((p) => !p.failed);
  const [worst] = rows.filter((r) => r.gap !== null && complete(us) && complete(them)).sort((a, b) => a.gap! - b.gap!);
  return {
    rows,
    total: them.players.reduce((n, p) => n + p.recent.matches, 0),
    ban: worst && -worst.gap! >= Math.max(BAN_GAP, worst.chance) ? worst.map : null,
    known: complete(us) && complete(them),
    compared: worst !== undefined,
    complete: complete(them) && them.players.every((p) => p.recent.matches > 0),
  };
}

// ─── Players on a map ──────────────────────────────────────

export type PlayerTag = "danger" | "weak" | "awp" | "hot" | "cold" | "newToMap";

export interface PlayerOnMap {
  player: ScoutPlayer;
  /** Null when FACEIT gave no statistics: not the same as never playing the map. */
  matches: number | null;
  kd: number | null;
  /** Comparable threat; null without statistics. Only orders players, never shown. */
  threat: number | null;
  tags: PlayerTag[];
  /** On this map. */
  style: PlayStyle;
  demo: DemoScout | null;
}

const NO_STYLE: PlayStyle = { entry: null, entryRate: null, sniper: null };

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** K/D on a map pulled towards the overall one: 1.60 from 11 matches isn't better than 1.36 from 700. */
const steadyKd = (kd: number | null, matches: number, overall: number) => {
  const n = kd === null ? 0 : matches;
  return ((kd ?? 0) * n + overall * KD_PRIOR_MATCHES) / (n + KD_PRIOR_MATCHES);
};

/** How far K/D on the map can be off by chance (one standard error). */
const mapNoise = (matches: number) => (KD_MATCH_SD * Math.sqrt(matches)) / (matches + KD_PRIOR_MATCHES);

/** The same for `threat`, which is half the map and half the last matches. */
const threatNoise = ({ matches, player: { recent } }: PlayerOnMap) =>
  Math.hypot(mapNoise(matches ?? 0), recent.kd !== null && recent.matches >= FORM_MIN_MATCHES ? KD_MATCH_SD / Math.sqrt(recent.matches) : 0) / 2;

function threatOf(p: ScoutPlayer, map: string, lobbyElo: number | null): number | null {
  const overall = p.lifetime.kd ?? p.recent.kd;
  if (!p.hasStats || overall === null) return null;
  const on = p.maps.find((m) => m.map === map);
  const onMap = steadyKd(on?.kd ?? null, on?.matches ?? 0, overall);
  const recent = p.recent.kd !== null && p.recent.matches >= FORM_MIN_MATCHES ? p.recent.kd : overall;
  const elo = p.elo !== null && lobbyElo !== null ? ((p.elo - lobbyElo) / 100) * ELO_WEIGHT : 0;
  return (onMap + recent) / 2 + elo;
}

/** The K/D shown for a player: too few matches on the map say less than the overall one. */
export function quotedKd(p: PlayerOnMap): { kd: number; overall: boolean } {
  const onMap = (p.matches ?? 0) >= NEW_TO_MAP ? p.kd : null;
  return { kd: onMap ?? p.player.lifetime.kd ?? p.player.recent.kd ?? 0, overall: onMap === null };
}

/** The team's players on `map`, most dangerous first. */
export function playersOnMap(team: ScoutTeam, map: string, lobbyElo: number | null, demos: DemoScout[] = []): PlayerOnMap[] {
  const out = team.players
    .map((player): PlayerOnMap => {
      const on = player.maps.find((m) => m.map === map);
      const matches = player.hasStats && player.lifetime.matches > 0 ? (on?.matches ?? 0) : null;
      const tags: PlayerTag[] = [];
      const { recent, lifetime } = player;
      if (recent.kd !== null && lifetime.kd !== null && recent.matches >= FORM_MIN_MATCHES) {
        const gap = FORM_GAP * Math.sqrt(Math.max(1, FORM_FULL_MATCHES / recent.matches));
        if (recent.kd - lifetime.kd >= gap) tags.push("hot");
        else if (lifetime.kd - recent.kd >= gap) tags.push("cold");
      }
      if (matches !== null && matches < NEW_TO_MAP) tags.push("newToMap");
      return {
        player,
        matches,
        kd: on?.kd ?? null,
        threat: threatOf(player, map, lobbyElo),
        tags,
        style: on?.style ?? NO_STYLE,
        demo: demos.find((d) => d.map === map && d.steamId === player.steamId) ?? null,
      };
    })
    .sort((a, b) => (b.threat ?? -1) - (a.threat ?? -1));

  sniper(out)?.p.tags.unshift("awp");
  // Without lifetime statistics the last 20 matches alone don't rank anyone.
  const known = out.filter((p) => p.threat !== null && p.matches !== null);
  if (known.length >= 3) {
    const middle = known[Math.floor(known.length / 2)];
    // Two standard errors: 1.40 from 11 matches names nobody.
    const stands = (above: PlayerOnMap, below: PlayerOnMap) =>
      above.threat! - below.threat! >= Math.max(THREAT_GAP, 2 * Math.hypot(threatNoise(above), threatNoise(below)));
    if (stands(known[0], middle) && quotedKd(known[0]).kd >= DANGER_KD) known[0].tags.unshift("danger");
    // ELO alone doesn't make anyone the weakest: their own K/D has to be the lowest too.
    const last = known.at(-1)!;
    const others = Math.min(...known.slice(0, -1).map((p) => quotedKd(p).kd));
    // Whoever snipes or wins the first duels isn't one to look for, whatever their K/D: one player, one order.
    const opens = tallyOf(last);
    const useful = last.tags.includes("awp") || (opens !== null && winsOpening(opens));
    if (!useful && stands(middle, last) && quotedKd(last).kd < WEAK_KD && others - quotedKd(last).kd >= FACT_GAP) last.tags.unshift("weak");
  }
  return out;
}

export interface Party {
  players: string[];
  /** Matches all of them played in one team… */
  matches: number;
  /** …out of this many last ones. */
  of: number;
}

/**
 * Players who keep playing in one team: the largest groups with at least
 * TOGETHER_MIN matches common to every member. Empty without match ids.
 */
export function findParties(team: Pick<ScoutTeam, "players">): Party[] {
  const parties: Party[] = [];
  let left = team.players;
  for (;;) {
    let best: { members: ScoutPlayer[]; matches: number } | null = null;
    for (let mask = 1; mask < 1 << left.length; mask++) {
      const members = left.filter((_, i) => mask & (1 << i));
      if (members.length < 2 || members.length < (best?.members.length ?? 0)) continue;
      const matches = members[0].recent.games.filter((g) => members.every((m) => m.recent.games.includes(g))).length;
      if (matches < TOGETHER_MIN) continue;
      if (!best || members.length > best.members.length || matches > best.matches) best = { members, matches };
    }
    if (!best) return parties;
    const { members, matches } = best;
    parties.push({
      players: members.map((m) => m.nickname),
      matches,
      of: Math.min(...members.map((m) => m.recent.games.length)),
    });
    left = left.filter((p) => !members.includes(p));
  }
}

// ─── Who does what ───────────────────────────────────────

/** Stricter than for one comparison: the best of up to four others is picked. */
const Z = 2.24;

/** Wins clearly more than half of the first duels: 52% of 2,500 is no chance, but nothing to act on either. */
const winsOpening = ({ won, n }: Tally) => won / n >= 0.5 + SHARE_GAP && wilsonLow(won, n) > 0.5;

/** Is a's share really higher than b's, and by enough to act on? */
function clearlyBetter(a: Tally, b: Tally): boolean {
  const [pa, pb] = [a.won / a.n, b.won / b.n];
  const pooled = (a.won + b.won) / (a.n + b.n);
  const error = Math.sqrt(pooled * (1 - pooled) * (1 / a.n + 1 / b.n));
  return pa - pb >= SHARE_GAP && error > 0 && (pa - pb) / error >= Z;
}

interface Picked extends Tally {
  p: PlayerOnMap;
  overall: boolean;
}

function tallyOf(p: PlayerOnMap): Picked | null {
  const here = p.style.entry;
  if (here && here.n >= ENTRY_MIN) return { p, ...here, overall: false };
  const all = p.player.style.entry;
  return all && all.n >= ENTRY_MIN ? { p, ...all, overall: true } : null;
}

/** Two shares are compared over the same matches: both from this map, or both from all of them. */
function sameScope(a: Picked, b: Picked): [Picked, Picked] {
  if (a.overall === b.overall) return [a, b];
  const all = (x: Picked): Picked => ({ p: x.p, ...x.p.player.style.entry!, overall: true });
  return a.p.player.style.entry && b.p.player.style.entry ? [all(a), all(b)] : [a, b];
}

const tallies = (list: PlayerOnMap[]) => list.map(tallyOf).filter((x) => x !== null);
const openRate = (x: Picked) => (x.overall ? x.p.player.style : x.p.style).entryRate;

/** Who opens rounds most often: the duel the other team will actually get. Nobody when FACEIT didn't say how often. */
const opener = (list: PlayerOnMap[]) =>
  tallies(list)
    .filter((x) => openRate(x) !== null)
    .sort((a, b) => openRate(b)! - openRate(a)! || b.n - a.n)[0] ?? null;

/** The player with the biggest share of sniper kills, when it is an AWPer's. */
function sniper(list: PlayerOnMap[]): { p: PlayerOnMap; share: number; overall: boolean } | null {
  const [best] = list
    .map((p) => {
      const here = (p.matches ?? 0) >= NEW_TO_MAP ? p.style.sniper : null;
      return { p, share: here ?? p.player.style.sniper ?? 0, overall: here === null };
    })
    .sort((a, b) => b.share - a.share);
  return best && best.share >= AWP_SHARE ? best : null;
}

// ─── Match plan ────────────────────────────────────────────

/** Our own duels on the map, per side, from the demos (`Ground`). */
export interface OwnDuels {
  /** Whose duels they are: advice from one player's matches names that player. */
  players: readonly string[];
  sides: Record<Side, { mean: number; regions: readonly RegionBalance[] }>;
  /** Part of the map per position name, and where each position is. */
  regions: Readonly<Record<string, Region>>;
  spots: Readonly<Record<string, { x: number; y: number; z: number }>>;
}

/** Part of the map a CT spot is in: by its name, or by the closest position when the team named the spot its own way. */
export function regionOf({ regions, spots }: Pick<OwnDuels, "regions" | "spots">, spot: { place: string; at: [number, number, number] | null }): Region | null {
  if (regions[spot.place] || !spot.at) return regions[spot.place] ?? null;
  const [x, y, z] = spot.at;
  let best: { name: string; d: number } | null = null;
  for (const [name, p] of Object.entries(spots)) {
    const d = Math.hypot(p.x - x, p.y - y, p.z - z);
    if (!best || d < best.d) best = { name, d };
  }
  return best ? (regions[best.name] ?? null) : null;
}

interface Habit {
  place: string;
  rounds: number;
  of: number;
}

/** One line of the plan: what to do in this lobby and the number behind it. */
export type PlanItem =
  /** `by`: whose duels. `holder`: the opponent to know about there on CT; `weak`: the weakest one is there and nobody strong; `strong`: who of them not to meet alone. */
  | { kind: "site" | "help"; site: Region; won: number; n: number; mean: number; by?: readonly string[]; holder?: Habit & { name: string; tag?: PlayerTag }; weak?: string; strong?: string }
  | ({ kind: "target" | "spot"; name: string; kd: number; overall: boolean } & Habit)
  /** `spot`: where they stand on CT; `sure` when it is a habit worth a flash. */
  | { kind: "awp"; name: string; share: number; overall: boolean; spot: (Habit & { sure: boolean }) | null }
  /** `matches` on this map, from FACEIT; `spot` when the demos know where they stand. */
  | { kind: "weak"; name: string; kd: number; matches: number; overall: boolean; spot: Habit | null }
  /** For an even lobby: our clearly best player here, or the one of us in form… */
  | { kind: "ours"; name: string; kd: number; matches: number; overall: boolean }
  | { kind: "form"; name: string; kd: number; usual: number }
  /** …the one of us who barely knows the map, `matches` against the team's `others`… */
  | { kind: "newcomer"; name: string; matches: number; others: number }
  /** …and who of them to go for: new to the map, or playing below their level. */
  | { kind: "rare"; name: string; matches: number; others: number }
  | { kind: "cold"; name: string; kd: number; usual: number }
  /** Nobody of them snipes; `share` = the biggest one. */
  | { kind: "noAwp"; share: number }
  | { kind: "open"; name: string; won: number; n: number; overall: boolean; insteadOf: { name: string; won: number; n: number } | null }
  /** Opponents not to meet alone: the one who opens and wins, the best one, one in form. */
  | { kind: "pairs"; players: Strong[] };

export type Strong =
  | { why: "opener"; name: string; won: number; n: number; overall: boolean }
  | { why: "danger"; name: string; kd: number; overall: boolean }
  | { why: "hot"; name: string; kd: number; usual: number }
  /** `above`: over the average of the lobby. */
  | { why: "elo"; name: string; elo: number; above: number };

const PLAN_LENGTH = 5;
/** Fewer lines than this are filled up with advice from smaller differences. */
const PLAN_MIN = 4;
/** Standard errors from our average that make a part of the map stand out: stricter than its colour, as the best of three is picked. */
const SITE_Z = 2.13;
const SITES: readonly Region[] = ["A", "B", "mid"];

/** On T the part of the map to go for, on CT the one that needs help: only what stands out from our own average. */
export function standout({ mean, regions }: { mean: number; regions: readonly RegionBalance[] }, side: Side): (PlanItem & { kind: "site" | "help" }) | null {
  const share = (r: RegionBalance) => winShare(r.wins, r.losses);
  const chance = (r: RegionBalance) => SITE_Z * Math.sqrt((mean * (1 - mean)) / (r.wins + r.losses));
  const [top] = regions
    .filter((r) => SITES.includes(r.region) && r.wins + r.losses >= MIN_REGION_DUELS && r.verdict === (side === "T" ? "good" : "bad") && Math.abs(share(r) - mean) >= chance(r))
    .sort((a, b) => (side === "T" ? share(b) - share(a) : share(a) - share(b)));
  return top ? { kind: side === "T" ? "site" : "help", site: top.region, won: share(top), n: top.wins + top.losses, mean } : null;
}

/** Someone not to meet alone. Form counts only when the K/D is good now, not just better than their own. */
function strongTag(p: PlayerOnMap): "danger" | "awp" | "hot" | null {
  if (p.tags.includes("danger")) return "danger";
  if (p.tags.includes("awp")) return "awp";
  return p.tags.includes("hot") && p.player.recent.kd! >= DANGER_KD && !p.tags.includes("weak") ? "hot" : null;
}

/** The best K/D here, when the lead over the next one is bigger than chance. Ranked by the K/D that few matches can't inflate; the quoted one is what the player sees. */
function ahead(list: PlayerOnMap[]): { name: string; kd: number; matches: number; overall: boolean } | null {
  const rank = (p: PlayerOnMap) => steadyKd(p.kd, p.matches ?? 0, p.player.lifetime.kd ?? quotedKd(p).kd);
  const [a, b] = list
    .filter((p) => p.matches !== null)
    .map((p) => ({ p, rank: rank(p) }))
    .sort((x, y) => y.rank - x.rank);
  if (!a || !b) return null;
  const chance = 2 * Math.hypot(mapNoise(a.p.matches!), mapNoise(b.p.matches!));
  return a.rank - b.rank >= Math.max(THREAT_GAP, chance) ? { name: a.p.player.nickname, matches: a.p.matches!, ...quotedKd(a.p) } : null;
}

/** The one player who barely knows the map while the rest of the team does, and how many matches the next one has. */
function newest(list: PlayerOnMap[]): { name: string; matches: number; others: number } | null {
  const [a, b] = list.filter((p) => p.matches !== null).sort((x, y) => x.matches! - y.matches!);
  return a && b && a.matches! < NEW_TO_MAP && b.matches! >= SHOWN_MIN_MATCHES ? { name: a.player.nickname, matches: a.matches!, others: b.matches! } : null;
}

/** Their best players when nobody is a clear danger: by ELO, else by K/D on the map. */
function standsOut(us: PlayerOnMap[], them: PlayerOnMap[]): Strong[] {
  const elos = (list: PlayerOnMap[]) => list.flatMap((p) => p.player.elo ?? []);
  const all = [...elos(us), ...elos(them)];
  if (all.length === us.length + them.length) {
    const high = them
      .map(({ player: { nickname, elo } }): Strong & { why: "elo" } => ({ why: "elo", name: nickname, elo: elo!, above: Math.round(elo! - mean(all)) }))
      .filter((p) => p.above >= ELO_GAP)
      .sort((a, b) => b.above - a.above);
    if (high.length > 0) return high;
  }
  const best = ahead(them);
  return best && best.kd >= DANGER_KD ? [{ why: "danger", name: best.name, kd: best.kd, overall: best.overall }] : [];
}

/** What else to do when little stands out: smaller differences, but each still backed by its number. */
function more(us: PlayerOnMap[], them: PlayerOnMap[], plan: readonly PlanItem[]): PlanItem[] {
  const said = new Set(plan.flatMap((p) => ("players" in p ? p.players.map((x) => x.name) : "name" in p ? [p.name] : "weak" in p && p.weak ? [p.weak] : [])));
  const out: PlanItem[] = [];
  const form = (p: PlayerOnMap) => ({ name: p.player.nickname, kd: p.player.recent.kd!, usual: p.player.lifetime.kd! });
  const ours = ahead(us);
  const inForm = us.find((p) => p.tags.includes("hot"));
  if (ours) out.push({ kind: "ours", ...ours });
  else if (inForm) out.push({ kind: "form", ...form(inForm) });

  const free = them.filter((p) => !said.has(p.player.nickname) && strongTag(p) === null);
  const rare = newest(them);
  // Nobody is sent at someone who is good anyway: 1.28 is form for a 1.50 player, not a weakness.
  const cold = free.find((p) => p.tags.includes("cold") && p.player.recent.kd! < WEAK_KD);
  const kds = them.filter((p) => p.matches !== null).map((p) => quotedKd(p).kd).sort((a, b) => a - b);
  const beatable = (p: PlayerOnMap) => quotedKd(p).kd <= kds[Math.floor(kds.length / 2)];
  if (rare && free.some((p) => p.player.nickname === rare.name && beatable(p))) out.push({ kind: "rare", ...rare });
  // One player to look for is enough.
  else if (cold && !plan.some((p) => p.kind === "weak" || p.kind === "target")) out.push({ kind: "cold", ...form(cold) });

  const fresh = newest(us);
  if (fresh && !said.has(fresh.name) && !out.some((p) => "name" in p && p.name === fresh.name)) out.push({ kind: "newcomer", ...fresh });
  const shares = them.map((p) => p.player.style.sniper);
  if (!plan.some((p) => p.kind === "awp") && shares.length > 0 && shares.every((x) => x !== null && x < NO_AWP_SHARE)) out.push({ kind: "noAwp", share: Math.max(...shares.map((x) => x!)) });
  return out;
}

/** The few things worth telling the team before the match, most useful first. */
export function matchPlan(us: PlayerOnMap[], them: PlayerOnMap[], own: OwnDuels | null = null): PlanItem[] {
  const plan: PlanItem[] = [];
  const by = own?.players;
  const site = own && standout(own.sides.T, "T");
  if (site) plan.push({ ...site, by });
  const help = own && standout(own.sides.CT, "CT");
  if (help) plan.push({ ...help, by });

  const tagged = (tag: PlayerTag) => them.find((p) => p.tags.includes(tag));

  // Where they stand on CT. A line of advice needs a habit seen in more than one match.
  const standing = them.flatMap((p) => (p.demo?.ctSpot ? [{ p, ...p.demo.ctSpot, region: own && regionOf(own, p.demo.ctSpot) }] : []));
  type Standing = (typeof standing)[number];
  const has = (s: Standing, ...tags: PlayerTag[]) => s.p.tags.some((tag) => tags.includes(tag));
  // A spot we can't put on a part of the map may be the same one.
  const together = (a: Standing, b: Standing) => a.place === b.place || a.region === null || b.region === null || (a.region !== "rest" && a.region === b.region);
  const sure = (s: Standing) => s.rounds >= HABIT_SURE && s.rounds / s.of > 0.5 && s.p.demo!.matches >= 2;
  const spotLine = (s: Standing, kind: "target" | "spot"): PlanItem => ({ kind, name: s.p.player.nickname, place: s.place, rounds: s.rounds, of: s.of, ...quotedKd(s.p) });

  if (site) {
    const there = standing.filter((s) => s.region === site.site).sort((a, b) => b.rounds / b.of - a.rounds / a.of);
    // The one to know about: the strongest there, else who is there most often.
    const at = there.find((s) => strongTag(s.p)) ?? there[0];
    if (at) {
      const tag: PlayerTag | undefined = strongTag(at.p) ?? (has(at, "weak") ? "weak" : undefined);
      const holder = { name: at.p.player.nickname, place: at.place, rounds: at.rounds, of: at.of, tag };
      plan[0] = { ...site, by, holder, strong: strongTag(at.p) && sure(at) ? holder.name : undefined };
    }
  }

  // Their AWP: a habit is worth a flash and goes before anything general.
  const awp = sniper(them);
  const awpAt = awp && standing.find((s) => s.p === awp.p);
  const awpLine: PlanItem | null = awp && {
    kind: "awp",
    name: awp.p.player.nickname,
    share: awp.share,
    overall: awp.overall,
    spot: awpAt && awpAt.p.demo!.matches >= 2 ? { place: awpAt.place, rounds: awpAt.rounds, of: awpAt.of, sure: sure(awpAt) } : null,
  };
  const flash = awpAt && sure(awpAt);
  if (awpLine && flash) plan.push(awpLine);

  // Their weakest player: "go there" with nobody strong in the same part of the map
  // and not away from where our duels go best; else just who it is.
  const weakest = tagged("weak");
  const threat = opener(them);
  const dangerous = (p: PlayerOnMap) => strongTag(p) !== null || p === threat?.p;
  // Someone strong we have never seen on CT may be standing right there.
  const unseen = them.some((p) => dangerous(p) && !standing.some((s) => s.p === p));
  let who: Extract<PlanItem, { kind: "weak" }> | null = null;
  if (weakest) {
    const at = standing.find((s) => s.p === weakest);
    const alone = at && sure(at) && !standing.some((o) => o !== at && dangerous(o.p) && together(o, at));
    const first = plan[0];
    const named = first?.kind === "site" && first.holder?.name === weakest.player.nickname;
    if (alone && first?.kind === "site" && at.region === first.site && by?.length !== 1) {
      first.weak = weakest.player.nickname;
      // The numbers under the title are about the player it names.
      first.holder = { name: weakest.player.nickname, place: at.place, rounds: at.rounds, of: at.of, tag: "weak" };
    } else if (alone && !unseen && (!site || at.region === null || at.region === "rest")) {
      plan.push(spotLine(at, "target"));
    }
    // The line about the site already says who and where.
    else if (!named || by?.length === 1) {
      who = {
        kind: "weak",
        name: weakest.player.nickname,
        matches: weakest.matches!,
        ...quotedKd(weakest),
        spot: at ? { place: at.place, rounds: at.rounds, of: at.of } : null,
      };
    }
  }
  if (who?.spot) plan.push(who);

  // One line for everyone not to meet alone, each player once.
  const strong: Strong[] = [];
  if (threat && winsOpening(threat))
    strong.push({ why: "opener", name: threat.p.player.nickname, won: threat.won / threat.n, n: threat.n, overall: threat.overall });
  const danger = tagged("danger");
  if (danger) strong.push({ why: "danger", name: danger.player.nickname, ...quotedKd(danger) });
  for (const p of them.filter((p) => strongTag(p) && p.tags.includes("hot")).sort((a, b) => b.player.recent.kd! - a.player.recent.kd!))
    strong.push({ why: "hot", name: p.player.nickname, kd: p.player.recent.kd!, usual: p.player.lifetime.kd! });
  const said = plan[0]?.kind === "site" && by?.length !== 1 ? plan[0].strong : undefined;
  const once = strong.filter((s, i) => s.name !== said && strong.findIndex((o) => o.name === s.name) === i).slice(0, 2);
  if (strong.length === 0) once.push(...standsOut(us, them).filter((p) => p.name !== weakest?.player.nickname && p.name !== awp?.p.player.nickname).slice(0, 2));
  if (once.length > 0) plan.push({ kind: "pairs", players: once });

  // Who of ours should take the first duel, when it isn't who usually does.
  const usual = opener(us);
  const best = tallies(us).sort((a, b) => wilsonLow(b.won, b.n) - wilsonLow(a.won, a.n))[0];
  if (best) {
    const [b, u] = usual ? sameScope(best, usual) : [best, null];
    const swap = u !== null && b.p !== u.p && clearlyBetter(b, u);
    if (swap || winsOpening(b))
      plan.push({
        kind: "open",
        name: b.p.player.nickname,
        won: b.won / b.n,
        n: b.n,
        overall: b.overall,
        insteadOf: swap ? { name: u.p.player.nickname, won: u.won / u.n, n: u.n } : null,
      });
  }

  if (awpLine && !flash) plan.push(awpLine);
  // Without a place it is a fact, not something to do: after the rest.
  if (who && !who.spot) plan.push(who);

  // Anyone else worth a grenade, as long as the plan is short.
  const [guard] = standing.filter((s) => sure(s) && !has(s, "weak") && s.p !== awp?.p && !(plan[0]?.kind === "site" && plan[0].holder?.name === s.p.player.nickname)).sort((a, b) => b.rounds / b.of - a.rounds / a.of);
  if (guard) plan.push(spotLine(guard, "spot"));
  if (plan.length < PLAN_MIN) plan.push(...more(us, them, plan).slice(0, PLAN_MIN - plan.length));
  return plan.slice(0, PLAN_LENGTH);
}

/** Average ELO of everyone in the room, null when nobody has one. */
export function lobbyElo(teams: ScoutTeam[]): number | null {
  const elos = teams.flatMap((t) => t.players.map((p) => p.elo)).filter((e): e is number => e !== null);
  return elos.length ? mean(elos) : null;
}
