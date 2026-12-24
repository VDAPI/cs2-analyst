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
 * 12. the death list and its map, numbers next to the pros.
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
import { compareStats, COMPARE_STATS, summarizeShared, Z_CERTAIN, type CompareMatch, type SharedMatch } from "@/lib/match/compare";
import {
  buildPlayerHistory, form, mapShares, MIN_RATE_SAMPLES, positionRows, RATE_PARTS, rateRows,
  type HistoryMatchInput, type RateInput,
} from "@/lib/findings/player-history";
import { mainKiller, playerDeaths, spreadMarks } from "@/lib/findings/deaths";
import { buildAxis, measuredNorm, numberRow, numbersInMatch, standingOf, type PlayerNumbers } from "@/lib/findings/numbers";
import { proNorm } from "@/lib/norms/norms";
import { SITUATION_CLIP_S, buildSituations, costlyCounts, shownSituations, situationClip, type Situation, type SituationKill } from "@/lib/findings/situations";
import type { FindingView } from "@/lib/findings/view";
import { findingFact, toSituationView } from "@/components/match/situation-view";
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
      d.pro.startsWith("pro:") && d.why.length > 20 && d.clip.before > 0 && d.clip.after > 0 && d.weight > 0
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
// ─── 10. A player over several matches ────────────────────

const spot = (x: number) => ({ x, y: 0, z: 0 });
const histKill = (k: SituationKill, victimX: number, attackerX = 0) => ({ ...k, victimPos: spot(victimX), attackerPos: spot(attackerX) });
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
const places = positionRows(
  [{ map: "de_mirage", sideOf: () => "CT", kills: [histKill(frag(1, 5), 0, 1), histKill(dies(1, 9), 1), histKill(dies(2, 9), 2), histKill(dies(3, 9), -1)] }],
  P,
  (_, p) => (p.x === 1 ? "Mid" : p.x === 2 ? "mid" : null)
);
check("one row per place, unnamed spots left out", places.length === 1 && places[0].kills === 1 && places[0].deaths === 2);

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
const pro12 = { metric: "moving_first", p10: null, p25: 8, p50: 12, p75: 17, p90: null, n: 0, source: "reference" as const, map: "all" };
const number = (cause: (typeof CAUSES)[number], metrics: ReturnType<typeof rate>[]) =>
  insightNumber(createT("pl"), "pl", cause, { metrics, times: 16, costly: 9, proOf: () => pro12 });
check("card number: a small sample as a fraction, pro on the same scale", number("movingShot", [rate(14)])?.value === "5/14" && number("movingShot", [rate(14)])?.beside?.value === "≈2/14");
check("card number: a big sample in percent", number("movingShot", [rate(80)])?.value === "36%" && number("movingShot", [rate(80)])?.beside?.value === "≈12%");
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

// ─── Report ──────────────────────────────────────────────

let failed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  if (!ok) failed++;
}
console.log(`\n${checks.length - failed}/${checks.length} passed`);
if (failed > 0) process.exit(1);
