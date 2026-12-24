/**
 * Regression test for Findings and the "what to improve" report (S10).
 * Run: npm run test:findings
 *
 * Checks:
 * 1. the catalog: every type has a category, advice, a drill, a pro reference and a clip,
 * 2. mechanics moments → moving_shot / late_strafe with the right severity,
 * 3. aim moments → one finding type each, enemy carried as the clip target,
 *    jump-scouting with the SSG 08 not reported,
 * 4. every finding has a round, a tick and one piece of advice,
 * 5. metrics: too few samples are not judged,
 * 6. the report: ranking, top 3, metric-only issues, strengths, categories, totals,
 * 7. costly situations: grouping, the death that ends one, main cause, insights, game clock,
 * 8. the mechanics screen: furthest metric, small samples, scale, moments,
 * 9. comparing two players: the 99% test, the three groups, who won the matches they shared,
 * 10. a player over several matches: causes per match, map choice, positions, rates against pros, form,
 * 11. the report's cards and clip window: clip range, facts, timeline, the one number,
 * 12. the death list and its map, numbers next to the pros,
 * 13. the match economy: the sentence about gear, where the money went wrong.
 *
 * No demo file or database required — everything here is pure.
 */
import {
  CATEGORIES,
  FINDING_TYPES,
  FINDING_TYPE_KEYS,
  findingDef,
  type FindingType,
} from "@/lib/findings/catalog";
import { detectFindings, fromAim, fromMechanics } from "@/lib/findings/detect";
import { buildReport, formatMetric, allPlayerMetrics,
  playerMetrics, type AimSummary, type MechanicsSummary } from "@/lib/findings/report";
import { isHiddenMetric } from "@/lib/findings/hidden";
import { fmtRoundTime } from "@/lib/findings/clock";
import { CAUSES, causeAdvice, causeName, causeOf } from "@/lib/findings/causes";
import { buildMechanicsView, mechanicsMoments, weaponRows } from "@/lib/findings/mechanics-view";
import { buildEconomy, type Economy, type EconomyInput } from "@/lib/match/economy";
import { economyBreaks, fisher, gearVerdict, roundsLabel } from "@/lib/match/economy-story";
import { bestRound, buildDuo, duoFacts, duoTraits, openingFact, type DuoKill } from "@/lib/match/duo";
import { compareAxis, compareStats, COMPARE_STATS, fromAxis, summarizeShared, Z_CERTAIN, type CompareMatch, type SharedMatch } from "@/lib/match/compare";
import {
  buildPlayerHistory, form, mapShares, MIN_RATE_SAMPLES, RATE_PARTS, rateRows,
  type HistoryMatchInput, type RateInput,
} from "@/lib/findings/player-history";
import { featuredRound, matchFact, runningScores, sideSpans } from "@/lib/match/story";
import { MAP_ASPECT, roundMap } from "@/lib/match/round-map";
import type { RoundEvent, RoundMark } from "@/lib/match/overview";
import { deathPatterns, deathPatternsBySide, mainKiller, playerDeaths, spreadMarks, type PlayerDeath } from "@/lib/findings/deaths";
import { buildAxis, measuredNorm, numberRow, numbersInMatch, standingOf, type PlayerNumbers } from "@/lib/findings/numbers";
import { PLACE_MOMENTS, placeBalance, spreadLabels, type PlaceEvent } from "@/lib/findings/player-places";
import { sideNumbers, sideRows, sideStyle, skillLanes, usualRole, type ScoreRow } from "@/lib/findings/player-portrait";
import { proNorm } from "@/lib/norms/norms";
import { SITUATION_CLIP_S, buildSituations, costlyCounts, shownSituations, situationClip, type Situation, type SituationKill } from "@/lib/findings/situations";
import type { FindingView } from "@/lib/findings/view";
import { calmTracks, findingFact, toBigRoundView, toDeathViews, toSituationView } from "@/components/match/situation-view";
import { bigRounds, buildRoundLine, weaponCounts } from "@/lib/findings/round-line";
import { ruleSideAtRound } from "@/lib/utils/sideSplit";
import { insightNumber, metricOfCause } from "@/components/match/situation-metric";
import { clipShareSchema } from "@/lib/clips/clip-schema";
import { METRIC_UNIT } from "@/lib/norms/view";
import { createT, type MessageKey } from "@/lib/i18n/translate";
import type { MovementMoment } from "@/lib/analysis/movement";
import type { AimMoment } from "@/lib/analysis/aim";

const checks: [string, boolean][] = [];
const check = (label: string, ok: boolean) => checks.push([label, ok]);

const P = "76561190000000001";
const E = "76561190000000002";

// ─── 1. Catalog ──────────────────────────────────────────

const categoryKeys = new Set(CATEGORIES.map((c) => c.key));
check(
  "every type: known category, advice, drill, pro, why, clip",
  FINDING_TYPE_KEYS.every((t) => {
    const d = FINDING_TYPES[t];
    return (
      categoryKeys.has(d.category) && d.advice.length > 20 && d.drill.length > 10 &&
      d.why.length > 20 && d.clip.before > 0 && d.clip.after > 0 && d.weight > 0
    );
  })
);
check("S12 categories have types and are no longer 'planned'", ["teamplay", "economy", "positioning"].every(
  (k) => !CATEGORIES.find((c) => c.key === k)?.plannedIn && FINDING_TYPE_KEYS.some((t) => FINDING_TYPES[t].category === k)
));
check("utility (S11) is live", !CATEGORIES.find((c) => c.key === "utility")?.plannedIn);
check("unknown type gets a fallback definition", findingDef("smoke_too_early").label === "smoke_too_early");

// ─── 2. Mechanics ────────────────────────────────────────

const mv = (over: Partial<MovementMoment>): MovementMoment => ({
  roundNumber: 3, tick: 5000, roundTime: 40.5, weapon: "ak47", speed: 180, threshold: 73,
  airborne: false, hit: false, strafeMs: null, enemy: E, ...over,
});
const mech = fromMechanics([
  {
    steamId: P,
    moments: [
      mv({}), // running miss → high
      mv({ speed: 100, tick: 5100 }), // a bit fast, miss → medium
      mv({ hit: true, tick: 5200 }), // hit → low
      mv({ strafeMs: 45, speed: 110, tick: 5300 }), // braking, miss → late_strafe medium
      mv({ strafeMs: 0, tick: 5400 }), // never braked → moving_shot
      mv({ airborne: true, speed: 60, tick: 5500 }), // jump shot
    ],
  },
]);
check("6 mechanics findings", mech.length === 6);
check("running miss = high moving_shot", mech[0].type === "moving_shot" && mech[0].severity === "high" && mech[0].costly);
check("slightly fast miss = medium", mech[1].severity === "medium");
check("moving hit = low, not costly", mech[2].severity === "low" && !mech[2].costly);
check(
  "braking shot = late_strafe with braking time",
  mech[3].type === "late_strafe" && mech[3].values.some((v) => v.label === "Hamowanie" && v.value === 45) && mech[3].severity === "medium"
);
check("strafeMs 0 = moving_shot, not late_strafe", mech[4].type === "moving_shot");
check("airborne advice is about landing", mech[5].type === "moving_shot" && /wyląduj/i.test(mech[5].advice));
check("movement enemy becomes the clip target", mech[0].targetSteamId === E);
check("speed value carries the threshold", mech[0].values[0].value === 180 && mech[0].values[0].ref === 73);

// ─── 3. Aim ──────────────────────────────────────────────

const am = (type: AimMoment["type"], over: Partial<AimMoment> = {}): AimMoment => ({
  type, roundNumber: 5, tick: 9000, roundTime: 30, value: 20, detail: "x", costly: false, enemy: E, ...over,
});
const aim = fromAim([
  {
    steamId: P,
    moments: [
      am("crosshair", { value: 35, costly: true }),
      am("crosshair", { value: 18 }),
      am("reaction", { value: 650, costly: true }),
      am("spray", { value: 9, enemy: undefined }),
      am("overflick", { value: 5 }),
      am("dry_peek", { value: 240, costly: true, advantage: true }),
      am("dry_peek", { value: 120, costly: true, advantage: false }),
      am("noise", { value: 1.2, costly: true }),
      am("jump", { value: 600 }),
      am("air_shot", { weapon: "ak47", value: 250, enemy: undefined }),
      am("air_shot", { weapon: "ssg08", value: 10, enemy: undefined }),
      am("reload", { value: -1, costly: true }),
    ],
  },
]);
const byType = (t: string) => aim.filter((f) => f.type === t);
check("one finding per aim moment, SSG jump shot skipped", aim.length === 11 && byType("air_shot").length === 1);
check("costly 35° crosshair = high", byType("crosshair")[0].severity === "high");
check("18° crosshair that did not cost = low", byType("crosshair")[1].severity === "low");
check("650 ms reaction = high", byType("reaction")[0].severity === "high");
check("dry peek with a man up = high, otherwise medium", byType("dry_peek")[0].severity === "high" && byType("dry_peek")[1].severity === "medium");
check("costly noise = high, plain jump = medium", byType("noise")[0].severity === "high" && byType("jump")[0].severity === "medium");
check("enemy becomes the clip target", byType("dry_peek")[0].targetSteamId === E && byType("spray")[0].targetSteamId === null);
check("reload without clip data has no clip value", byType("reload")[0].values.length === 0);
const why = (type: AimMoment["type"], over: Partial<AimMoment>) => fromAim([{ steamId: P, moments: [am(type, over)] }])[0].advice;
check("spray advice follows the cause", why("spray", { cause: "control" }) !== why("spray", { cause: "moving" }) && why("spray", { cause: "range" }) === FINDING_TYPES.spray.advice);
check("dry peek advice: own flash or a mate's grenade", why("dry_peek", { cause: "own_flash" }).includes("flasha") && why("dry_peek", { cause: "mate_nade" }).includes("kolegi"));
check("aim categories", byType("dry_peek")[0].category === "duels" && byType("noise")[0].category === "sound" && byType("crosshair")[0].category === "aim");

