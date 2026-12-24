/**
 * Regression test for the AI coach (S15).
 * Run: npm run test:coach
 *
 * Checks:
 * 1. English catalog: every finding type and category, same numbers as Polish,
 * 2. drill library: every finding type has a drill, texts in PL/EN, map names,
 * 3. learning the order of advice from ratings (smoothing, bounds, re-rank),
 * 4. weekly targets and the week's Monday (Europe/Warsaw),
 * 5. weekly plan: focuses, targets, drills, examples, schedule, determinism,
 * 6. "no invented facts": numbers in AI text must come from the facts,
 * 7. facts sent to the AI and the standard text / merge with AI text,
 * 8. PL/EN copy of the coach screens,
 * 9. short advice (≤ 10 words, every finding type) and the preview of a moment.
 *
 * No demo file, database or API key required — everything here is pure.
 */
import { CATEGORIES, FINDING_TYPES, FINDING_TYPE_KEYS, findingDef } from "@/lib/findings/catalog";
import { buildReport, type AimSummary, type MechanicsSummary, type TacticsSummary, type UtilitySummary } from "@/lib/findings/report";
import type { FindingView } from "@/lib/findings/view";
import type { MatchInput } from "@/lib/progress/metrics";
import { progressMetric } from "@/lib/progress/metrics";
import { CATEGORIES_EN, FINDING_TYPES_EN } from "@/lib/coach/catalog-en";
import { findingCopy } from "@/lib/coach/copy";
import { DRILLS, DRILL_IDS, drillText, drillsFor, workshopUrl } from "@/lib/coach/drills";
import { MAX_WEIGHT, MIN_WEIGHT, feedbackWeights, rerank, smoothedRate } from "@/lib/coach/ranking";
import {
  FOCUS_COUNT,
  PLAN_VERSION,
  buildSchedule,
  buildTrainingPlan,
  mainMap,
  pickFocuses,
  weekStartOf,
  weeklyTarget,
  type PlanFinding,
} from "@/lib/coach/plan";
import { factNumbers, isGrounded, numbersIn, ungroundedNumbers } from "@/lib/coach/grounding";
import { matchFacts, planFacts } from "@/lib/coach/facts";
import { SHORT_ADVICE, SHORT_WHY, shortAdvice, shortWhy } from "@/lib/coach/short-advice";
import { ADVICE_MAX_WORDS, WHY_MAX_WORDS, wordCount } from "@/lib/coach/words";
import { frameAt, momentPicture, orderMoments, pictureCrop, type PictureInput } from "@/components/training/advice-moment";
import { barScale, furtherGoal, usefulPro, worthBars } from "@/components/training/advice-numbers";
import { joinList, mergeMatchText, mergePlanText, rulesMatchText, rulesPlanText } from "@/lib/coach/text";
import { groundMatchText, groundPlanText } from "@/lib/coach/ai";
import { createT } from "@/lib/i18n/translate";
import { pl } from "@/lib/i18n/messages/pl";
import { en } from "@/lib/i18n/messages/en";

const checks: [string, boolean][] = [];
const check = (label: string, ok: boolean) => checks.push([label, ok]);
const sorted = (xs: string[]) => [...xs].sort();
const sameNumbers = (a: string, b: string) => JSON.stringify(sorted(numbersIn(a))) === JSON.stringify(sorted(numbersIn(b)));

// ─── 1. English catalog ────────────────────────────────────

check("EN catalog has every finding type", FINDING_TYPE_KEYS.every((k) => k in FINDING_TYPES_EN));
check(
  "EN catalog entries are complete",
  Object.values(FINDING_TYPES_EN).every((c) => c.label && c.title && c.why && c.advice && c.drill && c.pro)
);
check("EN catalog has every category", CATEGORIES.every((c) => CATEGORIES_EN[c.key]?.label && CATEGORIES_EN[c.key]?.description));
const numberMismatch = FINDING_TYPE_KEYS.filter((k) => {
  const p = FINDING_TYPES[k];
  const e = FINDING_TYPES_EN[k];
  return !(sameNumbers(p.why, e.why) && sameNumbers(p.advice, e.advice) && sameNumbers(p.drill, e.drill) && sameNumbers(p.pro, e.pro));
});
if (numberMismatch.length > 0) console.log("  number mismatch PL/EN:", numberMismatch.join(", "));
check("EN catalog keeps every number of the Polish text", numberMismatch.length === 0);
check("findingCopy: PL from the catalog", findingCopy("moving_shot", "pl").title === FINDING_TYPES.moving_shot.title);
check("findingCopy: EN from catalog-en", findingCopy("moving_shot", "en").title === FINDING_TYPES_EN.moving_shot.title);
check("findingCopy: unknown type falls back", findingCopy("nope", "en").title === "nope");

// ─── 2. Drill library ──────────────────────────────────────

