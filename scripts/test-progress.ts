/**
 * Regression test for progress over time and sharing (S16).
 * Run: npm run test:progress
 *
 * Checks:
 * 1. metric table: every report metric has a progress definition and direction,
 * 2. per-match values, result from the player's final side, history order,
 * 3. window aggregate: summed counts judged as one sample, per-match counts averaged,
 * 4. trend: better / worse / flat, by direction, needs enough matches,
 * 5. goals: met on the last-5 average, suggestions, target validation,
 * 6. badges: earned on the first qualifying match, locked progress,
 * 7. who the user is: Steam, FACEIT nickname, most frequent, ambiguous,
 * 8. share tokens, profile slugs, deep links, canvas ↔ world round trip,
 * 9. PL/EN copy for every progress metric and badge,
 * 10. last five matches against the five before, a goal of the week against the plan's start: verdicts, noise, tracks, chart axis.
 *
 * No demo file or database required — everything here is pure.
 */
import { readFileSync } from "node:fs";
import { playerMetrics, type AimSummary, type MechanicsSummary, type TacticsSummary, type UtilitySummary } from "@/lib/findings/report";
import {
  MIN_TREND_POINTS,
  PROGRESS_METRICS,
  aggregateAim,
  aggregateTactics,
  aggregateUtility,
  aggregateWindow,
  buildHistory,
  computeTrend,
  matchResult,
  meets,
  progressMetric,
  type MatchInput,
} from "@/lib/progress/metrics";
import { axisRange } from "@/lib/progress/axis";
import { formatDelta, formatProgressValue } from "@/lib/progress/format";
import { GOAL_WINDOW, evaluateGoal, goalStep, heldTarget, judgedPerMatch, onTarget, practiceDay, suggestGoals, validTarget } from "@/lib/progress/goals";
import { BADGE_KEYS, BADGE_RULES, computeBadges } from "@/lib/progress/badges";
import { longTermGoal } from "@/lib/progress/targets";
import { inEveryLineup, isOwnPlayer, resolvePlayer } from "@/lib/progress/identity";
import {
  CHANGE_KEYS,
  COMPARE_FROM_MATCHES,
  GOAL_VERDICTS,
  MIN_COMPARE_MATCHES,
  TRACK_TARGET,
  changeKey,
  compareCounts,
  compareForm,
  compareWeek,
  lastFiveSpan,
  weekSpan,
  goalVerdict,
  trackScale,
  type FormChange,
} from "@/lib/progress/compare";
import {
  isShareToken,
  parseRoundParam,
  isValidSlug,
  momentReplayPath,
  normalizeSlug,
  profilePath,
  sharePath,
  suggestSlug,
} from "@/lib/sharing/share";
import { newShareToken } from "@/lib/sharing/token";
import { makeCanvasToWorld, makeWorldToCanvas } from "@/lib/canvas/radar";
import { roundAllowed, type MatchAccess } from "@/lib/sharing/access";
import {
  MIN_ROLE_MATCHES,
  SHOW_NOTHING,
  buildPublicProfile,
  clipLength,
  initials,
  parsePublicProfileShow,
  profileRoleList,
  publicClips,
  publicProfileShowSchema,
  publicRoles,
  slugShowsNick,
  topMaps,
  type PublicProfileShow,
  type ShareRowInput,
} from "@/lib/progress/public-profile";
import { ratingShare, strongRating } from "@/components/profile/result-tone";
import { RATE_RULES } from "@/lib/security/rate-limit";
import { pl } from "@/lib/i18n/messages/pl";
import { en } from "@/lib/i18n/messages/en";

import { MIN_RANKED_MATCHES, listPlayers, type PlayerRow } from "@/lib/progress/player-list";

const checks: [string, boolean][] = [];
const check = (label: string, ok: boolean) => checks.push([label, ok]);
const near = (a: number | null, b: number, eps = 0.01) => a != null && Math.abs(a - b) <= eps;

// ─── Fixtures ──────────────────────────────────────────────

const mech = (over: Partial<MechanicsSummary> = {}): MechanicsSummary => ({
  firstShots: 20, firstShotsMoving: 4, firstShotHits: 6, hits: 30, headHits: 12,
  counterStrafes: 15, counterStrafeAvgMs: 120, ...over,
});

const aim = (over: Partial<AimSummary> = {}): AimSummary => ({
  duels: 20, duelsUnseen: 2,
  crosshairSamples: 10, crosshairAvgDeg: 9, crosshairMedianDeg: 8, crosshairBad: 2,
  reactionSamples: 10, reactionMedianMs: 320, ttdSamples: 8, ttdMedianMs: 600,
  sprays: 5, sprayBullets: 40, sprayHits: 10,
  flicks: 6, trackings: 4, preaims: 5, overflicks: 2,
  peeks: 10, peeksWon: 6, dryPeeks: 6, dryPeeksLost: 3,
  noiseEpisodes: 2, noiseCostly: 1, jumps: 4, jumpsNearEnemy: 1, airShots: 0,
  reloads: 6, badReloads: 1, reloadData: true, ...over,
});

const tactics = (over: Partial<TacticsSummary> = {}): TacticsSummary => ({
  rounds: 22, deaths: 15, tradedDeaths: 4, isolatedDeaths: 3, tradeChances: 6, tradesMade: 3,
  openingDuels: 6, openingWins: 3, anchorRounds: 10, sameSpotRounds: 6, forceRounds: 2, badForces: 1, ...over,
});

const utility = (over: Partial<UtilitySummary> = {}): UtilitySummary => ({
  smokes: 8, smokesVoid: 2, smokesEarly: 1, flashes: 10, flashesBlinding: 6, flashesFollowed: 3,
  flashEnemySec: 12, flashTeamSec: 3, teamFlashes: 1, hes: 4, heDamage: 60, molotovs: 3, molotovDamage: 30,
  nadeTeamDamage: 0, nadesNoEffect: 3, deaths: 15, deathsWithUtility: 5, unusedUtilityValue: 1500, inventoryData: true, ...over,
});

let seq = 0;
const match = (over: Partial<MatchInput> & { day: number; p?: Partial<MatchInput["player"]> }): MatchInput => {
  const { day, p, ...rest } = over;
  seq++;
  return {
    matchId: `m${String(seq).padStart(3, "0")}`,
    date: new Date(Date.UTC(2026, 8, day)).toISOString(),
    map: "de_mirage",
    scoreCT: 13,
    scoreT: 9,
    rounds: 22,
    player: {
      name: "gracz", team: "CT", kills: 18, deaths: 15, adr: 82, hltvRating: 1.12, hsPercent: 45,
      firstKills: 2, clutchWins: 0, ...p,
    },
    mech: mech(),
    aim: aim(),
    tactics: tactics(),
    utility: utility(),
    findings: { high: 2, medium: 3, low: 4 },
    ...rest,
  };
};

// ─── 1. Metric table ───────────────────────────────────────

const reportKeys = playerMetrics(mech(), aim(), tactics(), utility()).map((m) => m.key);
check(
  "every report metric is tracked over time",
  reportKeys.every((k) => PROGRESS_METRICS.some((d) => d.key === k && d.source === "report"))
);
check("progress metric keys are unique", new Set(PROGRESS_METRICS.map((d) => d.key)).size === PROGRESS_METRICS.length);
check(
  "core metrics have thresholds in their direction",
  PROGRESS_METRICS.filter((d) => d.source === "core").every((d) =>
    d.good != null && d.warn != null && (d.direction === "higher" ? d.good > d.warn : d.good < d.warn)
  )
);
check(
  "every default goal is a valid target",
  PROGRESS_METRICS.every((d) => d.goal == null || validTarget(d.key, d.goal))
);

