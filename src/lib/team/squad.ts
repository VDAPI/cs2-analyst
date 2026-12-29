/**
 * The team's roster screen, pure part: who plays regularly, who is on the
 * bench, who often plays with the team but is not on its list, and which
 * demo player a member is. DB side in squad-load.ts.
 */
import type { PlaylistEntry } from "@/lib/replay/playlist";
import type { Role } from "@/lib/roles/roles";
import { ctZoneOf } from "./map-lanes";
import type { FinalSide, TeamRoleName } from "./roster";
import type { Record2 } from "./stats";
import { wilsonLow } from "./wilson";

/** The regular lineup; everybody else is the bench. */
export const LINEUP_SIZE = 5;
/** Below this many tries a percentage says nothing: show "2/5". */
const PERCENT_FROM = 8;

export interface RoleCount {
  role: Role;
  /** Anchor only: the site held most. */
  site: "A" | "B" | null;
  n: number;
}

export interface SquadStats {
  matches: number;
  rounds: number;
  rating: number;
  adr: number;
  kills: number;
  deaths: number;
  /** First duels of the round the player took. */
  openings: Record<FinalSide, Record2>;
  clutchWins: number;
  clutchAttempts: number;
  tradedDeaths: number;
  tradeDeaths: number;
}

export interface SquadPlayer {
  /** Member id, or the SteamID of a player without an account. */
  key: string;
  member: {
    id: string;
    userId: string;
    role: TeamRoleName;
    isMe: boolean;
    /** The account's linked Steam: counted in demos, or hidden by an account picked by hand. */
    linkedSteam: "used" | "hidden" | null;
  } | null;
  name: string | null;
  image: string | null;
  /** The player in demos; null = nobody said which one yet. */
  steamId: string | null;
  inGameName: string | null;
  stats: SquadStats | null;
  /** One entry per team match, oldest first; null = did not play. */
  form: Array<number | null>;
  roles: Record<FinalSide, RoleCount[]>;
  /** Moments behind `squadFact`, newest match first: untraded deaths, lost first duels. */
  missed: Record<FactKey, PlaylistEntry[]>;
}

/** A player's costliest mistake: how often, and the moments themselves. */
export interface PlayerMistake {
  type: string;
  label: string;
  count: number;
  moments: PlaylistEntry[];
}

export interface SquadMatch {
  id: string;
  map: string;
  us: number;
  them: number;
}

/** A player seen in demos who may be one of ours. */
export interface Suggestion {
  steamId: string;
  name: string;
  /** Matches together; null for a player already on the list by hand. */
  matches: number | null;
}

export interface Squad {
  players: SquadPlayer[];
  /** The team matches behind the numbers, oldest first. */
  matches: SquadMatch[];
  /** What a job nobody has costs, by side. */
  gaps: JobGaps;
  /** Often on our side, not on the list. */
  peers: Suggestion[];
  /** Who the viewer may be in demos. */
  me: Suggestion[];
  /** Who another member may be, for the owner. */
  others: Suggestion[];
}

/** Seats of the team's paid plan: `loadTeamAccess()` in src/lib/billing/team-access.ts. */
export interface SquadSeats {
  seats: number;
  payerId: string | null;
  seatedUserIds: string[];
}

export interface SquadGroups {
  /** Members nobody has matched with a demo player: the one thing to fix. */
  unknown: SquadPlayer[];
  lineup: SquadPlayer[];
  bench: SquadPlayer[];
  /** Coaches who don't play. */
  coaches: SquadPlayer[];
}

/** The five who play most of the recent team matches, the rest is the bench. Without matches there is no bench. */
export function squadGroups(players: SquadPlayer[]): SquadGroups {
  const coaches = players.filter((p) => p.member?.role === "COACH" && !p.stats);
  const unknown = players.filter((p) => p.steamId === null && !coaches.includes(p));
  const rest = players
    .filter((p) => !coaches.includes(p) && !unknown.includes(p))
    .sort((a, b) => (b.stats?.matches ?? 0) - (a.stats?.matches ?? 0) || (b.stats?.rounds ?? 0) - (a.stats?.rounds ?? 0));
  const cut = rest.some((p) => p.stats) ? LINEUP_SIZE : rest.length;
  return { unknown, lineup: rest.slice(0, cut), bench: rest.slice(cut), coaches };
}