check("quiet-contact drill only answers noise and jumps", FINDING_TYPE_KEYS.every((k) => k === "noise" || k === "jump" || !drillsFor(k).some((d) => d.id === "walk_discipline")));
const noDrill = FINDING_TYPE_KEYS.filter((k) => drillsFor(k).length === 0);
if (noDrill.length > 0) console.log("  types without a drill:", noDrill.join(", "));
check("every finding type has at least one drill", noDrill.length === 0);
check("drill ids match their keys", DRILL_IDS.every((id) => DRILLS[id].id === id));
check(
  "drills have PL and EN text and a duration",
  DRILL_IDS.every((id) => {
    const d = DRILLS[id];
    return d.minutes > 0 && [d.pl, d.en].every((x) => x.name && x.how && x.measure && /\d/.test(x.goal));
  })
);
check("drills only name known finding types", DRILL_IDS.every((id) => DRILLS[id].types.every((t) => t in FINDING_TYPES)));
check("workshop drills name a map, app drills a screen", DRILL_IDS.every((id) => {
  const d = DRILLS[id];
  return d.where === "workshop" ? !!d.workshop : d.where === "app" ? !!d.appPath?.startsWith("/") : true;
}));
check("per-map drills carry {map}", DRILL_IDS.filter((id) => DRILLS[id].perMap).every((id) => DRILLS[id].workshop!.includes("{map}")));
const pre = drillText("prefire", "pl", "Mirage");
check("drillText fills the map", pre.name === "Prefire Mirage" && pre.workshop === "Yprac Mirage Prefire");
const preNone = drillText("prefire", "en", null);
check("drillText without a map drops the placeholder", !preNone.name.includes("{map}") && preNone.workshop === "Yprac Prefire");
check("every drill has one text everywhere: the short goal's number is in the measure too", DRILL_IDS.every((id) => (["pl", "en"] as const).every((l) => {
  const tx = drillText(id, l, null);
  return numbersIn(tx.goal).every((n) => ["0", "1", "5", "50"].includes(n) || numbersIn(tx.measure).includes(n)) && !/\{\w+\}/.test(Object.values(tx).join(" "));
})));
check("prefire allows a few misses", drillText("prefire", "pl", "Mirage").goal === "≤ 5 pudeł" && drillText("prefire", "en", "Mirage").measure.includes("at most 5"));
check("a deathmatch says the rule of its mistake, or the free one", drillText("dm_discipline", "pl", null, "moving_shot").measure.includes(shortAdvice("moving_shot", "pl")) && drillText("dm_discipline", "en", null).measure.includes("Shoot only while standing still."));
check("workshop search link is encoded", workshopUrl("Aim Botz - Training") === "https://steamcommunity.com/workshop/browse/?appid=730&searchtext=Aim%20Botz%20-%20Training");
check("no drill opens the bare match list", DRILL_IDS.every((id) => DRILLS[id].appPath !== "/replay"));
check("best drill for spray is Recoil Master", drillsFor("spray")[0].id === "recoil");

// ─── 3. Ratings → order ────────────────────────────────────

check("smoothed rate: no ratings = 50%", smoothedRate(0, 0, 1.5) === 0.5);
const none = feedbackWeights([], []);
check("no ratings: no weights", none.size === 0);
const w = feedbackWeights(
  [
    { type: "spray", helpful: 0, total: 3 },
    { type: "crosshair", helpful: 3, total: 3 },
    { type: "noise", helpful: 1, total: 1 },
  ],
  [{ type: "jump", helpful: 0, total: 40 }]
);
check("three 'not helpful' push an issue down clearly", (w.get("spray") ?? 1) < 0.8);
check("three 'helpful' push an issue up clearly", (w.get("crosshair") ?? 1) > 1.2);
check("one rating moves it only a bit", (w.get("noise") ?? 1) > 1 && (w.get("noise") ?? 1) < 1.2);
check("everyone's ratings nudge a little", (w.get("jump") ?? 1) < 1 && (w.get("jump") ?? 1) > 0.8);
const extreme = feedbackWeights([{ type: "spray", helpful: 0, total: 500 }], [{ type: "spray", helpful: 0, total: 5000 }]);
check("weights stay within bounds", (extreme.get("spray") ?? 1) >= MIN_WEIGHT && (extreme.get("spray") ?? 1) <= MAX_WEIGHT);
const ranked = rerank(
  [
    { type: "spray", score: 10 },
    { type: "crosshair", score: 8 },
    { type: "air_shot", score: 8 },
  ],
  w
);
check("re-rank: rated-up issue overtakes a rejected one", ranked[0].type === "crosshair" && ranked[2].type === "spray");
check("re-rank is stable for equal scores", rerank([{ type: "a", score: 1 }, { type: "b", score: 1 }], null).map((x) => x.type).join() === "a,b");

// ─── 4. Targets and weeks ──────────────────────────────────

const moving = progressMetric("moving_first")!; // lower, goal 20
check("target: far from the goal → halfway", weeklyTarget(moving, 40) === 30);
check("target: close to the goal → the goal", weeklyTarget(moving, 24) === 20);
check("target: goal met but still flagged → a step better", weeklyTarget(moving, 9) === 8);
check("target: no value → the goal", weeklyTarget(moving, null) === 20);
check("target: met goal at the edge still moves", weeklyTarget(progressMetric("crosshair")!, 2.5) === 2.3);
const firstBullet = progressMetric("first_bullet")!; // higher, goal 35
check("target: higher-is-better halfway", weeklyTarget(firstBullet, 13) === 24);
const overflick = { direction: "lower", unit: "%", decimals: 0 } as const; // no goal
check("target without a goal: 15% better", weeklyTarget(overflick, 40) === 34);
check("target without a goal and no value: none", weeklyTarget(overflick, null) === null);
const jump = progressMetric("reload")!; // lower, 1 decimal, no goal
check("target is always at least one unit better", weeklyTarget(jump, 0.1) === 0);
check("percent target never above 100", weeklyTarget({ direction: "higher", decimals: 0, unit: "%" }, 95) === 100);
check("week of a Wednesday starts Monday", weekStartOf(new Date("2026-10-14T12:00:00Z")) === "2026-10-12");
check("Monday is its own week", weekStartOf(new Date("2026-10-12T08:00:00Z")) === "2026-10-12");
check("Sunday belongs to the week before", weekStartOf(new Date("2026-10-18T12:00:00Z")) === "2026-10-12");
check("Sunday 23:30 UTC is Monday in Warsaw", weekStartOf(new Date("2026-10-18T23:30:00Z")) === "2026-10-19");
check("week across a month boundary", weekStartOf(new Date("2026-11-01T10:00:00Z")) === "2026-10-26");

// ─── 5. Weekly plan ────────────────────────────────────────

const mech = (over: Partial<MechanicsSummary> = {}): MechanicsSummary => ({
  firstShots: 20, firstShotsMoving: 9, firstShotHits: 4, hits: 30, headHits: 12,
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
  openingDuels: 6, openingWins: 3, anchorRounds: 10, sameSpotRounds: 4, forceRounds: 2, badForces: 0, ...over,
});
const utility = (over: Partial<UtilitySummary> = {}): UtilitySummary => ({
  smokes: 8, smokesVoid: 1, smokesEarly: 0, flashes: 10, flashesBlinding: 6, flashesFollowed: 4,
  flashEnemySec: 13, flashTeamSec: 2, teamFlashes: 1, hes: 4, heDamage: 80, molotovs: 3, molotovDamage: 40,
  nadeTeamDamage: 0, nadesNoEffect: 1, deaths: 15, deathsWithUtility: 2, unusedUtilityValue: 900, inventoryData: true, ...over,
});

