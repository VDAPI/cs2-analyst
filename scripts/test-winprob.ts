/**
 * Regression test for the round win-probability model (S14). Run: npm run test:winprob
 *
 * 1. features: alive from the kill feed, HP, primary weapon kept while holding
 *    the knife, round/bomb clock, defuse race, NaN before the plant,
 *    counterfactuals (revive, kill, drop),
 * 2. snapshots: grid + kill/plant ticks, nothing after the result is decided,
 * 3. scoring: the prior is monotone where it must be; the TypeScript tree
 *    scorer matches LightGBM on the committed fixture (ml/make_fixture.py),
 * 4. impact: "kosztowało team X pp" for a death, a team flash, a missed trade
 *    and a missing drop; no number for types without a rule,
 * 5. the replay series,
 * 6. "co zrobiłby pro": actions, similarity search and its summary.
 *
 * No demo file, database or Python required — everything here is pure.
 */
import { readFileSync } from "fs";
import path from "path";
import {
  buildRoundContext,
  matchSnapshots,
  siteCenters,
  snapshotTicks,
  stateAt,
  trainableRound,
  usableRound,
  WP_FEATURES,
  type WpFrame,
  type WpFramePlayer,
  type WpRound,
} from "@/lib/winprob/features";
import { predictT, rawScore, type GbdtModel } from "@/lib/winprob/model";
import { CHECK_MODEL, PRIOR_MODEL } from "@/lib/winprob/prior";
import {
  checkPool,
  debiasedError,
  MIN_TEST_MATCHES,
  numberAllowed,
  openSlices,
  slicesOf,
  SLICES,
  killSlope,
  type Reliability,
} from "@/lib/winprob/reliability";
import { findingImpact, IMPACT_RULE, impactPp } from "@/lib/winprob/impact";
import { roundSeries, turningPoint, type WpEvent } from "@/lib/winprob/series";
import { calibrationReport, snapshotPoints } from "@/lib/winprob/calibration";
import { actionAfter, similarSituations, situationAt, situationDistance, type Candidate } from "@/lib/winprob/situations";
import { FINDING_TYPES } from "@/lib/findings/catalog";
import { findingsStamp } from "@/lib/findings/persist";

const checks: [string, boolean][] = [];
const check = (label: string, ok: boolean) => checks.push([label, ok]);
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;

const TR = 64;
const FREEZE_END = 15 * TR; // 960
const S = (sec: number) => FREEZE_END + Math.round(sec * TR);

const T1 = "76561190000000001";
const T2 = "76561190000000002";
const C1 = "76561190000000011";
const C2 = "76561190000000012";

type Track = (tick: number) => Partial<WpFramePlayer>;

function frames(endTick: number, tracks: Record<string, { team: "CT" | "T"; at: Track }>): WpFrame[] {
  const out: WpFrame[] = [];
  for (let tick = 0; tick <= endTick; tick += 4) {
    out.push({
      tick,
      players: Object.entries(tracks).map(([steamId, t]) => ({
        steamId,
        team: t.team,
        x: 0,
        y: 0,
        z: 0,
        velX: 0,
        velY: 0,
        health: 100,
        armor: 100,
        isAlive: true,
        weapon: "knife",
        ...t.at(tick),
      })),
    });
  }
  return out;
}

const moving = (tick: number) => (tick >= FREEZE_END ? 250 : 0);
// Site A at (2000, 0, 0); site B at (-2000, 0, 0).
const SITES = siteCenters(
  [
    { place: "BombsiteA", x: 2000, y: 0, z: 0, count: 10 },
    { place: "BombsiteB", x: -2000, y: 0, z: 0, count: 10 },
  ],
  []
);
check("sites: centres from callouts", SITES.A?.x === 2000 && SITES.B?.x === -2000);
check(
  "sites: plants as fallback",
  siteCenters([], [{ site: "BombsiteA", x: 10, y: 20, z: 0 }, { site: "A", x: 30, y: 20, z: 0 }]).A?.x === 20
);