// ─── 4. Every finding ────────────────────────────────────

const all = detectFindings({ mechanics: [{ steamId: P, moments: [mv({})] }], aim: [{ steamId: P, moments: [am("dry_peek", { costly: true }), am("spray", { roundNumber: 1 })] }] });
const withHidden = { mechanics: [], aim: [{ steamId: P, moments: [am("noise", {}), am("reaction", { value: 650 }), am("dry_peek", { costly: true })] }] };
check("detectFindings leaves out hidden types", detectFindings(withHidden).map((f) => f.type).join() === "dry_peek");
check("…unless asked for them", detectFindings({ ...withHidden, includeHidden: true }).length === 3);
check("detectFindings sorts by round, tick", all.map((f) => f.roundNumber).join(",") === "1,3,5");
check(
  "every finding has round, tick, advice, category of its type",
  [...mech, ...aim].every(
    (f) => f.roundNumber > 0 && f.tick > 0 && f.advice.length > 20 && f.category === FINDING_TYPES[f.type].category
  )
);

// ─── 5. Metrics ──────────────────────────────────────────

const mechSummary: MechanicsSummary = {
  firstShots: 40, firstShotsMoving: 16, firstShotHits: 8, hits: 60, headHits: 33,
  counterStrafes: 3, counterStrafeAvgMs: 220,
};
const aimSummary: AimSummary = {
  duels: 30, duelsUnseen: 4,
  crosshairSamples: 20, crosshairAvgDeg: 9, crosshairMedianDeg: 8, crosshairBad: 4,
  reactionSamples: 12, reactionMedianMs: 280,
  ttdSamples: 2, ttdMedianMs: 900,
  sprays: 5, sprayBullets: 30, sprayHits: 3,
  flicks: 4, trackings: 6, preaims: 5, overflicks: 1,
  peeks: 10, peeksWon: 3, dryPeeks: 6, dryPeeksLost: 5,
  noiseEpisodes: 1, noiseCostly: 1, jumps: 4, jumpsNearEnemy: 0, airShots: 1,
  reloads: 8, badReloads: 1, reloadData: true,
};
const metrics = playerMetrics(mechSummary, aimSummary);
const metric = (k: string) => metrics.find((m) => m.key === k)!;
check("10 metrics (4 mechanics + 6 aim), 14 with the hidden ones", metrics.length === 10 && allPlayerMetrics(mechSummary, aimSummary).length === 14);
check("hidden metrics never reach the player", metrics.every((m) => !isHiddenMetric(m.key)));
check("time to damage is a number without a verdict", playerMetrics(mechSummary, { ...aimSummary, ttdSamples: 40 }).find((m) => m.key === "ttd")?.status === "none");
check("40% first shots moving = bad", metric("moving_first").value === 40 && metric("moving_first").status === "bad");
check("counter-strafe over 3 samples is not judged", metric("strafe").status === "none");
check("time to damage over 2 samples is not judged", metric("ttd").status === "none");
check("20% first bullet = bad, 55% HS = good", metric("first_bullet").status === "bad" && metric("hs").status === "good");
check("count metrics are judged at any sample size", metric("reload").status === "warn");
check("formatMetric", formatMetric({ value: 8, unit: "°" }) === "8°" && formatMetric({ value: 280, unit: "ms" }) === "280 ms" && formatMetric({ value: null, unit: "%" }) === "–");

// ─── 6. Report ───────────────────────────────────────────

const findings = [
  ...fromMechanics([{ steamId: P, moments: [mv({}), mv({ tick: 6000, roundNumber: 4 }), mv({ hit: true, roundNumber: 7 })] }]),
  ...fromAim([{
    steamId: P,
    moments: [
      am("dry_peek", { costly: true, advantage: true, roundNumber: 2 }),
      am("dry_peek", { costly: true, advantage: true, roundNumber: 6 }),
      am("dry_peek", { costly: true, advantage: true, roundNumber: 9 }),
      am("air_shot", { weapon: "ak47" }),
      am("air_shot", { weapon: "ak47", roundNumber: 8 }),
      am("crosshair", { value: 18, roundNumber: 10 }),
    ],
  }]),
];
const report = buildReport(findings, metrics);
const topTypes = report.top.map((i) => i.type);
check("top 3 = moving shots, dry peeks, first bullet (metric only)", report.top.length === 3 &&
  ["moving_shot", "dry_peek", "first_bullet"].every((t) => topTypes.includes(t)));
check("air shots (2 low) never in top 3", !topTypes.includes("air_shot"));
check("issues sorted by score", report.issues.every((x, i, a) => i === 0 || a[i - 1].score >= x.score));
const fb = report.issues.find((i) => i.type === "first_bullet")!;
check("metric-only issue has no moments, keeps its metric", fb.findings.length === 0 && fb.metric?.key === "first_bullet" && fb.severity === "high");
const dp = report.issues.find((i) => i.type === "dry_peek")!;
check("dry peek issue: 3 high, all costly, worst first", dp.high === 3 && dp.costly === 3 && dp.findings[0].severity === "high");
const ms = report.issues.find((i) => i.type === "moving_shot")!;
check("moving shot findings ordered high → low", ms.findings[0].severity === "high" && ms.findings[ms.findings.length - 1].severity === "low");
check("strengths = good metrics (HS…)", report.strengths.some((m) => m.key === "hs") && report.strengths.every((m) => m.status === "good"));
check("a good metric with moments is not in the top", !topTypes.includes("crosshair") || metric("crosshair").status !== "good");
check("8 categories, planned ones empty", report.byCategory.length === 8 &&
  report.byCategory.filter((c) => c.category.plannedIn).every((c) => c.issues.length === 0));
check("shooting category holds moving shots and first bullet", report.byCategory.find((c) => c.category.key === "shooting")!.issues.some((i) => i.type === "first_bullet"));
check("totals", report.totals.findings === findings.length && report.totals.rounds === new Set(findings.map((f) => f.roundNumber)).size &&
  report.totals.high + report.totals.medium + report.totals.low === findings.length);

const empty = buildReport([], playerMetrics(null, null));
check("no data → empty report", empty.top.length === 0 && empty.issues.length === 0 && empty.strengths.length === 0);

// ─── 7. Costly situations ────────────────────────────────

const at = (type: string, roundNumber: number, second: number, costly = false, steamId = P) => ({
  id: `${type}-${roundNumber}-${second}`, type, steamId, roundNumber, tick: 10_000 * roundNumber + second * 64, roundTime: second, costly,
});
const dies = (roundNumber: number, second: number): SituationKill => ({
  roundNumber, tick: 10_000 * roundNumber + second * 64, victimSteamId: P, attackerSteamId: E, attackerName: "E", weapon: "ak47", headshot: true,
});
const sitMatch = { tickRate: 64, kills: [dies(1, 30), dies(2, 21), dies(4, 90)], plants: new Map([[2, 20_000 + 10 * 64]]) };
const sitFindings = [
  at("noise", 1, 26, true), at("moving_shot", 1, 29, true), at("untraded_death", 1, 30, true),
  at("noise", 1, 50),
  at("reload", 2, 20, true), at("untraded_death", 2, 21, true),
  at("moving_shot", 3, 40, true), at("late_strafe", 3, 44.5, true), at("missed_trade", 3, 55, true),
  at("bad_force", 4, 0, true),
  at("moving_shot", 1, 28, true, E),
];
const sit = buildSituations(sitFindings, sitMatch, P);
check("mistakes ≤ 5 s apart are one situation, later ones another", sit.all.map((s) => `${s.round}:${s.findings.length}`).join() === "1:3,1:1,2:2,3:2,3:1");
check("only situations that cost something are costly", sit.costly.length === 4 && !sit.costly.some((s) => s.findings[0].roundTime === 50));
check("a death ends its situation and carries the weapon", sit.costly[0].death?.weapon === "ak47" && sit.costly[0].roundTime === 30 && sit.costly[2].death === null);
check("two types of one habit count as one cause", sit.costly[2].causes.join() === "movingShot");
check("dying in a reload is filed under the reload", sit.costly[1].main === "reload");
check("whole-round buys are not situations", !sit.all.some((s) => s.round === 4));
check("insights: at most 3, the rest is what they leave out", sit.insights.length === 3 &&
  sit.rest.every((s) => !sit.insights.some((i) => i.situations.includes(s))));
check("a cause counts each situation once", sit.insights.find((i) => i.cause === "movingShot")!.situations.length === 2);
check("counts per player", costlyCounts(sitFindings, sitMatch, [P, E]).get(E) === 1);
check("game clock counts down and switches to the bomb", fmtRoundTime(26) === "1:29" && fmtRoundTime(sit.costly[1].roundTime, sit.costly[1].plantTime) === "C4 0:29" && fmtRoundTime(200) === "0:00");
check("every finding type has a cause", FINDING_TYPE_KEYS.every((k) => causeOf(k) != null) && causeOf("nope") === null);
check("every cause has a name and advice of at most 10 words, PL and EN", (["pl", "en"] as const).every((l) => {
  const t = createT(l);
  return CAUSES.every((c) => t(causeName(c)) !== causeName(c) && t(causeAdvice(c)).split(" ").length <= 10);
}));

// ─── 8. Mechanics screen ─────────────────────────────────

