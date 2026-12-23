/**
 * What a scouting report means for the match: which map to ban when there is
 * still a veto, and who to watch, pick on and play around on a given map.
 * Pure; runs on the client because the player can switch sides and maps.
 *
 * FACEIT matches teams by ELO, so winrates sit near 50% and small gaps are
 * noise: everything here has a floor below which it says nothing.
 */
import type { DemoScout, ScoutPlayer, ScoutTeam } from "./analysis";

/** A ban needs this gap in winrate… */
export const BAN_GAP = 0.05;
/** …and this many matches of each team on the map, where 5 pp is about two standard errors. */
export const BAN_MIN_MATCHES = 800;
/** Below this a winrate isn't shown at all. */
const SHOWN_MIN_MATCHES = 50;
/** Matches of the player's overall K/D mixed into a map's K/D. */
const KD_PRIOR_MATCHES = 20;
/** What 100 ELO above the lobby adds to a player's threat, in K/D. */
const ELO_WEIGHT = 0.03;
/** Distance from the team's middle player that makes someone the one to watch or pick on. */
const THREAT_GAP = 0.1;
/** The K/D quoted next to the advice has to back it up. */
const DANGER_KD = 1.1;
const WEAK_KD = 1;
/** Last-20 K/D this far from the overall one is form, not noise (about two standard errors). */
const FORM_GAP = 0.2;
const FORM_MIN_MATCHES = 10;
/** Share of sniper kills that makes an AWPer. */
const AWP_SHARE = 0.2;
/** Fewer matches on the map than this = barely plays it. */
export const NEW_TO_MAP = 10;
/** Common matches (out of the last 20) that make a party. */
const TOGETHER_MIN = 3;

// ─── Maps ──────────────────────────────────────────────────

export interface MapRow {
  map: string;
  /** Appearances of the opponents' players on the map in their last matches. */
  played: number;
  ours: number | null;
  theirs: number | null;
  /** ours − theirs, null without enough matches on both sides. */
  gap: number | null;
}

export interface MapChoice {
  /** The opponents' most played map first. */
  rows: MapRow[];
  /** The opponents' last matches counted (5 players × 20). */
  total: number;
  ban: string | null;
  /** False when no map has enough matches to compare: "no ban" would be a guess. */
  compared: boolean;
  /** Every opponent's last matches are known, so 0 appearances means "they don't play it". */
  complete: boolean;
}