let seq = 0;
const match = (day: number, map = "de_mirage", over: Partial<MatchInput> = {}): MatchInput => {
  seq++;
  return {
    matchId: `m${String(seq).padStart(3, "0")}`,
    date: new Date(Date.UTC(2026, 9, day)).toISOString(),
    map,
    scoreCT: 13,
    scoreT: 9,
    rounds: 22,
    player: { name: "gracz", team: "CT", kills: 18, deaths: 15, adr: 82, hltvRating: 1.12, hsPercent: 45, firstKills: 2, clutchWins: 0 },
    mech: mech(),
    aim: aim(),
    tactics: tactics(),
    utility: utility(),
    findings: { high: 2, medium: 3, low: 0 },
    ...over,
  };
};

const matches = [match(1), match(2, "de_inferno"), match(3), match(4), match(5)];
let fseq = 0;
const finding = (matchId: string, type: string, severity: string, roundNumber: number, costly = true): PlanFinding => ({
  id: `f${++fseq}`, matchId, steamId: "S1", type, severity, costly, roundNumber, tick: roundNumber * 1000,
});
const findings: PlanFinding[] = [];
for (const m of matches) {
  findings.push(finding(m.matchId, "moving_shot", "high", 3), finding(m.matchId, "moving_shot", "high", 7));
  findings.push(finding(m.matchId, "moving_shot", "medium", 11, false));
  findings.push(finding(m.matchId, "untraded_death", "medium", 5));
}
findings.push(finding(matches[4].matchId, "postplant_death", "high", 9));
findings.push(finding("other-match", "spray", "high", 1));