const pro = (p25: number, p50: number, p75: number, source: "pro" | "reference" = "reference") => ({ p25, p50, p75, p10: null, p90: null, n: 0, source, metric: "", map: "all" });
const mechOf = (over: Partial<MechanicsSummary>): MechanicsSummary => ({ firstShots: 40, firstShotsMoving: 12, firstShotHits: 16, hits: 60, headHits: 12, counterStrafes: 20, counterStrafeAvgMs: 60, ...over });
/** The player against nine ordinary ones; the first four are teammates. */
const mechView = (mine: Partial<MechanicsSummary>, normOf: (k: string) => ReturnType<typeof pro> | null = () => null, judged = true, peers = 9) =>
  buildMechanicsView(
    [
      ...Array.from({ length: peers }, (_, i) => ({ steamId: `q${i}`, name: `q${i}`, mate: i < 4, mech: mechOf({ firstShotsMoving: 10 + (i % 5), counterStrafeAvgMs: 50 + i * 3 }), aim: null })),
      { steamId: P, name: "P", mate: false, mech: mechOf(mine), aim: null },
    ],
    P,
    { normOf, judged: () => judged, situations: sit.all as unknown as Situation[] }
  );
const rowOf = (v: ReturnType<typeof mechView>, key: string) => [...v.main, ...v.other].find((r) => r.metric.key === key)!;
const runs = mechView({ firstShotsMoving: 32 });
check("mechanics: the weakest number of the match leads, with its costly situations", runs.spotlight?.metric.key === "moving_first" && runs.spotlight.out === "worst" && runs.spotlight.costly && runs.spotlight.situations.length === 2 && runs.spotlight.standing?.from === 10);
check("mechanics: within the noise nothing is singled out, the highest place opens the screen unmarked", (({ spotlight: s }) => s != null && s.out === null && s.situations.length === 0)(mechView({})));
check("mechanics: with nothing weak the best number leads, without moments", (({ spotlight: s }) => s?.metric.key === "first_bullet" && s.out === "best" && s.situations.length === 0)(mechView({ firstShotHits: 34 })));
check("mechanics: tries behind each rate; a handful has no place", (({ me, standing, axis }) => me.part === 4 && me.samples === 5 && me.small && standing === null && axis?.me === null && axis.others.length === 9)(rowOf(mechView({ firstShots: 5, firstShotsMoving: 4 }), "moving_first")));
check("mechanics: a tiny sample is never singled out", (() => { const v = mechView({ firstShots: 4, firstShotsMoving: 4, firstShotHits: 0, hits: 3, headHits: 0, counterStrafes: 1 }); return v.spotlight === null && v.main.every((r) => r.me.small && r.out === null); })());
check("mechanics: teammates only beside the player, the best of the team marked", (({ me, mates }) => mates.length === 4 && mates.map((c) => c.best).join() === "true,false,false,false" && !me.best)(rowOf(runs, "strafe")));
check("mechanics: estimated norms are never shown", (() => { const r = rowOf(mechView({ firstShotsMoving: 32 }, () => pro(8, 12, 17)), "moving_first"); return r.axis?.pro === null && r.verdict === null; })());
check("mechanics: measured norms give a mark and, once the pools are big enough, a verdict", (() => {
  const norm = () => pro(8, 12, 17, "pro");
  const [judgedRow, early] = [true, false].map((j) => rowOf(mechView({ firstShotsMoving: 32 }, norm, j), "moving_first"));
  return judgedRow.axis?.pro?.value === 12 && judgedRow.verdict === "worse" && early.axis?.pro?.value === 12 && early.verdict === null;
})());
check("mechanics: a metric that isn't reported has no row", !runs.main.some((r) => r.metric.key === "spray" || r.metric.key === "crosshair") && runs.other.length === 0);
const gun = (weapon: string, hits: number, shots: number) => ({ weapon, hits, shots, movingShots: 0, firstShots: 0, firstShotsMoving: 0, firstShotHits: 0, headHits: 0 });
const guns = weaponRows([gun("mp9", 60, 120), gun("ak47", 24, 120), gun("m4a1", 1, 80), gun("awp", 5, 9), gun("nova", 9, 40)], Array.from({ length: 4 }, () => [gun("ak47", 20, 100), gun("mp9", 25, 100), gun("galilar", 20, 100)]));
check("weapons: strong, level and weak against the same weapon, its class when nobody else had it", guns.map((g) => `${g.weapon}:${g.out ?? "-"}:${g.rest?.by ?? "-"}`).join() === "mp9:best:weapon,ak47:-:weapon,m4a1:worst:class,nova:-:-,awp:-:-" && guns[4].small);
const moments8 = mechanicsMoments(sit.all.map((s) => ({ ...s, findings: s.findings.map((f) => ({ ...f, category: FINDING_TYPES[f.type as FindingType].category })) })) as unknown as Situation[]);
check("mechanics: moments keep only mechanical causes", moments8.length === 4 && moments8.every((m) => !m.causes.includes("alone") && !m.causes.includes("missedTrade")));
// ─── 9. Two players compared ─────────────────────────────

const game = (over: Partial<CompareMatch> = {}): CompareMatch => ({
  rounds: 20, kills: 14, deaths: 14, adr: 75, utilityDamage: 100, flashAssists: 1, firstKills: 2, firstDeaths: 2,
  clutchWins: 0, clutchAttempts: 1, costly: 10, mech: null, aim: null, tactics: null, ...over,
});
const times = (n: number, m: CompareMatch) => Array.from({ length: n }, () => m);
const statOf = (a: CompareMatch[], b: CompareMatch[], key: string) => compareStats(a, b).find((r) => r.key === key)!;
/** Exact two-sided binomial p-value of a split of events between two equal samples. */
const exactP = (few: number, total: number) => {
  let term = 0.5 ** total;
  let tail = term;
  for (let i = 1; i <= few; i++) tail += term = (term * (total - i + 1)) / i;
  return Math.min(1, 2 * tail);
};
check("identical players: nothing is certain, equal numbers with enough events are similar", (() => {
  const rows = compareStats(times(3, game()), times(3, game()));
  return rows.length === COMPARE_STATS.length && rows.every((r) => r.group === "similar" || r.group === "unsure") &&
    rows.find((r) => r.key === "kills")!.group === "similar";
})());
check("the count test agrees with the exact 99% test (small counts included)", (() => {
  for (let total = 1; total <= 60; total++) {
    for (let few = 0; few * 2 <= total; few++) {
      const z = statOf([game({ flashAssists: few })], [game({ flashAssists: total - few })], "flashAssists").z;
      const p = exactP(few, total);
      if (z >= Z_CERTAIN && p > 0.0125) return false;
      if (z < Z_CERTAIN && p < 0.005) return false;
    }
  }
  return true;
})());
const clear = statOf(times(10, game({ kills: 20 })), times(10, game({ kills: 10 })), "kills");
check("a clear gap over ten matches is certain and names the better one", clear.group === "a" && clear.matchesNeeded === null && clear.a.sum === 200);
check("fewer is better for deaths", statOf(times(10, game({ deaths: 9 })), times(10, game({ deaths: 15 })), "deaths").group === "a");
const early = statOf([game({ rounds: 10, firstDeaths: 0 })], [game({ rounds: 10, firstDeaths: 2 })], "firstDeath");
check("dying first 0 against 2 times in one match is not enough data", early.group === "unsure" && early.matchesNeeded != null && early.matchesNeeded > 1);
check("0 against 0 in one match is not 'similar' either", statOf([game({ rounds: 10, firstDeaths: 0 })], [game({ rounds: 10, firstDeaths: 0 })], "firstDeath").group === "unsure");
const peeky = (won: number, peeks: number) => [game({ aim: { crosshairSamples: 0, crosshairMedianDeg: null, peeks, peeksWon: won } })];
check("under ten tries nothing is judged, whatever the gap", statOf(peeky(0, 9), peeky(9, 9), "peeks").z === 0);
check("no analysis = no value, not zero", statOf([game()], peeky(5, 12), "peeks").a.value === null);
check("4% against 8% is not 'similar', 29% against 33% is", (() => {
  const trades = (made: number) => [game({ tactics: { deaths: 10, tradedDeaths: 0, tradeChances: 100, tradesMade: made } })];
  return statOf(trades(4), trades(8), "trades").group === "unsure" && statOf(trades(29), trades(33), "trades").group === "similar";
})());
const wild = Array.from({ length: 10 }, (_, i) => game({ kills: i % 2 ? 30 : 4 }));
check("a player who swings between matches needs more proof", statOf(wild, times(10, game({ kills: 12 })), "kills").group === "unsure" &&
  statOf(times(10, game({ kills: 17 })), times(10, game({ kills: 12 })), "kills").group === "a");
check("clutch wins without stored attempts are left out", statOf([game({ clutchWins: 2, clutchAttempts: 0 }), game({ clutchWins: 1, clutchAttempts: 4 })], [game()], "clutches").a.tries === 4);
const shared = (over: Partial<SharedMatch>): SharedMatch => ({
  a: { rating: 1.1, kills: 8, deaths: 8 }, b: { rating: 1.68, kills: 11, deaths: 4 }, opponents: true, duels: { a: 1, b: 6 }, ...over,
});
const met = summarizeShared([shared({})]);
check("opponents: duels lead and the better one is named", met.opponents && met.duels.b === 6 && met.winner === "b");
check("close ratings, or a K/D that disagrees: played alike", summarizeShared([shared({ b: { rating: 1.2, kills: 11, deaths: 4 } })]).winner === null &&
  summarizeShared([shared({ b: { rating: 1.4, kills: 7, deaths: 9 } })]).winner === null);
