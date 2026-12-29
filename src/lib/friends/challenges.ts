/**
 * Weekly challenges (S25): three goals a week, the same for every player
 * ("first shots while moving at most 20% in 3 matches"), so friends race on
 * the same thing. Picked deterministically from the week (Monday in
 * Europe/Warsaw, weekStartOf from the coach plan), judged on the progress
 * metrics of the week's matches — nothing is stored. Pure, covered by
 * `npm run test:social`.
 */
import { weekStartOf } from "@/lib/coach/plan";
import { matchValues, meets, progressMetric, type MatchInput, type ProgressMetricKey } from "@/lib/progress/metrics";
import { enoughTries } from "./ranking";

export type ChallengeGroup = "aim" | "core" | "utility" | "team";

export interface ChallengeDef {
  id: string;
  group: ChallengeGroup;
  metric: ProgressMetricKey;
  target: number;
  /** Matches of the week that must meet the target. */
  matches: number;
}

/** One number for a goal and a challenge: the metric's default goal (its "good" mark when it has none), reachable in a good match. */
const goalOf = (metric: ProgressMetricKey): number => {
  const def = progressMetric(metric);
  return def?.goal ?? def?.good ?? 0;
};

/** The id only seeds the weekly draw, so it stays as it is when a target changes: the week's set stays the same. */
export const CHALLENGE_POOL: ChallengeDef[] = (
  [
    { id: "still-15", group: "aim", metric: "moving_first", matches: 3 },
    { id: "first-bullet-30", group: "aim", metric: "first_bullet", matches: 3 },
    { id: "crosshair-8", group: "aim", metric: "crosshair", matches: 3 },
    { id: "kill-hs-50", group: "aim", metric: "kill_hs", matches: 2 },
    { id: "rating-110", group: "core", metric: "rating", matches: 3 },
    { id: "adr-80", group: "core", metric: "adr", matches: 3 },
    { id: "kd-110", group: "core", metric: "kd", matches: 3 },
    { id: "serious-1", group: "core", metric: "serious", matches: 2 },
    { id: "flash-12", group: "utility", metric: "flash_blind", matches: 2 },
    { id: "unused-150", group: "utility", metric: "unused_utility", matches: 3 },
    { id: "team-flash-03", group: "utility", metric: "team_flash", matches: 3 },
    { id: "traded-30", group: "team", metric: "traded_deaths", matches: 3 },
    { id: "trades-50", group: "team", metric: "trades", matches: 2 },
    { id: "opening-50", group: "team", metric: "opening", matches: 3 },
  ] satisfies Omit<ChallengeDef, "target">[]
).map((c) => ({ ...c, target: goalOf(c.metric) }));

export const CHALLENGES_PER_WEEK = 3;

/** FNV-1a: a stable 32-bit seed from the week key. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: small seeded PRNG, the same sequence in Node and the browser. */
function rng(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The week a date belongs to: its Monday, "YYYY-MM-DD" (Europe/Warsaw). */
export function challengeWeek(date: Date): string {
  return weekStartOf(date);
}

/** Reading matches from here on never misses one of the week: the Sunday before, whatever the time zone. */
export const weekReadFrom = (week: string): Date => new Date(Date.parse(week) - 86_400_000);

/** Days left in `date`'s week, that day included (Monday 7, Sunday 1). */
export function challengeDaysLeft(date: Date): number {
  const week = challengeWeek(date);
  let days = 1;
  while (days < 7 && challengeWeek(new Date(date.getTime() + days * 86_400_000)) === week) days++;
  return days;
}

/**
 * This week's challenges: one per group, three different groups, same for
 * everyone. Each entry's place in the draw depends only on the week and its own
 * id, and metrics that no longer exist drop out after the draw, so losing one
 * challenge never changes the others.
 */
export function challengesForWeek(week: string, pool: ChallengeDef[] = CHALLENGE_POOL, exists = (key: string) => !!progressMetric(key)): ChallengeDef[] {
  const drawn = pool
    .map((c) => ({ c, k: rng(hash(`cs2a-challenges-${week}:${c.id}`))() }))
    .sort((a, b) => a.k - b.k)
    .map((x) => x.c)
    .filter((c) => exists(c.metric));
  const out: ChallengeDef[] = [];
  const groups = new Set<ChallengeGroup>();
  for (const c of drawn) {
    if (groups.has(c.group)) continue;
    groups.add(c.group);
    out.push(c);
    if (out.length === CHALLENGES_PER_WEEK) break;
  }
  return out;
}

export interface ChallengeProgress {
  id: string;
  metric: ProgressMetricKey;
  target: number;
  needed: number;
  /** Matches of the week that met the target (capped at `needed`). */
  done: number;
  completed: boolean;
  /** Best value of the week, null without a judged match. */
  best: number | null;
}

/** Progress on one challenge from the player's matches; only matches of `week` with enough tries count. */
export function evaluateChallenge(def: ChallengeDef, matches: MatchInput[], week: string): ChallengeProgress {
  const metric = progressMetric(def.metric);
  const direction = metric?.direction ?? "higher";
  // Older ones are cheap to skip, the time zone check is not.
  const from = weekReadFrom(week).toISOString();
  const values = matches
    .filter((m) => m.date >= from && challengeWeek(new Date(m.date)) === week)
    .flatMap((m) => {
      const v = matchValues(m)[def.metric];
      return metric && enoughTries(metric, v, [m]) ? [v.value] : [];
    });
  const hits = values.filter((v) => meets(direction, v, def.target)).length;
  const best = values.length === 0 ? null : direction === "higher" ? Math.max(...values) : Math.min(...values);
  return {
    id: def.id,
    metric: def.metric,
    target: def.target,
    needed: def.matches,
    done: Math.min(hits, def.matches),
    completed: hits >= def.matches,
    best,
  };
}