export function chooseMaps(us: ScoutTeam, them: ScoutTeam): MapChoice {
  const ours = new Map(us.maps.map((m) => [m.map, m]));
  const rows = them.maps
    .map((t): MapRow => {
      const o = ours.get(t.map);
      const enough = (o?.matches ?? 0) >= BAN_MIN_MATCHES && t.matches >= BAN_MIN_MATCHES;
      return {
        map: t.map,
        played: t.recentMatches,
        ours: o && o.matches >= SHOWN_MIN_MATCHES ? o.winRate : null,
        theirs: t.matches >= SHOWN_MIN_MATCHES ? t.winRate : null,
        gap: enough ? o!.winRate! - t.winRate! : null,
      };
    })
    .sort((a, b) => b.played - a.played || a.map.localeCompare(b.map));
  const complete = (team: ScoutTeam) => team.players.length > 0 && team.players.every((p) => !p.failed);
  const [worst] = rows.filter((r) => r.gap !== null && complete(us) && complete(them)).sort((a, b) => a.gap! - b.gap!);
  return {
    rows,
    total: them.players.reduce((n, p) => n + p.recent.matches, 0),
    ban: worst && worst.gap! <= -BAN_GAP ? worst.map : null,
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
  demo: DemoScout | null;
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

function threatOf(p: ScoutPlayer, map: string, lobbyElo: number | null): number | null {
  const overall = p.lifetime.kd ?? p.recent.kd;
  if (!p.hasStats || overall === null) return null;
  const on = p.maps.find((m) => m.map === map);
  const n = on?.kd != null ? on.matches : 0;
  const onMap = ((on?.kd ?? 0) * n + overall * KD_PRIOR_MATCHES) / (n + KD_PRIOR_MATCHES);
  const recent = p.recent.kd !== null && p.recent.matches >= FORM_MIN_MATCHES ? p.recent.kd : overall;
  const elo = p.elo !== null && lobbyElo !== null ? ((p.elo - lobbyElo) / 100) * ELO_WEIGHT : 0;
  return (onMap + recent) / 2 + elo;
}

/** The K/D shown for a player: too few matches on the map say less than the overall one. */
function quotedKd(p: PlayerOnMap): { kd: number; overall: boolean } {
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
        if (recent.kd - lifetime.kd >= FORM_GAP) tags.push("hot");
        else if (lifetime.kd - recent.kd >= FORM_GAP) tags.push("cold");
      }
      if (matches !== null && matches < NEW_TO_MAP) tags.push("newToMap");
      return {
        player,
        matches,
        kd: on?.kd ?? null,
        threat: threatOf(player, map, lobbyElo),
        tags,
        demo: demos.find((d) => d.map === map && d.steamId === player.steamId) ?? null,
      };
    })
    .sort((a, b) => (b.threat ?? -1) - (a.threat ?? -1));

  const awp = [...out].sort((a, b) => (b.player.sniperRate ?? 0) - (a.player.sniperRate ?? 0))[0];
  if (awp && (awp.player.sniperRate ?? 0) >= AWP_SHARE) awp.tags.unshift("awp");
  // Without lifetime statistics the last 20 matches alone don't rank anyone.
  const known = out.filter((p) => p.threat !== null && p.matches !== null);
  if (known.length >= 3) {
    const middle = known[Math.floor(known.length / 2)].threat!;
    if (known[0].threat! - middle >= THREAT_GAP && quotedKd(known[0]).kd >= DANGER_KD) known[0].tags.unshift("danger");
    if (middle - known.at(-1)!.threat! >= THREAT_GAP && quotedKd(known.at(-1)!).kd < WEAK_KD) known.at(-1)!.tags.unshift("weak");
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
export function findParties(team: ScoutTeam): Party[] {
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

// ─── Match plan ────────────────────────────────────────────

/** One line of the plan: a fact about the lobby plus what to do about it. */
export type PlanItem =
  | { kind: "spot"; name: string; place: string; rounds: number; of: number }
  | { kind: "danger"; name: string; kd: number; overall: boolean; matches: number }
  | { kind: "awp"; name: string; pct: number }
  | { kind: "weak"; name: string; kd: number; overall: boolean; matches: number }
  | { kind: "party"; names: string[]; matches: number; of: number }
  | { kind: "carry"; name: string; kd: number; overall: boolean; matches: number }
  | { kind: "experience" | "inexperience"; ours: number; theirs: number };

const PLAN_LENGTH = 5;

/** The few things worth knowing before the match on `map`, most specific first. */
export function matchPlan(us: PlayerOnMap[], them: PlayerOnMap[], parties: Party[]): PlanItem[] {
  const plan: PlanItem[] = [];
  const fact = (p: PlayerOnMap) => ({ name: p.player.nickname, ...quotedKd(p), matches: p.matches ?? 0 });
  const tagged = (list: PlayerOnMap[], tag: PlayerTag) => list.find((p) => p.tags.includes(tag));

  const danger = tagged(them, "danger");
  if (danger) plan.push({ kind: "danger", ...fact(danger) });
  const spot = them.find((p) => p.demo?.ctSpot);
  if (spot) plan.push({ kind: "spot", name: spot.player.nickname, ...spot.demo!.ctSpot! });
  const weak = tagged(them, "weak");
  if (weak) plan.push({ kind: "weak", ...fact(weak) });
  const awp = tagged(them, "awp");
  if (awp) plan.push({ kind: "awp", name: awp.player.nickname, pct: Math.round(awp.player.sniperRate! * 100) });
  if (parties[0]) plan.push({ kind: "party", names: parties[0].players, matches: parties[0].matches, of: parties[0].of });
  const carry = tagged(us, "danger");
  if (carry) plan.push({ kind: "carry", ...fact(carry) });

  // One player without statistics and the totals say nothing.
  if ([...us, ...them].some((p) => p.matches === null)) return plan.slice(0, PLAN_LENGTH);
  const total = (list: PlayerOnMap[]) => list.reduce((n, p) => n + p.matches!, 0);
  const [ours, theirs] = [total(us), total(them)];
  if (ours >= 100 && ours >= 2 * theirs) plan.push({ kind: "experience", ours, theirs });
  else if (theirs >= 100 && theirs >= 2 * ours) plan.push({ kind: "inexperience", ours, theirs });
  return plan.slice(0, PLAN_LENGTH);
}

/** Average ELO of everyone in the room, null when nobody has one. */
export function lobbyElo(teams: ScoutTeam[]): number | null {
  const elos = teams.flatMap((t) => t.players.map((p) => p.elo)).filter((e): e is number => e !== null);
  return elos.length ? mean(elos) : null;
}