// ─── 2. Per-match values and history ───────────────────────

const a = match({ day: 3, p: { team: "T" }, scoreCT: 13, scoreT: 9 });
const b = match({ day: 1, mech: null, aim: null, tactics: null, utility: null, findings: null });
const hist = buildHistory([a, b]);
check("history oldest first", hist[0].matchId === b.matchId && hist[1].matchId === a.matchId);
check("result from the player's final side (T lost 9:13)", matchResult(a).result === "L" && matchResult(a).own === 9);
check("CT won 13:9", hist[0].result === "W" && hist[0].own === 13);
check("rating and K/D", near(hist[1].values.rating.value, 1.12) && near(hist[1].values.kd.value, 1.2));
check("moving first shots = 4/20 = 20%", hist[1].values.moving_first.value === 20);
check("serious mistakes per 10 rounds = 2/22×10 ≈ 0.9", near(hist[1].values.serious.value, 0.9));
check("no stats → report metrics empty, not zero", hist[0].values.moving_first.value === null && hist[0].values.moving_first.status === "none");
check("findings never built → serious is null", hist[0].values.serious.value === null);
check("no deaths: K/D falls back to kills", buildHistory([match({ day: 5, p: { kills: 9, deaths: 0 } })])[0].values.kd.value === 9);

// ─── 3. Window aggregate ───────────────────────────────────

const small = [1, 2, 3].map((d) => match({ day: 10 + d, mech: mech({ firstShots: 3, firstShotsMoving: 1, firstShotHits: 1 }) }));
check("3 shots per match is too few on its own", buildHistory(small)[0].values.moving_first.status === "none");
const win = aggregateWindow(small);
check("summed 9 first shots are judged (3/9 = 33% → bad)", win.moving_first.value === 33 && win.moving_first.status === "bad" && win.moving_first.samples === 9);
const noisy = aggregateAim([aim({ noiseEpisodes: 2 }), aim({ noiseEpisodes: 6 })]);
check("noise is averaged per match, not summed", noisy?.noiseEpisodes === 4);
const med = aggregateAim([aim({ reactionMedianMs: 300, reactionSamples: 30 }), aim({ reactionMedianMs: 600, reactionSamples: 10 })]);
check("medians become a sample-weighted mean (375 ms)", near(med?.reactionMedianMs ?? null, 375));
check("reload counts only from matches with reload data", aggregateAim([aim({ badReloads: 4 }), aim({ reloadData: false, badReloads: 0 })])?.badReloads === 4);
const tw = aggregateTactics([tactics({ openingDuels: 2, openingWins: 2, badForces: 0 }), tactics({ openingDuels: 4, openingWins: 0, badForces: 2 })]);
check("tactics: opening duels summed (2/6), bad forces averaged per match", tw?.openingDuels === 6 && tw.openingWins === 2 && tw.badForces === 1);
const uw = aggregateUtility([utility({ flashes: 4, flashEnemySec: 8 }), utility({ flashes: 6, flashEnemySec: 2, inventoryData: false, unusedUtilityValue: 9999 })]);
check("utility: blind seconds per flash over the window, inventory only where known", uw?.flashes === 10 && uw.flashEnemySec === 10 && uw.unusedUtilityValue === 1500 && uw.inventoryData);
check("window judges utility per flash (1.0 s)", near(aggregateWindow([match({ day: 1, utility: utility({ flashes: 4, flashEnemySec: 8 }) }), match({ day: 2, utility: utility({ flashes: 6, flashEnemySec: 2 }) })]).flash_blind.value, 1));
check("strafe ms weighted by stops", near(aggregateWindow([match({ day: 1, mech: mech({ counterStrafes: 30, counterStrafeAvgMs: 100 }) }), match({ day: 2, mech: mech({ counterStrafes: 10, counterStrafeAvgMs: 200 }) })]).strafe.value, 125));
check("core window value is the mean", near(aggregateWindow([match({ day: 1, p: { adr: 70 } }), match({ day: 2, p: { adr: 90 } })]).adr.value, 80));
check("serious window: all highs over all rounds", near(aggregateWindow([match({ day: 1, rounds: 20, findings: { high: 4, medium: 0, low: 0 } }), match({ day: 2, rounds: 30, findings: { high: 1, medium: 0, low: 0 } })]).serious.value, 1));

// ─── 4. Trend ──────────────────────────────────────────────

const lowerDef = progressMetric("moving_first")!;
const higherDef = progressMetric("rating")!;
check("too few matches → no trend", computeTrend(lowerDef, [30, 20, 10]) === null && MIN_TREND_POINTS === 4);
check("lower is better: 30→10 is better", computeTrend(lowerDef, [30, 32, 28, 12, 10, 8])?.verdict === "better");
check("higher is better: rating dropping is worse", computeTrend(higherDef, [1.3, 1.25, 1.2, 0.9, 0.85, 0.8])?.verdict === "worse");
check("small change is flat", computeTrend(higherDef, [1.0, 1.0, 1.0, 1.0, 1.01, 1.02])?.verdict === "flat");
check("nulls are skipped", computeTrend(lowerDef, [30, null, 30, null, 10, 10])?.verdict === "better");
check("recent window is at most half the points", computeTrend(lowerDef, [40, 40, 10, 10])?.recent === 10);
check("delta formatting", formatDelta(lowerDef, -12) === "−12%" && formatDelta(higherDef, 0.05) === "+0.05");
check("value formatting", formatProgressValue(progressMetric("strafe")!, 118) === "118 ms" && formatProgressValue(lowerDef, null) === "–");

// ─── 5. Goals ──────────────────────────────────────────────