// Round 1: T1 (AK, then knife) and T2 go A; C1 kills T2 at 20 s; T1 plants at 40 s;
// C2 kills T1 at 45 s; C1 starts the defuse at 60 s and defuses.
const R1_END = S(70);
const round1: WpRound = {
  number: 1,
  startTick: 0,
  endTick: R1_END,
  winner: "CT",
  winReason: "BOMB_DEFUSED",
  frames: frames(R1_END, {
    [T1]: {
      team: "T",
      at: (t) => ({
        x: Math.min(1900, (Math.max(0, t - FREEZE_END) / TR) * 120),
        velX: moving(t),
        weapon: t < S(10) ? "AK-47" : "knife",
        isAlive: t < S(45),
        health: t < S(45) ? (t > S(30) ? 40 : 100) : 0,
      }),
    },
    [T2]: { team: "T", at: (t) => ({ x: 500, y: 300, weapon: "Glock-18", isAlive: t < S(20), health: t < S(20) ? 100 : 0 }) },
    [C1]: { team: "CT", at: (t) => ({ x: 2200, y: 300, weapon: "M4A1-S", velX: moving(t) }) },
    [C2]: { team: "CT", at: (t) => ({ x: t > S(50) ? 1800 : -1500, y: -800, weapon: "AWP" }) },
  }),
  kills: [
    { tick: S(20), attackerSteamId: C1, victimSteamId: T2 },
    { tick: S(45), attackerSteamId: C2, victimSteamId: T1 },
  ],
  bombs: [
    { tick: S(39), type: "PLANT_BEGIN", playerSteamId: T1, posX: 1900, posY: 0, posZ: 0, site: "A" },
    { tick: S(40), type: "PLANTED", playerSteamId: T1, posX: 1900, posY: 0, posZ: 0, site: "A" },
    { tick: S(60), type: "DEFUSE_BEGIN", playerSteamId: C1, posX: 1900, posY: 0, posZ: 0, site: "A" },
    { tick: S(65), type: "DEFUSED", playerSteamId: C1, posX: 1900, posY: 0, posZ: 0, site: "A" },
  ],
  grenades: [{ tick: S(5), throwerSteamId: T1 }, { tick: S(25), throwerSteamId: C2 }],
  equip: { [T1]: 3700, [T2]: 800, [C1]: 5000, [C2]: 5700 },
};

const ctx = buildRoundContext(round1, TR, SITES);

// ─── 1. Features ─────────────────────────────────────────
check("freeze end from the first movement", ctx.freezeEnd === FREEZE_END);
check("decided at the defuse", ctx.decided === S(65));
const f10 = stateAt(ctx, S(5));
check("2v2 at the start", f10.t_alive === 2 && f10.ct_alive === 2 && f10.alive_diff === 0);
check("round clock 110 s", near(f10.time_left, 110, 0.05) && f10.planted === 0);
check("time pressure grows as the clock runs", stateAt(ctx, S(35)).time_pressure > f10.time_pressure);
check("bomb features NaN before the plant", Number.isNaN(f10.ct_bomb_dist) && Number.isNaN(f10.defuse_margin));
check("site distance before the plant", Number.isFinite(f10.t_site_dist) && Number.isFinite(f10.ct_site_dist));
check("equipment of alive players (k$)", near(f10.t_equip, 4.5) && near(f10.ct_equip, 10.7));
check("average equipment difference", near(f10.equip_avg_diff, (2250 - 5350) / 1000, 0.01));
check("rifles and AWPs", f10.t_rifles === 1 && f10.ct_rifles === 2 && f10.ct_awps === 1);
const f15 = stateAt(ctx, S(15));
check("AK still counted while T1 holds the knife", f15.t_rifles === 1);
check("utility used so far", f15.t_util_used === 1 && f15.ct_util_used === 0 && stateAt(ctx, S(30)).ct_util_used === 1 && f10.t_util_used === 1 && stateAt(ctx, S(4)).t_util_used === 0);
const atKill = stateAt(ctx, S(20));
const beforeKill = stateAt(ctx, S(20) - 1);
check("kill counts from its exact tick", beforeKill.t_alive === 2 && atKill.t_alive === 1);
check("HP of alive players only", atKill.t_hp === 100 && stateAt(ctx, S(31)).t_hp === 40);
const fPlant = stateAt(ctx, S(41));
check("bomb clock after the plant", fPlant.planted === 1 && near(fPlant.time_left, 39, 0.05));
check("CT distance to the bomb", near(fPlant.ct_bomb_dist, Math.hypot(300, 300) / 1000, 0.01));
check("defuse race margin (capped)", fPlant.defuse_margin === 10 && fPlant.defuse_short === 0);
check("no site distance after the plant", Number.isNaN(fPlant.t_site_dist));
check("defusing flag", stateAt(ctx, S(61)).defusing === 1 && stateAt(ctx, S(59)).defusing === 0);
const revived = stateAt(ctx, S(31), { revive: [T2] });
check("counterfactual: revive", revived.t_alive === 2 && revived.t_hp === 140);
check("counterfactual: kill", stateAt(ctx, S(30), { kill: [C1] }).ct_alive === 1);
check("fresh loss: 1 at the death, gone after 5 s, only for that side", atKill.t_fresh_loss === 1 && atKill.ct_fresh_loss === 0 && beforeKill.t_fresh_loss === 0 && near(stateAt(ctx, S(22)).t_fresh_loss, 0.6, 0.02) && stateAt(ctx, S(26)).t_fresh_loss === 0);
check("fresh loss: a revived player leaves none", revived.t_fresh_loss === 0 && stateAt(ctx, S(20), { revive: [T2] }).t_fresh_loss === 0);
check("fresh loss: a player counted dead died when told to", stateAt(ctx, S(30), { kill: [C1] }).ct_fresh_loss === 1 && near(stateAt(ctx, S(30), { kill: [C1], killedAt: S(27.5) }).ct_fresh_loss, 0.5, 0.02));
check("fresh loss: nobody left to trade the last T", stateAt(ctx, S(45)).t_alive === 0 && stateAt(ctx, S(45)).t_fresh_loss === 0);
{
  const killedBy = (attackerSteamId: string) =>
    stateAt(buildRoundContext({ ...round1, kills: [{ tick: S(20), attackerSteamId, victimSteamId: T2 }] }, TR, SITES), S(20));
  check("fresh loss: a suicide or a teammate's kill can't be traded", [T1, T2, ""].every((id) => killedBy(id).t_alive === 1 && killedBy(id).t_fresh_loss === 0));
}
// Knife out from the spawn, the rifle drawn only at 8 s: carried into the round, counted from freeze end.
const knifeFirst = buildRoundContext(
  {
    ...round1,
    frames: round1.frames.map((f) => ({
      ...f,
      players: f.players.map((p) => (p.steamId === C1 && f.tick < S(8) ? { ...p, weapon: "knife" } : p)),
    })),
  },
  TR,
  SITES
);
check("rifle carried before it is drawn", stateAt(knifeFirst, FREEZE_END).ct_rifles === 2);
// A primary first seen after the first kill may be a pick-up: not counted back to the round start.
const pickedUp = buildRoundContext(
  {
    ...round1,
    frames: round1.frames.map((f) => ({
      ...f,
      players: f.players.map((p) => (p.steamId === C1 && f.tick < S(25) ? { ...p, weapon: "knife" } : p)),
    })),
  },
  TR,
  SITES
);
check("weapon picked up after a kill not counted earlier", stateAt(pickedUp, S(5)).ct_rifles === 1 && stateAt(pickedUp, S(26)).ct_rifles === 2);
const dropped = stateAt(ctx, S(5), { addEquip: { [T2]: 2700 }, addRifle: [T2] });
check("counterfactual: drop", dropped.t_rifles === 2 && near(dropped.t_equip, 7.2));

