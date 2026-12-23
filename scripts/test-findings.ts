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
 * 8. the report's cards and clip window: clip range, facts, timeline, the one number.
 *
 * No demo file or database required — everything here is pure.
 */
import {
  CATEGORIES,
  FINDING_TYPES,
  FINDING_TYPE_KEYS,
  findingDef,
} from "@/lib/findings/catalog";
import { detectFindings, fromAim, fromMechanics } from "@/lib/findings/detect";
import { buildReport, formatMetric, playerMetrics, type AimSummary, type MechanicsSummary } from "@/lib/findings/report";
import { fmtRoundTime } from "@/lib/findings/clock";
import { CAUSES, causeAdvice, causeName, causeOf } from "@/lib/findings/causes";
import { SITUATION_CLIP_S, buildSituations, costlyCounts, shownSituations, situationClip, type SituationKill } from "@/lib/findings/situations";
import type { FindingView } from "@/lib/findings/view";
import { findingFact, toSituationView } from "@/components/match/situation-view";
import { insightNumber, metricOfCause } from "@/components/match/situation-metric";
import { clipShareSchema } from "@/lib/clips/clip";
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
check("airborne advice is about landing", mech[5].type === "moving_shot" && /wyląduj/.test(mech[5].advice));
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
      am("dry_peek", { value: 240, costly: true }),
      am("noise", { value: 1.2, costly: true }),
      am("jump", { value: 600 }),
      am("air_shot", { weapon: "ak47", value: 250, enemy: undefined }),
      am("air_shot", { weapon: "ssg08", value: 10, enemy: undefined }),
      am("reload", { value: -1, costly: true }),
    ],
  },
]);
const byType = (t: string) => aim.filter((f) => f.type === t);
check("one finding per aim moment, SSG jump shot skipped", aim.length === 10 && byType("air_shot").length === 1);
check("costly 35° crosshair = high", byType("crosshair")[0].severity === "high");
check("18° crosshair that did not cost = low", byType("crosshair")[1].severity === "low");
check("650 ms reaction = high", byType("reaction")[0].severity === "high");
check("lost dry peek = high", byType("dry_peek")[0].severity === "high");
check("costly noise = high, plain jump = medium", byType("noise")[0].severity === "high" && byType("jump")[0].severity === "medium");
check("enemy becomes the clip target", byType("dry_peek")[0].targetSteamId === E && byType("spray")[0].targetSteamId === null);
check("reload without clip data has no clip value", byType("reload")[0].values.length === 0);
check("aim categories", byType("dry_peek")[0].category === "duels" && byType("noise")[0].category === "sound" && byType("crosshair")[0].category === "aim");

// ─── 4. Every finding ────────────────────────────────────

const all = detectFindings({ mechanics: [{ steamId: P, moments: [mv({})] }], aim: [{ steamId: P, moments: [am("dry_peek", { costly: true }), am("crosshair", { roundNumber: 1 })] }] });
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
check("14 metrics (4 mechanics + 10 aim)", metrics.length === 14);
check("40% first shots moving = bad", metric("moving_first").value === 40 && metric("moving_first").status === "bad");
check("counter-strafe over 3 samples is not judged", metric("strafe").status === "none");
check("time to damage over 2 samples is not judged", metric("ttd").status === "none");
check("20% first bullet = bad, 55% HS = good", metric("first_bullet").status === "bad" && metric("hs").status === "good");
check("reaction 280 ms = good", metric("reaction").status === "good");
check("count metrics are judged at any sample size", metric("noise").status === "good");
check("formatMetric", formatMetric({ value: 8, unit: "°" }) === "8°" && formatMetric({ value: 280, unit: "ms" }) === "280 ms" && formatMetric({ value: null, unit: "%" }) === "–");

// ─── 6. Report ───────────────────────────────────────────

const findings = [
  ...fromMechanics([{ steamId: P, moments: [mv({}), mv({ tick: 6000, roundNumber: 4 }), mv({ hit: true, roundNumber: 7 })] }]),
  ...fromAim([{
    steamId: P,
    moments: [
      am("dry_peek", { costly: true, roundNumber: 2 }),
      am("dry_peek", { costly: true, roundNumber: 6 }),
      am("dry_peek", { costly: true, roundNumber: 9 }),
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
check("strengths = good metrics (HS, reaction…)", report.strengths.some((m) => m.key === "hs") && report.strengths.some((m) => m.key === "reaction") && report.strengths.every((m) => m.status === "good"));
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

// ─── 8. Cards and clip window of the report ──────────────

const clipOf = situationClip(sit.costly[0], 64);
check("clip: 2 s before the first mistake, ends 1.5 s after the death", clipOf.from === 10_000 + 24 * 64 && clipOf.to === 10_000 + 31.5 * 64);
const longClip = situationClip({ from: 10_000, to: 10_000 + 30 * 64 }, 64);
check("a long situation keeps the end of its clip", longClip.to - longClip.from === SITUATION_CLIP_S * 64 && longClip.to > 10_000 + 30 * 64);
const shown = shownSituations(sit.insights);
check("cards open on different situations when they can", shown.length === 3 && new Set(shown).size === 3 &&
  shown.every((k, i) => sit.insights[i].situations.some((s) => s.key === k)));

const view = (type: string, roundNumber: number, second: number, costly: boolean, rest: Partial<FindingView> = {}): FindingView => ({
  ...at(type, roundNumber, second, costly), label: type, category: "x", severity: costly ? "high" : "low", targetSteamId: E,
  values: [], detail: "", advice: "", ...rest,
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
check("card number: a small sample as a fraction, pro on the same scale", number("movingShot", [rate(14)]).value === "5/14" && number("movingShot", [rate(14)]).beside?.value === "≈2/14");
check("card number: a big sample in percent", number("movingShot", [rate(80)]).value === "36%" && number("movingShot", [rate(80)]).beside?.value === "≈12%");
check("card number: too few samples get no pro median", number("movingShot", [rate(3)]).beside === null);
check("card number: a cause without a rate counts", number("noise", []).value === "16" && number("noise", []).beside?.value === "9");
check("every cause's metric exists and has a short name", CAUSES.every((c) => {
  const key = metricOfCause(c);
  return key == null || (key in METRIC_UNIT && createT("pl")(`raport.gora.metric.${key}` as MessageKey) !== `raport.gora.metric.${key}`);
}));

// ─── Report ──────────────────────────────────────────────

let failed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  if (!ok) failed++;
}
console.log(`\n${checks.length - failed}/${checks.length} passed`);
if (failed > 0) process.exit(1);
