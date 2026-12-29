/**
 * "What kind of player is this" from the stored scoreboards: the role on each
 * side, the two sides next to each other, and the place among the players of
 * the same matches. Facts only, nothing is compared with pros here.
 *
 * Pure (no DB), covered by `npm run test:findings`.
 */
import type { SideProfile } from "@/lib/roles/roles";
import type { Side } from "@/lib/utils/sideSplit";

// ─── Place in the match ──────────────────────────────────

export interface ScoreRow {
  steamId: string;
  kills: number;
  deaths: number;
  adr: number;
  kast: number | null;
  firstKills: number;
  utilityDamage: number;
}

/** What the players of a match are ordered by; a lower number is better only for deaths. */
const SKILLS = {
  kills: (r) => r.kills,
  adr: (r) => r.adr,
  kast: (r) => r.kast,
  entry: (r) => r.firstKills,
  survival: (r) => -r.deaths,
  utility: (r) => r.utilityDamage,
} satisfies Record<string, (r: ScoreRow) => number | null>;
export type Skill = keyof typeof SKILLS;

export interface SkillPlace {
  /** Index into the matches given. */
  match: number;
  place: number;
  of: number;
}

export interface SkillLane {
  skill: Skill;
  /** One per match in which everyone's number is known and they aren't all the same. */
  places: SkillPlace[];
  /** Average place, on a match of `of` players. */
  average: number;
  of: number;
}

/** 0 = first, 1 = last. */
export const placeShare = ({ place, of }: Pick<SkillPlace, "place" | "of">) => (of > 1 ? (place - 1) / (of - 1) : 0);

/** Places of `steamId` per skill, the best one first. Equal numbers share the middle of their places. */
export function skillLanes(matches: ScoreRow[][], steamId: string): SkillLane[] {
  const size = Math.max(0, ...matches.map((m) => m.length));
  return (Object.keys(SKILLS) as Skill[])
    .flatMap((skill): SkillLane[] => {
      const places = matches.flatMap((rows, match): SkillPlace[] => {
        const mine = rows.find((r) => r.steamId === steamId);
        const values = rows.map(SKILLS[skill]);
        const own = mine ? SKILLS[skill](mine) : null;
        if (own == null || rows.length < 2 || values.some((v) => v == null)) return [];
        const better = values.filter((v) => v! > own).length;
        const same = values.filter((v) => v === own).length;
        return same === rows.length ? [] : [{ match, place: better + (same + 1) / 2, of: rows.length }];
      });
      if (places.length === 0) return [];
      const share = places.reduce((s, p) => s + placeShare(p), 0) / places.length;
      return [{ skill, places, average: 1 + share * (size - 1), of: size }];
    })
    .sort((a, b) => a.average - b.average);
}

// ─── Roles ───────────────────────────────────────────────

export interface SideRole<R extends string> {
  /** The most played role; two when they were played equally often. */
  roles: R[];
  matches: number;
  of: number;
}

/** The role played most on one side; null when no match says. `roles` newest first. */
export function usualRole<R extends string>(roles: Array<R | null>): SideRole<R> | null {
  const known = roles.filter((r) => r != null);
  if (known.length === 0) return null;
  const times = new Map<R, number>();
  for (const r of known) times.set(r, (times.get(r) ?? 0) + 1);
  const most = Math.max(...times.values());
  const top = [...times].filter(([, n]) => n === most).map(([r]) => r);
  return { roles: top.slice(0, 2), matches: most, of: known.length };
}

// ─── Sides ───────────────────────────────────────────────

export interface SideRound {
  side: Side;
  won: boolean;
  damage: number;
  deaths: number;
  frags: unknown[];
  /** False while the match has no findings yet. */
  judged: boolean;
}

export interface SideNumbers {
  rounds: number;
  won: number;
  kills: number;
  deaths: number;
  damage: number;
  costly: number;
  judged: number;
}