const plan = buildTrainingPlan({ weekStart: "2026-10-12", matches, findings });
check("plan: version and week", plan.version === PLAN_VERSION && plan.weekStart === "2026-10-12");
check("plan: counts the window", plan.matches === 5 && plan.firstDate! < plan.lastDate!);
check("plan: player name from the latest match", plan.player === "gracz");
check("plan: main map is the most played one", plan.map === "de_mirage" && mainMap([{ map: "a" }, { map: "b" }]) === "b");
check("plan: at most FOCUS_COUNT focuses", plan.focuses.length > 0 && plan.focuses.length <= FOCUS_COUNT);
check("plan: worst habit first", plan.focuses[0].type === "moving_shot");
check("plan: findings of other matches are ignored", plan.focuses.every((f) => f.type !== "spray"));
const mv = plan.focuses[0];
check("plan: metric target from the window (45% moving → 33%)", mv.metric?.metric === "moving_first" && mv.metric.current === 45 && mv.metric.target === 33 && mv.metric.goal === 20);
check("plan: moments per match and a lower target", mv.moments.total === 15 && mv.moments.start === 3 && mv.moments.perMatch === 3 && mv.moments.target === 1.8);
check("plan: focus drills come from the library", plan.focuses.every((f) => f.drills.length > 0 && f.drills.every((d) => (DRILLS[d].types as string[]).includes(f.type))));
check("plan: examples are the worst moments, newest match first", mv.examples.length === 2 && mv.examples.every((e) => e.matchId === matches[4].matchId && e.roundNumber !== 11));
check("plan: at most two focuses per category", (() => {
  const c = new Map<string, number>();
  for (const f of plan.focuses) c.set(f.category, (c.get(f.category) ?? 0) + 1);
  return [...c.values()].every((n) => n <= 2);
})());
check("plan: 7 days, Sunday is review", plan.days.length === 7 && plan.days[6].items.some((i) => i.kind === "review"));
check("plan: three match days", plan.days.filter((d) => d.items.some((i) => i.kind === "match")).length === 3);
check("plan: every day starts with a warm-up", plan.days.every((d) => d.items[0].kind === "drill" && d.items[0].focus === null));
check("plan: the warm-up isn't repeated as the focus drill", plan.days.every((d) => d.items.filter((i) => i.kind === "drill" && i.drill === "aim_botz_strafe").length === 1));
check("plan: shooting focus → counter-strafe warm-up", plan.days[0].items[0].kind === "drill" && plan.days[0].items[0].drill === "aim_botz_strafe");
check("plan: day minutes add up", plan.days.every((d) => d.minutes === d.items.reduce((s, i) => s + i.minutes, 0)));
check("plan: first focus gets the most days", (() => {
  const n = (type: string) => plan.days.filter((d) => d.items.some((i) => i.kind === "drill" && i.focus === type)).length;
  return plan.focuses.every((f) => n(plan.focuses[0].type) >= n(f.type));
})());
check("plan: deterministic", JSON.stringify(plan) === JSON.stringify(buildTrainingPlan({ weekStart: "2026-10-12", matches: [...matches].reverse(), findings })));
// The week is frozen: focuses, start and target stay, only "now" moves.
{
  const better = [6, 7, 8, 9, 10].map((n) => match(n + 6, "de_mirage", { mech: mech({ firstShotsMoving: 2 }) })); // 12–16 Oct
  const midweek = [...matches, ...better];
  const next = buildTrainingPlan({ weekStart: "2026-10-12", matches: midweek, findings, stored: plan });
  check("frozen week: same focuses in the same order", next.focuses.map((f) => f.type).join() === plan.focuses.map((f) => f.type).join());
  const m = next.focuses[0].metric!;
  check("frozen week: start and target stay, now moves", m.start === 45 && m.target === 33 && m.current === 10);
  check("frozen week: moment target stays", next.focuses[0].moments.target === plan.focuses[0].moments.target);
  check("frozen week: the schedule stays", JSON.stringify(next.days) === JSON.stringify(plan.days));
  const gone = buildTrainingPlan({ weekStart: "2026-10-12", matches: midweek, findings: [], stored: plan });
  check("frozen week: a fixed habit keeps its goal", gone.focuses[0].type === "moving_shot" && gone.focuses[0].moments.total === 0);
  const old = buildTrainingPlan({ weekStart: "2026-10-12", matches, findings, stored: plan, weights: feedbackWeights([{ type: "moving_shot", helpful: 0, total: 3 }], []) });
  check("frozen week: ratings from earlier weeks don't swap a focus", old.focuses.map((f) => f.type).join() === plan.focuses.map((f) => f.type).join());
  const monday = buildTrainingPlan({ weekStart: "2026-10-19", matches: midweek, findings, stored: plan });
  check("a new week starts over", monday.focuses[0]?.metric?.start !== 45);
  // Turned down this week, even after earlier "helpful" votes: gone, and it doesn't come back on the next open.
  const liked = feedbackWeights([{ type: "moving_shot", helpful: 5, total: 6 }], []);
  const turned = buildTrainingPlan({ weekStart: "2026-10-12", matches, findings, stored: plan, weights: liked, rejected: ["moving_shot"] });
  const again = buildTrainingPlan({ weekStart: "2026-10-12", matches, findings, stored: turned, weights: liked, rejected: ["moving_shot"] });
  check("rejected advice makes room and stays away for the week", [turned, again].every((p) => p.focuses.length > 0 && p.focuses.every((f) => f.type !== "moving_shot")));
  check("rejected advice waits aside with its goal", again.aside.length === 1 && again.aside[0].type === "moving_shot" && again.picked[0] === "moving_shot" && JSON.stringify(again) === JSON.stringify(turned));
  const back = buildTrainingPlan({ weekStart: "2026-10-12", matches, findings, stored: again, weights: liked });
  check("taken back, it returns to its place with the same goal", JSON.stringify(back.focuses) === JSON.stringify(plan.focuses));
  const stood = buildTrainingPlan({ weekStart: "2026-10-12", matches, findings, stored: back, weights: liked, rejected: ["moving_shot"] });
  check("rejected again: the same stand-in comes back", stood.focuses.map((f) => f.type).join() === turned.focuses.map((f) => f.type).join());
  const young = matches.slice(0, 2);
  const youngPlan = buildTrainingPlan({ weekStart: "2026-10-12", matches: young, findings });
  const youngOff = buildTrainingPlan({ weekStart: "2026-10-12", matches: young, findings, stored: youngPlan, rejected: ["moving_shot"] });
  check("rejected and taken back before the week is frozen", youngOff.aside[0]?.type === "moving_shot" && buildTrainingPlan({ weekStart: "2026-10-12", matches: young, findings, stored: youngOff }).focuses.some((f) => f.type === "moving_shot"));
  const late = buildTrainingPlan({ weekStart: "2026-10-12", matches: midweek, findings });
  check("first opened midweek: the start is the form from before Monday", late.focuses.find((f) => f.type === "moving_shot")?.metric?.start === 45);
  // Eight older matches, the first three far better: "start" and "now" are the same five until a match is played.
  const longer = [-2, -1, 0].map((n) => match(n, "de_mirage", { mech: mech({ firstShotsMoving: 2 }) }));
  const idle = buildTrainingPlan({ weekStart: "2026-10-12", matches: [...longer, ...matches], findings });
  check("no match this week: no made-up progress", idle.played === 0 && idle.focuses.every((f) => (!f.metric || f.metric.start === f.metric.current) && f.moments.start === f.moments.perMatch));
  check("matches since Monday are counted", late.played === better.length);
  const newcomer = buildTrainingPlan({ weekStart: "2026-09-28", matches: matches.slice(0, 3), findings });
  check("too few matches before the week: no start", newcomer.played > 0 && newcomer.focuses.every((f) => f.metric?.start == null && f.moments.start === null));
  const thin = buildTrainingPlan({ weekStart: "2026-10-12", matches: matches.slice(0, 1), findings });
  const grown = buildTrainingPlan({ weekStart: "2026-10-12", matches, findings, stored: thin });
  check("a plan from one match may still change", JSON.stringify(grown) === JSON.stringify(plan));
  const own = buildTrainingPlan({ weekStart: "2026-10-12", matches, findings, goals: { moving_first: 25 } });
  check("the player's own goal sets the direction", own.focuses[0].metric?.goal === 25 && own.focuses[0].metric.target === 35);
  const perMetric = new Map<string, string>();
  check("one target per metric", plan.focuses.every((f) => {
    if (!f.metric) return true;
    const v = `${f.metric.start}/${f.metric.target}`;
    const seen = perMetric.get(f.metric.metric);
    perMetric.set(f.metric.metric, v);
    return seen == null || seen === v;
  }));
}
// A hidden type gives no moments, whatever is stored: its metric alone may still be a goal.
{
  const crosshair = { mech: mech({ firstShotsMoving: 1, firstShotHits: 12 }), aim: aim({ crosshairAvgDeg: 24, crosshairMedianDeg: 24, dryPeeks: 0, dryPeeksLost: 0 }), tactics: tactics({ tradeChances: 8, tradesMade: 0 }), utility: null };
  const list = [1, 2, 3, 4, 5].map((d) => match(d, "de_mirage", crosshair));
  const old = list.flatMap((m) => ["crosshair", "missed_trade"].flatMap((type) => [finding(m.matchId, type, "high", 3), finding(m.matchId, type, "high", 8)]));
  const p = buildTrainingPlan({ weekStart: "2026-10-12", matches: list, findings: old });
  const bare = p.focuses.filter((f) => ["crosshair", "missed_trade"].includes(f.type));
  check("hidden types: the metric is a goal", bare.length === 2 && bare.every((f) => f.metric != null));
  check("hidden types: no example, no count", bare.every((f) => f.examples.length === 0 && f.moments.total === 0 && f.moments.perMatch === 0));
  check("hidden types: stored moments don't move the score", JSON.stringify(p) === JSON.stringify(buildTrainingPlan({ weekStart: "2026-10-12", matches: list, findings: [] })));
  check("no moments: no drill that needs one is planned", bare.every((f) => f.drills.length > 0 && f.drills.every((d) => !DRILLS[d].moments)) && p.days.every((d) => d.items.every((i) => i.kind !== "drill" || !DRILLS[i.drill].moments)));
  check("a trade goal without moments is practised on retake servers", bare.find((f) => f.type === "missed_trade")!.drills.join() === "retake_trades");
  check("with moments the review stays the first drill", drillsFor("untraded_death")[0].id === "trade_review");
  const orphans = FINDING_TYPE_KEYS.filter((k) => drillsFor(k, false).length === 0);
  if (orphans.length > 0) console.log("  types with no drill once their moments are gone:", orphans.join(", "));
  check("every finding type has a drill that needs no moment", orphans.length === 0);
}
// How many of the last five matches are on target, next to the average.
{
  const share = (moving: number) => mech({ firstShots: 20, firstShotsMoving: moving });
  const past = [1, 2, 3, 4, 5].map((d) => match(d));
  const start = buildTrainingPlan({ weekStart: "2026-10-12", matches: past, findings });
  const now = (moving: number[]) =>
    buildTrainingPlan({ weekStart: "2026-10-12", matches: [...past, ...moving.map((n, i) => match(12 + i, "de_mirage", { mech: share(n) }))], findings, stored: start }).focuses[0].metric!;
  const lucky = now([0, 0, 7, 7, 7]); // target 30%: 0, 0, 35, 35, 35 → average 21%
  check("on target: the average may be there with only 2 of 5 matches", lucky.current === 21 && lucky.onTarget === 2 && lucky.matches === 5);
  const held = now([5, 5, 5, 9, 6]);
  check("on target: 4 of 5 matches", held.onTarget === 4 && held.matches === 5);
  check("on target: mistakes without a metric are counted per match", (() => {
    const f = plan.focuses.find((x) => !x.metric);
    return !!f && f.moments.matches === 5 && f.moments.onTarget === 4;
  })());
}
// Findings of a type that isn't shown any more may still be stored: the plan is the same on the first look and the next.
{
  const old = [...findings, ...matches.flatMap((m) => [finding(m.matchId, "noise", "high", 2), finding(m.matchId, "noise", "high", 4)])];
  const first = buildTrainingPlan({ weekStart: "2026-10-12", matches, findings: old });
  const second = buildTrainingPlan({ weekStart: "2026-10-12", matches, findings: old, stored: first });
  check("hidden types never enter the plan, so a second look changes nothing", first.focuses.every((f) => f.type !== "noise") && JSON.stringify(second) === JSON.stringify(first));
}
// Too few tries say nothing: they set neither the start nor the target.
{
  // 1 first shot a match, always moving: 5 matches = 5 tries, 4 matches = 4, below MIN_METRIC_SAMPLES.
  const few = (day: number) => match(day, "de_mirage", { mech: mech({ firstShots: 1, firstShotsMoving: 1 }) });
  const few4 = [few(1), few(2), few(3), few(4)];
  const moved = few4.map((m) => finding(m.matchId, "moving_shot", "high", 3));
  const build = (list: MatchInput[], stored?: typeof plan) => buildTrainingPlan({ weekStart: "2026-10-12", matches: list, findings: moved, stored });
  const metricOf = (p: typeof plan) => p.focuses.find((f) => f.type === "moving_shot")!.metric!;
  const unsure = build(few4);
  const a = metricOf(unsure);
  check("few tries: no start, no now, the target is the long-term goal", a.status === "none" && a.start === null && a.current === null && a.target === a.goal && a.goal === 20 && !a.settled);
  const still = metricOf(build(few4, unsure));
  check("few tries: nothing is frozen yet", !still.settled && still.target === 20);
  // Two real matches this week: 4 + 40 tries, 4 + 18 moving = 50%.
  const known = build([...few4, match(12), match(13)], unsure);
  const b = metricOf(known);
  check("the first value that can be judged sets the week's target", b.start === null && b.current != null && b.settled && b.target === weeklyTarget(moving, b.current) && b.target > 20);
  const later = metricOf(build([...few4, match(12), match(13), match(14, "de_mirage", { mech: mech({ firstShotsMoving: 0 }) })], known));
  check("from then on the target stays", later.settled && later.target === b.target && later.current! < b.current!);
  const thinAgain = metricOf(build(few4, known));
  check("a set target survives a week with few tries", thinAgain.current === null && thinAgain.target === b.target && thinAgain.settled);
  check("few tries never reach the AI's facts", planFacts(unsure, { locale: "pl", playerName: "x", mapName: null }).focuses[0].metric?.now === "–");
}
const rated = buildTrainingPlan({
  weekStart: "2026-10-12",
  matches,
  findings,
  weights: feedbackWeights([{ type: "postplant_death", helpful: 0, total: 6 }], []),
});
const rank = (p: typeof plan, type: string) => p.focuses.findIndex((f) => f.type === type);
check(
  "plan: 'not helpful' ratings move an issue down",
  rank(plan, "postplant_death") === 1 && rank(rated, "postplant_death") > 1 && rated.focuses[0].type === "moving_shot"
);
const clean = buildTrainingPlan({
  weekStart: "2026-10-12",
  matches: [match(6, "de_nuke", { mech: null, aim: null, tactics: null, utility: null })],
  findings: [],
});
check("plan: nothing to fix → no focuses, still a week", clean.focuses.length === 0 && clean.days.length === 7 && clean.days[0].items.some((i) => i.kind === "drill" && i.drill === "dm_discipline"));
const emptySchedule = buildSchedule([]);
check("schedule without focuses keeps match days free", emptySchedule.filter((d) => d.items.some((i) => i.kind === "match" && i.focus === null)).length === 3);
check(
  "pickFocuses caps a category",
  pickFocuses(
    [
      { type: "a", score: 9, def: { category: "shooting" } },
      { type: "b", score: 8, def: { category: "shooting" } },
      { type: "c", score: 7, def: { category: "shooting" } },
      { type: "d", score: 1, def: { category: "utility" } },
    ],
    null
  ).map((x) => x.type).join() === "a,b,d"
);