const even = shared({ b: { rating: 1.1, kills: 8, deaths: 8 }, opponents: false, duels: { a: 3, b: 0 } });
check("teammates: no duels; better in 1 of 3 matches is not a winner, 2 of 3 is", (() => {
  const once = summarizeShared([shared({ opponents: false }), even, even]);
  const twice = summarizeShared([shared({ opponents: false }), shared({ opponents: false }), even]);
  return !once.opponents && once.duels.a === 0 && once.winner === null && once.better.b === 1 && twice.winner === "b";
})());
const others = [6, 8, 10, 12, 14, 16].map((kills) => [game({ kills })]);
const pairAxis = compareAxis(statOf([game({ kills: 18 })], [game({ kills: 7 })], "kills"), others)!;
check("axis: both players among the others, better to the right, the middle is of the others alone",
  pairAxis.me === 96 && pairAxis.rival > 4 && pairAxis.rival < pairAxis.median.pos && pairAxis.others.length === 6 && fromAxis({ unit: "rate", digits: 2 }, pairAxis.median.value) === 0.55);
check("axis: fewer deaths stand to the right", (() => {
  const axis = compareAxis(statOf([game({ deaths: 16 })], [game({ deaths: 8 })], "deaths"), [9, 10, 11, 12, 13].map((deaths) => [game({ deaths })]))!;
  return axis.me === 4 && axis.rival === 96;
})());
check("axis: no axis with a handful of tries or too few others",
  compareAxis(statOf(peeky(3, 5), peeky(9, 12), "peeks"), others) === null && compareAxis(statOf([game()], [game()], "kills"), others.slice(0, 4)) === null);

// Two players round by round: M and N, enemies X and Y, 64 ticks a second.
const duoKill = (attackerSteamId: string, victimSteamId: string, second: number, isFirstKill = false): DuoKill => ({ tick: second * 64, attackerSteamId, victimSteamId, isFirstKill });
const duoRounds = [
  { number: 1, winner: "CT", kills: [duoKill("M", "X", 10, true), duoKill("M", "Y", 12), duoKill("M", "Z", 14)] },
  { number: 2, winner: "T", kills: [duoKill("X", "M", 10, true), duoKill("N", "X", 12)] },
  { number: 3, winner: "T", kills: [duoKill("X", "M", 10, true), duoKill("N", "X", 14)] },
  { number: 13, winner: "T", kills: [duoKill("M", "N", 20, true), duoKill("Y", "M", 25)] },
];
const duoOf = (n: "CT" | "T") => buildDuo({
  tickRate: 64, a: "M", b: "N", tradeWindow: 3, rounds: duoRounds,
  teamOf: new Map([["M", "CT"], ["N", n], ["X", "T"], ["Y", "T"], ["Z", "T"]]),
  sideAt: (team, round) => (round <= 12 ? team : team === "CT" ? "T" : "CT"),
});
const mates = duoOf("CT");
const [duo1, duo2, duo3, duo13] = mates.flatMap((h) => h.rounds);
check("duo: halves carry the first player's side and score", mates.map((h) => `${h.side} ${h.won}:${h.lost}`).join() === "CT 1:2,T 1:0" && duo13.won);
check("duo: a won round with two kills more is carried, it opens at the first kill", duo1.a.facts.carry === 640 && duo1.a.facts.opened === 640 && duo1.b.facts.survived === null && !duo1.b.died);
check("duo: killing the partner's killer counts within 3 s only", duo2.b.facts.trade === 768 && duo2.a.facts.firstDeath === 640 && duo3.b.facts.trade === undefined);
check("duo: a team kill is no kill, no opening and no first death", duo13.a.kills === 0 && duo13.a.facts.opened === undefined && duo13.b.died && duo13.b.facts.firstDeath === undefined);
const rivals = duoOf("T");
check("duo: opponents have duels, never trades or carried rounds", (() => {
  const last = rivals[1].rounds[0];
  return last.a.facts.duel === 1280 && last.b.facts.firstDeath === 1280 && rivals.every((h) => h.rounds.every((r) => [r.a, r.b].every((l) => l.facts.trade === undefined && l.facts.carry === undefined)));
})());
const mateFacts = duoFacts([{ opponents: false, halves: mates }]);
check("duo: facts count rounds in a fixed order, one that never happened is left out", mateFacts.map((f) => `${f.key} ${f.a}:${f.b}`).join() === "carry 1:0,opened 1:0,firstDeath 2:0,trade 0:1,survived 1:3");
check("duo: opponents start on their duels, teammates on the most lopsided fact", openingFact(duoFacts([{ opponents: true, halves: rivals }])) === "duel" && openingFact(mateFacts) === "firstDeath" && openingFact([]) === null);
check("duo: a trait needs three rounds more and a quarter more; opening duels count won and lost ones", (() => {
  const traits = duoTraits(mateFacts);
  const close = duoTraits([{ key: "survived", a: 20, b: 23, lead: null }]);
  return traits.a?.key === "contact" && traits.a.a === 3 && traits.b === null && close.a === null && close.b === null;
})());
check("duo: best round is the one with most kills, null without two", (() => {
  const best = bestRound([{ opponents: false, halves: mates }], "a");
  return best?.nr === 1 && best.kills === 3 && best.match === 0 && bestRound([{ opponents: false, halves: mates }], "b") === null;
})());
// ─── 10. A player over several matches ────────────────────

const spot = (x: number) => ({ x, y: 0, z: 0 });
const histKill = (k: SituationKill, victimX: number, attackerX = 0) => ({ ...k, victimName: "V", victimPos: spot(victimX), attackerPos: spot(attackerX) });
const frag = (roundNumber: number, second: number): SituationKill => ({ ...dies(roundNumber, second), victimSteamId: E, attackerSteamId: P });
const histMatch = (over: Partial<HistoryMatchInput> = {}): HistoryMatchInput => ({
  matchId: "m", map: "de_mirage",
  match: { ...sitMatch, kills: [histKill(dies(1, 30), 100), histKill(dies(2, 21), 200), histKill(frag(3, 41), 0, 300)] },
  findings: sitFindings.map((f) => ({ ...f, targetSteamId: E })),
  sideOf: (r) => (r <= 2 ? "CT" : "T"),
  winners: new Map([[1, "T"], [2, "CT"], [3, "T"]]),
  ...over,
});
const waiting = histMatch({ matchId: "w", findings: null });
const quiet = histMatch({ matchId: "q", map: "de_nuke", findings: [] });
const hist = buildPlayerHistory([histMatch(), waiting, quiet, histMatch({ matchId: "m2", map: "de_nuke" })], P);
check("history counts what the match report counts, null while a match waits", hist.costly.join() === `${sit.costly.length},,0,${sit.costly.length}`);
const movingRow = hist.causes.find((c) => c.cause === "movingShot")!;
check("a cause's cells are its situations per match", movingRow.counts.join() === "2,0,0,2" && movingRow.total === 4 && movingRow.deaths === 2);
check("newest match first, its rounds in order", movingRow.situations.map((i) => `${hist.situations[i].match}:${hist.situations[i].round}`).join() === "3:1,3:3,0:1,0:3");
check("causes rank as in the report", hist.causes.slice(0, 3).map((c) => c.cause).join() === sit.insights.map((i) => i.cause).join());
check("side, result, killer and place come with a situation", (() => {
  const [r1, r2, r3, r3late] = hist.situations;
  return r1.side === "CT" && r1.lost && r1.target === E && r1.pos?.x === 100 && !r2.lost && r3.side === "T" && r3.pos?.x === 300 && !r3.death && r3late.pos === null;
})());
const shares = mapShares([0, 0, 0, 1, 2, 2, 3, 3, 3].map((match) => ({ match })), ["mirage", "mirage", "nuke", "inferno", null]);
check("map by situations per match, single matches last", shares.map((s) => `${s.map}:${s.perMatch}`).join() === "mirage:2,inferno:3,nuke:2");
const placeEvent = (round: number, kill: boolean, over: Partial<PlaceEvent> = {}): PlaceEvent => ({
  match: "m1", round, tick: round * 1000, kill, other: "V", weapon: "AK-47", hs: false, x: 100, y: 100, side: "CT", place: "Mid", ...over,
});
const balance = placeBalance([
  placeEvent(1, true, { x: 0 }), placeEvent(2, true, { x: 90 }), placeEvent(3, false, { x: 120, place: "mid" }),
  placeEvent(4, false, { side: "T" }), placeEvent(5, false, { side: "T" }), placeEvent(6, true, { place: "B" }), placeEvent(7, false, { place: "B" }),
  placeEvent(8, true, { place: null }),
]);
check("places: one row per side whatever the letter case, split by the balance", balance.plus.map((p) => `${p.side} ${p.place} ${p.kills}:${p.deaths}`).join() === "CT Mid 2:1" &&
  balance.minus.map((p) => `${p.side} ${p.kills}:${p.deaths}`).join() === "T 0:2" && balance.even.length === 1);
check("places: a spot without a name stays in the rest", balance.rest?.kills === 1 && balance.rest.deaths === 0);
check("places: the label stands where the player stood", balance.plus[0].at.x === 90);
const packed = placeBalance([...Array.from({ length: 14 }, (_, i) => placeEvent(i + 1, true)), placeEvent(20, false, { place: "A" })], 1);
check("places: every duel counts, the latest moments are kept", packed.plus[0].kills === 14 && packed.plus[0].moments.length === PLACE_MOMENTS && packed.plus[0].moments[0].round === 1);
check("places: over the limit goes to the rest", (() => {
  const two = placeBalance([placeEvent(1, true), placeEvent(2, true), placeEvent(3, true, { place: "A" })], 1);
  return two.plus.length === 1 && two.rest?.kills === 1;
})());
check("places: no colour under 10 duels, none for the player's usual balance", balance.plus.concat(balance.minus).every((p) => p.verdict === null) && packed.plus[0].verdict === null);
check("places: a colour once the duels prove it", (() => {
  const many = [...Array.from({ length: 14 }, (_, i) => placeEvent(i, true)), ...Array.from({ length: 14 }, (_, i) => placeEvent(i, false, { place: "A" }))];
  const b = placeBalance(many);
  return b.plus[0].verdict === "good" && b.minus[0].verdict === "bad";
})());
const labelsAt = spreadLabels([{ x: 50, y: 50, w: 60, h: 20 }, { x: 52, y: 50, w: 60, h: 20 }, { x: 2, y: 190, w: 60, h: 20 }], 200, 200);
check("radar labels: moved apart, inside the picture", Math.abs(labelsAt[0].y - labelsAt[1].y) >= 22 && labelsAt[2].x === 30);