// ─── 2. Snapshots ────────────────────────────────────────
const ticks = snapshotTicks(ctx);
check("snapshots: kill and plant ticks included", ticks.includes(S(20)) && ticks.includes(S(45)) && ticks.includes(S(40)));
check("snapshots: nothing at or after the result", ticks.every((t) => t >= FREEZE_END && t < ctx.decided));
const snaps = matchSnapshots({ tickRate: TR, sites: SITES, rounds: [round1, { ...round1, number: 2, frames: [] }] });
check("snapshots: rounds without frames skipped", snaps.every((s) => s.roundNumber === 1) && snaps.length === ticks.length);
// A surrender / vote / cut demo is stored as ELIMINATION with the losers alive: never a training label.
const surrender: WpRound = { ...round1, number: 3, winner: "T", winReason: "ELIMINATION", bombs: [] };
const surrenderCtx = buildRoundContext(surrender, TR, SITES);
check("snapshots: surrender round still replays", usableRound(surrenderCtx));
check("snapshots: surrender round not trained on", !trainableRound(surrenderCtx));
check("snapshots: defused round trained on", trainableRound(ctx));
check(
  "snapshots: result that contradicts the reason not trained on",
  !trainableRound(buildRoundContext({ ...round1, winner: "T" }, TR, SITES))
);
check(
  "snapshots: surrender skipped in the match snapshots",
  matchSnapshots({ tickRate: TR, sites: SITES, rounds: [round1, surrender] }).every((s) => s.roundNumber === 1)
);
check("snapshots: label is the round result", snaps.every((s) => s.tWin === 0));
check("snapshots: one value per feature", snaps.every((s) => s.features.length === WP_FEATURES.length));