// ─── 6. No invented facts ──────────────────────────────────

check("numbersIn normalises commas and zeros", JSON.stringify(numbersIn("0,6 s i 07 rund, 1.50")) === JSON.stringify(["0.6", "7", "1.5"]));
check("weapon names don't count as numbers", numbersIn("AK-47 i M4A1-S w CS2, 1v3").length === 0);
const allowed = factNumbers({ a: 41.6, b: "R12 · 180 u/s (próg 73)", c: [{ d: "1:23" }] });
check("fact numbers include values inside strings", ["180", "73", "12", "23"].every((n) => allowed.has(n)));
check("fact numbers include rounded values", allowed.has("42") && allowed.has("41.6"));
check("small counts are always allowed", allowed.has("3") && allowed.has("10"));
check("ungrounded number is caught", JSON.stringify(ungroundedNumbers("W rundzie 14 strzelałeś przy 180 u/s", allowed)) === JSON.stringify(["14"]));
check("grounded text passes", isGrounded(["Przy 180 u/s w rundzie 12 (próg 73) nie trafisz."], allowed));

// ─── 7. Facts, standard text and AI merge ──────────────────

const views: FindingView[] = findings
  .filter((f) => f.matchId === matches[0].matchId)
  .map((f) => ({
    id: f.id, type: f.type, label: findingDef(f.type).label, category: findingDef(f.type).category,
    severity: f.severity as FindingView["severity"], steamId: "S1", targetSteamId: null,
    roundNumber: f.roundNumber, tick: f.tick, roundTime: 83, costly: f.costly,
    values: [{ label: "Prędkość", value: 180, unit: "u/s", ref: 73 }],
    detail: `Strzał przy 180 u/s w rundzie ${f.roundNumber}.`, advice: "",
    proReady: false,
  }));