/** Jobs a lineup is counted by, in the order they are read; a CT anchor counts for the site held. */
export type Job = "A" | "B" | "mid" | "rotator" | "entry" | "lurk" | "awp" | "support";
const JOBS: Record<FinalSide, Job[]> = { CT: ["A", "B", "mid", "rotator", "awp", "support"], T: ["entry", "lurk", "awp", "support"] };
/** Somebody has to do these; nobody doing one is the thing to talk about. */
const NEEDED: Record<FinalSide, NeededJob[]> = { CT: ["awp", "A", "B"], T: ["awp", "entry"] };

export interface SideJobs {
  side: FinalSide;
  have: Array<{ job: Job; n: number }>;
  missing: NeededJob[];
}

/**
 * The lineup's usual roles counted per side, with the ones nobody has. Only
 * for a full five with known roles: a gap in the data is no gap in the team.
 */
export function lineupJobs(lineup: Array<Pick<SquadPlayer, "roles">>): SideJobs[] {
  return (["T", "CT"] as const).flatMap((side) => {
    const usual = lineup.flatMap((p) => p.roles[side][0] ?? []);
    if (usual.length < LINEUP_SIZE) return [];
    const jobs = usual.map((r): Job | null => (r.role === "anchor" ? r.site : r.role));
    // An anchor of both sites is a job done, just not on one of them.
    const loose = jobs.includes(null);
    const have = JOBS[side].flatMap((job) => {
      const n = jobs.filter((j) => j === job).length;
      return n > 0 ? [{ job, n }] : [];
    });
    return [{ side, have, missing: NEEDED[side].filter((job) => !jobs.includes(job) && !(loose && (job === "A" || job === "B"))) }];
  });
}

/** What nobody doing a job looks like in the rounds: how it went, and the rounds it went wrong in. */
export interface JobGap {
  /** Of the tries; for the AWP our frags with it, of both teams'. */
  won: number;
  of: number;
  /** Newest match first. */
  moments: PlaylistEntry[];
}
export type JobGaps = Record<FinalSide, Partial<Record<NeededJob, JobGap>>>;
export type NeededJob = Extract<Job, "A" | "B" | "entry" | "awp">;

/** One moment a job is judged by; `won` = it went our way. */
export interface JobTry {
  side: FinalSide;
  job: NeededJob;
  won: boolean;
  at: PlaylistEntry;
}

/** `tries` newest match first; a round is played once. */
export function jobGaps(tries: JobTry[], maxMoments: number): JobGaps {
  const out: JobGaps = { CT: {}, T: {} };
  for (const { side, job, won, at } of tries) {
    const gap = (out[side][job] ??= { won: 0, of: 0, moments: [] });
    gap.of++;
    if (won) gap.won++;
    else if (gap.moments.length < maxMoments && !gap.moments.some((m) => m.matchId === at.matchId && m.round === at.round)) gap.moments.push(at);
  }
  return out;
}

export type FactKey = "trade" | "openT" | "openCT";

/** Who of the lineup is surely worse at something than the rest of it. */
export interface SquadFact {
  key: FactKey;
  player: string;
  us: { won: number; of: number };
  /** The other four together. */
  rest: { won: number; of: number };
}

/** What a missed try costs next to a lost first duel: about four deaths make a round. */
const FACT_COST: Record<FactKey, number> = { trade: 0.25, openT: 0.5, openCT: 0.5 };
/** Two-sided 95%: with five players and three numbers compared, one is bound to look bad. */
const FACT_Z = 1.96;

/**
 * The one number of the lineup that costs it the most: a player surely below
 * his teammates, not just below them. Null when nobody stands out.
 */
export function squadFact(lineup: Array<Pick<SquadPlayer, "key" | "stats">>): SquadFact | null {
  const tries = (s: SquadStats): Record<FactKey, { won: number; of: number }> => ({
    trade: { won: s.tradedDeaths, of: s.tradeDeaths },
    openT: { won: s.openings.T.won, of: s.openings.T.played },
    openCT: { won: s.openings.CT.won, of: s.openings.CT.played },
  });
  const rows = lineup.flatMap((p) => (p.stats ? [{ key: p.key, tries: tries(p.stats) }] : []));
  const found = (Object.keys(FACT_COST) as FactKey[]).flatMap((key) =>
    rows.flatMap((p) => {
      const us = p.tries[key];
      const others = rows.filter((x) => x !== p).map((x) => x.tries[key]);
      const rest = { won: others.reduce((n, x) => n + x.won, 0), of: others.reduce((n, x) => n + x.of, 0) };
      if (us.of < PERCENT_FROM || rest.of < PERCENT_FROM) return [];
      const [mine, theirs] = [us.won / us.of, rest.won / rest.of];
      // Newcombe: still apart after both margins.
      const up = 1 - wilsonLow(us.of - us.won, us.of, FACT_Z) - mine;
      const down = theirs - wilsonLow(rest.won, rest.of, FACT_Z);
      return theirs - mine > Math.hypot(up, down) ? [{ key, player: p.key, us, rest, cost: (theirs - mine) * us.of * FACT_COST[key] }] : [];
    }),
  );
  const [top] = found.sort((a, b) => b.cost - a.cost);
  return top ? { key: top.key, player: top.player, us: top.us, rest: top.rest } : null;
}