// ─── 3. Scoring ──────────────────────────────────────────
check(
  "shipped models use known features",
  [PRIOR_MODEL, CHECK_MODEL].every((m) => m.features.every((f) => (WP_FEATURES as readonly string[]).includes(f)))
);
check("shipped models: trees and a logistic check", PRIOR_MODEL.kind === "gbdt" && CHECK_MODEL.kind === "logistic");
const base = stateAt(ctx, S(5));
const withAlive = (t: number, c: number) => ({
  ...base,
  equip_avg_diff: 0,
  t_alive: t,
  ct_alive: c,
  t_hp: 100 * t,
  ct_hp: 100 * c,
  alive_diff: t - c,
  alive_log_ratio: Math.log((t + 0.5) / (c + 0.5)),
});
/** Only what withAlive sets, to lay over another base state. */
const pick = ({ equip_avg_diff, t_alive, ct_alive, t_hp, ct_hp, alive_diff, alive_log_ratio }: ReturnType<typeof withAlive>) => ({
  equip_avg_diff,
  t_alive,
  ct_alive,
  t_hp,
  ct_hp,
  alive_diff,
  alive_log_ratio,
});
const pAlive = [1, 2, 3, 4, 5].map((t) => predictT(PRIOR_MODEL, withAlive(t, 3)));
check("prior: more T alive → higher", pAlive.every((p, i) => i === 0 || p > pAlive[i - 1]));
const pCt = [1, 2, 3, 4, 5].map((c) => predictT(PRIOR_MODEL, withAlive(3, c)));
check("prior: more CT alive → lower", pCt.every((p, i) => i === 0 || p < pCt[i - 1]));
const even = predictT(PRIOR_MODEL, withAlive(5, 5));
{
  // A death takes a player and leaves a fresh loss: together they must still hurt his team,
  // with full buys, a T or CT eco, low HP and the clock running out
  // (up to 1 pp of noise: on ESTA 0.05% of kills are further off, and impact.ts cuts those to 0).
  const wrong: string[] = [];
  for (const [name, model] of [["trees", PRIOR_MODEL], ["logistic", CHECK_MODEL]] as const)
    for (const planted of [0, 1])
      for (const [tEquip, ctEquip, hp, late] of [[4, 5, 100, 0], [1, 5, 100, 0], [4, 1, 100, 0], [4, 5, 40, 0], [4, 5, 100, 1]])
      for (let t = 1; t <= 5; t++)
        for (let c = 1; c <= 5; c++) {
          const state = (a: number, b: number) => ({
            ...(planted ? fPlant : base),
            ...pick(withAlive(a, b)),
            t_equip: tEquip * a,
            ct_equip: ctEquip * b,
            equip_avg_diff: tEquip - ctEquip,
            t_hp: hp * a,
            ct_hp: hp * b,
            ...(late ? { time_left: 15, time_pressure: planted ? 0 : 0.4 } : {}),
            t_armor: a,
            ct_armor: b,
            t_fresh_loss: 0,
            ct_fresh_loss: 0,
          });
          const now = predictT(model, state(t, c));
          if (t > 1 && predictT(model, { ...state(t - 1, c), t_fresh_loss: 1 }) > now + 0.01) wrong.push(`${name} ${planted} ${tEquip}/${ctEquip}/${hp}/${late} T ${t}v${c}`);
          if (c > 1 && predictT(model, { ...state(t, c - 1), ct_fresh_loss: 1 }) < now - 0.01) wrong.push(`${name} ${planted} ${tEquip}/${ctEquip}/${hp}/${late} CT ${t}v${c}`);
        }
  check(`shipped models: a death never helps its team by more than 1 pp (${wrong.join(", ") || "800 deaths"})`, wrong.length === 0);
}
check("prior: 5v5 at the start ≈ 50%", even > 0.4 && even < 0.6);
const p54 = predictT(PRIOR_MODEL, withAlive(5, 4));
check("prior: 5v4 ≈ 70%", p54 > 0.62 && p54 < 0.8);
check("prior: the plant helps T", predictT(PRIOR_MODEL, fPlant) > predictT(PRIOR_MODEL, { ...fPlant, planted: 0, defuse_margin: NaN, time_pressure: 0.2 }));
check("prior: CT too far to defuse ≈ T wins", predictT(PRIOR_MODEL, { ...withAlive(1, 2), planted: 1, time_pressure: 0, defuse_margin: -8, defuse_short: 8 }) > 0.8);
check("prior: a defuse under way helps CT", predictT(PRIOR_MODEL, { ...fPlant, defusing: 1 }) < predictT(PRIOR_MODEL, fPlant));
// Fitted on pro rounds (ml/fit_prior_esta.py): an even fight with the clock out and no plant is lost for T.
check(
  "prior: no time left before the plant ≈ lost for T",
  predictT(PRIOR_MODEL, { ...withAlive(2, 2), time_left: 0, time_pressure: 1 }) < 0.15
);
// ESTA round starts with T ≥ $3k better equipped per player: T win ≈ 89%.
check("prior: full buy vs eco", predictT(PRIOR_MODEL, { ...withAlive(5, 5), equip_avg_diff: 4.2, t_equip: 25, ct_equip: 4, t_armor: 500, ct_armor: 0 }) > 0.8);
check("prior: eco vs full buy", predictT(PRIOR_MODEL, { ...withAlive(5, 5), equip_avg_diff: -4.2, t_equip: 4, ct_equip: 25, t_armor: 0, ct_armor: 500 }) < 0.2);

const fixture = JSON.parse(readFileSync(path.join(process.cwd(), "scripts/fixtures/winprob-gbdt.json"), "utf8")) as {
  model: GbdtModel;
  probes: (number | null)[][];
  expected: number[];
};
check("fixture: features are WP_FEATURES in order", JSON.stringify(fixture.model.features) === JSON.stringify(WP_FEATURES));
let worst = 0;
fixture.probes.forEach((row, i) => {
  const feats = Object.fromEntries(fixture.model.features.map((f, j) => [f, row[j] ?? NaN]));
  worst = Math.max(worst, Math.abs(predictT(fixture.model, feats) - fixture.expected[i]));
});
check(`gbdt scorer matches LightGBM (max diff ${worst.toExponential(1)})`, worst < 1e-9);
check("gbdt: missing features score like NaN", Number.isFinite(rawScore(fixture.model, {})));