const goalMatches = [1, 2, 3, 4, 5, 6].map((d) =>
  match({ day: d, mech: mech({ firstShots: 20, firstShotsMoving: d <= 2 ? 10 : 2 }) })
);
const goalHist = buildHistory(goalMatches);
const g = evaluateGoal({ id: "g1", metric: "moving_first", target: 15, achievedAt: null, createdAt: "" }, goalMatches, goalHist)!;
check(`goal judged on last ${GOAL_WINDOW} matches (2+10+2+2+2 of 100 → 18%)`, g.current === 18 && !g.met);
check("goal hits count single matches on target", g.hits === 4 && g.counted === 5);
const g2 = evaluateGoal({ id: "g2", metric: "moving_first", target: 20, achievedAt: null, createdAt: "" }, goalMatches, goalHist)!;
check("met goal → newly achieved", g2.met && g2.newlyAchieved);
{
  // Four matches at 40%, one at 0% that pulls the average to the target: a lucky match, not a goal.
  const lucky = [...[1, 2].map((d) => match({ day: d, mech: mech({ firstShots: 20, firstShotsMoving: 8 }) })), match({ day: 3, mech: mech({ firstShots: 100, firstShotsMoving: 5 }) }), ...[4, 5].map((d) => match({ day: d, mech: mech({ firstShots: 20, firstShotsMoving: 8 }) }))];
  const one = evaluateGoal({ id: "g4", metric: "moving_first", target: 25, achievedAt: null, createdAt: "" }, lucky, buildHistory(lucky))!;
  check(`one lucky match: average ${one.current}% on goal, 1 of 5 matches → not reached, not stored`, meets("lower", one.current, 25) && one.hits === 1 && one.counted === 5 && !one.met && !one.newlyAchieved);
}
check("held: more than half of the matches", heldTarget(3, 5) && !heldTarget(2, 5) && !heldTarget(2, 4) && !heldTarget(0, 0));
check("on target: only the last five, matches without a value left out", (() => { const o = onTarget("lower", 10, [1, 1, 5, null, 20, 10, 11]); return o.hits === 2 && o.counted === 4; })());
const g3 = evaluateGoal({ id: "g3", metric: "moving_first", target: 20, achievedAt: "2026-09-01T00:00:00.000Z", createdAt: "" }, goalMatches, goalHist)!;
check("already recorded → not newly achieved", !g3.newlyAchieved);
check("unknown metric → no goal", evaluateGoal({ id: "x", metric: "nope", target: 1, achievedAt: null, createdAt: "" }, goalMatches, goalHist) === null);
check("meets() by direction", meets("lower", 10, 15) && !meets("lower", 16, 15) && meets("higher", 1.2, 1.1) && !meets("higher", null, 1));
check("target validation", validTarget("moving_first", 15) && !validTarget("moving_first", 140) && !validTarget("rating", -1) && !validTarget("rating", Number.NaN) && !validTarget("nope", 1));
const weak = aggregateWindow([1, 2, 3, 4, 5].map((d) => match({ day: d, p: { hltvRating: 0.8, adr: 60 }, mech: mech({ firstShotsMoving: 10 }) })));
const sugg = suggestGoals(weak, ["adr"]);
check("suggestions: worst first, skip existing goals, at most 3", sugg.length >= 2 && sugg.length <= 3 && !sugg.some((s) => s.metric === "adr") && weak[sugg[0].metric].status === "bad");
check("suggestions: never stricter than the pro median on screen", suggestGoals(weak, [], { adr: 65 }).find((s) => s.metric === "adr")?.target === 65);
check(`suggestions: a step from the value now, not the far end (${sugg.map((s) => `${s.metric} ${s.from} → ${s.target}`).join(", ")})`, sugg.every((s) => {
  const goal = longTermGoal(progressMetric(s.metric)!)!;
  return s.from === weak[s.metric].value && Math.abs(s.target - s.from) <= Math.abs(goal - s.from) + 1e-9;
}) && sugg.some((s) => s.metric === "moving_first" && s.target > longTermGoal(progressMetric("moving_first")!)!));
check("goal step: near → the goal, far → halfway, met → nothing", (() => {
  const adr = progressMetric("adr")!;
  return goalStep(adr, 76) === 80 && goalStep(adr, 60) === 70 && goalStep(adr, 85) === null && goalStep(adr, null) === 80;
})());
check("suggestions never offer a goal already met", sugg.every((s) => !meets(progressMetric(s.metric)!.direction, weak[s.metric].value, s.target)));

// ─── 6. Badges ─────────────────────────────────────────────

const R = BADGE_RULES;
const badgeMatches = [
  match({ day: 1, p: { hltvRating: 0.9 } }),
  match({ day: 2, p: { clutchWins: 2, hltvRating: 1.5 }, scoreCT: 13, scoreT: 5 }),
  match({ day: 3, mech: mech({ firstShots: 10, firstShotsMoving: 0 }), findings: { high: 0, medium: 1, low: 0 } }),
  match({ day: 4, p: { kills: 20, hsPercent: 65 } }),
];
const badges = computeBadges(badgeMatches, ["2026-09-20T00:00:00.000Z"]);
const badge = (k: string) => badges.find((x) => x.key === k)!;
check("every badge is computed", badges.length === BADGE_KEYS.length);
check("first analysis on the oldest match", badge("first_analysis").matchId === badgeMatches[0].matchId);
check("ten analyses locked at 4/10", !badge("ten_analyses").earned && near(badge("ten_analyses").progress, 0.4));
check("clutch king and MVP on day 2", badge("clutch_king").matchId === badgeMatches[1].matchId && badge("mvp").matchId === badgeMatches[1].matchId);
check("still shooter needs enough first shots (day 3)", badge("still_shooter").matchId === badgeMatches[2].matchId);
check("clean match: no high finding (day 3)", badge("clean_match").matchId === badgeMatches[2].matchId);
check("headhunter (day 4)", badge("headhunter").matchId === badgeMatches[3].matchId);
check("win streak of 3 (all CT 13:x wins in a row)", badge("win_streak").earned && badge("win_streak").matchId === badgeMatches[2].matchId && R.winStreak === 3);
check("goal reached from stored goal date", badge("goal_reached").earned && badge("goal_reached").earnedAt === "2026-09-20T00:00:00.000Z");
check("locked badges show progress below 1", badges.filter((x) => !x.earned).every((x) => x.progress >= 0 && x.progress < 1));
const improving = [
  ...[1, 2, 3, 4, 5].map((d) => match({ day: d, rounds: 20, findings: { high: 4, medium: 0, low: 0 } })),
  ...[6, 7, 8, 9, 10].map((d) => match({ day: d, rounds: 20, findings: { high: 2, medium: 0, low: 0 } })),
];
check("improver: serious mistakes halved over 5 matches", computeBadges(improving).find((x) => x.key === "improver")!.matchId === improving[9].matchId);
const wobbling = [9, 1, 8, 0, 7, 1, 6, 0, 5, 1].map((high, i) => match({ day: i + 1, rounds: 20, findings: { high, medium: 0, low: 0 } }));
check("improver: about half the mistakes, but inside the usual ups and downs → not earned", !computeBadges(wobbling).find((x) => x.key === "improver")!.earned);
check("no matches → nothing earned", computeBadges([]).every((x) => !x.earned));

// Goals never ask for more than a pro does in a normal match.
check("goal: a default stricter than the pro median is eased", longTermGoal({ key: "hs", direction: "higher", decimals: 0, goal: 40 }, null, { hs: 24 }) === 24);
check("goal: lower-is-better the same way", longTermGoal({ key: "unused_utility", direction: "lower", decimals: 0, goal: 150 }, null, { unused_utility: 210 }) === 210);
check("goal: no measured pro median → the default, never an estimate", longTermGoal({ key: "hs", direction: "higher", decimals: 0, goal: 40 }) === 40 && longTermGoal({ key: "hs", direction: "higher", decimals: 0, goal: 40 }, null, {}) === 40);
check("goal: an easier default stays", longTermGoal({ key: "crosshair", direction: "lower", decimals: 1, goal: 8 }) === 8);
check("goal: eased to the pro median the screens show", longTermGoal({ key: "crosshair", direction: "lower", decimals: 1, goal: 8 }, null, { crosshair: 12 }) === 12);
check("goal: the player's own goal wins", longTermGoal({ key: "hs", direction: "higher", decimals: 0, goal: 40 }, 33) === 33);

// ─── 7. Who the user is ────────────────────────────────────