const score = (steamId: string, over: Partial<ScoreRow> = {}): ScoreRow => ({ steamId, kills: 10, deaths: 15, adr: 70, kast: 70, hsPercent: 40, firstKills: 1, utilityDamage: 0, ...over });
const field = [score(P, { kills: 20, deaths: 15, firstKills: 2 }), score("b", { kills: 25 }), score("c", { firstKills: 2 }), score("d", { deaths: 20 })];
const lanes = skillLanes([field], P);
const placeOfSkill = (k: string) => lanes.find((l) => l.skill === k)?.places[0].place;
check("place in the match: better ones in front, equals share the middle", placeOfSkill("kills") === 2 && placeOfSkill("entry") === 1.5 && placeOfSkill("survival") === 2);
check("place in the match: a skill everyone is equal in says nothing", placeOfSkill("utility") === undefined && placeOfSkill("adr") === undefined);
check("place in the match: the best skill is first", lanes[0].skill === "entry" && lanes[0].average === 1.5);
check("place in the match: an unknown KAST leaves the match out", !skillLanes([[score(P, { kast: null }), score("b")]], P).some((l) => l.skill === "kast"));
check("average place over matches", skillLanes([field, [score(P, { kills: 30 }), score("b"), score("c"), score("d")]], P).find((l) => l.skill === "kills")?.average === 1.5);
check("usual role: the most played one, both when equal", usualRole(["entry", "support", "entry", null])?.roles.join() === "entry" &&
  usualRole(["entry", "support"])?.roles.join() === "entry,support" && usualRole(["entry", "entry", "awp"])?.matches === 2 && usualRole([null]) === null);
const sideRound = (side: "CT" | "T", won: boolean, damage: number, deaths: number, frags = 0) => ({ side, won, damage, deaths, frags: Array.from({ length: frags }, () => ({ headshot: true })), judged: true });
const sidesOfGame = sideRows(
  sideNumbers([sideRound("CT", true, 100, 1, 2), sideRound("CT", true, 60, 1), sideRound("T", false, 40, 1, 1)], ["T"], "CT"),
  sideNumbers([sideRound("CT", true, 100, 1, 2), sideRound("CT", true, 60, 1), sideRound("T", false, 40, 1, 1)], ["T"], "T")
);
check("sides: numbers of each, bars against the longer one", sidesOfGame.map((r) => `${r.key} ${r.ct} ${r.t}`).join("; ") === "won 1 0; kd 1 1; adr 80 40; hs 1 1; costly 0 1" && sidesOfGame[2].bars.join() === "1,0.5");
check("sides: a side never played has no numbers", sideRows(sideNumbers([sideRound("CT", true, 10, 0)], [], "CT"), sideNumbers([], [], "T")).every((r) => r.t === null));
const styleOf = (rounds: number, contactTimeS: number | null) => ({ side: "CT" as const, rounds, firstContacts: 2, contactTimeS, deathTimeS: null, teamDistance: 400, zones: { A: 3, B: 0, mid: 1 } });
check("style: match medians weigh by rounds, an unknown one is left out", (() => {
  const s = sideStyle([styleOf(12, 10), styleOf(4, 30), styleOf(4, null)], "CT")!;
  return s.contactTimeS === 15 && s.firstContact === 0.3 && s.deathTimeS === null && s.zones?.A === 9 && sideStyle([styleOf(12, 10)], "T") === null;
})());

const mechSum = { firstShots: 20, firstShotsMoving: 5, firstShotHits: 9, hits: 40, headHits: 7, counterStrafes: 0, counterStrafeAvgMs: null };
const tacSum = {
  rounds: 20, deaths: 14, tradedDeaths: 2, isolatedDeaths: 5, tradeChances: 9, tradesMade: 4, openingDuels: 7, openingWins: 6,
  anchorRounds: 10, sameSpotRounds: 6, forceRounds: 1, badForces: 0,
};
const utilSum = {
  smokes: 9, smokesVoid: 1, smokesEarly: 0, flashes: 12, flashesBlinding: 8, flashesFollowed: 5, flashEnemySec: 9, flashTeamSec: 1, teamFlashes: 1,
  hes: 3, heDamage: 20, molotovs: 2, molotovDamage: 9, nadeTeamDamage: 0, nadesNoEffect: 1, deaths: 14, deathsWithUtility: 3, unusedUtilityValue: 900, inventoryData: true,
};
const rateInput: RateInput = { mech: mechSum, aim: null, tactics: tacSum, utility: utilSum };
const reportValues = new Map(allPlayerMetrics(mechSum, null, tacSum, utilSum).map((m) => [m.key, m]));
check("rates are the report's own percentages", (Object.keys(RATE_PARTS) as Array<keyof typeof RATE_PARTS>).every((k) => {
  const parts = RATE_PARTS[k](rateInput);
  const m = reportValues.get(k);
  return parts ? m?.value === Math.round((parts[0] / parts[1]) * 100) && m.samples === parts[1] : m == null;
}));
check("aim rates too", playerMetrics(null, aimSummary).filter((m) => m.key in RATE_PARTS).every((m) => {
  const parts = RATE_PARTS[m.key as keyof typeof RATE_PARTS]({ mech: null, aim: aimSummary, tactics: null, utility: null })!;
  return parts[1] === m.samples && (m.samples === 0 || m.value === Math.round((parts[0] / parts[1]) * 100));
}));
const rateList = rateRows(rateInput, (k) => proNorm(null, k));
check("too few attempts are not compared", !rateList.some((r) => r.key === "opening" || r.of < MIN_RATE_SAMPLES));
check("score: below 0 on the worse side of the pro median", ["moving_first", "traded_deaths"].every((k) => rateList.find((r) => r.key === k)!.score < 0) && rateList.find((r) => r.key === "trades")!.score > 0);
check("estimates are marked", rateList.every((r) => !r.measured));
check("form: last three against the ones before", form([1, 1, 1, 1.3, 1.3, 1.3])!.toFixed(2) === "0.30" && form([1, 1, 1, 1.5, 1.5]) === null);
// ─── 11. Cards and clip window of the report ──────────────

const clipOf = situationClip(sit.costly[0], 64);
check("clip: 2 s before the first mistake, ends 1.5 s after the death", clipOf.from === 10_000 + 24 * 64 && clipOf.to === 10_000 + 31.5 * 64);
const longClip = situationClip({ from: 10_000, to: 10_000 + 30 * 64 }, 64);
check("a long situation keeps the end of its clip", longClip.to - longClip.from === SITUATION_CLIP_S * 64 && longClip.to > 10_000 + 30 * 64);
const shown = shownSituations(sit.insights);
check("cards open on different situations when they can", shown.length === 3 && new Set(shown).size === 3 &&
  shown.every((k, i) => sit.insights[i].situations.some((s) => s.key === k)));

const view = (type: string, roundNumber: number, second: number, costly: boolean, rest: Partial<FindingView> = {}): FindingView => ({
  ...at(type, roundNumber, second, costly), label: type, category: "x", severity: costly ? "high" : "low", targetSteamId: E,
  values: [], detail: "", advice: "", proReady: false, ...rest,
});
const viewFindings = [
  view("noise", 1, 26, true, { values: [{ label: "Bieg", value: 1.5, unit: "s" }] }),
  view("noise", 1, 28, false, { values: [{ label: "Bieg", value: 0.4, unit: "s" }] }),
  view("untraded_death", 1, 30, true, { values: [{ label: "Najbliższy kolega", value: 2686, unit: "u" }] }),
  view("reload", 2, 20, true),
];
const viewSit = buildSituations(viewFindings, sitMatch, P);
const viewCtx = (l: "pl" | "en") => ({
  t: createT(l), locale: l, matchId: "m", match: sitMatch, nameOf: new Map([[P, "Ja"], [E, "s1mple"]]),
  hits: [{ roundNumber: 1, tick: 10_000 + 27 * 64, attackerSteamId: E }],
});
const v1 = toSituationView(viewSit.costly[0], viewCtx("pl"));
const row = (cause: string) => v1.rows.find((r) => r.cause === cause);
check("facts: distance as running time with a comma, who hit you by name", row("alone")?.fact === "kolega 10,7 s dalej" &&
  row("noise")?.fact === "trafił cię \u2068s1mple\u2069" && row("noise")?.count === 2);
check("facts in English use a dot", toSituationView(viewSit.costly[0], viewCtx("en")).rows.some((r) => r.fact === "teammate 10.7 s away"));
check("one time per situation, the main cause first", v1.time === "1:25" && v1.rows[0].cause === v1.main);
check("timeline: one dot a second, in order, the death last", v1.points.map((p) => p.time).join() === "1:29,1:27,1:25" && v1.points.at(-1)?.death === true);
check("a reload right before the death says so", toSituationView(viewSit.costly[1], viewCtx("pl")).rows[0].fact === "tuż przed śmiercią");
check("a shared clip is valid", [...viewSit.costly].every((s) => clipShareSchema.safeParse(toSituationView(s, viewCtx("pl")).share).success));
check("every finding type has a fact or stays silent, never a raw key", FINDING_TYPE_KEYS.every((type) => {
  const f = view(type, 1, 26, true, { detail: "x: smoke, HE (600 $)", values: [{ label: "Najbliższy kolega", value: 500, unit: "u" }, { label: "Wrogów", value: 2, unit: "" }] });
  return !findingFact(f, { death: null }, viewCtx("pl")).includes("raport.");
}));