/** "45%", or "2/5" while the sample is small, or null without one. */
export function shareText(n: number, of: number): string | null {
  if (of <= 0) return null;
  return of >= PERCENT_FROM ? `${Math.round((n / of) * 100)}%` : `${n}/${of}`;
}

export interface PeerDemo {
  players: Array<{ steamId: string; name: string; team: FinalSide }>;
  /** Uploaded by the viewer: then two of the roster are enough. */
  own: boolean;
}

/**
 * Players who were on our side at least twice, most often first. A teammate's
 * demo counts only when it is a team match (the rest of their library stays
 * private); in the viewer's own demos two of the roster are enough, or the one
 * player a new team knows.
 */
export function squadPeers(demos: PeerDemo[], roster: string[], together: number, minMatches = 2): Suggestion[] {
  const ours = new Set(roster);
  const seen = new Map<string, Suggestion & { matches: number }>();
  for (const demo of demos) {
    const need = demo.own ? Math.min(2, roster.length) : together;
    for (const side of ["CT", "T"] as const) {
      const five = demo.players.filter((p) => p.team === side);
      if (need === 0 || five.filter((p) => ours.has(p.steamId)).length < need) continue;
      for (const p of five) {
        if (ours.has(p.steamId)) continue;
        const row = seen.get(p.steamId) ?? { steamId: p.steamId, name: p.name, matches: 0 };
        row.matches++;
        seen.set(p.steamId, row);
      }
    }
  }
  return [...seen.values()].filter((p) => p.matches >= minMatches).sort((a, b) => b.matches - a.matches || a.name.localeCompare(b.name));
}

/** Suggestions for "who is this in demos", each player once, never somebody who is already a member. */
export function identityChoices(lists: Suggestion[][], taken: Iterable<string>, max = 6): Suggestion[] {
  const used = new Set(taken);
  return lists
    .flat()
    .filter((s) => !used.has(s.steamId) && used.add(s.steamId))
    .slice(0, max);
}

/**
 * An anchor by the names a team uses: he stood in one part of the map ("A",
 * "Ramp") in at least half of the rounds, else he has no fixed role whatever
 * the detector says (it goes by distance to a site). `site` is the detector's,
 * for a map without names.
 */
export function anchorOf(map: string, places: string[], site: "A" | "B" | null): Pick<RoleCount, "role" | "site"> {
  const zones = places.flatMap((p) => ctZoneOf(map, p)?.name ?? []);
  if (zones.length === 0) return { role: "anchor", site };
  const count = (zone: string) => zones.filter((z) => z === zone).length;
  const top = zones.reduce((a, b) => (count(b) > count(a) ? b : a));
  if (count(top) * 2 < places.length) return { role: "support", site: null };
  return top === "Mid" ? { role: "mid", site: null } : { role: "anchor", site: top === "A" || top === "B" ? top : null };
}

/** Roles of one side counted over matches, most played first; an anchor's site is the one held most often. */
export function countRoles(samples: Array<{ role: Role; site: "A" | "B" | null }>): RoleCount[] {
  const by = new Map<Role, { n: number; A: number; B: number }>();
  for (const s of samples) {
    const row = by.get(s.role) ?? { n: 0, A: 0, B: 0 };
    row.n++;
    if (s.site) row[s.site]++;
    by.set(s.role, row);
  }
  return [...by]
    .map(([role, { n, A, B }]): RoleCount => ({ role, n, site: role !== "anchor" || A === B ? null : A > B ? "A" : "B" }))
    .sort((a, b) => b.n - a.n);
}

/** SteamID64 from the number itself or a steamcommunity.com/profiles/… link. */
export function steamIdFrom(text: string): string | null {
  return text.match(/(?<!\d)7656119\d{10}(?!\d)/)?.[0] ?? null;
}