const ap = (steamId: string, name: string, day: number) => ({ steamId, name, date: new Date(Date.UTC(2026, 8, day)).toISOString() });
const appearances = [
  ap("A", "me", 1), ap("B", "mate", 1), ap("A", "me2", 2), ap("C", "other", 2), ap("A", "me2", 3), ap("D", "faceitNick", 3),
];
check("linked Steam wins", resolvePlayer({ sessionSteamId: "C", appearances, totalMatches: 3 }).steamId === "C");
check("explicit pick wins over Steam", resolvePlayer({ requested: "B", sessionSteamId: "C", appearances, totalMatches: 3 }).how === "requested");
check("pick of a stranger is ignored", resolvePlayer({ requested: "Z", appearances, totalMatches: 3 }).steamId === "A");
check("FACEIT nickname matches an in-game name", resolvePlayer({ faceitNickname: "FaceitNick", appearances, totalMatches: 3 }).steamId === "D");
check("most frequent player (3 of 3)", resolvePlayer({ appearances, totalMatches: 3 }).how === "frequent");
check("candidates keep the latest name", resolvePlayer({ appearances, totalMatches: 3 }).candidates[0].name === "me2");
check("one match → ambiguous", resolvePlayer({ appearances: [ap("A", "x", 1), ap("B", "y", 1)], totalMatches: 1 }).steamId === null);
check("tie → ambiguous", resolvePlayer({ appearances: [ap("A", "x", 1), ap("B", "y", 1), ap("A", "x", 2), ap("B", "y", 2)], totalMatches: 2 }).how === "none");
check("own player: the default pick", isOwnPlayer({ appearances, totalMatches: 3 }));
check("own player: a teammate picked by hand isn't", !isOwnPlayer({ requested: "B", sessionSteamId: "A", appearances, totalMatches: 3 }));
check("own player: picking yourself by hand is", isOwnPlayer({ requested: "A", sessionSteamId: "A", appearances, totalMatches: 3 }));
check("own player: unknown user → nobody", !isOwnPlayer({ requested: "A", appearances: [ap("A", "x", 1), ap("B", "y", 1)], totalMatches: 1 }));
// Public screens (profile, friends) must never guess: a teammate's stats would show under the account's name.
check("confirmedOnly: no guess by frequency", resolvePlayer({ confirmedOnly: true, appearances, totalMatches: 3 }).steamId === null);
check("confirmedOnly: an explicit pick doesn't count", resolvePlayer({ confirmedOnly: true, requested: "B", appearances, totalMatches: 3 }).how === "none");
check("confirmedOnly: linked Steam works", resolvePlayer({ confirmedOnly: true, sessionSteamId: "C", appearances, totalMatches: 3 }).how === "steam");
const publicPick = (o: Partial<Parameters<typeof resolvePlayer>[0]>) =>
  resolvePlayer({ confirmedOnly: true, faceitNickname: "FaceitNick", appearances, totalMatches: 3, ...o }).steamId;
check("confirmedOnly: a nickname in one demo of three proves nothing", publicPick({}) === null);
check("confirmedOnly: FACEIT's line-ups confirm the nickname", publicPick({ faceitSteamIds: ["D", "B"] }) === "D");
check("confirmedOnly: a stranger with the nickname isn't in FACEIT's line-ups", publicPick({ faceitSteamIds: ["A"] }) === null);
check("confirmedOnly: the nickname in most demos works", publicPick({ faceitNickname: "me2" }) === "A");
check("confirmedOnly: linked Steam missing from the demos → nobody, whatever the nickname", publicPick({ sessionSteamId: "Z", faceitSteamIds: ["D"] }) === null);
check("the player in every FACEIT line-up", inEveryLineup([["A", "B"], [], ["C", "A"]])?.join() === "A" && inEveryLineup([[]]) === null);

// ─── 8. Sharing ────────────────────────────────────────────