const rate = (samples: number, value = 36, unit = "%") => ({ key: "moving_first", type: "moving_shot" as const, label: "x", value, unit, threshold: "", status: "bad" as const, samples, hint: "" });
const pro12 = { metric: "moving_first", p10: null, p25: 8, p50: 12, p75: 17, p90: null, n: 90, source: "pro" as const, map: "all" };
const number = (cause: (typeof CAUSES)[number], metrics: ReturnType<typeof rate>[]) =>
  insightNumber(createT("pl"), "pl", cause, { metrics, times: 16, costly: 9, proOf: () => pro12 });
check("card number: a small sample as a fraction, pro on the same scale", number("movingShot", [rate(14)])?.value === "5/14" && number("movingShot", [rate(14)])?.beside?.value === "2/14");
check("card number: a big sample in percent", number("movingShot", [rate(80)])?.value === "36%" && number("movingShot", [rate(80)])?.beside?.value === "12%");
check("card number: an estimate for pros is never shown", insightNumber(createT("pl"), "pl", "movingShot", { metrics: [rate(80)], times: 16, costly: 9, proOf: () => ({ ...pro12, n: 0, source: "reference" as const }) })?.beside === null);
check("card number: too few samples get no pro median", number("movingShot", [rate(3)])?.beside === null);
check("card number: a cause without a rate counts", number("noise", [])?.value === "16" && number("noise", [])?.beside?.value === "9");
check("card number: nothing to say when every one was costly", insightNumber(createT("pl"), "pl", "noise", { metrics: [], times: 2, costly: 2, proOf: () => pro12 }) === null);
check("every cause's metric exists and has a short name", CAUSES.every((c) => {
  const key = metricOfCause(c);
  return key == null || (key in METRIC_UNIT && createT("pl")(`raport.gora.metric.${key}` as MessageKey) !== `raport.gora.metric.${key}`);
}));

// ─── 12. Death list and numbers ──────────────────────────

const M = "76561190000000003";
const X = "76561190000000004";
const deathMatch = {
  tickRate: 64,
  kills: [dies(1, 30), { ...dies(1, 32), victimSteamId: E, attackerSteamId: M }, { ...dies(2, 10), victimSteamId: M }, dies(2, 21), { ...dies(2, 26), victimSteamId: E, attackerSteamId: M }, dies(4, 90)],
  plants: new Map<number, number>(),
  sideAt: (side: "CT" | "T", round: number) => (round > 2 ? (side === "CT" ? "T" : "CT") : side) as "CT" | "T",
};
const teams = new Map<string, "CT" | "T">([[P, "CT"], [M, "CT"], [E, "T"], [X, "T"]]);
const deathRows = playerDeaths(deathMatch, P, teams, sit.all);
check("every death once, in order, with its side", deathRows.map((d) => `${d.kill.roundNumber}${d.side}`).join() === "1CT,2CT,4T");
check("traded only by a teammate within the window", deathRows[0].tradedAfter === 2 && deathRows[1].tradedAfter === null);
check("first death of the round", deathRows.map((d) => d.first).join() === "true,false,true");
check("a death with a mistake opens its situation, the others their own clip", (() => {
  const own = sit.all.filter((s) => s.death).map((s) => s.key);
  return deathRows.every((d) => (d.situation ? own.includes(d.key) : d.key === `D${d.kill.roundNumber}-${d.kill.tick}`)) && deathRows[0].situation;
})());
check("main killer: three deaths and at least half of them", mainKiller(deathRows)?.n === 3 && mainKiller(deathRows.slice(0, 2)) === null &&
  mainKiller([...deathRows, ...deathRows.map((d) => ({ ...d, kill: { ...d.kill, attackerSteamId: X } })), { ...deathRows[0], kill: { ...deathRows[0].kill, attackerSteamId: M } }]) === null);

// ─── 13. The match as one line of rounds ─────────────────

const by = (round: number, second: number, attacker: string, victim: string, weapon = "ak47"): SituationKill => ({ ...dies(round, second), attackerSteamId: attacker, victimSteamId: victim, weapon });
const lineKills = [by(1, 5, P, E), by(1, 9, P, X), by(1, 12, E, P), by(2, 5, P, M), by(13, 3, P, E), by(13, 40, P, X, "hegrenade"), by(25, 3, P, E), by(25, 6, P, X), by(28, 30, X, P)];
const lineMatch = { ...deathMatch, kills: lineKills, sideAt: (side: "CT" | "T", round: number) => ruleSideAtRound(side, round, 30) };
const lineRounds = Array.from({ length: 30 }, (_, i) => ({ number: i + 1, winner: i % 2 ? "CT" : "T" }));
const lineDeaths = playerDeaths(lineMatch, P, teams, []);
const line = buildRoundLine(lineRounds, lineMatch, P, teams, [{ key: "R1-1", round: 1 }, { key: "R1-2", round: 1 }, { key: "R7-1", round: 7 }], lineDeaths);
const cell = (nr: number) => line.flatMap((h) => h.rounds).find((r) => r.nr === nr)!;
check("round line: halves of 12, overtime halves of 3", line.map((h) => h.rounds.length).join() === "12,12,3,3" && line.map((h) => h.overtime).join() === "false,false,true,true");
check("round line: sides swap at half time and inside the overtime", line[0].side !== line[1].side && line[2].side === line[1].side && line[3].side !== line[2].side);
check("round line: the result is the player's team's", line.every((h) => h.rounds.every((r) => r.won === (lineRounds[r.nr - 1].winner === h.side)) && h.won + h.lost === h.rounds.length));
check("round line: enemies only, a teammate is not a kill", cell(1).kills === 2 && cell(2).kills === 0 && cell(13).kills === 2);
check("round line: a costly situation first, else the death, else no clip", cell(1).clip === "R1-1" && cell(1).died && cell(7).clip === "R7-1" && !cell(7).died && !cell(28).costly && cell(28).clip === lineDeaths[1].key && cell(3).clip === null);
check("best round: most kills, then won, then the fastest", (() => {
  const best = bigRounds(line, lineKills, P, teams)[0];
  const tied = [1, 13, 25].filter((nr) => cell(nr).won === cell(best.round).won);
  return cell(best.round).won === [1, 13, 25].some((nr) => cell(nr).won) && best.kills.length === 2 && (!tied.includes(25) || best.round === 25);
})());
check("best round: one kill is nothing to show", bigRounds(buildRoundLine(lineRounds, { ...lineMatch, kills: [lineKills[0]] }, P, teams, [], []), [lineKills[0]], P, teams).length === 0);
check("weapons of a round, most used first", weaponCounts([{ weapon: "awp" }, { weapon: "ak47" }, { weapon: "ak47" }], (w) => w) === "ak47 ×2, awp");
const viewed = toDeathViews(playerDeaths({ ...lineMatch, kills: [by(4, 9, E, P, "hegrenade"), by(5, 9, E, P, "knife_t"), by(6, 9, E, P, "world"), by(8, 9, E, P, "inferno")] }, P, teams, []), [], P, new Map(), viewCtx("pl"));
check("weapons without a gun have a name", viewed.list.map((d) => d.weapon).join() === "HE,nóż,upadek,Molotov");
check("every death says what the round looked like", viewed.clips.every((c) => c.numbers.length >= 3));
const bigViews = bigRounds(line, lineKills, P, teams).map((round) => ({ round, view: toBigRoundView(round, P, new Map([[25, 10_000]]), viewCtx("pl")) }));
const calm = calmTracks(bigViews, lineDeaths, viewCtx("pl"));
check("nothing costly: the best round leads, then what the deaths share", calm[0].tone === "good" && calm[0].count === "2K" && calm.slice(1).every((x) => x.tone === "plain" && x.keys.length >= 2 && x.of === 2));
check("one death and no big rounds still gives a line", calmTracks([], [lineDeaths[0]], viewCtx("pl")).map((x) => x.id).join() === "only");

const died = (key: string, by: string, over: Partial<PlayerDeath> = {}): PlayerDeath => ({
  ...deathRows[0], key, side: "CT", byEnemy: true, first: false, tradedAfter: null, kill: { ...deathRows[0].kill, attackerSteamId: by, attackerName: by }, ...over,
});
const diedTo = (...counts: number[]) => counts.flatMap((n, k) => Array.from({ length: n }, (_, i) => died(`${k}-${i}`, `E${k}`)));
const noLabels = () => ({ place: null, mistake: null });
const kinds = (list: ReturnType<typeof deathPatterns>) => list.map((p) => p.kind).join();
check("killed by an enemy, not by a teammate or the bomb", deathRows.every((d) => d.byEnemy) &&
  !playerDeaths({ ...deathMatch, kills: [{ ...dies(1, 30), attackerSteamId: M }] }, P, teams, [])[0].byEnemy);