// ─── 4. Impact ───────────────────────────────────────────
check("impact rules only for known types", Object.keys(IMPACT_RULE).every((t) => t in FINDING_TYPES));
const death = findingImpact({ type: "untraded_death", steamId: T2, roundNumber: 1, tick: S(20), targetSteamId: C1 }, ctx, PRIOR_MODEL);
check("death: costs T's chances", death != null && death.kind === "death" && death.after < death.before && impactPp(death) < -1);
const tradedCtx = buildRoundContext(
  { ...round1, kills: [...round1.kills, { tick: S(20), attackerSteamId: T2, victimSteamId: C1 }] },
  TR,
  SITES
);
const tradedDeath = findingImpact({ type: "untraded_death", steamId: T2, roundNumber: 1, tick: S(20), targetSteamId: C1 }, tradedCtx, PRIOR_MODEL);
check("death on the same tick as a kill: only the death counts", tradedDeath != null && tradedDeath.after < tradedDeath.before);
const lateMech = findingImpact({ type: "moving_shot", steamId: T2, roundNumber: 1, tick: S(19), targetSteamId: C1 }, ctx, PRIOR_MODEL);
check("mechanics: the death right after the shot", lateMech != null && lateMech.tick === S(20));
check(
  "mechanics: no death in the window → no number",
  findingImpact({ type: "moving_shot", steamId: C1, roundNumber: 1, tick: S(20), targetSteamId: T2 }, ctx, PRIOR_MODEL) == null
);
const flash = findingImpact({ type: "team_flash", steamId: T1, roundNumber: 1, tick: S(18), targetSteamId: C1 }, ctx, PRIOR_MODEL);
check("team flash: the flashed mate's death", flash?.kind === "mate_death" && flash.tick === S(20) && flash.after < flash.before);
check(
  "team flash: a death by another enemy is not its cost",
  findingImpact({ type: "team_flash", steamId: T1, roundNumber: 1, tick: S(18), targetSteamId: C2 }, ctx, PRIOR_MODEL) == null &&
    findingImpact({ type: "team_flash", steamId: T1, roundNumber: 1, tick: S(18), targetSteamId: null }, ctx, PRIOR_MODEL) == null
);
const trade = findingImpact({ type: "missed_trade", steamId: T1, roundNumber: 1, tick: S(20), targetSteamId: C1 }, ctx, PRIOR_MODEL);
check("missed trade: actual worse than traded", trade?.kind === "trade" && trade.after < trade.before);
check("missed trade: the trade is placed in the middle of its window", near(trade!.states[0].ct_fresh_loss, 0.7, 0.02) && trade!.states[1].ct_fresh_loss === 0);
{
  // The killer died 1 s after his kill anyway (to someone else): his real death counts, not the made-up one.
  const died = buildRoundContext({ ...round1, kills: [...round1.kills, { tick: S(21), attackerSteamId: T1, victimSteamId: C1 }] }, TR, SITES);
  const f = findingImpact({ type: "missed_trade", steamId: T1, roundNumber: 1, tick: S(20), targetSteamId: C1 }, died, PRIOR_MODEL);
  // C1 also kills T1: before the middle of the window a trade would have come too late to save him.
  const second = (sec: number) =>
    findingImpact(
      { type: "missed_trade", steamId: T1, roundNumber: 1, tick: S(20), targetSteamId: C1 },
      buildRoundContext({ ...round1, kills: [round1.kills[0], { tick: S(sec), attackerSteamId: C1, victimSteamId: T1 }] }, TR, SITES),
      PRIOR_MODEL
    )?.states[0].t_alive;
  check("missed trade: only kills after the trade are undone", second(21) === 0 && second(22) === 1);
  check("missed trade: a killer who died anyway costs nothing", f != null && f.before === f.after && near(f.states[0].ct_fresh_loss, 0.6, 0.02));
}
{
  // T1 already dead, no bomb down: T2's death at 20 s ends the round.
  const lastCtx = buildRoundContext(
    {
      ...round1,
      bombs: [],
      winReason: "ELIMINATION",
      frames: round1.frames.map((f) => ({
        ...f,
        players: f.players.map((p) => (p.steamId === T1 && f.tick >= S(10) ? { ...p, isAlive: false, health: 0 } : p)),
      })),
      kills: [{ tick: S(10), attackerSteamId: C2, victimSteamId: T1 }, { tick: S(20), attackerSteamId: C1, victimSteamId: T2 }],
    },
    TR,
    SITES
  );
  const last = findingImpact({ type: "untraded_death", steamId: T2, roundNumber: 1, tick: S(20), targetSteamId: C1 }, lastCtx, PRIOR_MODEL);
  check("death of the last T before the plant: the round is lost, not estimated", last?.after === 0 && last.before > 0);
  check("series: the kill that ends the round jumps to the result", roundSeries(lastCtx, PRIOR_MODEL)?.events.at(-1)?.after === 1);
}
const drop = findingImpact({ type: "no_drop", steamId: T1, roundNumber: 1, tick: FREEZE_END, targetSteamId: null }, ctx, PRIOR_MODEL);
check(
  "impact: carries both compared states",
  trade?.states[0].ct_alive === trade!.states[1].ct_alive - 1 && death?.states[0].t_alive === 2 && death.states[1].t_alive === 1
);
check("no drop: actual worse than with the drop", drop?.kind === "drop" && drop.after < drop.before);
check(
  "no rule → no number",
  findingImpact({ type: "smoke_early", steamId: T1, roundNumber: 1, tick: S(15), targetSteamId: null }, ctx, PRIOR_MODEL) == null
);
check("no frames → no number", findingImpact({ type: "untraded_death", steamId: T2, roundNumber: 1, tick: S(20), targetSteamId: C1 }, undefined, PRIOR_MODEL) == null);
check("impactPp rounds to one decimal", impactPp({ before: 0.5, after: 0.3567 }) === -14.3);
check("findings stamp covers the impact rules, not the model", findingsStamp().includes(".w") && findingsStamp().includes(".i"));