const tok = newShareToken();
check("share token: 22 url-safe chars, random", isShareToken(tok) && tok !== newShareToken());
check("bad tokens rejected", !isShareToken("abc") && !isShareToken("../../etc/passwd/xxxxxx") && !isShareToken(null));
check(
  "replay ?round=: 1-999, default when absent, null when malformed (no NaN or Int overflow reaches Prisma)",
  parseRoundParam(null) === 1 && parseRoundParam("") === 1 && parseRoundParam("12") === 12 && parseRoundParam("999") === 999 &&
    parseRoundParam("0") === null && parseRoundParam("abc") === null && parseRoundParam("3abc") === null &&
    parseRoundParam("-1") === null && parseRoundParam("99999999999") === null && parseRoundParam("1e2") === null
);
check("slug normalised (Polish letters, spaces)", normalizeSlug("  Łukasz Żółw!! ") === "lukasz-zolw");
check("valid slugs", isValidSlug("lukasz-zolw") && isValidSlug("abc") && !isValidSlug("ab") && !isValidSlug("-abc") && !isValidSlug("a--b") && !isValidSlug("admin") && !isValidSlug("ABC"));
check("suggested slug is valid", isValidSlug(suggestSlug("Żółty Gracz", "ab12")) && isValidSlug(suggestSlug(null, "ab12")) && isValidSlug(suggestSlug("x", "ab12")));
// The address is public: made from the public name only, never from the FACEIT nickname.
check("suggested profile address: no FACEIT nickname", (() => {
  const calls = readFileSync("src/app/(dashboard)/settings/page.tsx", "utf8").match(/suggestSlug\([^;\n]*/g) ?? [];
  return calls.length === 1 && calls[0].startsWith("suggestSlug(user.name, slugSuffix())") && !/faceit/i.test(calls[0]);
})());
check(
  "an old address made from the nickname is pointed out, not changed",
  slugShowsNick("krzychu-fc-ab12", "Krzysztof", "Krzychu_FC") && slugShowsNick("krzychu-fc-ab12", null, "Krzychu_FC") &&
    !slugShowsNick("krzychu-fc-ab12", "krzychu_fc", "Krzychu_FC") && !slugShowsNick("krzysztof-ab12", "Krzysztof", "Krzychu_FC") &&
    !slugShowsNick(null, "Krzysztof", "Krzychu_FC") && !slugShowsNick("abc", "x", null)
);
check("paths", sharePath("t") === "/s/t" && profilePath("me") === "/u/me");
check("moment deep link", momentReplayPath("m1", { round: 4, tick: 1234.6, player: "7656" }) === "/replay/m1?round=4&tick=1235&player=7656");

// Public profile (/u/<slug>): consent first, then what it shows.
{
  const ALL: PublicProfileShow = { role: true, faceit: true, maps: true, clips: true };
  check(
    "profile consent: off by default, all or nothing when malformed",
    [null, undefined, "x", {}, { role: true }, { ...ALL, clips: "yes" }, { ...ALL, extra: true }].every(
      (x) => JSON.stringify(parsePublicProfileShow(x)) === JSON.stringify(SHOW_NOTHING)
    ) && parsePublicProfileShow({ ...ALL, faceit: false }).faceit === false && parsePublicProfileShow(ALL).clips
  );
  check("profile consent: a write needs all four switches", !publicProfileShowSchema.safeParse({ role: true }).success && publicProfileShowSchema.safeParse(ALL).success);

  const me = "76561198000000001";
  const token = "A".repeat(22);
  const highlight = { from: 1000, to: 1896, focus: 1500, kind: "clutch", clutch: 2, kills: 2, marks: [1500], follow: true, target: "76561198000000009" };
  const row = (over: Partial<ShareRowInput> = {}): ShareRowInput => ({
    token, matchId: "secret-match-1", kind: "clip", steamId: me, roundNumber: 4, revokedAt: null, clip: highlight, match: { map: "de_nuke" }, ...over,
  });
  const clips = publicClips([row()], me);
  check("profile clips: a live clip link of this player", clips.length === 1 && clips[0].token === token && clipLength(clips[0].clip) === "0:14");
  // What the page carries: neither the enemy's nor the player's own SteamID, nor the match. The browser asks for them on play.
  check("profile clips: no SteamID and no match id in the page's data", !/7656\d{13}|secret-match/.test(JSON.stringify(clips)));
  check("profile clips: the page's code never puts a SteamID or a match id in", !/steamId:|matchId:|\.steamId|\.matchId/.test(readFileSync("src/components/profile/profile-clips.tsx", "utf8")));
  check(
    "profile clips: the consent says that playing one hands over SteamIDs",
    [pl, en].every((m) => m.publicProfile.effectClips.includes("SteamID"))
  );
  check(
    "profile clips: never a revoked link, another player, a report, a moment or a mistake",
    publicClips(
      [
        row({ revokedAt: new Date() }),
        row({ steamId: "76561198000000002" }),
        row({ steamId: null }),
        row({ kind: "report" }),
        row({ kind: "moment" }),
        row({ clip: { ...highlight, kind: "finding", findingType: "untraded_death", severity: "high" } }),
        row({ clip: null }),
      ],
      me
    ).length === 0
  );
  check("profile clips: one card per highlight", publicClips([row(), row({ token: "B".repeat(22) }), row({ token: "C".repeat(22), roundNumber: 5 })], me).length === 2);

  const mapsOf = goalMatches.map((m, i) => ({ ...m, matchId: `secret-match-${i}`, map: i % 3 === 0 ? "de_nuke" : "de_mirage" }));
  const nuke = topMaps(mapsOf).find((m) => m.map === "de_nuke");
  check(
    "profile maps: most played first, won out of played",
    topMaps(mapsOf)[0].map === "de_mirage" && nuke?.played === mapsOf.filter((m) => m.map === "de_nuke").length && nuke.wins <= nuke.played && topMaps(mapsOf, 1).length === 1
  );

  const ids = ["m5", "m4", "m3", "m2", "m1"];
  const rows = (side: string, roles: string[]) => roles.map((role, i) => ({ matchId: ids[i], side, role }));
  const none = { corrected: [], usual: null, matchIds: ids };
  check(
    "profile role: most common per side, null below the minimum",
    publicRoles({ ...none, detected: [...rows("T", ["lurk", "entry", "entry"]), ...rows("CT", ["anchor", "anchor"])] }).T === "entry" &&
      MIN_ROLE_MATCHES === 3 && publicRoles({ ...none, detected: rows("CT", ["anchor", "anchor"]) }).CT === null
  );
  check(
    "profile role: the player's corrections win over detection",
    publicRoles({ ...none, detected: rows("T", ["entry", "entry", "entry"]), corrected: rows("T", ["lurk", "lurk"]) }).T === "lurk" &&
      publicRoles({ ...none, detected: rows("T", ["entry", "entry", "entry"]), usual: { T: "support" } }).T === "support" &&
      publicRoles({ ...none, detected: rows("T", ["anchor", "anchor", "anchor"]) }).T === null
  );
  check(
    "profile role: AWP on both sides is one tag",
    profileRoleList({ T: "awp", CT: "awp" }).length === 1 && profileRoleList({ T: "entry", CT: "anchor" }).length === 2 && profileRoleList({ T: null, CT: null }).length === 0
  );

  const input = {
    slug: "me",
    user: { name: "Łukasz", image: null, faceitNickname: "lukasz_fc", locale: "en" },
    analyses: 30,
    matches: mapsOf,
    goalsAchieved: ["2026-09-01T00:00:00.000Z"],
    roles: { T: "entry" as const, CT: "anchor" as const },
    faceitLevel: 7,
    clips,
  };
  const hidden = buildPublicProfile({ ...input, show: SHOW_NOTHING });
  const hiddenJson = JSON.stringify(hidden);
  check(
    "profile without consent: no role, level, map or clip anywhere, even when passed in",
    !/de_|entry|anchor|secret-match|AAAA|lukasz_fc/.test(hiddenJson) && hidden.mapMatches === 0 && hidden.faceitLevel === null && hidden.maps.length === 0 && hidden.clips.length === 0
  );
  const shown = buildPublicProfile({ ...input, show: ALL });
  check("profile with consent: role, level, maps and clips", shown.roles.T === "entry" && shown.faceitLevel === 7 && shown.maps.length > 0 && shown.clips.length === 1 && shown.matches[0].map != null);
  check("profile: each switch opens only its own part", (() => {
    const only = buildPublicProfile({ ...input, show: { ...SHOW_NOTHING, faceit: true } });
    return only.faceitLevel === 7 && only.faceitNickname === "lukasz_fc" && only.roles.T === null && only.maps.length === 0 && only.clips.length === 0;
  })());
  check(
    "profile: no verdicts, trends, locked badges, match ids or SteamIDs",
    !/"status"|"verdict"|"trend"|"serious"|"moving_first"/.test(JSON.stringify(shown)) &&
      shown.badges.every((b) => b.earned && b.matchId === null) &&
      !/secret-match|7656\d{13}/.test(JSON.stringify(shown))
  );
  check(
    "profile: card, results and list are the same last matches",
    shown.stats.matches === shown.results.length && shown.matches.length === shown.results.length && shown.results.at(-1) === shown.matches[0].result &&
      shown.stats.rating === shown.form.find((f) => f.key === "rating")?.value
  );
  check("profile aim: a rate from too few tries is marked, the scoreboard never is", (() => {
    const p = buildPublicProfile({ ...input, show: SHOW_NOTHING, matches: [match({ day: 1, mech: mech({ firstShots: 2, firstShotsMoving: 1, firstShotHits: 1 }) })] });
    const enough = (key: string) => p.form.find((f) => f.key === key)?.enough;
    return enough("first_bullet") === false && enough("rating") === true && enough("kill_hs") === true && shown.form.every((f) => f.enough);
  })());
  check(
    "profile matches: bars start at 0.50, full at 1.60 or the best one shown",
    near(ratingShare(1.05, [1.05]), 0.5) && ratingShare(0.4, []) === 0 && ratingShare(null, []) === 0 && ratingShare(1.6, [1.6]) === 1 && ratingShare(2, [2, 1]) === 1
  );
  check("profile: lime only for a rating shown as 1.00 or more", strongRating(1) && strongRating(0.996) && !strongRating(0.994) && !strongRating(0.85) && !strongRating(null));
  check("profile: no matches yet", buildPublicProfile({ ...input, show: ALL, matches: [], analyses: 0, goalsAchieved: [], clips: [] }).form.length === 0);
  check("profile: a nameless account never falls back to its FACEIT nickname without consent", (() => {
    const nameless = { ...input, user: { ...input.user, name: " " }, matches: mapsOf.map((m) => ({ ...m, player: { ...m.player, name: "Lukasz_FC" } })) };
    const name = (faceit: boolean) => buildPublicProfile({ ...nameless, show: { ...ALL, faceit } }).name;
    const other = buildPublicProfile({ ...nameless, user: { ...nameless.user, faceitNickname: "ktos" }, show: SHOW_NOTHING }).name;
    return name(false) === "me" && name(true) === "Lukasz_FC" && other === "Lukasz_FC";
  })());
  check("profile: the owner's language, Polish when unknown", shown.locale === "en" && buildPublicProfile({ ...input, user: { ...input.user, locale: "xx" }, show: ALL }).locale === "pl");
  check("profile image: limited per IP", RATE_RULES.profileImage.max >= 60 && /rateLimit\("profileImage", clientIp\(/.test(readFileSync("src/app/u/[slug]/opengraph-image.tsx", "utf8")));
  check("profile maps: say how many matches they count", shown.mapMatches === mapsOf.length);
  check("profile: maps and badges look at every match, the card only at the latest", (() => {
    const old = mapsOf.map((m, i) => ({ ...m, matchId: `old-${i}`, map: "de_train", player: { ...m.player, hltvRating: 2 }, aim: null, tactics: null, utility: null }));
    const p = buildPublicProfile({ ...input, show: ALL, log: [...old, ...mapsOf] });
    return p.mapMatches === 2 * mapsOf.length && p.maps[0].map === "de_train" && p.badges.some((b) => b.key === "mvp") && !shown.badges.some((b) => b.key === "mvp") &&
      p.stats.rating === shown.stats.rating && p.matches.every((m) => m.map !== "de_train");
  })());
  check("profile badges: hardest first, the first analysis last", (() => {
    const keys = shown.badges.map((b) => b.key);
    return keys.length > 2 && keys.at(-1) === "first_analysis" && keys.at(-2) === "goal_reached";
  })());
  check("profile: impossible FACEIT level dropped", buildPublicProfile({ ...input, show: ALL, faceitLevel: 15500 }).faceitLevel === null);
  check("profile: initials", initials("Gracz testowy") === "GT" && initials("krzychu") === "KR" && initials("___") === "?" && initials("Żółty-lis") === "ŻL");
}
const cfg = { posX: -3230, posY: 1713, scale: 5, width: 1024, height: 1024, radarImage: "" };
const w2c = makeWorldToCanvas(cfg);
const c2w = makeCanvasToWorld(cfg);
const rt = c2w(w2c(512.5, -800).x, w2c(512.5, -800).y);
const rt0 = makeCanvasToWorld(null)(makeWorldToCanvas(null)(100, 200).x, makeWorldToCanvas(null)(100, 200).y);
check("canvas ↔ world round trip (map config and fallback)", near(rt.x, 512.5) && near(rt.y, -800) && near(rt0.x, 100) && near(rt0.y, 200));

// ─── 9. Copy ───────────────────────────────────────────────

check("PL/EN label for every progress metric", PROGRESS_METRICS.every((d) => d.key in pl.progressMetrics && d.key in en.progressMetrics));
check("PL/EN title and description for every badge", BADGE_KEYS.every((k) => pl.badges[k]?.title && en.badges[k]?.desc));

// ─── 10. Last five matches against the five before ─────────
{
  const compare = (list: MatchInput[]) => compareForm(list, buildHistory(list));
  // `moving` = share of first shots while moving, one number per match.
  const shots = (moving: number[], n = 20) => moving.map((x, i) => match({ day: i + 1, mech: mech({ firstShots: n, firstShotsMoving: x }) }));
  const of = (moving: number[], key = "moving_first", n = 20) => compare(shots(moving, n)).get(key)!;

  const better = of([10, 9, 11, 10, 10, 5, 4, 6, 5, 5]);
  check("compare: 50% before, 25% now, lower is better", better.before.value === 50 && better.now.value === 25 && better.change === "better");
  check("compare: the other way round is worse", of([5, 4, 6, 5, 5, 10, 9, 11, 10, 10]).change === "worse");
  check("compare: higher is better too", compare([0.8, 0.82, 0.79, 0.8, 0.81, 1.1, 1.12, 1.09, 1.1, 1.11].map((r, i) => match({ day: i + 1, p: { hltvRating: r } }))).get("rating")!.change === "better");
  check("compare: only the last ten matches count", of([20, 20, 20, 10, 9, 11, 10, 10, 5, 4, 6, 5, 5]).before.value === 50);
  check(
    "compare: raw counts are summed, not averaged per match (2/40 + 9/10 ×2 …)",
    (() => {
      const list = [...shots([4, 4, 4, 4, 4]), ...[[40, 2], [10, 9], [10, 9], [20, 4], [20, 4]].map(([f, m], i) => match({ day: 20 + i, mech: mech({ firstShots: f, firstShotsMoving: m }) }))];
      return compare(list).get("moving_first")!.now.value === 28;
    })()
  );
  check("compare: a change inside the usual match-to-match noise is a swing, neither better nor worse", of([2, 10, 4, 12, 3, 9, 3, 12, 4, 6]).change === "swing" && of([9, 3, 12, 4, 6, 2, 10, 4, 12, 3]).change === "swing");
  check("compare: big swings around the same average are no change", of([2, 10, 4, 12, 3, 10, 2, 12, 4, 3]).change === "flat");
  {
    // Same player, same form, bell-shaped matches: how often is there a verdict by chance? Seeded, so always the same draw.
    let seed = 7;
    const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const bell = () => 1 + 0.2 * Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
    const runs = 3000;
    let alarms = 0;
    for (let k = 0; k < runs; k++) {
      const c = compareCounts(Array.from({ length: 2 * GOAL_WINDOW }, () => 10 * bell())).change;
      if (c === "better" || c === "worse") alarms++;
    }
    check(`compare: chance alone gives a goal of the week a verdict about 1 time in 20 (${((alarms / runs) * 100).toFixed(1)}%)`, alarms / runs < 0.065);
  }
  {
    // The whole list of metrics: a player whose form never changes, every number drawn anew per match.
    let seed = 5;
    const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const bell = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
    const around = (mean: number, sd: number) => Math.max(0, mean + sd * bell());
    const some = (mean: number, sd: number) => Math.max(1, Math.round(around(mean, sd)));
    /** How many of `n` tries: the match's own form, then luck. */
    const of = (n: number, share: number) => { const p = Math.min(1, around(share, 0.05)); return Array.from({ length: n }, rnd).filter((x) => x < p).length; };
    const draw = (day: number) => {
      const [firstShots, hits, crosshairSamples, sprayBullets, peeks, dryPeeks, deaths, tradeChances, openingDuels, flashes, hes, molotovs] = [40, 45, 25, 70, 14, 8, 15, 6, 5, 9, 4, 3].map((n) => some(n, n * 0.25));
      return match({
        day,
        p: { kills: some(17, 5), deaths, adr: around(78, 15), hltvRating: around(1.05, 0.22), hsPercent: around(45, 10) },
        mech: mech({ firstShots, firstShotsMoving: of(firstShots, 0.25), firstShotHits: of(firstShots, 0.32), hits, headHits: of(hits, 0.28), counterStrafes: some(18, 5), counterStrafeAvgMs: around(115, 15) }),
        aim: aim({ crosshairSamples, crosshairAvgDeg: around(9.5, 2), crosshairMedianDeg: around(8.5, 2), crosshairBad: of(crosshairSamples, 0.2), reactionMedianMs: around(400, 60), ttdMedianMs: around(620, 80), sprayBullets, sprayHits: of(sprayBullets, 0.25), peeks, peeksWon: of(peeks, 0.5), dryPeeks, dryPeeksLost: of(dryPeeks, 0.5), jumpsNearEnemy: some(1.5, 1), badReloads: some(1.5, 1) }),
        tactics: tactics({ deaths, tradedDeaths: of(deaths, 0.35), isolatedDeaths: of(deaths, 0.2), tradeChances, tradesMade: of(tradeChances, 0.4), openingDuels, openingWins: of(openingDuels, 0.5) }),
        utility: utility({ flashes, flashesBlinding: of(flashes, 0.6), flashesFollowed: of(flashes, 0.3), flashEnemySec: around(12, 4), hes, heDamage: around(60, 25), molotovs, molotovDamage: around(35, 18), deaths, deathsWithUtility: of(deaths, 0.3), unusedUtilityValue: around(1500, 500) }),
        findings: { high: some(3, 1.6), medium: 3, low: 3 },
      });
    };
    const runs = 400;
    let [verdicts, judged, clean, earned] = [0, 0, 0, 0];
    for (let k = 0; k < runs; k++) {
      const list = Array.from({ length: 20 }, (_, i) => draw(i + 1));
      const all = [...compare(list).values()].flatMap((c) => c.change ?? []);
      const wrong = all.filter((c) => c === "better" || c === "worse").length;
      verdicts += wrong;
      judged += all.length;
      if (wrong === 0) clean++;
      if (computeBadges(list).find((b) => b.key === "improver")!.earned) earned++;
    }
    const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
    check(
      `metric list: chance alone moves ${pct(verdicts / judged)} of ${judged / runs} metrics (${(verdicts / runs).toFixed(2)} a list, ${pct(clean / runs)} of lists show none)`,
      verdicts / judged < 0.03 && judged / runs > 15
    );
    check(`improver badge: chance alone earns it within 20 matches in ${pct(earned / runs)} of players`, earned / runs < 0.1);
  }
  check("compare: identical form is flat", of([5, 5, 5, 5, 5, 5, 5, 5, 5, 5]).change === "flat");
  check("compare: a one-point change of a steady 50% is flat", compare([50, 50, 50, 50, 50, 51, 51, 51, 51, 51].map((h, i) => match({ day: i + 1, p: { hsPercent: h } }))).get("kill_hs")!.change === "flat");

  const seven = of([10, 10, 5, 5, 5, 5, 5]);
  check("compare: 2 matches before → no verdict", MIN_COMPARE_MATCHES === 3 && !seven.before.enough && seven.now.enough && seven.change === null);
  check(`compare: verdicts start at ${COMPARE_FROM_MATCHES} matches`, COMPARE_FROM_MATCHES === 8 && of([10, 9, 11, 5, 5, 4, 6, 5]).change === "better");
  check("compare: one match → nothing judged", (() => { const f = of([10]); return f.before.value === null && !f.now.enough && f.change === null; })());
  check("compare: too few tries → no verdict", !of([0, 0, 0, 0, 0, 1, 0, 0, 0, 0], "moving_first", 0).now.enough && of([1, 0, 0, 0, 0, 0, 0, 0, 0, 0], "moving_first", 1).change !== null);
  const gaps = shots([10, 9, 11, 10, 10, 5, 4, 6, 5, 5]).map((m, i) => (i >= 7 ? { ...m, mech: null } : m));
  check("compare: matches without the stat don't count as matches", !compare(gaps).get("moving_first")!.now.enough);
  check("compare: no matches at all", compare([]).get("rating")!.change === null);

  const form = (before: number | null, now: number | null, change: FormChange["change"], enough = true): FormChange => ({
    before: { value: before, enough: enough && before != null },
    now: { value: now, enough: enough && now != null },
    change,
  });
  const held = { hits: 3, counted: 5 };
  const lucky = { hits: 2, counted: 5 };
  check("goal verdict: reached = average on goal and most matches too, whatever the direction", goalVerdict("lower", 15, form(10, 14, "worse"), held) === "met" && goalVerdict("lower", 15, form(30, 14, "better"), held) === "met");
  check("goal verdict: average on goal thanks to 2 matches of 5 is not reached", (["better", "worse", "swing", "flat", null] as const).every((c) => goalVerdict("lower", 15, form(30, 14, c), lucky) === "onAverage"));
  check("goal verdict: most matches on goal but not the average is not reached", goalVerdict("lower", 15, form(30, 16, "better"), held) === "closer");
  check("goal verdict: closer / worse / no change", goalVerdict("lower", 15, form(30, 20, "better"), held) === "closer" && goalVerdict("lower", 15, form(20, 30, "worse"), held) === "worse" && goalVerdict("lower", 15, form(20, 20, "flat"), held) === "flat");
  check("goal verdict: reached without earlier matches, never on too little data", goalVerdict("lower", 15, form(null, 14, null), held) === "met" && goalVerdict("lower", 15, form(10, 14, null, false), held) === "few" && goalVerdict("lower", 15, form(null, 20, null), held) === "alone");

  check("goal verdict: big swings keep their own word", goalVerdict("lower", 15, form(30, 20, "swing"), held) === "swing");
  check("arrow: down but still on goal is not an alarm", changeKey("lower", 15, form(10, 14, "worse")) === "worseMet" && changeKey("lower", 15, form(10, 16, "worse")) === "worse" && changeKey("lower", null, form(10, 14, "worse")) === "worse");
  check("arrow: nothing earlier is not too little data", changeKey("lower", 15, form(null, 20, null)) === "alone" && changeKey("lower", 15, form(null, 20, null, false)) === "few");

  // A goal of the week: from the plan's start (the matches before Monday) to the last five.
  const lower = { direction: "lower" as const, decimals: 0 };
  const side = (value: number, enough = true) => ({ value, enough });
  const steady = [40, 42, 38, 41, 39];
  const ofWeek = (values: number[], played: number, start: number | null = 40) =>
    compareWeek(lower, start, side(values.slice(-GOAL_WINDOW).reduce((s, v) => s + v, 0) / GOAL_WINDOW), values, played);
  check("week goal: no match this week → no 'before', nothing judged", (() => { const f = ofWeek(steady, 0); return f.before.value === null && !f.before.enough && f.change === null && f.now.value === 40; })());
  check("week goal: 'before' is the plan's own start", ofWeek([...steady, 20, 21, 19, 20, 20], 5, 37).before.value === 37 && ofWeek([...steady, 20, 21, 19, 20, 20], 5).change === "better");
  check("week goal: no start → nothing to compare with", (() => { const f = ofWeek([40, 20], 1, null); return !f.before.enough && f.change === null; })());
  check("week goal: one match can already count when it is far off", ofWeek([...steady, 10], 1).change === "better" && ofWeek([...steady, 70], 1).change === "worse");
  check("week goal: … but not inside the usual spread", ofWeek([30, 50, 25, 55, 40, 10], 1).change === "swing");
  check("week goal: eight matches this week, only two older ones left in the list", ofWeek([41, 39, 21, 20, 19, 20, 21, 20, 19, 20], 8).change === "better");
  check("week goal: three matches at 100% and one at 0% are too few tries, not a change", (() => {
    const f = compareWeek(lower, 100, side(75), [100, 100, 100, 0], 1);
    return f.change !== "better" && compareWeek(lower, 100, side(80), [100, 100, 100, 100, 100], 2).change === null && compareWeek(lower, 40, side(33), [...steady, 5], 1, true).change === null &&
      goalVerdict("lower", 15, compareWeek(lower, 40, side(33), [...steady, 5], 1, true), { hits: 0, counted: 5 }) === "few";
  })());
  check("week goal: the same count in every match, then one better match, is no change yet", compareWeek(lower, 2, side(1.6), [2, 2, 2, 2, 2, 0], 1).change === null && compareWeek(lower, 2, side(0.8), [2, 2, 2, 2, 2, 0, 0, 0], 3).change === "better");
  check("a goal needs at least 3 judged matches", !heldTarget(1, 1) && !heldTarget(2, 2) && heldTarget(2, 3) && goalVerdict("lower", 15, { before: side(30), now: side(10), change: "better" }, { hits: 1, counted: 1 }) === "few");
  check("on target: a match with too few tries is not one on target", (() => {
    const few = shots([0, 0, 0, 0, 0], 1);
    const def = progressMetric("moving_first")!;
    return judgedPerMatch(def, few, buildHistory(few)).every((v) => v === null) && evaluateGoal({ id: "g", metric: "moving_first", target: 5, achievedAt: null, createdAt: "" }, few, buildHistory(few))?.met === false;
  })());
  check("week goal: too few tries now → no verdict", compareWeek(lower, 40, side(20, false), [...steady, 20], 1).change === null);
  {
    let seed = 11;
    const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const bell = () => 50 + 10 * Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
    const alarm = (played: number) => {
      let n = 0;
      for (let k = 0; k < 3000; k++) {
        const values = Array.from({ length: GOAL_WINDOW + played }, bell);
        const mean = (xs: number[]) => xs.reduce((s, v) => s + v, 0) / xs.length;
        const c = compareWeek(lower, mean(values.slice(0, GOAL_WINDOW)), side(mean(values.slice(-GOAL_WINDOW))), values, played).change;
        if (c === "better" || c === "worse") n++;
      }
      return n / 3000;
    };
    const rates = [1, 2, 3, 5].map(alarm);
    check(`week goal: chance alone gives a verdict at most about 1 time in 14, also early in the week (${rates.map((r) => (r * 100).toFixed(0)).join(" / ")}%)`, rates.every((r) => r < 0.075));
  }
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  check("chart: the last five against the five before", same(lastFiveSpan(10), { before: [0, 5], now: [5, 10], split: 5 }) && same(lastFiveSpan(30), { before: [20, 25], now: [25, 30], split: 25 }) && same(lastFiveSpan(4), { before: null, now: [0, 4], split: null }));
  check(
    "chart: a goal of the week splits on Monday, and not at all before its first match",
    same(weekSpan(10, 2), { before: [3, 8], now: [5, 10], split: 8 }) && same(weekSpan(10, 8), { before: [0, 2], now: [5, 10], split: 2 }) &&
      same(weekSpan(10, 0), { before: null, now: [5, 10], split: null }) && same(weekSpan(10, 10), { before: null, now: [5, 10], split: null })
  );
  check("chart axis: 1.00–1.03 takes a small part of the height, a real change keeps it all", (() => {
    const [lo, hi] = axisRange([1, 1.03, 1.01]);
    return near((hi - lo) / 1.03, 0.25) && lo < 1 && hi > 1.03 && same(axisRange([0.6, 1.4]), [0.6, 1.4]) && same(axisRange([0, 0]), [0, 0]);
  })());

  const fewer = compareCounts([4, 4, 5, 4, 4, 2, 1, 2, 2, 1]);
  check("counts: mistakes per match, fewer is better", fewer.before.value === 4.2 && fewer.now.value === 1.6 && fewer.change === "better");
  check("counts: matches never analysed don't count", compareCounts([4, null, null, null, 4, 2, 1, 2, 2, 1]).change === null && compareCounts([null, null, 2, 1, null]).now.enough === false);

  const day = (d: number, ...items: Array<["drill" | "match", string | null]>) => ({
    day: d,
    minutes: 0,
    items: items.map(([kind, focus]) => (kind === "drill" ? { kind, drill: "aim_botz_tap" as const, focus, minutes: 10 } : { kind, focus, minutes: 40 })),
  });
  const plan = {
    focuses: [{ type: "moving_shot", metric: { metric: "moving_first" } }, { type: "death_with_money", metric: null }, { type: "crosshair", metric: { metric: "crosshair" } }],
    days: [
      day(0, ["drill", null], ["drill", "moving_shot"]),
      day(1, ["drill", "death_with_money"], ["match", "death_with_money"]),
      day(2, ["drill", "moving_shot"]),
      day(3, ["drill", null], ["match", "crosshair"]),
      day(4),
    ],
  };
  check("practice day: today, else the next one", practiceDay(plan, "moving_first", 0) === 0 && practiceDay(plan, "moving_first", 1) === 2);
  check("practice day: past the last one wraps to Monday", practiceDay(plan, "moving_first", 5) === 0);
  check("practice day: goals without a metric go by finding type", practiceDay(plan, "death_with_money", 4) === 1);
  check("practice day: a match with the goal in mind when no drill trains it, else none", practiceDay(plan, "crosshair", 0) === 3 && practiceDay(plan, "adr", 0) === null);

  const ordered = (direction: "lower" | "higher", target: number, worse: number, nearer: number, past: number) => {
    const at = trackScale(direction, target, [worse, nearer, past]);
    return at(worse) < at(nearer) && at(nearer) < TRACK_TARGET && at(target) === TRACK_TARGET && at(past) > TRACK_TARGET && at(worse) >= 0 && at(past) <= 100;
  };
  check("track: right is better, the goal always in one place", ordered("lower", 15, 40, 20, 5) && ordered("higher", 50, 10, 40, 90));
  check("track: almost there looks almost there", trackScale("lower", 15, [15.5, 16])(16) > 60);
  check("track: goal of 0 and missing values", trackScale("lower", 0, [2, null])(0) === TRACK_TARGET && trackScale("lower", 0, [null, 0])(0) === TRACK_TARGET);

  const words = [pl, en].map((m) => m.trening.postep as Record<string, unknown>);
  check("PL/EN word for every goal verdict", words.every((w) => GOAL_VERDICTS.every((v) => typeof w[v] === "string") && CHANGE_KEYS.every((v) => typeof w[v] === "string")));
}

// ─── Share access: a moment/clip link only reads its round ───
{
  const access = (round: number | null): MatchAccess => ({ ownerId: null, round, shareId: "s", uploaderId: "u" });
  check("report/owner access reads every round", roundAllowed(access(null), 1) && roundAllowed(access(null), 30));
  check("moment link reads only its round", roundAllowed(access(7), 7) && !roundAllowed(access(7), 8));
  // getMatchAccess maps a moment link without a round to -1: nothing readable.
  check("moment link without a round reads nothing", !roundAllowed(access(-1), 1) && !roundAllowed(access(-1), 0));
}

// ─── Report ────────────────────────────────────────────────

// Players list
{
  const row = (steamId: string, over: Partial<PlayerRow> = {}): PlayerRow => ({
    steamId, name: steamId, kills: 10, deaths: 10, adr: 70, hltvRating: 1, hsPercent: 50, firstKills: 1, firstDeaths: 2, ...over,
  });
  const regular = Array.from({ length: MIN_RANKED_MATCHES }, (_, i) => row("regular", { name: `nick${i}`, firstKills: i }));
  const list = listPlayers([...regular, row("one-good-match", { hltvRating: 2 })]);
  check("players: one good match doesn't top the ranking", list.map((p) => p.steamId).join() === "regular,one-good-match" && !list[1].ranked);
  check("players: latest nickname, first kills per match", list[0].name === `nick${MIN_RANKED_MATCHES - 1}` && list[0].firstKills === 1);
  const [hs] = listPlayers([row("a", { kills: 1, hsPercent: 100 }), row("a", { kills: 19, hsPercent: 0 })]);
  check("players: HS% weighs kills, not matches", hs.hs === 5);
  check("players: no kills, no deaths", listPlayers([row("a", { kills: 0, deaths: 0 })])[0].hs === 0);
}

let failed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  if (!ok) failed++;
}
console.log(`\n${checks.length - failed}/${checks.length} passed`);
if (failed > 0) process.exit(1);