check("pattern: a killer well ahead of the others, with their range", (() => {
  const [p] = deathPatterns(diedTo(4, 7, 3), noLabels, []);
  return p?.kind === "killer" && p.name === "E1" && p.keys.length === 7 && p.rest?.join() === "3,4";
})());
check("pattern: no killer when the deaths are spread, tied or few", [[5, 5, 4, 3, 2], [4, 4, 1], [6, 5, 5, 5, 3], [2, 1, 1], [3], [3, 2, 1]].every((c) => deathPatterns(diedTo(...c), noLabels, []).length === 0));
check("pattern: own team never counts as the top killer", kinds(deathPatterns(diedTo(5, 2).map((d) => ({ ...d, byEnemy: false })), noLabels, [])) === "");
check("pattern: the most common place, only when alone on top", (() => {
  const at = (names: string[]) => deathPatterns(diedTo(2, 2, 2, 2, 2), (key) => ({ place: names[Number(key[0]) * 2 + Number(key[2])] ?? null, mistake: null }), []);
  const [p] = at(["A", "A", "A", "A", "B", "B", "B", "Mid", "Con", "Con"]);
  return p?.kind === "place" && p.name === "A" && p.keys.length === 4 && p.next?.name === "B" && p.next.n === 3 && at(["A", "A", "A", "B", "B", "B", "Mid", "Con"]).length === 0;
})());
const restOfMatch = Array.from({ length: 9 }, () => diedTo(4, 4, 4, 4, 4).map((d, i) => ({ ...d, first: i < 2, tradedAfter: i < 5 ? 1 : null, kill: { ...d.kill, throughSmoke: i === 0 } })));
const spreadDeaths = (over: (i: number) => Partial<PlayerDeath>) => diedTo(4, 4, 4, 4, 4).map((d, i) => ({ ...d, tradedAfter: i < 5 ? 1 : null, ...over(i) }));
check("pattern: the match's usual share says nothing", kinds(deathPatterns(spreadDeaths((i) => ({ first: i < 2 })), noLabels, restOfMatch)) === "");
check("pattern: first deaths, untraded and smoke when clearly above the others", kinds(deathPatterns(
  spreadDeaths((i) => ({ first: i < 5, tradedAfter: null, kill: { ...deathRows[0].kill, attackerSteamId: `E${i % 5}`, throughSmoke: i < 3 } })), noLabels, restOfMatch)) === "untraded,first,smoke");
check("pattern: mistakes with the most common one, the most common pattern first", (() => {
  const list = deathPatterns(diedTo(2, 7, 2), (key) => ({ place: null, mistake: { "1-0": "sam", "1-1": "sam", "2-0": "ruch" }[key] ?? null }), []);
  const last = list.at(-1);
  return kinds(list) === "killer,mistake" && last?.kind === "mistake" && last.keys.join() === "1-0,1-1,2-0" && last.top.name === "sam" && last.top.n === 2;
})());
check("patterns of one side hold only its deaths", (() => {
  const both = deathPatternsBySide(diedTo(6, 2, 2).map((d, i) => ({ ...d, side: i < 5 ? "CT" : "T" })), noLabels, []);
  return both.all[0]?.keys.length === 6 && both.CT[0]?.keys.length === 5 && both.T.length === 0;
})());
const spread = spreadMarks([{ x: 100, y: 100 }, { x: 100, y: 100 }, { x: 110, y: 100 }, { x: 900, y: 900 }], 50);
check("map badges never cover each other, lone ones stay put", spread.every((a, i) => spread.every((b, j) => i === j || Math.hypot(a.x - b.x, a.y - b.y) > 45)) && spread[3].x === 900);
const metricOf = (key: string, value: number, samples: number, unit = "%") => ({ key, value, samples, unit, label: key, type: "moving_shot", threshold: "", status: "none", hint: "" }) as unknown as Parameters<typeof numberRow>[0];
const crew = (key: string, values: number[], samples = 40, unit = "%"): PlayerNumbers[] =>
  values.map((value, i) => ({ steamId: `q${i}`, name: `q${i}`, mate: i < 4, metrics: [{ key, value, samples, unit }] }));
const usual = [20, 25, 25, 30, 30, 30, 35, 35, 40];
const place = (key: string, value: number, samples = 40, values = usual) => numberRow(metricOf(key, value, samples), crew(key, values));
check("numbers: a clear gap at the end of the match stands out, on the side the metric says", place("moving_first", 65)?.out === "worst" && place("first_bullet", 65)?.out === "best" && place("moving_first", 3)?.out === "best");
check("numbers: last place within the noise is only a place", (({ out, standing }) => out === null && standing.from === 10 && standing.of === 10)(place("moving_first", 45)!));
check("numbers: the same rate from fewer tries proves nothing", place("moving_first", 55, 60)?.out === "worst" && place("moving_first", 55, 9)?.out === null);
check("numbers: too few tries, or too few players with enough of them, is no comparison", place("moving_first", 65, 7) === null && place("moving_first", 65, 40, [20, 25, 30, 35]) === null &&
  numberRow(metricOf("moving_first", 65, 40), [...crew("moving_first", [20, 25, 30, 35]), ...crew("moving_first", usual, 3)]) === null);
check("numbers: equal values share their places", (({ from, to, of }) => `${from}-${to}/${of}` === "4-7/10")(standingOf(30, usual, "lower")) && standingOf(30, usual, "higher").from === 4);
check("numbers: averages must leave the others' middle half by more than the demo can measure", (() => {
  const ms = (value: number) => numberRow(metricOf("strafe", value, 20, "ms"), crew("strafe", [48, 50, 52, 52, 54, 55, 56, 58, 60], 20, "ms"))?.out;
  return ms(70) === null && ms(120) === "worst";
})());
check("numbers: axis has the better side right, equal dots never cover each other, the player is not among them", (() => {
  const axis = buildAxis(56, crew("x", [14, 14, 14, 33, 40]).map((p) => ({ ...p, value: p.metrics[0].value!, samples: 40 })), "lower");
  return axis.me! < axis.others[0].pos && axis.others.at(-1)!.pos > 90 && new Set(axis.others.filter((d) => d.value === 14).map((d) => d.lift)).size === 3 && axis.others.length === 5 && axis.median.value === 14;
})());
check("numbers: only norms measured on pros reach the axis", (() => {
  const at = (source: "pro" | "reference") => numberRow(metricOf("moving_first", 30, 40), crew("moving_first", usual), { proOf: () => pro(5, 10, 15, source) })?.axis.pro?.value ?? null;
  return at("pro") === 10 && at("reference") === null && measuredNorm(null) === null;
})());
const panel = numbersInMatch(
  [metricOf("moving_first", 65, 40), metricOf("dry_peek", 30, 40), metricOf("first_bullet", 65, 40), metricOf("hs", 38, 40), metricOf("reload", 3, 40, ""), metricOf("flash_follow", 90, 40)],
  usual.map((value, i): PlayerNumbers => ({ steamId: `q${i}`, name: `q${i}`, mate: false, metrics: ["moving_first", "dry_peek", "first_bullet", "hs", "flash_follow"].map((key) => ({ key, value, samples: 40, unit: "%" })) }))
);
check("numbers: what stands out goes first, the next standings fill up unmarked, counts and unjudged facts stay out of the top", panel.anyOut &&
  panel.worst.map((r) => `${r.metric.key}:${r.out}`).join() === "moving_first:worst" && panel.best.map((r) => `${r.metric.key}:${r.out}`).join() === "first_bullet:best,hs:null" &&
  panel.rest.map((r) => r.metric.key).sort().join() === "dry_peek,flash_follow");
check("numbers: against many matches the place is a share, and an end is a third of the crowd", (() => {
  const crowd = crew("moving_first", Array.from({ length: 60 }, (_, i) => 20 + (i % 20)));
  const at = (value: number) => numberRow(metricOf("moving_first", value, 400), crowd, { crowd: true })!;
  return at(37).standing.beats < 20 && at(37).out === "worst" && at(20).out === "best" && at(29).out === null;
})());
check("numbers: a number leads to its costly situations, else to every one of them", (() => {
  const all = sit.all as unknown as Situation[];
  const lead = numberRow(metricOf("moving_first", 30, 40), crew("moving_first", usual), { situations: all })!;
  const free = numberRow(metricOf("moving_first", 30, 40), crew("moving_first", usual), { situations: all.map((s) => ({ ...s, costly: false })) })!;
  return lead.costly && lead.situations.length === 2 && !free.costly && free.situations.length === 2;
})());

// ─── Match screen: the story of the score, the round to open, the kill map ──

const course = (won: string) => [...won].map((c, i) => ({ number: i + 1, won: c === "1" }));
const factOf = (won: string) => {
  const f = matchFact(course(won));
  return f && `${f.kind} ${f.team} ${f.from.join(":")}>${f.to.join(":")} R${f.rounds.join("-")}`;
};
check("story: score after every round", runningScores(course("1101")).map((s) => s.join(":")).join() === "1:0,2:0,2:1,3:1");
check("story: side stretches, two in an overtime", sideSpans([..."TTTCCC"].map((c) => ({ side: c === "T" ? ("T" as const) : ("CT" as const) }))).map((s) => s.side + s.n).join() === "T3,CT3");
check("story: seven in a row in a 16:14", factOf("110111011011" + "001001100000" + "001111") === "run 1 12:7>12:14 R20-26");
check("story: a comeback counts from the last moment of the biggest gap", factOf("000100000111" + "111000111111") === "comeback 0 1:8>13:11 R10-24");
check("story: a sweep, nothing lost", factOf("1".repeat(13)) === "sweep 0 0:0>13:0 R1-13" && factOf("0".repeat(13)) === "sweep 1 0:0>0:13 R1-13");
check("story: two opposite halves", factOf("110111011011" + "001001001000" + "1") === "halves 0 9:3>3:9 R1-24");
check("story: ahead all the way", factOf("1101101101101101111".slice(0, 18)) === "ahead 0 0:0>13:5 R1-18");
check("story: an even match has no made-up fact", factOf("011010101010") === null && factOf("") === null);