// ─── 5. Series ───────────────────────────────────────────
const series = roundSeries(ctx, PRIOR_MODEL);
{
  // C1 taps the bomb at 55 s and lets go before the defuse that counts.
  const tapped = buildRoundContext(
    { ...round1, bombs: [...round1.bombs, { ...round1.bombs.find((b) => b.type === "DEFUSE_BEGIN")!, tick: S(55) }] },
    TR,
    SITES
  );
  const starts = roundSeries(tapped, PRIOR_MODEL)?.events.filter((e) => e.kind === "defuse").map((e) => e.tick);
  check("series: every defuse start is an event", starts?.length === 2 && starts[0] === S(55));
}
check("series: points over the live round", series != null && series.points[0].tick === FREEZE_END && series.points.at(-1)!.tick === ctx.decided);
check("series: ends at the result", series?.points.at(-1)?.ct === 1);
check(
  "series: kill and plant events with jumps",
  series != null &&
    series.events.filter((e) => e.kind === "kill").length === 2 &&
    series.events.some((e) => e.kind === "plant" && e.after < e.before) &&
    series.events.some((e) => e.kind === "defuse")
);

// ─── 6. Co zrobiłby pro ──────────────────────────────────
const sit = situationAt(ctx, T1, S(30));
check("situation: side, counts, clock", sit != null && sit.side === "T" && sit.aliveUs === 1 && sit.aliveThem === 2 && !sit.planted);
check("situation: dead player has none", situationAt(ctx, T2, S(30)) == null);
check("action: plant", actionAfter(ctx, T1, S(36))?.action === "plant");
check("action: utility", actionAfter(ctx, T1, S(1))?.action === "utility");
check("action: push (closing in on the enemy)", actionAfter(ctx, T1, S(10))?.action === "push");
check("action: hold", actionAfter(ctx, C1, S(22))?.action === "hold");
check("action: died flag", actionAfter(ctx, T2, S(17))?.died === true);
check("action: C2 repositions to the bomb", ["push", "reposition"].includes(actionAfter(ctx, C2, S(47))?.action ?? ""));

const q = { side: "T" as const, aliveUs: 2, aliveThem: 3, planted: false, timeLeft: 40, x: 0, y: 0, z: 0, hp: 100 };
check("distance: side must match", situationDistance(q, { ...q, side: "CT" }) === Infinity);
check("distance: closer is smaller", situationDistance(q, { ...q, x: 100 }) < situationDistance(q, { ...q, x: 1500 }));
check("distance: another alive count is another situation", situationDistance(q, { ...q, aliveThem: 2 }) === Infinity);
check(
  "distance: too far in place or time",
  situationDistance(q, { ...q, x: 501 }) === Infinity && situationDistance(q, { ...q, timeLeft: 51 }) === Infinity
);
const cand = (i: number, over: Partial<Candidate>): Candidate => ({
  ...q,
  id: `c${i}`,
  matchId: `m${i % 4}`,
  roundNumber: i,
  tick: 1000 + i,
  steamId: "p",
  action: "hold",
  kill: false,
  died: false,
  ...over,
});
const similar = [
  ...Array.from({ length: 4 }, (_, i) => cand(i, { x: i * 10, action: "fall_back" })),
  ...Array.from({ length: 2 }, (_, i) => cand(10 + i, { x: 100 + i * 10, action: "push" })),
];
const res = similarSituations(q, [...similar, cand(50, { x: 2000 }), cand(51, { aliveUs: 3 })]);
check("search: only the same situation counts", res?.rounds === 6 && res.matches === 4);
check("search: rounds per action, most common first", res?.actions[0].action === "fall_back" && res.actions[0].n === 4 && res.actions[1].n === 2);
check("search: nearest first", res?.nearest[0] === "c0");
check(
  "search: many moments of one pro round count once",
  similarSituations(q, [...similar, ...Array.from({ length: 20 }, (_, i) => cand(100 + i, { matchId: "m0", roundNumber: 0, x: 5 }))])?.rounds === 6
);
check(
  "search: the same demo added again changes nothing",
  similarSituations(q, [...similar, ...similar.map((c) => ({ ...c, id: `again-${c.id}`, matchId: `again-${c.matchId}` }))])?.rounds === 6
);
{
  // Every pro round has two close moments: the copy's second one must not count as a new round.
  const twice = similar.slice(0, 4).flatMap((c) => [c, { ...c, id: `${c.id}-b`, tick: c.tick + 128, x: c.x + 5 }]);
  const copies = twice.map((c) => ({ ...c, id: `again-${c.id}`, matchId: `again-${c.matchId}` }));
  check("search: a copied demo adds no round through its other moments", similarSituations(q, [...twice, ...copies]) == null);
}
check("search: under 5 rounds → no answer", similarSituations(q, similar.slice(0, 4)) == null);
check("search: under 3 matches → no answer", similarSituations(q, similar.map((c, i) => ({ ...c, matchId: `m${i % 2}` }))) == null);
check("search: at most 10 rounds", similarSituations(q, Array.from({ length: 30 }, (_, i) => cand(i, { x: i * 5 })))?.rounds === 10);