const report = buildReport(views, []);
const mf = matchFacts({
  locale: "en", map: "Mirage", playerName: "gracz", score: { own: 13, opp: 9 }, rounds: 22,
  issues: report.issues.slice(0, 2), strengths: [],
});
check("match facts: language and score", mf.language === "English" && mf.match.score === "13:9" && mf.match.result === "win");
check("match facts: only the given issues, English copy", mf.issues.length === 2 && mf.issues[0].title === FINDING_TYPES_EN[mf.issues[0].type as "moving_shot"].title);
check("match facts: at most 3 examples per issue with numbers", mf.issues.every((i) => i.examples.length <= 3 && i.examples.every((e) => e.numbers.length > 0 && e.time_in_round === "0:32")));
const mfNums = factNumbers(mf);
check("match facts carry the finding numbers", mfNums.has("180") && mfNums.has("73") && mfNums.has("13"));

const goodAi = groundMatchText(
  {
    summary: "Most rounds go when you shoot at 180 u/s.",
    items: [
      { type: mf.issues[0].type, headline: "Stop before you shoot", explanation: "In round 3 and 7 you fired at 180 u/s, the limit is 73.", action: "Counter-strafe first." },
      { type: mf.issues[1].type, headline: "Trade", explanation: "In round 19 nobody traded you, 4 times.", action: "Stay close." },
      { type: "spray", headline: "x", explanation: "y", action: "z" },
    ],
  },
  mf
);
check("AI text: grounded item kept", goodAi.text.items?.length === 1 && goodAi.text.items[0].type === mf.issues[0].type);
check("AI text: item with an invented round dropped", goodAi.rejected === 1);
check("AI text: grounded summary kept", goodAi.text.summary === "Most rounds go when you shoot at 180 u/s.");
const longItem = groundMatchText(
  { summary: "", items: [{ type: mf.issues[0].type, headline: "Stop", explanation: "It costs rounds.", action: "one two three four five six seven eight nine ten eleven" }] },
  mf
);
check("AI text: an action over the word limit is dropped, not cut", longItem.text.items?.length === 0 && longItem.rejected === 2);
const badSummary = groundMatchText({ summary: "You lost 7 of 16 duels.", items: [] }, mf);
check("AI text: invented summary dropped", badSummary.text.summary === undefined && badSummary.rejected === 1);
const dup = groundMatchText(
  { summary: "", items: [mf.issues[0], mf.issues[0]].map((i) => ({ type: i.type, headline: "A", explanation: "B", action: "C" })) },
  mf
);
check("AI text: duplicate types and empty summary handled", dup.text.items?.length === 1 && dup.text.summary === undefined);

const tEn = createT("en");
const tPl = createT("pl");
const rulesEn = rulesMatchText(mf.issues.map((i) => i.type), "en", tEn);
check("standard match text: one item per issue in English", rulesEn.items.length === 2 && rulesEn.items[0].action === FINDING_TYPES_EN[rulesEn.items[0].type as "moving_shot"].advice);
check("standard match summary reads as a sentence", rulesMatchText(["missed_trade", "he_no_effect"], "pl", tPl).summary.includes("brak trade'u kolegi i HE bez efektu"));
check("standard match text: nothing to fix", rulesMatchText([], "pl", tPl).summary === pl.coach.matchNothing);
const merged = mergeMatchText(rulesEn, goodAi.text);
check("merge: AI item replaces standard, missing one keeps standard", merged.items[0].headline === "Stop before you shoot" && merged.items[1].headline === rulesEn.items[1].headline);
check("merge: AI summary used", merged.summary === goodAi.text.summary);
check("merge: no AI → standard", mergeMatchText(rulesEn, null) === rulesEn);