const play = (label: string, won: boolean | null = null, me = false): RoundMark => ({ label, steamId: P, name: "P", own: true, me, won });
const anEvent = [{ kind: "explosion", tick: 1, late: false, player: null, site: null }] satisfies RoundEvent[];
const withMarks = (...marks: RoundMark[][]) => marks.map((m, i) => ({ number: i + 1, marks: m, events: anEvent }));
check("first round shown: the rarest play, later on a tie", featuredRound(withMarks([play("3K")], [play("4K")], [play("1v3", true)], [play("3K")]), null) === 3 &&
  featuredRound(withMarks([play("4K")], [], [play("4K")]), null) === 3);
check("first round shown: a lost 1vX is no reason, the viewer's play is", featuredRound(withMarks([play("1v4", false)], [play("3K", null, true)], [play("4K")]), null) === 2);
check("first round shown: without plays where it turned, else the last one played", featuredRound(withMarks([], [], []), { kind: "run", team: 0, from: [0, 1], to: [5, 1], rounds: [2, 6] }) === 2 &&
  featuredRound([...withMarks([], []), { number: 3, marks: [], events: [] }], null) === 2);

const killAt = (n: number, [ax, ay, az]: number[], [vx, vy, vz]: number[], attacker = E) => ({
  tick: n, attackerSteamId: attacker, victimSteamId: `v${n}`, attackerPosX: ax, attackerPosY: ay, attackerPosZ: az, victimPosX: vx, victimPosY: vy, victimPosZ: vz,
});
const killMap = roundMap("de_mirage", {
  endTick: 100,
  kills: [killAt(2, [-300, -1500, -160], [-310, -2100, -170]), killAt(1, [100, -1600, -160], [-300, -2100, -170]), killAt(3, [0, 0, 0], [-290, -2110, -170], "world")],
  bombs: [{ type: "PLANTED", tick: 200, posX: 0, posY: 0, posZ: 0 }],
}, new Set([E]))!;
check("kill map: numbered in time order, no line from the world, a late plant left out", killMap.kills.map((k) => k.victimSteamId).join() === "v1,v2,v3" && killMap.kills[2].from === null && killMap.kills[0].from !== null && killMap.plant === null);
check("kill map: numbers stay on the picture and off each other", Math.abs(killMap.crop.w / killMap.crop.h - MAP_ASPECT) < 0.02 && killMap.kills.every((a, i) =>
  a.mark[0] > killMap.crop.x && a.mark[0] < killMap.crop.x + killMap.crop.w && a.mark[1] > killMap.crop.y && a.mark[1] < killMap.crop.y + killMap.crop.h &&
  killMap.kills.every((b, j) => i === j || Math.hypot(a.mark[0] - b.mark[0], a.mark[1] - b.mark[1]) > killMap.crop.w * 0.05)));
const nuke = roundMap("de_nuke", { endTick: 100, kills: [killAt(1, [600, -800, -400], [600, -800, -400]), killAt(2, [600, -800, -760], [600, -800, -760])], bombs: [] }, new Set([E]))!;
check("kill map: the lower floor of Nuke is drawn apart from the upper one", Math.hypot(nuke.kills[0].to[0] - nuke.kills[1].to[0], nuke.kills[0].to[1] - nuke.kills[1].to[1]) > 200);
check("kill map: nothing without kills or a radar", roundMap("de_mirage", { endTick: 1, kills: [], bombs: [] }, new Set()) === null && roundMap("workshop_x", { endTick: 1, kills: [killAt(1, [0, 0, 0], [1, 1, 1])], bombs: [] }, new Set([E])) === null);

// ─── Report ──────────────────────────────────────────────

// ─── 13. Match economy: the sentence about gear and the breaks ───
{
  const groups = (cheaper: [number, number], similar: [number, number], pricier: [number, number]): Economy => {
    const of = ([won, total]: [number, number]) => ({ won, total });
    const all = [cheaper, similar, pricier];
    const won = all.reduce((s, g) => s + g[0], 0);
    const total = all.reduce((s, g) => s + g[1], 0);
    // Two pistol rounds more than the groups hold, one of them won.
    const rounds = Array.from({ length: total + 2 }, (_, i) => ({ won: i <= won }) as Economy["rounds"][number]);
    return { rounds, groups: { cheaper: of(cheaper), similar: of(similar), pricier: of(pricier) } };
  };
  const says = (e: Economy) => ((v) => `${v.kind} ${v.n}/${v.total}`)(gearVerdict(e));
  check("gear: under 10 rounds only the match result, pistols included", says(groups([2, 6], [0, 1], [0, 1])) === "few 3/10");
  check("gear: one side richer nearly all the time", says(groups([0, 0], [0, 0], [11, 11])) === "richer 11/11" && says(groups([0, 11], [0, 0], [0, 0])) === "poorer 11/11");
  check("gear decided only past a Fisher test", says(groups([2, 11], [4, 4], [6, 7])) === "decided 2/11" && says(groups([1, 5], [4, 5], [7, 11])) === "helpless 1/5");
  check("gear: 7 of 12 against 5 of 12 is no difference", says(groups([5, 12], [3, 4], [7, 12])) === "even 5/12");
  check("gear: wins on cheaper gear, losses on pricier gear", says(groups([6, 6], [3, 3], [4, 10])) === "stolen 6/6" && says(groups([2, 4], [2, 2], [1, 7])) === "wasted 6/7");
  check("Fisher: 3 of 4 against 1 of 4 is 0.486", Math.abs(fisher(3, 4, 1, 4) - 0.4857) < 0.001 && fisher(2, 4, 2, 4) > 0.999);

  // We are CT; [our gear, our cash left, their gear] per player, everyone dies every round.
  type Buy = [gear: number, left: number, theirs: number];
  const FULL: Buy = [4500, 500, 4500];
  const match = (seq: string, buys: Record<number, Buy>, opts: { early?: boolean; alive?: number; hoarder?: number[] } = {}) => {
    let a = 0;
    const ids = [0, 1, 2, 3, 4];
    const rounds: EconomyInput["rounds"] = [...seq].map((w, i) => {
      if (w === "C") a++;
      const [gear, left, theirs] = buys[i + 1] ?? FULL;
      return {
        number: i + 1, winner: w === "C" ? "CT" : "T", ctScore: a, tScore: i + 1 - a,
        ctEquipVal: gear * 5, tEquipVal: theirs * 5, ctMoney: left * 5, tMoney: 0, buyType_CT: i === 0 ? "PISTOL" : "FULL_BUY",
        players: ids.flatMap((j) => [j === 0 && opts.hoarder?.includes(i + 1) ? { steamId: "a0", equipValue: 200, money: 5000 } : { steamId: `a${j}`, equipValue: gear, money: left }, { steamId: `b${j}`, equipValue: theirs, money: 0 }]),
        died: opts.alive === i + 1 ? [] : ids.map((j) => `a${j}`),
      };
    });
    const roster = ids.flatMap((j) => [{ steamId: `a${j}`, name: `a${j}`, team: "CT" }, { steamId: `b${j}`, name: `b${j}`, team: "T" }]);
    const e = buildEconomy({ rounds, roster, team: "CT", early: opts.early ?? false });
    return economyBreaks(e.rounds, new Map(rounds.map((r) => [r.number, r.died])), opts.early ?? false);
  };
  const list = (b: ReturnType<typeof match>) => b.map((x) => `${x.kind} ${roundsLabel(x.rounds)}`).join(", ");

  // R4 force ($2,800 spent, $100 left) after a lost R3: with the $2,400 bonus an eco pays for a rifle and a vest in R5.
  const force: Record<number, Buy> = { 4: [3000, 100, 4500], 5: [800, 1500, 4500] };
  const eco = match("CCTTTC", force);
  check("break: a force instead of an eco, with the money as proof", list(eco) === "eco 4–5" && eco[0].kind === "eco" && eco[0].money === 5 * 4800 && eco[0].need === 5 * 3550);
  check("no break when the next round is a full buy or a win", list(match("CCTTTC", { 4: force[4] })) === "" && list(match("CCTTCC", force)) === "");
  check("no break when saving wouldn't have paid for a full buy", list(match("CCTTTC", { ...force, 4: [1200, 0, 4500] })) === "");
  check("no break from gear that may have been carried over", list(match("CCTTTC", force, { alive: 3 })) === "");
  check("no break in an early record", list(match("CCTTTC", force, { early: true })) === "");
  check("no break when the rivals are on match point", list(match("CTTTTTTTTTTTTTTT", { 14: [3000, 100, 4500], 15: [800, 1500, 4500] })) === "");
  check("break: a weak buy with cash for a full one", list(match("CCTTTC", { ...force, 4: [1500, 5000, 4500] })) === "unspent 4–5");
  check("break after a lost pistol is marked", ((b) => b[0]?.kind === "eco" && b[0].afterPistol)(match("TTTC", { 1: [800, 0, 800], 2: [2400, 0, 4500], 3: [2400, 0, 4500] })));
  check("break: a full buy lost to a half buy counts the whole streak", list(match("CCTTTC", { 3: [4500, 500, 2000] })) === "upset 3–5" && list(match("CCTCCC", { 3: [4500, 500, 2000] })) === "");
  check("the same player keeping his cash twice is one row", list(match("CTCTCC", {}, { hoarder: [2, 4] })) === "player 2, 4");
  check("rounds of a break: a streak, single rounds, many of them", roundsLabel([20, 21, 22]) === "20–22" && roundsLabel([7]) === "7" && roundsLabel([4, 6]) === "4, 6" && roundsLabel([4, 6, 9]) === "4 +2");
  const many = Object.fromEntries([2, 5, 8, 10].map((n) => [n, [4500, 500, 2000] as Buy]));
  check("at most three breaks, the costliest, in match order", list(match("CTTCTTCTTTTT", many)) === "upset 2–3, upset 5–6, upset 8–12");
}

let failed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  if (!ok) failed++;
}
console.log(`\n${checks.length - failed}/${checks.length} passed`);
if (failed > 0) process.exit(1);