// Turning point of a round: only a jump that clearly outweighs the rest.
const jump = (tick: number, before: number, after: number): WpEvent => ({ tick, kind: "kill", steamId: "x", side: "CT", before, after });
check("turning point: the jump 10 pp above the second", turningPoint([jump(1, 0.5, 0.6), jump(2, 0.6, 0.3), jump(3, 0.3, 0.5)])?.tick === 2);
check("turning point: two similar jumps → none", turningPoint([jump(1, 0.5, 0.75), jump(2, 0.75, 0.45)]) == null);
check("turning point: a double kill on one tick is one jump", turningPoint([jump(1, 0.5, 0.8), jump(1, 0.5, 0.8), jump(2, 0.8, 0.85)])?.tick === 1);
check("turning point: no events → none", turningPoint([]) == null);

let failed = 0;
// ─── 7. Calibration (/admin/ml) ──────────────────────────
{
  // Perfectly calibrated: 30% bin wins 3 of 10, 80% bin 8 of 10.
  const pts = [
    ...Array.from({ length: 10 }, (_, i) => ({ p: 0.3, y: (i < 3 ? 1 : 0) as 0 | 1, w: 1 })),
    ...Array.from({ length: 10 }, (_, i) => ({ p: 0.8, y: (i < 8 ? 1 : 0) as 0 | 1, w: 1 })),
  ];
  const rep = calibrationReport(pts, 20);
  check("calibration: 10 bins, counts", rep.bins.length === 10 && rep.bins[3].n === 10 && rep.bins[8].n === 10 && rep.bins[0].n === 0);
  check("calibration: actual rate per bin", near(rep.bins[3].actual, 0.3) && near(rep.bins[8].predicted, 0.8) && Number.isNaN(rep.bins[0].actual));
  check("calibration: ECE 0 when calibrated", near(rep.ece, 0));
  check("calibration: Brier and log loss", near(rep.brier, (0.21 + 0.16) / 2) && near(rep.logloss, -(0.3 * Math.log(0.3) + 0.7 * Math.log(0.7) + 0.8 * Math.log(0.8) + 0.2 * Math.log(0.2)) / 2));
  check("calibration: p = 1 lands in the top bin", calibrationReport([{ p: 1, y: 1, w: 1 }], 1).bins[9].n === 1);
  // Stored rows: each round weighs 1 in total, null features read as NaN.
  const stored = { features: ["t_alive", "ct_alive", "defuse_margin"], rows: [[1, 10, 1, 5, 1, null], [1, 20, 1, 5, 0, null], [2, 10, 0, 1, 5, null]] };
  const sp = snapshotPoints([stored], PRIOR_MODEL);
  check("calibration: round weights", sp.rounds === 2 && near(sp.points[0].w, 0.5) && near(sp.points[2].w, 1));
  check(
    "calibration: stored rows scored like the live model",
    near(sp.points[0].p, predictT(PRIOR_MODEL, { t_alive: 5, ct_alive: 1, defuse_margin: NaN })) && sp.points[0].y === 1 && sp.points[2].y === 0
  );
}