const pf = planFacts(plan, { locale: "pl", playerName: "gracz", mapName: "Mirage" });
check("plan facts: focuses with targets and drills", pf.focuses.length === plan.focuses.length && pf.focuses[0].metric?.week_target === "33%" && pf.focuses[0].drills.length > 0);
const pfNums = factNumbers(pf);
check("plan facts carry the targets", pfNums.has("33") && pfNums.has("45") && pfNums.has("1.8"));
check("plan facts: start, now and the week's target", (() => {
  const m = pf.focuses[0].metric;
  return m?.start === "45%" && m.now === "45%" && m.week_target === "33%";
})());
const planAi = groundPlanText(
  {
    focus: [
      { type: plan.focuses[0].type, why: "Teraz 45%, cel 30%.", action: "Counter-strafe w każdym pojedynku." },
      { type: plan.focuses[1]?.type ?? "x", why: "Masz 99% złych trade'ów.", action: "Graj bliżej." },
    ],
  },
  pf
);
check("plan AI text: grounded focus kept, invented one dropped", planAi.text.focus.length === 1 && planAi.rejected === 1);
const words = (n: number) => Array.from({ length: n }, () => "słowo").join(" ");
const planLong = (why: number, action: number) =>
  groundPlanText({ focus: [{ type: plan.focuses[0].type, why: words(why), action: words(action) }] }, pf).text.focus.length;
check("plan AI text: exactly at the limits is kept", planLong(WHY_MAX_WORDS, ADVICE_MAX_WORDS) === 1);
check("plan AI text: one word over is dropped whole", planLong(WHY_MAX_WORDS + 1, ADVICE_MAX_WORDS) === 0 && planLong(WHY_MAX_WORDS, ADVICE_MAX_WORDS + 1) === 0);
const rulesPl = rulesPlanText(plan, "pl");
check("standard plan text: one short line per focus", rulesPl.focus.length === plan.focuses.length && rulesPl.focus.every((f) => f.why && wordCount(f.action) <= ADVICE_MAX_WORDS));
check("standard plan text: nothing to fix", rulesPlanText(clean, "en").focus.length === 0);
const mergedPlan = mergePlanText(rulesPl, planAi.text);
check(
  "plan merge: AI focus marked, standard for the dropped one",
  mergedPlan.focus[0].ai === true && mergedPlan.focus[0].action === planAi.text.focus[0].action &&
    (plan.focuses.length < 2 || (!mergedPlan.focus[1].ai && mergedPlan.focus[1].why === rulesPl.focus[1].why))
);
check("joinList PL/EN", joinList(["a", "b", "c"], "pl") === "a, b i c" && joinList(["a", "b"], "en") === "a and b" && joinList(["a"], "en") === "a");

// ─── 8. PL/EN copy ─────────────────────────────────────────

check("coach copy has the same keys in PL and EN", JSON.stringify(Object.keys(pl.coach).sort()) === JSON.stringify(Object.keys(en.coach).sort()));
check("nav has the training screen (plan, advice and progress in one)", pl.nav.training === "Trening" && en.nav.training === "Training");
check("placeholders match between PL and EN", (Object.keys(pl.coach) as Array<keyof typeof pl.coach>).every((k) => {
  const vars = (s: string) => sorted(s.match(/\{\w+\}/g) ?? []).join();
  return vars(pl.coach[k]) === vars(en.coach[k]);
}));

// ─── 9. Short advice and the preview ───────────────────────

check("word count: ranges and hyphens are one word, a lone dash none", wordCount("co 2–3 rundy – counter-strafe") === 4);
const badShort = FINDING_TYPE_KEYS.filter((k) => {
  const s = SHORT_ADVICE[k];
  return !s || !s.pl || !s.en || !sameNumbers(s.pl, s.en) || [s.pl, s.en, shortAdvice(k, "pl"), shortAdvice(k, "en")].some((x) => wordCount(x) > ADVICE_MAX_WORDS);
});
if (badShort.length > 0) console.log("  short advice missing or too long:", badShort.join(", "));
check("every finding type has a short line in PL and EN, at most 10 words", badShort.length === 0);
check("short advice says refrag, never odegrać", Object.values(SHORT_ADVICE).every((s) => !/odegr|odgryw/i.test(s.pl)));
const badWhy = FINDING_TYPE_KEYS.filter((k) => {
  const s = SHORT_WHY[k];
  return (s != null && !sameNumbers(s.pl, s.en)) || [shortWhy(k, "pl"), shortWhy(k, "en"), s?.pl ?? "", s?.en ?? ""].some((x) => wordCount(x) > WHY_MAX_WORDS);
});
if (badWhy.length > 0) console.log("  short why missing or too long:", badWhy.join(", "));
check("every finding type says why in at most 15 words, PL and EN", badWhy.length === 0);

{
  const pct = { direction: "higher" as const, unit: "%", decimals: 0 };
  const bar = (value: number | null, met: boolean | null) => ({ value, met });
  check("chart: none when neither the average nor a match can be judged", worthBars([bar(9, null), bar(null, null)], false).length === 0 && worthBars([bar(null, null)], true).length === 0);
  check("chart: shown once something is judged", worthBars([bar(9, null)], true).length === 1 && worthBars([bar(9, true), bar(null, null)], false).length === 2);
  const pro = (p50: number, o: object = {}) => usefulPro({ ...pct, target: 20, ...o }, { p50, n: 30, source: "pro" });
  check("pro: shown when better than the week's target", pro(38)?.value === 38 && pro(38)?.n === 30 && pro(7, { direction: "lower" })?.value === 7);
  check("pro: hidden when worse than the target or counted per 24 rounds", pro(0) === null && pro(69, { direction: "lower" }) === null && pro(38, { unit: "" }) === null);
  check("pro: an estimate has no samples", usefulPro({ ...pct, target: 20 }, { p50: 38, n: 9, source: "reference" })?.n === 0);
  check("long-term goal: only a stricter one", furtherGoal("higher", 38, 20) === 38 && furtherGoal("higher", 15, 20) === null && furtherGoal("lower", 8, 8) === null && furtherGoal("lower", 7, 12) === 7);
  const down = barScale("lower", [100, 54, 20]);
  const up = barScale("higher", [0, 38, 21]);
  check("bars: up is always better", down(20) > down(54) && down(54) > down(100) && down(100) > 0 && up(38) > up(21) && up(0) === 0);
  check("bars: equal values still have a height", [barScale("lower", [5, 5])(5), barScale("higher", [5, 5])(5), barScale("lower", [0, 0])(0)].every((h) => h > 0 && h < 100));
}