export function sideNumbers(rounds: SideRound[], costly: Side[], side: Side): SideNumbers {
  const mine = rounds.filter((r) => r.side === side);
  const sum = (f: (r: SideRound) => number) => mine.reduce((s, r) => s + f(r), 0);
  return {
    rounds: mine.length,
    won: sum((r) => Number(r.won)),
    kills: sum((r) => r.frags.length),
    deaths: sum((r) => r.deaths),
    damage: sum((r) => r.damage),
    costly: costly.filter((s) => s === side).length,
    judged: sum((r) => Number(r.judged)),
  };
}

export const SIDE_ROWS = ["won", "kd", "adr", "costly"] as const;
export type SideRowKey = (typeof SIDE_ROWS)[number];

export interface SideRow {
  key: SideRowKey;
  ct: number | null;
  t: number | null;
  /** Length of each bar, 0..1 of the longer one; mistakes have a scale of their own. */
  bars: [ct: number, t: number];
}

/** A costly mistake every third round fills the bar, so a rare one never looks like a habit. */
const COSTLY_FULL = 1 / 3;

const per = (a: number, b: number) => (b > 0 ? a / b : null);

/** The two sides row by row; a side without rounds has no numbers. */
export function sideRows(ct: SideNumbers, t: SideNumbers): SideRow[] {
  const value: Record<SideRowKey, (s: SideNumbers) => number | null> = {
    won: (s) => per(s.won, s.rounds),
    // Never died: the kills themselves, as everywhere else.
    kd: (s) => (s.deaths > 0 ? s.kills / s.deaths : s.kills > 0 ? s.kills : null),
    adr: (s) => per(s.damage, s.rounds),
    costly: (s) => per(s.costly, s.judged),
  };
  return SIDE_ROWS.map((key) => {
    const [a, b] = [value[key](ct), value[key](t)];
    // One mistake in all of them says nothing about a side: no bars.
    const most = key !== "costly" ? Math.max(a ?? 0, b ?? 0) : ct.costly + t.costly > 1 ? COSTLY_FULL : 0;
    const bar = (v: number | null) => (v && most > 0 ? Math.min(1, v / most) : 0);
    return { key, ct: a, t: b, bars: [bar(a), bar(b)] };
  });
}

// ─── Style ───────────────────────────────────────────────

type StyleProfile = Pick<SideProfile, "side" | "rounds" | "firstContacts" | "contactTimeS" | "deathTimeS" | "teamDistance" | "zones">;

export interface SideStyle {
  rounds: number;
  /** Shares 0..1. */
  firstContact: number | null;
  /** Seconds after freeze end, and units to the closest teammate: match medians weighted by rounds. */
  contactTimeS: number | null;
  deathTimeS: number | null;
  teamDistance: number | null;
  /** Rounds started on A, mid and B; null where no match knows its sites. */
  zones: Record<"A" | "mid" | "B", number> | null;
}

/** One side's timing and spacing over several matches. */
export function sideStyle(profiles: StyleProfile[], side: Side): SideStyle | null {
  const mine = profiles.filter((p) => p.side === side && p.rounds > 0);
  if (mine.length === 0) return null;
  const rounds = mine.reduce((s, p) => s + p.rounds, 0);
  const weighted = (f: (p: StyleProfile) => number | null) => {
    const known = mine.flatMap((p) => (f(p) == null ? [] : [{ v: f(p)!, n: p.rounds }]));
    return per(known.reduce((s, k) => s + k.v * k.n, 0), known.reduce((s, k) => s + k.n, 0));
  };
  const zone = (z: "A" | "mid" | "B") => mine.reduce((s, p) => s + (p.zones?.[z] ?? 0), 0);
  const zones = { A: zone("A"), mid: zone("mid"), B: zone("B") };
  return {
    rounds,
    firstContact: per(mine.reduce((s, p) => s + p.firstContacts, 0), rounds),
    contactTimeS: weighted((p) => p.contactTimeS),
    deathTimeS: weighted((p) => p.deathTimeS),
    teamDistance: weighted((p) => p.teamDistance),
    zones: zones.A + zones.mid + zones.B > 0 ? zones : null,
  };
}