// ─── 8. When numbers may be shown ────────────────────────
{
  check("slices: 1v1 after the plant is both", slicesOf({ t_alive: 1, ct_alive: 1, planted: 1, t_equip: 4, ct_equip: 5 }).join() === "1v1,post_plant");
  check("slices: a dead side is not an eco", slicesOf({ t_alive: 0, ct_alive: 4, planted: 0, t_equip: 0, ct_equip: 18 }).length === 0);
  check("slices: eco needs a poor and a rich side", slicesOf({ t_alive: 5, ct_alive: 4, planted: 0, t_equip: 5, ct_equip: 18 }).join() === "eco");
  // 200 rounds, each one snapshot: a model at 30% where 30% win has no error left, at 60% it has.
  const pts = (p: number) => Array.from({ length: 200 }, (_, i) => ({ p, y: (i % 10 < 3 ? 1 : 0) as 0 | 1, w: 1, round: String(i) }));
  check("debiased error: 0 for a right model, ≈30 pp for a wrong one", debiasedError(pts(0.3)) === 0 && near(debiasedError(pts(0.6))!, 0.3, 0.01));
  check("debiased error: null without data", debiasedError([]) == null);

  // Constant models on synthetic matches where T wins half of the 1v1 rounds.
  const features = ["t_alive", "ct_alive", "planted", "t_equip", "ct_equip"];
  const sets = (n: number) =>
    Array.from({ length: n }, () => ({ features, rows: Array.from({ length: 10 }, (_, r) => [r, 1, r % 2, 1, 1, 0, 4, 4]) }));
  const constant = (intercept: number) => ({ kind: "logistic" as const, features: [], intercept, terms: [], fill: {} });
  const good = checkPool(sets(MIN_TEST_MATCHES), constant(0));
  check("check: a right model passes, slices without rounds do not", good.overall.verdict === "ok" && good.slices["1v1"].verdict === "ok" && good.slices.eco.verdict === "few");
  check("check: a wrong model fails", checkPool(sets(MIN_TEST_MATCHES), constant(1)).overall.verdict === "off");
  // A 3.5 pp error is over the limit, but not enough to close a check that had passed.
  const slightly = constant(Math.log(0.535 / 0.465));
  check(
    "check: a passed model is not closed by a hair",
    checkPool(sets(MIN_TEST_MATCHES), slightly).overall.verdict === "off" && checkPool(sets(MIN_TEST_MATCHES), slightly, good).overall.verdict === "ok"
  );
  const few = checkPool(sets(MIN_TEST_MATCHES - 1), constant(0));
  check("check: too few matches", few.overall.verdict === "few" && few.matches === MIN_TEST_MATCHES - 1);

  // One kill per round, 5v5 → 4v5: the model says −20 pp, T then wins 30% (right) or 40% (half as much) of the rounds.
  const killModel = { kind: "logistic" as const, features: ["t_alive"], intercept: -5 * Math.log(7 / 3), terms: [{ f: ["t_alive"], w: Math.log(7 / 3) }], fill: {} };
  const killSets = (wins: number) => [
    { features: ["t_alive", "ct_alive"], rows: Array.from({ length: 10 }, (_, r) => [[r, 1, r < wins ? 1 : 0, 5, 5], [r, 2, r < wins ? 1 : 0, 4, 5]]).flat() },
  ];
  const scored = (list: ReturnType<typeof killSets>) => list.map((set) => ({ set, points: snapshotPoints([set], killModel).points }));
  const slope = (wins: number) => killSlope(scored(killSets(wins)));
  check("kill slope: 1 for a right change of chance, 0.5 for one twice too big", near(slope(3).slope!, 1) && near(slope(4).slope!, 0.5) && slope(3).kills === 10);
  check("kill slope: null without kills", killSlope(sets(1).map((set) => ({ set, points: snapshotPoints([set], constant(0)).points }))).slope == null && good.kills.verdict === "few");
  const killPool = (wins: number) => checkPool(Array.from({ length: 200 }, () => killSets(wins)[0]), killModel).kills.verdict;
  check("check: kills pass only when the change is right", killPool(3) === "ok" && killPool(4) === "off");
  check("check: a change that is too small fails too", killPool(1) === "off");
  const pool = (n: number, wins: number, before?: ReturnType<typeof checkPool>) => checkPool(Array.from({ length: n }, () => killSets(wins)[0]), killModel, before);
  check("check: 2000 kills needed", pool(199, 3).kills.verdict === "few" && pool(200, 3).kills.verdict === "ok");
  // Right in four matches of five, half as much in the fifth.
  const mixed = Array.from({ length: 200 }, (_, i) => killSets(i % 5 === 0 ? 4 : 3)[0]);
  const kc = killSlope(scored(mixed));
  check("kill slope: the interval holds the value", kc.low < kc.slope! && kc.slope! < kc.high && near(kc.slope!, 0.9, 0.01));
  check("check: the whole interval must fit", near(checkPool(mixed, killModel).kills.error!, 1 - kc.low));
  check("check: a situation with the right level but wrong kills closes", pool(200, 5).slices["5v5"].verdict === "off" && near(pool(200, 5).slices["5v5"].killError!, 1));

  check("gate: closed while kills are not confirmed", openSlices({ modelId: "m1", pools: { player: good, pro: few } }, "player", "m1") == null);
  const old = Object.fromEntries(Object.entries(good).filter(([k]) => k !== "kills")) as unknown as typeof good;
  check("gate: closed for a check stored before kills were checked", openSlices({ modelId: "m1", pools: { player: old, pro: few } }, "player", "m1") == null);
  const rel: Reliability = { modelId: "m1", pools: { player: { ...good, kills: { rounds: 5000, error: 0.05, verdict: "ok" } }, pro: few } };
  const open = openSlices(rel, "player", "m1");
  check("gate: only passed situations open", open?.has("1v1") === true && open.size === 1);
  check("gate: closed for another model, another pool, or no check", openSlices(rel, "player", "m2") == null && openSlices(rel, "pro", "m1") == null && openSlices(null, "player", "m1") == null);
  const duel = { t_alive: 1, ct_alive: 1, planted: 0, t_equip: 4, ct_equip: 4 };
  check("gate: a state needs every situation it belongs to", numberAllowed(open, duel) && !numberAllowed(open, { ...duel, planted: 1 }));
  check("gate: closed means no number anywhere", !numberAllowed(null, { t_alive: 3, ct_alive: 2 }) && SLICES.length === 4);
}

for (const [label, ok] of checks) {
  if (!ok) failed++;
  console.log(`${ok ? "✓" : "✗"} ${label}`);
}
console.log(`\n${checks.length - failed}/${checks.length} checks passed`);
if (failed > 0) process.exit(1);