{
  const p = (steamId: string, team: "CT" | "T", x: number, y: number, over: object = {}) => ({
    steamId, name: steamId, team, x, y, z: 0, velX: 0, velY: 0, velZ: 0, pitch: 0, yaw: 0, health: 100, armor: 100, isAlive: true, weapon: "ak47", flashDuration: 0, spottedBy: [] as string[], ...over,
  });
  const base: PictureInput = {
    type: "missed_trade", steamId: "me", targetSteamId: "foe", tick: 1000, values: [],
    frames: [
      { tick: 996, players: [p("me", "T", 0, 0), p("mate", "T", 200, 0), p("foe", "CT", 400, 0, { spottedBy: ["mate"] }), p("hidden", "CT", 100, 50)] },
      { tick: 1004, players: [p("me", "T", 0, 0), p("mate", "T", 200, 0, { isAlive: false }), p("foe", "CT", 400, 0)] },
    ],
    kills: [{ tick: 1000, attackerSteamId: "foe", victimSteamId: "mate" }],
    grenades: [], config: { posX: -2560, posY: 2560, scale: 5, width: 1024, height: 1024, radarImage: "/r.webp" }, you: "ty",
  };
  check("preview: last frame before the tick", frameAt(base.frames, 1000)?.tick === 996);
  const pic = momentPicture(base)!;
  check("preview: missed trade shows the player, the fallen mate and the killer", pic.players.length === 3 && ["alive", "dead", "killer"].every((s) => pic.players.some((x) => x.state === s)));
  check("preview: distance to the mate in metres", pic.tags.some((x) => x.text === "5 m"));
  check("preview: an enemy the finding isn't about is never drawn", pic.players.filter((x) => x.side === "CT").length === 1);
  const unseen = momentPicture({ ...base, type: "noise", kills: [], frames: [{ tick: 996, players: [p("me", "T", 0, 0), p("foe", "CT", 400, 0)] }] })!;
  check("preview: an enemy the team hadn't seen is marked", unseen.players.some((x) => x.state === "unseen"));
  // Two dots on one level, our long name: it goes under our dot and stays in the picture.
  const row = { ...base, type: "noise", you: "a_long_nickname", kills: [] };
  const pair = (foe: object, me: object = {}) => [{ tick: 996, players: [p("me", "T", 1500, 0, me), { ...p("foe", "CT", 0, 0), ...foe }] }];
  const wide = momentPicture({ ...row, frames: pair({}) })!;
  const mine = wide.players[wide.players.length - 1];
  const name = wide.tags.find((x) => x.kind === "name")!;
  check("preview: the name is under the dot, off the line, in the picture", name.at[1] > mine.y + 5 && name.at[0] < wide.crop.x + wide.crop.w && name.text === "a_long_nickname");
  check("preview: the name goes above when the line runs down", (() => {
    const down = momentPicture({ ...row, you: "ty", frames: pair({ x: 1500, y: -1500 }) })!;
    return down.tags.find((x) => x.kind === "name")!.at[1] < down.players[down.players.length - 1].y;
  })());
  check("preview: distance counts the height", momentPicture({ ...row, frames: pair({ z: 2000 }) })!.tags.some((x) => x.text === "64 m") && wide.tags.some((x) => x.text === "38 m"));
  check("preview: dots on one another are no picture", momentPicture({ ...row, frames: pair({ x: 1480, z: 900 }) }) === null);
  const aim = momentPicture({ ...row, type: "crosshair", values: [{ label: "Od głowy", value: 90, unit: "°" }], frames: pair({}, { yaw: 90 }) })!;
  check("preview: crosshair draws the wedge between the look and the enemy", !!aim.look?.wedge && aim.look.to[1] < aim.look.from[1] && aim.tags.some((x) => x.text === "90°" && x.at[1] < aim.look!.from[1] && x.at[0] < aim.look!.from[0]));
  check("preview: only aim findings show where the player looked", wide.look === null);
  // Nuke-like: the lower floor is drawn 400 px to the right and has its own origin.
  const floors = { ...row, config: { ...base.config, lower: { below: -400, posX: -2560 - 400 * 5, posY: 2560 } } };
  const [up, low] = [momentPicture({ ...floors, frames: pair({ x: 300, y: -900 }) })!, momentPicture({ ...floors, frames: pair({ x: 300, y: -900, z: -800 }) })!];
  const foeX = (o: typeof up) => o.players.find((x) => x.side === "CT")!.x;
  check("preview: an enemy on the lower floor is drawn on that floor", Math.round(foeX(low) - foeX(up)) === 400);
  const train = { ...row, config: { ...base.config, lower: { below: -400, radarImage: "/low.webp" } } };
  check("preview: the picture is of the player's own floor", momentPicture({ ...train, frames: pair({}, { z: -500 }) })!.radarImage === "/low.webp" && momentPicture({ ...train, frames: pair({ z: -500 }) })!.radarImage === "/r.webp");
  const far = { id: "far", picture: wide };
  const close = { id: "close", picture: momentPicture({ ...row, frames: pair({ x: 900 }) }) };
  const none = { id: "none", picture: null };
  check("preview: noise picks the nearest enemy, a round without a picture goes last", orderMoments("noise", [none, far, close]).map((m) => m.id).join() === "close,far,none");
  check("preview: other advice keeps the order", orderMoments("crosshair", [none, far, close]).map((m) => m.id).join() === "far,close,none");
  const crop = pictureCrop([[10, 10], [60, 900]]);
  check("preview: tall scenes still fit", crop.y <= 10 && crop.y + crop.h >= 900 && Math.abs(crop.w / crop.h - 16 / 9) < 0.01);
  check("preview: no frame of the player, no picture", momentPicture({ ...base, steamId: "x" }) === null);
}

// ─── Report ────────────────────────────────────────────────

let failed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  if (!ok) failed++;
}
console.log(`\n${checks.length - failed}/${checks.length} passed`);
if (failed > 0) process.exit(1);
