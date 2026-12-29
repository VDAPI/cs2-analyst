/**
 * Regression test for the tactics analysis (S12). Run: npm run test:tactics
 *
 * Builds a synthetic match — sides swap at halftime, some rounds with replay
 * frames (and spotting data), some with kills only — and checks that every
 * S12 type is detected where it should be and nowhere else:
 * 1. sides per half (frames, and the regulation fallback without frames),
 * 2. trades: traded deaths, trades made, a missed trade, an untraded death,
 * 3. entry and lurk deaths as T,
 * 4. early rotation judged by the team's own spotting,
 * 5. post-plant death, solo retake, clutch decisions (save),
 * 6. economy: bad force (with the loss-bonus estimate), no drop, death with money,
 * 7. predictable CT position,
 * 8. findings: one type each, with advice, values and report metrics,
 * 9. isolated aggression (S31): a lone CT on a bombsite who left the spot to
 *    fight, against one who held it and one with a teammate close,
 * 10. role-aware findings (S31): severity steps and advice per role,
 * 14. walking distances learned from the frames (nav.ts),
 * 15. every rule of the "only what he could have done better" pass as a pair:
 *     the mistake, and the same moment with an excuse.
 *
 * No demo file or database required — everything here is pure.
 */
import { FULL_BUY_GEAR, lossBonusAfter } from "@/lib/analysis/money";
import {
  analyzeTactics,
  freezeEndTick,
  halfOf,
  isLastOfHalf,
  lossBonus,
  type PlayerTactics,
  type TacticsBomb,
  type TacticsDamage,
  type TacticsEcon,
  type TacticsFrame,
  type TacticsInput,
  type TacticsKill,
  type TacticsMomentType,
  type TacticsOptions,
  type TacticsRound,
} from "@/lib/analysis/tactics";
import { NavGrid } from "@/lib/analysis/nav";
import { FINDING_TYPES } from "@/lib/findings/catalog";
import { applyRole, detectFindings, ROLE_RULES } from "@/lib/findings/detect";
import { buildReport, allPlayerMetrics } from "@/lib/findings/report";
import { detectTradeKills } from "@/lib/utils/tradeKills";
import { detectMultiKills, multiKillsByRound } from "@/lib/utils/multiKills";
import { teamBuySyncScore } from "@/lib/utils/buySync";

const checks: [string, boolean][] = [];
const check = (label: string, ok: boolean) => checks.push([label, ok]);

const TICK_RATE = 64;
const FREEZE = 15 * TICK_RATE; // 960

// Team A finishes on CT (so plays T in rounds 1–12), team B the opposite.
const A1 = "76561190000000001";
const A2 = "76561190000000002";
const A3 = "76561190000000003";
const B1 = "76561190000000011";
const B2 = "76561190000000012";
const B3 = "76561190000000013";
const A = [A1, A2, A3];
const B = [B1, B2, B3];
const players = [
  ...A.map((id, i) => ({ steamId: id, name: `A${i + 1}`, team: "CT" as const })),
  ...B.map((id, i) => ({ steamId: id, name: `B${i + 1}`, team: "T" as const })),
];

interface Pos {
  x: number;
  y: number;
  z?: number;
  spottedBy?: string[];
}
type Track = (tick: number) => Pos;

const kills: TacticsKill[] = [];
const damages: TacticsDamage[] = [];
const bombs: TacticsBomb[] = [];
const economy: TacticsEcon[] = [];
const rounds: TacticsRound[] = [];

function kill(roundNumber: number, tick: number, attacker: string, victim: string, aPos: Pos, vPos: Pos) {
  kills.push({
    tick, roundNumber, attackerSteamId: attacker, victimSteamId: victim,
    attackerPosX: aPos.x, attackerPosY: aPos.y, attackerPosZ: 0,
    victimPosX: vPos.x, victimPosY: vPos.y, victimPosZ: 0,
  });
}

/**
 * Frames every 4 ticks. Everyone stands still in freeze time; after it the
 * first B player "moves" so freeze end is detected. Alive comes from kills.
 */
function frames(roundNumber: number, endTick: number, aSide: "CT" | "T", tracks: Record<string, Track>, spotting = true): TacticsFrame[] {
  const out: TacticsFrame[] = [];
  const deathOf = (id: string) =>
    kills.find((k) => k.roundNumber === roundNumber && k.victimSteamId === id)?.tick ?? Infinity;
  for (let t = 0; t <= endTick; t += 4) {
    out.push({
      tick: t,
      players: [...A, ...B].map((id) => {
        const p = tracks[id]?.(t) ?? { x: 9000, y: 9000 };
        return {
          steamId: id,
          team: A.includes(id) ? aSide : aSide === "CT" ? "T" : "CT",
          x: p.x, y: p.y, z: p.z ?? 0,
          velX: t >= FREEZE && id === B1 ? 100 : 0,
          velY: 0,
          isAlive: t < deathOf(id),
          spottedBy: spotting ? p.spottedBy ?? [] : undefined,
        };
      }),
    });
  }
  return out;
}

function round(
  number: number,
  winner: "CT" | "T",
  winReason: string,
  endTick: number,
  f: TacticsFrame[] = [],
  score: [number, number] = [0, 0]
) {
  rounds.push({ number, startTick: 0, endTick, winner, winReason, ctScore: score[0], tScore: score[1], frames: f });
}

const still = (x: number, y: number): Track => () => ({ x, y });
/** Along the points at running speed (250 u/s) from a tick on; distances between them become known ways. */
const walk = (from: number, ...points: Array<[number, number]>): Track => (t) => {
  let left = (Math.max(0, t - from) / TICK_RATE) * 250;
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1];
    const [bx, by] = points[i];
    const len = Math.hypot(bx - ax, by - ay);
    if (left < len) return { x: ax + ((bx - ax) * left) / len, y: ay + ((by - ay) * left) / len };
    left -= len;
  }
  const [x, y] = points[points.length - 1];
  return { x, y };
};

// ─── Round 3 (A = T): entry death, missed trade, last T saving to the end of time ──
kill(3, 2000, B1, A1, { x: 2000, y: 0 }, { x: 0, y: 0 });
kill(3, 2500, B2, A3, { x: 1500, y: 2000 }, { x: 1000, y: 2000 });
round(3, "CT", "TIME_RAN_OUT", 6400, frames(3, 6400, "T", {
  [A1]: still(0, 0),
  [A2]: walk(FREEZE, [1500, 2000], [1200, 2300]), // 1200+ from A1, ~320 from A3, and a known way to B2
  [A3]: still(1000, 2000),
  [B1]: still(2000, 0),
  [B2]: still(1500, 2000),
  [B3]: still(5000, 5000),
}));

// ─── Round 4 (A = T, no frames): opening kill for A1 ───
kill(4, 1500, A1, B1, { x: 0, y: 0 }, { x: 500, y: 0 });
round(4, "CT", "ELIMINATION", 4000, [], [0, 4]);

// ─── Rounds 5–6 (A = T): force, loss, no full buy next round ───
for (const id of A) economy.push({ roundNumber: 5, steamId: id, equipValue: 2500, money: 1000 });
for (const id of A) economy.push({ roundNumber: 6, steamId: id, equipValue: 1000, money: 300 });
round(5, "CT", "ELIMINATION", 4000, [], [0, 5]);
round(6, "CT", "ELIMINATION", 4000, [], [0, 6]);

// ─── Round 7 (A = T): no drop (A1 rich, A3 broke), B1 dies with money ───
economy.push(
  { roundNumber: 7, steamId: A1, equipValue: 4500, money: 4000 },
  { roundNumber: 7, steamId: A2, equipValue: 4500, money: 500 },
  { roundNumber: 7, steamId: A3, equipValue: 800, money: 600 },
  { roundNumber: 7, steamId: B1, equipValue: 3000, money: 3500 },
  { roundNumber: 7, steamId: B2, equipValue: 5000, money: 200 },
  { roundNumber: 7, steamId: B3, equipValue: 5000, money: 200 },
);
kill(7, 2000, A2, B1, { x: 0, y: 0 }, { x: 500, y: 0 });
round(7, "CT", "ELIMINATION", 4000, [], [1, 6]);

// ─── Round 8 (A = T): A3 dies lurking while the others live, then A1 trades A2 ───
kill(8, 1200, A1, B3, { x: 0, y: 0 }, { x: 900, y: 900 });
kill(8, 1400, B2, A3, { x: 4300, y: 0 }, { x: 4000, y: 0 });
kill(8, 1500, B1, A2, { x: 500, y: 0 }, { x: 100, y: 0 });
kill(8, 1600, A1, B1, { x: 0, y: 0 }, { x: 500, y: 0 });
round(8, "T", "ELIMINATION", 5000, frames(8, 5000, "T", {
  [A1]: still(0, 0),
  [A2]: still(100, 0),
  [A3]: still(4000, 0),
  [B1]: still(500, 0),
  [B2]: still(4300, 0),
  [B3]: still(900, 900),
}), [2, 6]);

// ─── Round 12 (A = T, last of half): B2 dies with money that will be lost ───
economy.push(
  { roundNumber: 12, steamId: B1, equipValue: 5000, money: 300 },
  { roundNumber: 12, steamId: B2, equipValue: 5000, money: 2000 },
  { roundNumber: 12, steamId: B3, equipValue: 5000, money: 300 },
);
kill(12, 2000, A1, B2, { x: 0, y: 0 }, { x: 500, y: 0 });
round(12, "T", "ELIMINATION", 4000, [], [4, 8]);

// ─── Round 15 (A = CT): early rotation, post-plant death, solo retakes, save ───
const SITE = { x: 3000, y: 0 };
const PLANT = 4000;
bombs.push({ tick: PLANT, roundNumber: 15, type: "PLANTED", playerSteamId: B1, posX: SITE.x, posY: SITE.y, posZ: 0, site: "B" });
bombs.push({ tick: PLANT + 40 * TICK_RATE, roundNumber: 15, type: "EXPLODED", playerSteamId: B1, posX: SITE.x, posY: SITE.y, posZ: 0, site: "B" });
kill(15, 5000, B1, A3, { x: 3000, y: 200 }, { x: 3200, y: 500 });
kill(15, 5500, A2, B2, { x: 1500, y: -1500 }, { x: 3200, y: -2000 });
kill(15, PLANT + 31 * TICK_RATE, B3, A2, { x: 1300, y: -1500 }, { x: 1500, y: -1500 });
kill(15, PLANT + 35 * TICK_RATE, B1, A1, { x: 3000, y: 200 }, { x: 6000, y: 0 });
round(15, "T", "BOMB_EXPLODED", PLANT + 41 * TICK_RATE, frames(15, PLANT + 41 * TICK_RATE, "CT", {
  // A1 holds B (2800,0) and walks away at 3000, reaching (6000,0) before the plant.
  [A1]: (t) => ({ x: t < 3000 ? 2800 : Math.min(6000, 2800 + (t - 3000) * 4), y: 0 }),
  [A2]: still(1500, -1500),
  [A3]: still(3200, 500),
  // The CTs saw only B1, once, before A1 left.
  [B1]: (t) => ({ x: 3000, y: 200, spottedBy: t >= 2500 && t < 2600 ? [A2] : [] }),
  [B2]: walk(5300, [2700, -2000], [3200, -2000]), // leaves his spot 3 s before he dies, 3v2 up
  [B3]: still(1300, -3500),
}), [8, 6]);

// ─── Round 16 (no frames, A = CT by the fallback): a traded death ───
kill(16, 1000, A1, B1, { x: 0, y: 0 }, { x: 500, y: 0 });
kill(16, 1100, B2, A1, { x: 600, y: 0 }, { x: 0, y: 0 });
round(16, "CT", "ELIMINATION", 4000, [], [9, 6]);

// ─── Rounds 17–21 (A = CT): same spot every round, punished in 20 and 21 ───
for (const n of [17, 18, 19, 20, 21]) {
  // Round 17: A3 leaves A2's side at 2000 and walks alone at B1.
  if (n === 17) kill(17, 2500, B1, A3, { x: 3000, y: -1500 }, { x: 3000, y: -453 });
  if (n >= 20) kill(n, 2600, B1, A1, { x: 4000, y: 4000 }, { x: 1000, y: 1000 });
  round(n, "CT", "ELIMINATION", 3000, frames(n, 3000, "CT", {
    [A1]: still(1000, 1000),
    // Another setup every round, but at A1's side when he dies (so those deaths are only about the spot).
    [A2]: (t) => ({ x: t < 2400 ? 1000 + (n % 2) * 2000 : 1000, y: 1300 }),
    [A3]: n === 17 ? walk(2000, [3000, 1500], [3000, -1000]) : still(5000, -3000),
    [B1]: n === 17 ? still(3000, -1500) : still(4000, 4000),
  }), [9 + n - 16, 6]);
}

// ─── Round 22 (A = CT): B2 kills A3 in front of A2, who sees him and doesn't shoot ───
kill(22, 1500, B2, A3, { x: 1500, y: 2000 }, { x: 1000, y: 2000 });
round(22, "CT", "ELIMINATION", 2200, frames(22, 2200, "CT", {
  [A2]: walk(FREEZE, [1500, 2000], [1200, 2300]),
  [A3]: still(1000, 2000),
  [B2]: () => ({ x: 1500, y: 2000, spottedBy: [A2] }),
}), [15, 6]);

const result = analyzeTactics({ tickRate: TICK_RATE, rounds, kills, damages, bombs, economy, players });
const of = (id: string) => result.find((p) => p.steamId === id) as PlayerTactics;
const moments = (id: string, type: TacticsMomentType) => of(id).moments.filter((m) => m.type === type);
const allOf = (type: TacticsMomentType) => result.flatMap((p) => p.moments.filter((m) => m.type === type).map((m) => ({ ...m, steamId: p.steamId })));

// ─── 1. Helpers and sides ────────────────────────────────

check("halves: 12 / 24 / OT by 3", halfOf(12) === 0 && halfOf(13) === 1 && halfOf(24) === 1 && halfOf(25) === 2 && halfOf(28) === 3);
check("last round of half: 12, 24, 27", isLastOfHalf(12) && isLastOfHalf(24) && isLastOfHalf(27) && !isLastOfHalf(13));
check("loss bonus 1400 → 3400", lossBonus(1) === 1400 && lossBonus(2) === 1900 && lossBonus(9) === 3400);
const after = (half: string) => lossBonusAfter([...half].map((c) => c === "W"));
check("a lost pistol pays 1900, five losses in a row 3400", after("") === 1900 && after("L") === 2400 && after("LLL") === 3400 && after("LLLLLL") === 3400);
check("a win takes one step off the last bonus, it doesn't reset it", after("LW") === 1400 && after("LLLW") === 2400 && after("LLLLLW") === 2900);
check("two wins take two more steps, never below 1400", after("LLLWW") === 1400 && after("WWWW") === 1400 && after("WWWWL") === 1900);
check("full buy: rifle, vest, starting pistol", FULL_BUY_GEAR.CT === 3750 && FULL_BUY_GEAR.T === 3550);
check("freeze end from the first movement", freezeEndTick(rounds.find((r) => r.number === 3)!, TICK_RATE) === FREEZE);
check("freeze end fallback without frames", freezeEndTick({ startTick: 100, frames: [] }, TICK_RATE) === 100 + FREEZE);
check("every player gets a row", result.length === 6);
check("rounds counted for everyone", result.every((p) => p.rounds === rounds.length));
check("fallback sides: round 4 opening counted for A1 (T in the 1st half)", of(A1).openingWins >= 1);

// ─── 2. Trades ───────────────────────────────────────────

check("round 16 (no frames): B1's death traded within 3 s", of(B1).tradedDeaths >= 1);
check("round 8: A1 nearest to A2's death and traded it", of(A1).tradeChances >= 1 && of(A1).tradesMade >= 1);
check("round 8: no missed trade for A1", !moments(A1, "missed_trade").some((m) => m.roundNumber === 8));
const missed = moments(A2, "missed_trade");
check("round 22: A2 watched the killer of A3 and didn't shoot", missed.length === 1 && missed[0].roundNumber === 22 && missed[0].enemy === B2 && missed[0].values[0].value < 900);
// Changed: in round 3 he was the last one alive and never saw the killer. A chance for the metric, not a mistake.
check("the metric counts both chances A2 had (rounds 3 and 22)", of(A2).tradeChances === 2 && of(A2).tradesMade === 0);
const untraded = moments(A3, "untraded_death");
check("round 17: A3 left his teammate and died alone → untraded death", untraded.length === 1 && untraded[0].roundNumber === 17 && untraded[0].costly);
check("untraded death: no finding when a teammate was close (A3 in round 3)", !of(A3).moments.some((m) => m.roundNumber === 3));

// ─── 3. Entry and lurk ───────────────────────────────────

const entry = moments(A1, "entry_death");
check("round 3: A1 first death as T, alone → entry death", entry.length === 1 && entry[0].roundNumber === 3 && entry[0].enemy === B1);
check("entry death is not also an untraded death", !moments(A1, "untraded_death").some((m) => m.roundNumber === 3));
const lurk = moments(A3, "lurk_death");
check("round 8: A3 died 4000 u from the team before the plant → lurk death", lurk.length === 1 && lurk[0].roundNumber === 8 && lurk[0].value >= 1800);

// ─── 4. Rotation ─────────────────────────────────────────

const rot = moments(A1, "early_rotation");
check("round 15: A1 left B before the plant with 1 enemy seen → early rotation",
  rot.length === 1 && rot[0].roundNumber === 15 && rot[0].values[1].value === 1 && rot[0].lost);
check("rotation moment is when A1 left, before the plant", rot[0] != null && rot[0].tick > 3000 && rot[0].tick < PLANT);
const noSpot = analyzeTactics({
  tickRate: TICK_RATE, kills, damages, bombs, economy, players,
  rounds: rounds.map((r) => (r.number === 15 ? { ...r, frames: r.frames.map((f) => ({ ...f, players: f.players.map((p) => ({ ...p, spottedBy: undefined })) })) } : r)),
});
check("without spotting data the rotation is not judged", !noSpot.some((p) => p.moments.some((m) => m.type === "early_rotation")));

// ─── 5. Post-plant, retake, clutch ───────────────────────

const pp = moments(B2, "postplant_death");
check("round 15: B2 left his spot after the plant 3v2 → post-plant death", pp.length === 1 && pp[0].values[0].value >= 15);
const retake = moments(A3, "retake_solo");
check("round 15: A3 went into the retake alone", retake.length === 1 && retake[0].roundNumber === 15);
const save = moments(A1, "clutch_decision").find((m) => m.variant === "save");
check("round 15: A1 last CT, 5 s left, died → clutch save", save != null && save.roundNumber === 15 && save.value <= 5.1);
// Changed: he lived to the end of the round, so he saved his gun. That was judged as a mistake before.
check("round 3: A2 last T, lived until the time ran out → a save, not a clutch mistake", moments(A2, "clutch_decision").length === 0);

// ─── 6. Economy ──────────────────────────────────────────

const forces = allOf("bad_force");
check("round 5: all three A players flagged for the bad force", forces.length === 3 && forces.every((m) => m.roundNumber === 5) &&
  A.every((id) => forces.some((m) => m.steamId === id)));
check("bad force values: team equip, next round, estimated save", forces[0]?.values.length === 3 && forces[0].values[2].value >= 4000);
check("force stats", of(A1).forceRounds >= 1 && of(A1).badForces === 1);
const drop = allOf("no_drop");
check("round 7: A1 should have dropped A3", drop.length === 1 && drop[0].steamId === A1 && drop[0].detail.includes("A3"));
const money = allOf("death_with_money");
check("round 7: B1 died with 3500 $ unspent", money.some((m) => m.steamId === B1 && m.roundNumber === 7 && m.variant === "underbuy"));
check("round 12: B2 died with money that the half switch takes", money.some((m) => m.steamId === B2 && m.roundNumber === 12 && m.variant === "last_round"));
check("no money findings for well-spent players", !money.some((m) => m.steamId === B3));

// ─── 7. Predictable position ─────────────────────────────

const pred = moments(A1, "predictable_position");
check("A1 same spot in the 2nd half, killed there in 20 and 21", pred.length === 2 && pred.every((m) => m.costly) &&
  pred.map((m) => m.roundNumber).join() === "20,21");
check("same-spot stats", of(A1).anchorRounds === 6 && of(A1).sameSpotRounds === 5);
check("A2 switched spots every round → not predictable", moments(A2, "predictable_position").length === 0);

// ─── 8. Findings and metrics ─────────────────────────────

const drafts = detectFindings({ includeHidden: true, mechanics: [], aim: [], tactics: result.map((p) => ({ steamId: p.steamId, moments: p.moments })) });
const types = new Set(drafts.map((d) => d.type));
const S12: TacticsMomentType[] = [
  "untraded_death", "missed_trade", "entry_death", "lurk_death", "early_rotation", "postplant_death",
  "retake_solo", "clutch_decision", "bad_force", "no_drop", "death_with_money", "predictable_position",
];
check("every S12 type produced a finding", S12.every((t) => types.has(t)));
check("every S12 type is in the catalog with a teamplay/economy/positioning category", S12.every(
  (t) => ["teamplay", "economy", "positioning"].includes(FINDING_TYPES[t].category)
));
check("every finding: round, tick, values, advice", drafts.every((d) => d.roundNumber > 0 && d.tick >= 0 && d.advice.length > 20 && d.detail.length > 10));
check("clutch save gets the save advice", drafts.some((d) => d.type === "clutch_decision" && d.advice.includes("uratuj broń")));
check("lost-round rotation is high severity", drafts.some((d) => d.type === "early_rotation" && d.severity === "high"));

const metrics = allPlayerMetrics(null, null, of(A1));
const keys = new Set(metrics.map((m) => m.key));
check("tactics metrics present", ["traded_deaths", "trades", "opening", "same_spot", "bad_force"].every((k) => keys.has(k)));
check("same spot judged (6 samples, 83%) as bad", metrics.find((m) => m.key === "same_spot")?.status === "bad");
check("trade rate over 1 chance is not judged", metrics.find((m) => m.key === "trades")?.status === "none");
const a1Report = buildReport(drafts.filter((d) => d.steamId === A1), metrics);
check("A1 report has positioning issues", a1Report.byCategory.find((c) => c.category.key === "positioning")!.issues.length > 0);
check("predictable position reaches A1's top 3", a1Report.top.some((i) => i.type === "predictable_position"));

// ─── 9. Isolated aggression (S31) ────────────────────────

{
  const SITES = { A: { x: 2000, y: 2000, z: 0 }, B: { x: -2000, y: -2000, z: 0 } };
  const iKills: TacticsKill[] = [];
  const iRounds: TacticsRound[] = [];
  const at = (x: number, y: number): Pos => ({ x, y });
  // A1 anchors B alone (A2, A3 in mid); B1 kills A1 at tick 3000 (setup spot: tick 2240).
  const scenario = (n: number, a1: Track, a2: Track) => {
    const deathPos = a1(3000);
    iKills.push({
      tick: 3000, roundNumber: n, attackerSteamId: B1, victimSteamId: A1,
      attackerPosX: -2000, attackerPosY: 0, attackerPosZ: 0, victimPosX: deathPos.x, victimPosY: deathPos.y, victimPosZ: 0,
    });
    const fr: TacticsFrame[] = [];
    for (let t = 0; t <= 4000; t += 4) {
      const tracks: Record<string, Track> = { [A1]: a1, [A2]: a2, [A3]: () => at(200, 0), [B1]: () => at(-2000, 500), [B2]: () => at(3000, 0), [B3]: () => at(3200, 0) };
      fr.push({
        tick: t,
        players: [...A, ...B].map((id) => ({
          steamId: id, team: A.includes(id) ? ("CT" as const) : ("T" as const),
          x: tracks[id](t).x, y: tracks[id](t).y, z: 0,
          velX: t >= FREEZE && id === B1 ? 100 : 0, velY: 0,
          isAlive: !(id === A1 && t >= 3000),
          spottedBy: [],
        })),
      });
    }
    iRounds.push({ number: n, startTick: 0, endTick: 4000, winner: "T", winReason: "ELIMINATION", ctScore: 0, tScore: n, frames: fr });
  };
  scenario(1, (t) => (t < 2600 ? at(-2000, -2000) : at(-2000, -1000)), () => at(0, 0)); // pushed out of B
  scenario(2, () => at(-2000, -2000), () => at(0, 0)); // held the spot
  scenario(3, (t) => (t < 2600 ? at(-2000, -2000) : at(-2000, -1000)), () => at(-1800, -1700)); // a teammate close
  const input = { tickRate: TICK_RATE, rounds: iRounds, kills: iKills, damages: [], bombs: [], economy: [], players };
  const iso = analyzeTactics(input, { sites: SITES });
  const a1 = iso.find((p) => p.steamId === A1)!;
  const agg = a1.moments.filter((m) => m.type === "isolated_aggression");
  check("lone B anchor pushed out of the site and died → isolated aggression", agg.length === 1 && agg[0].roundNumber === 1);
  check("isolated aggression: distance from the spot and the nearest teammate", agg[0]?.values[0].value === 1000 && agg[0]?.values[1].value >= 1200);
  check("…and says the site was left empty", agg[0]?.detail.includes("nie został nikt") === true);
  check("isolated aggression is not also an untraded death", !a1.moments.some((m) => m.roundNumber === 1 && m.type === "untraded_death"));
  // Changed: dying on the site you hold before the plant is the anchor's job, not an "untraded death".
  check("holding the spot alone is not a mistake at all", !a1.moments.some((m) => m.roundNumber === 2));
  check("with a teammate close it is not isolated", !agg.some((m) => m.roundNumber === 3));
  const noSites = analyzeTactics(input);
  check("unknown sites (no callouts, no plants) → not judged", !noSites.some((p) => p.moments.some((m) => m.type === "isolated_aggression")));
  const withPlant = analyzeTactics({
    ...input,
    bombs: [{ tick: 3900, roundNumber: 1, type: "PLANTED", playerSteamId: B1, posX: -2000, posY: -2000, posZ: 0, site: "B" }],
  });
  const planted = withPlant.find((p) => p.steamId === A1)!.moments.find((m) => m.type === "isolated_aggression");
  check("plants stand in for unknown sites; a plant there is mentioned", planted?.detail.includes("podłożyli") === true);
  const isoDrafts = detectFindings({ includeHidden: true, mechanics: [], aim: [], tactics: [{ steamId: A1, moments: agg }] });
  check("isolated aggression finding: positioning, high in a lost round, passive play is said to be fine",
    isoDrafts.length === 1 && isoDrafts[0].category === "positioning" && isoDrafts[0].severity === "high" &&
    FINDING_TYPES.isolated_aggression.why.includes("nie błąd"));
}

// ─── 10. Role-aware findings (S31) ───────────────────────

{
  const entryDraft = drafts.find((d) => d.type === "entry_death")!;
  const untradedDraft = drafts.find((d) => d.type === "untraded_death")!;
  const asEntry = applyRole(entryDraft, "entry");
  check("entry who dies untraded still gets the finding, same severity, entry advice",
    asEntry.severity === entryDraft.severity && asEntry.role === "entry" && asEntry.advice !== entryDraft.advice);
  const asAwp = applyRole({ ...entryDraft, severity: "medium" }, "awp");
  check("AWP taking the first contact alone: one step more severe", asAwp.severity === "high" && asAwp.advice.includes("AWP"));
  check("severity never goes past high", applyRole({ ...entryDraft, severity: "high" }, "awp").severity === "high");
  const asAnchor = applyRole({ ...untradedDraft, severity: "high" }, "anchor");
  check("anchor dying untraded on his spot: one step milder", asAnchor.severity === "medium" && asAnchor.role === "anchor");
  check("severity never goes below low", applyRole({ ...untradedDraft, severity: "low" }, "anchor").severity === "low");
  const supportTrade = applyRole({ ...drafts.find((d) => d.type === "missed_trade")!, severity: "medium" }, "support");
  check("support missing a trade: the role's advice, severity unchanged", supportTrade.severity === "medium" && supportTrade.role === "support");
  const plain = drafts.find((d) => d.type === "bad_force")!;
  check("no rule for the type → unchanged, no role stored", applyRole(plain, "entry") === plain && plain.role === null);
  check("no role → unchanged", applyRole(entryDraft, null) === entryDraft);
  const roleDrafts = detectFindings({
    includeHidden: true,
    mechanics: [], aim: [], tactics: result.map((p) => ({ steamId: p.steamId, moments: p.moments })),
    roleOf: (id) => (id === A1 ? "awp" : null),
  });
  const a1Entry = roleDrafts.find((d) => d.steamId === A1 && d.type === "entry_death")!;
  check("detectFindings applies the round's role", a1Entry.role === "awp" && roleDrafts.length === drafts.length);
  check("every role rule has advice text", Object.values(ROLE_RULES).every((r) => Object.values(r ?? {}).every((x) => (x?.advice ?? "").length > 30)));
}

// ─── 11. After the explosion: CTs hunted while saving ───
{
  // Round 2: A on T, B on CT. Plant at 2000, explosion at 2000 + 40 s.
  const plantTick = 2000;
  const boom = plantTick + 40 * TICK_RATE;
  const pk: TacticsKill[] = [];
  const pkill = (rn: number, tick: number, attacker: string, victim: string, vx = 0) =>
    pk.push({
      tick, roundNumber: rn, attackerSteamId: attacker, victimSteamId: victim,
      attackerPosX: 0, attackerPosY: 0, attackerPosZ: 0, victimPosX: vx, victimPosY: 0, victimPosZ: 0,
    });
  // Round 2: B1 left alone before the explosion, hunted 3 s after it (exit frag).
  pkill(2, 2500, A1, B2);
  pkill(2, 2600, A1, B3);
  pkill(2, boom + 3 * TICK_RATE, A2, B1);
  // Round 3: B1 killed 3 s after the explosion, B3 alive 3000 u away (no retake possible).
  pkill(3, boom + 3 * TICK_RATE, A2, B1);
  const pos: Record<string, number> = { [B1]: 0, [B2]: 2500, [B3]: 3000, [A1]: 9000, [A2]: 200, [A3]: 9000 };
  const still3: TacticsFrame[] = [0, boom + 10 * TICK_RATE].map((tick) => ({
    tick,
    players: [...A, ...B].map((id) => ({
      steamId: id, team: A.includes(id) ? ("T" as const) : ("CT" as const),
      x: pos[id], y: 0, z: 0, velX: 0, velY: 0, isAlive: true,
    })),
  }));
  const pb = (rn: number): TacticsBomb => ({ tick: plantTick, roundNumber: rn, type: "PLANTED", playerSteamId: A1, posX: 0, posY: 0, posZ: 0, site: "A" });
  const post = analyzeTactics({
    tickRate: TICK_RATE,
    rounds: [
      { number: 2, startTick: 0, endTick: boom, winner: "T", winReason: "BOMB_EXPLODED", ctScore: 0, tScore: 2, frames: [] },
      { number: 3, startTick: 0, endTick: boom, winner: "T", winReason: "BOMB_EXPLODED", ctScore: 0, tScore: 3, frames: still3 },
    ],
    kills: pk, damages: [], bombs: [pb(2), pb(3)], economy: [], players, totalRounds: 24,
  });
  const b1 = post.find((p) => p.steamId === B1)!;
  check("hunted after the explosion while saving → no clutch 'save' (no negative time)",
    !b1.moments.some((m) => m.type === "clutch_decision"));
  check("killed after the explosion → no solo retake", !b1.moments.some((m) => m.type === "retake_solo"));
}

// ─── 12. Exit frags after the round end; money in the match's last round ───
{
  const ek: TacticsKill[] = [];
  const ekill = (rn: number, tick: number, attacker: string, victim: string) =>
    ek.push({
      tick, roundNumber: rn, attackerSteamId: attacker, victimSteamId: victim,
      attackerPosX: 0, attackerPosY: 0, attackerPosZ: 0, victimPosX: 0, victimPosY: 0, victimPosZ: 0,
    });
  // Round 4 (A on T): ends at 3000 by time; B1 (CT) hunted at 3200, teammates 2500 u away.
  ekill(4, 3200, A1, B1);
  // Round 24 (A on CT, final round of a 24-round match): B1 dies with $2000 left.
  ekill(24, 1000, A1, B1);
  const epos: Record<string, number> = { [B1]: 0, [B2]: 2500, [B3]: 2600, [A1]: 9000, [A2]: 9000, [A3]: 9000 };
  const eframes: TacticsFrame[] = [0, 3500].map((tick) => ({
    tick,
    players: [...A, ...B].map((id) => ({
      steamId: id, team: A.includes(id) ? ("T" as const) : ("CT" as const),
      x: epos[id], y: 0, z: 0, velX: 0, velY: 0, isAlive: true,
    })),
  }));
  const exitRes = analyzeTactics({
    tickRate: TICK_RATE,
    rounds: [
      { number: 4, startTick: 0, endTick: 3000, winner: "CT", winReason: "TIME_RAN_OUT", ctScore: 3, tScore: 1, frames: eframes },
      { number: 24, startTick: 0, endTick: 3000, winner: "CT", winReason: "ELIMINATION", ctScore: 13, tScore: 11, frames: [] },
    ],
    kills: ek, damages: [], bombs: [],
    economy: [{ roundNumber: 24, steamId: B1, equipValue: 4500, money: 2000 }],
    players, totalRounds: 24,
  });
  const eb1 = exitRes.find((p) => p.steamId === B1)!;
  check("killed after the round end → no untraded death, not counted as a death (only the round-24 one)",
    !eb1.moments.some((m) => m.roundNumber === 4) && eb1.deaths === 1);
  const end = eb1.moments.find((m) => m.type === "death_with_money" && m.roundNumber === 24);
  check("money in the match's final round: own variant, no side-change text",
    end?.variant === "match_end" && !end.detail.includes("zmianie stron"));
  const endDraft = detectFindings({ includeHidden: true, mechanics: [], aim: [], tactics: [{ steamId: B1, moments: end ? [end] : [] }] })[0];
  check("match-end money gets its own advice", !!endDraft && endDraft.advice.includes("meczu") && endDraft.severity === "medium");
}

// ─── 13. Clutch started by a non-enemy death (world / team kill) ───
{
  const plantTick = 1000;
  const at = (sec: number) => plantTick + sec * TICK_RATE;
  const wkill = (tick: number, attacker: string, victim: string): TacticsKill => ({
    tick, roundNumber: 4, attackerSteamId: attacker, victimSteamId: victim,
    attackerPosX: 0, attackerPosY: 0, attackerPosZ: 0, victimPosX: 0, victimPosY: 0, victimPosZ: 0,
  });
  // Round 4 (B on CT): B1 falls to death (stored as attacker = victim), B3 team-kills B2
  // 8 s before the explosion, and B3 dies 4 s later instead of saving.
  const res = analyzeTactics({
    tickRate: TICK_RATE,
    rounds: [{ number: 4, startTick: 0, endTick: at(40), winner: "T", winReason: "BOMB_EXPLODED", ctScore: 3, tScore: 1, frames: [] }],
    kills: [wkill(at(31), B1, B1), wkill(at(32), B3, B2), wkill(at(36), A1, B3)],
    damages: [], economy: [], players, totalRounds: 24,
    bombs: [{ tick: plantTick, roundNumber: 4, type: "PLANTED", playerSteamId: A1, posX: 0, posY: 0, posZ: 0, site: "A" }],
  });
  const b3 = res.find((p) => p.steamId === B3)!;
  check("mates lost to a fall and a team kill → clutch starts (save for the last CT)",
    b3.moments.some((m) => m.type === "clutch_decision" && m.variant === "save" && m.tick === at(36)));
}

// ─── 14. Walking distance (nav.ts) ───────────────────────

/** Two corridors 800 u apart, joined only at x = 1500: next to each other on the radar, 3800 u apart on foot. */
const CORRIDORS: Array<[number, number]> = [[0, 0], [1500, 0], [1500, 800], [0, 800]];
{
  const one = (track: (t: number) => { x: number; y: number; z?: number }, until = 2000) => [
    { frames: Array.from({ length: until / 4 }, (_, i) => ({ tick: i * 4, players: [{ steamId: A1, isAlive: true, z: 0, ...track(i * 4) }] })) },
  ];
  const grid = new NavGrid(one(walk(0, ...CORRIDORS)), TICK_RATE);
  const p = (x: number, y: number, z = 0) => ({ x, y, z });
  const straight = grid.route(p(0, 0), p(900, 0), 4000)!;
  check("nav: along a corridor the way is the straight line (±1 cell)", straight >= 900 && straight <= 990);
  const around = grid.route(p(0, 0), p(0, 800), 5000)!;
  check("nav: to the other side of a wall the way goes around", around > 3500 && around < 4100);
  check("nav: farther than the limit → Infinity, no known way → null",
    grid.route(p(0, 0), p(0, 800), 1000) === Infinity && grid.route(p(0, 0), p(5000, 5000), 1000) === null);
  // Down a 400 u drop in 0.75 s, then nothing goes back up.
  const drop = new NavGrid(one((t) => ({ x: Math.min(600, t), y: 0, z: t < 300 ? 400 : Math.max(0, 400 - (t - 300) * 8.4) })), TICK_RATE);
  check("nav: a drop can be fallen down, not climbed", Number.isFinite(drop.route(p(0, 0, 400), p(600, 0), 4000) ?? Infinity) &&
    drop.route(p(600, 0), p(0, 0, 400), 4000) === null);
  const respawn = new NavGrid(one((t) => (t < 1000 ? { x: 0, y: 0 } : { x: 3000, y: 0 })), TICK_RATE);
  check("nav: a respawn teleport is not a way", respawn.route(p(0, 0), p(3000, 0), 9000) === null);
}

// ─── 15. The mistake and its excuse, rule by rule ────────
{
  interface Scene {
    /** Side of team A in the round. */
    a: "CT" | "T";
    tracks: Record<string, Track>;
    /** [tick, attacker, victim, extra]; positions come from the tracks. */
    kills: Array<[number, string, string, Partial<TacticsKill>?]>;
    end?: number;
    winner?: "CT" | "T";
    winReason?: string;
    plant?: { tick: number; x: number; y: number };
    /** Health / flash per player over time. */
    state?: Record<string, (t: number) => { health?: number; flashDuration?: number; weapon?: string; spottedBy?: string[] }>;
    /** Alive only until this tick although no death is stored (a coach: freeze time only). */
    goneAt?: Record<string, number>;
    extra?: Partial<Pick<TacticsInput, "shots" | "reloads" | "smokes" | "damages">>;
    opts?: TacticsOptions;
    /** A fourth player of team A. */
    fourth?: string;
  }
  const N = 2;
  /** Round 1 only walks the corridors (so the grid knows them); round 2 is the scene. */
  const play = (s: Scene) => {
    const teamA = s.fourth ? [...A, s.fourth] : A;
    const end = s.end ?? 4000;
    const make = (until: number, tracks: Record<string, Track>, scene: boolean): TacticsFrame[] =>
      Array.from({ length: until / 4 + 1 }, (_, i) => {
        const t = i * 4;
        return {
          tick: t,
          players: [...teamA, ...B].map((id, n) => {
            const pos = tracks[id]?.(t) ?? { x: -9000 - n * 2000, y: 9000 };
            const died = scene ? s.kills.find((k) => k[2] === id)?.[0] ?? s.goneAt?.[id] ?? Infinity : Infinity;
            return {
              steamId: id, team: teamA.includes(id) === (s.a === "CT") ? ("CT" as const) : ("T" as const),
              x: pos.x, y: pos.y, z: 0, velX: t >= FREEZE && id === B1 ? 100 : 0, velY: 0, isAlive: t < died, spottedBy: [],
              health: 100, flashDuration: 0, ...(scene ? s.state?.[id]?.(t) : {}),
            };
          }),
        };
      });
    const winner = s.winner ?? "T";
    const rows = analyzeTactics(
      {
        tickRate: TICK_RATE, economy: [], damages: s.extra?.damages ?? [], ...s.extra,
        players: s.fourth ? [...players, { steamId: s.fourth, name: "A4", team: "CT" as const }] : players,
        rounds: [
          { number: 1, startTick: 0, endTick: 2000, winner, winReason: "ELIMINATION", ctScore: 0, tScore: 1, frames: make(2000, { [B1]: walk(FREEZE, ...CORRIDORS) }, false) },
          { number: N, startTick: 0, endTick: end, winner, winReason: s.winReason ?? "ELIMINATION", ctScore: 0, tScore: 2, frames: make(end, s.tracks, true) },
        ],
        kills: s.kills.map(([tick, attacker, victim, more]) => {
          const a = s.tracks[attacker](tick);
          const v = s.tracks[victim](tick);
          return {
            tick, roundNumber: N, attackerSteamId: attacker, victimSteamId: victim, weapon: "ak47",
            attackerPosX: a.x, attackerPosY: a.y, attackerPosZ: 0, victimPosX: v.x, victimPosY: v.y, victimPosZ: 0, ...more,
          };
        }),
        bombs: s.plant ? [{ tick: s.plant.tick, roundNumber: N, type: "PLANTED", playerSteamId: B1, posX: s.plant.x, posY: s.plant.y, posZ: 0, site: "B" }] : [],
      },
      s.opts
    );
    return (id: string) => rows.find((p) => p.steamId === id)!;
  };
  const has = (p: PlayerTactics, type: TacticsMomentType) => p.moments.some((m) => m.type === type);
  const sec = (n: number) => n * TICK_RATE;
  const T0 = 2400;
  const far = still(-8000, -8000);

  // Missed trade: A1 dies 300 u from A2, the killer stands 700 u down the corridor in A2's sight.
  const trade = (more: Partial<Scene> = {}): Scene => ({
    a: "CT",
    tracks: { [A1]: still(300, 0), [A2]: still(0, 0), [A3]: far, [B1]: still(700, 0), [B2]: still(1200, 0) },
    kills: [[T0, B1, A1]],
    ...more,
    state: { [B1]: () => ({ spottedBy: [A2] }), ...more.state },
  });
  const base = play(trade())(A2);
  check("trade: healthy, saw the killer 700 u away, no shot → missed trade, one chance", has(base, "missed_trade") && base.tradeChances === 1 && base.tradesMade === 0);
  const priceless = base.moments.find((m) => m.type === "missed_trade")!;
  check("trade: the killer got nobody else → no price on the moment", priceless.nextKillS === undefined && !priceless.costly);
  const again = (after: number) =>
    play(trade({ tracks: { ...trade().tracks, [A3]: still(1100, 0) }, kills: [[T0, B1, A1], [T0 + sec(after), B1, A3]] }))(A2).moments.find((m) => m.type === "missed_trade");
  check("trade: he killed another 6 s later → nextKillS says so", again(6)?.nextKillS === 6 && again(6)?.costly === true && again(6)!.detail.includes("po 6 s"));
  check("trade: another kill after 10 s is not the price of this trade (still costly)", again(10)?.nextKillS === undefined && again(10)?.costly === true);
  const excused = (label: string, more: Partial<Scene>, chances = 0) => {
    const p = play(trade(more))(A2);
    check(`trade excused: ${label}`, !has(p, "missed_trade") && p.tradeChances === chances && p.tradesMade === 0);
  };
  excused("the killer is behind a wall (3800 u on foot)", { tracks: { ...trade().tracks, [B1]: still(0, 800) } });
  excused("nobody knows the way to the killer", { tracks: { ...trade().tracks, [B1]: still(300, 600) } });
  excused("under 20 HP", { state: { [A2]: () => ({ health: 15 }) } });
  excused("blind for another second", { state: { [A2]: (t) => (t >= T0 - sec(1) ? { flashDuration: 2 } : {}) } });
  check("trade: a flash that is already over excuses nothing", has(play(trade({ state: { [A2]: (t) => (t >= T0 - sec(4) ? { flashDuration: 2 } : {}) } }))(A2), "missed_trade"));
  excused("killed through a smoke", { kills: [[T0, B1, A1, { throughSmoke: true }]] });
  excused("a smoke on the line, for demos without the flag", { extra: { smokes: [{ tick: T0 - sec(5), roundNumber: N, x: 500, y: 0, z: 0 }] } });
  check("trade: a smoke that has faded excuses nothing", has(play(trade({ extra: { smokes: [{ tick: T0 - sec(20), roundNumber: N, x: 500, y: 0, z: 0 }] } }))(A2), "missed_trade"));
  excused("killed with a grenade", { kills: [[T0, B1, A1, { weapon: "hegrenade" }]] });
  excused("under fire himself", { extra: { damages: [{ tick: T0 + 60, roundNumber: N, attackerSteamId: B2, victimSteamId: A2 }] } });
  excused("reloading", { extra: { reloads: [{ tick: T0 - 30, roundNumber: N, steamId: A2 }] } });
  excused("the team answered after 4 s", {
    tracks: { ...trade().tracks, [A3]: still(1100, 0) }, kills: [[T0, B1, A1], [T0 + sec(4), A3, B1]],
  });
  excused("he shot: a chance taken, not converted", { extra: { shots: [{ tick: T0 + 60, roundNumber: N, steamId: A2, weapon: "weapon_ak47" }] } }, 1);
  check("trade: a knife swing is not an answer", has(play(trade({
    extra: { shots: [{ tick: T0 + 60, roundNumber: N, steamId: A2, weapon: "weapon_knife" }] },
  }))(A2), "missed_trade"));
  // A chance for the metric, but nothing to hold against him.
  excused("he never saw the killer", { state: { [B1]: () => ({}) } }, 1);
  excused("no spotting data in the demo", { state: { [B1]: () => ({ spottedBy: undefined }) } }, 1);
  excused("a glimpse of 0.3 s", { state: { [B1]: (t) => ({ spottedBy: t > T0 && t <= T0 + 20 ? [A2] : [] }) } }, 1);
  excused("30 HP: one hit from the next death", { state: { [A2]: () => ({ health: 30 }) } }, 1);
  excused("a grenade in his hand", { state: { [A2]: () => ({ weapon: "Smoke Grenade" }) } }, 1);
  excused("the bomb in his hand", { state: { [A2]: () => ({ weapon: "C4 Explosive" }) } }, 1);
  excused("just throwing a grenade", { extra: { shots: [{ tick: T0 + 60, roundNumber: N, steamId: A2, weapon: "weapon_smokegrenade" }] } }, 1);
  excused("a second enemy 400 u from him", { tracks: { ...trade().tracks, [B2]: still(400, 0) } }, 1);
  excused("a second enemy in his sight", { state: { [B2]: () => ({ spottedBy: [A2] }) } }, 1);
  excused("flashed a second later", { state: { [A2]: (t) => (t >= T0 + 40 ? { flashDuration: 2.5 } : {}) } }, 1);
  excused("he waited and got the killer 6 s later", { kills: [[T0, B1, A1], [T0 + sec(6), A2, B1]] }, 1);
  excused("he had just killed another enemy", { kills: [[T0 - sec(1), A2, B2], [T0, B1, A1]] }, 1);
  excused("last one alive", { goneAt: { [A3]: FREEZE } }, 1);
  const made = play(trade({ kills: [[T0, B1, A1], [T0 + sec(2), A2, B1]] }))(A2);
  check("trade made: chance and trade counted, no finding", made.tradeChances === 1 && made.tradesMade === 1 && !has(made, "missed_trade"));

  // A coach: in the frames during freeze time only.
  const withCoach = play(trade({ tracks: { ...trade().tracks, [A2]: still(600, 0), [A3]: still(250, 0) }, goneAt: { [A3]: FREEZE } }));
  check("coach: never a trade partner, no rounds of his own; the next teammate is judged",
    withCoach(A3).moments.length === 0 && withCoach(A3).rounds === 1 && withCoach(A2).tradeChances === 1);

  // Untraded death: A1 leaves the team at (0–100, 0) and runs 1200 u down the corridor at B1.
  const run = walk(T0 - sec(5), [300, 0], [1500, 0]);
  const alone = (more: Partial<Scene> = {}): Scene => ({
    a: "CT",
    tracks: { [A1]: run, [A2]: still(0, 0), [A3]: still(100, 0), [B1]: still(2000, 0), [B2]: far, [B3]: far },
    kills: [[T0, B1, A1]],
    ...more,
  });
  const cut = play(alone())(A1).moments.find((m) => m.type === "untraded_death");
  check("untraded: left the team and walked at the enemy → finding with the way on foot",
    !!cut && cut.value >= 1350 && cut.value < 1600 && cut.detail.includes("odszedłeś od kolegi"));
  const notUntraded = (label: string, more: Partial<Scene>) => check(`untraded excused: ${label}`, !has(play(alone(more))(A1), "untraded_death"));
  notUntraded("held his spot, the enemy came to him", { tracks: { ...alone().tracks, [A1]: still(1500, 0), [B1]: walk(T0 - sec(5), [2900, 0], [2000, 0]) } });
  notUntraded("they met halfway", { tracks: { ...alone().tracks, [B1]: walk(T0 - sec(5), [2900, 0], [2000, 0]) } });
  notUntraded("a teammate 600 u behind him", { tracks: { ...alone().tracks, [A2]: still(900, 0) } });
  notUntraded("a teammate next to the killer", { tracks: { ...alone().tracks, [A2]: still(2000, 600) } });
  notUntraded("a teammate fell 8 s before: the fight was on", {
    tracks: { ...alone().tracks, [A3]: still(1000, 800) }, kills: [[T0 - sec(8), B1, A3], [T0, B1, A1]],
  });
  notUntraded("he took one with him 3 s before", { kills: [[T0 - sec(3), A1, B2], [T0, B1, A1]] });
  notUntraded("the team killed the killer 4 s later", { kills: [[T0, B1, A1], [T0 + sec(4), A2, B1]] });
  notUntraded("two left: nobody to stay with", { goneAt: { [A3]: FREEZE } });
  const mid = { A: { x: 1500, y: 0, z: 0 }, B: { x: 9000, y: 9000, z: 0 } };
  notUntraded("a CT moving on the bombsite he holds", { tracks: { ...alone().tracks, [A1]: walk(T0 - sec(5), [1000, 0], [1500, 0]) }, opts: { sites: mid } });
  // Never with the team: only a clear advantage makes the walk a mistake.
  const apart = { ...alone().tracks, [A2]: far, [A3]: far };
  notUntraded("far from the team all along, 3v3", { tracks: apart });
  const up = play(alone({ tracks: apart, kills: [[T0 - sec(12), A2, B2], [T0 - sec(11), A2, B3], [T0, B1, A1]] }))(A1).moments.find((m) => m.type === "untraded_death");
  check("untraded: 3v1 and he went for the last enemy alone → finding", !!up && up.detail.includes("przy 3v1"));
  const late = (t: number): Partial<Scene> => ({
    a: "T", end: t + 400, winner: "CT", tracks: { ...alone().tracks, [A1]: walk(t - sec(5), [300, 0], [1500, 0]) },
    kills: [[t - sec(20), A2, B2], [t, B1, A1]],
  });
  check("untraded: a T with a minute left → finding", has(play(alone(late(FREEZE + sec(50))))(A1), "untraded_death"));
  notUntraded("a T with the clock running out", late(FREEZE + sec(105)));
  const D4 = "76561190000000004";
  const fell = (gap: number, x: number): Partial<Scene> => ({
    tracks: { ...alone().tracks, [D4]: still(x, 0) }, fourth: D4, kills: [[T0 - sec(gap), B1, D4], [T0, B1, A1]],
  });
  notUntraded("the teammate he was with fell 12 s before", fell(12, 900));
  check("untraded: a teammate fell 12 s before, but far from him → finding", has(play(alone(fell(12, -8000)))(A1), "untraded_death"));
  const ahead = (winner: "CT" | "T") => play(alone({
    winner, fourth: D4, tracks: { ...apart, [D4]: far }, kills: [[T0 - sec(12), A2, B2], [T0 - sec(11), A2, B3], [T0, B1, A1]],
  }))(A1).moments.find((m) => m.type === "untraded_death");
  check("untraded: 4v1 in a won round cost nothing, in a lost one it did", ahead("CT")?.costly === false && ahead("T")?.costly === true);

  // Entry: A1 (T) dies first at (1400, 0).
  const entryAt = (a2: Track, a3: Track, tick = T0): Scene => ({
    a: "T", winner: "CT", tracks: { [A1]: still(1400, 0), [A2]: a2, [A3]: a3, [B1]: still(2000, 0), [B2]: far, [B3]: far }, kills: [[tick, B1, A1]],
  });
  check("entry: one teammate 600 u behind, nobody traded → finding", has(play(entryAt(still(800, 0), far))(A1), "entry_death"));
  check("entry excused: two teammates within 3 s of running came with him", !has(play(entryAt(still(800, 0), still(780, 0)))(A1), "entry_death"));
  check("entry excused: 5 s into the round the team is still leaving spawn", play(entryAt(far, far, FREEZE + sec(5)))(A1).moments.length === 0);

  // Lurk: T far from the team, no kill yet.
  const lurker = (kills: Scene["kills"]): Scene => ({
    a: "T", winner: "CT", tracks: { [A1]: still(3000, 0), [A2]: still(0, 0), [A3]: still(100, 0), [B1]: still(3500, 0), [B2]: still(1200, 800), [B3]: far }, kills,
  });
  check("lurk: the team still plays (3 alive) → finding", has(play(lurker([[T0 - sec(9), A2, B2], [T0, B1, A1]]))(A1), "lurk_death"));
  const two = play(lurker([[T0 - sec(9), B2, A3], [T0, B1, A1]]))(A1);
  check("lurk excused: 2 alive, everyone is on his own", !has(two, "lurk_death") && !has(two, "untraded_death"));

  const A4 = "76561190000000004";
  const pair = (gap: number) => {
    const base = lurker([[T0 - sec(gap), B1, A4], [T0, B1, A1]]);
    return play({ ...base, tracks: { ...base.tracks, [A4]: still(3200, 0) }, fourth: A4 })(A1);
  };
  check("lurk: a teammate who fell there 9 s before excuses nothing", has(pair(9), "lurk_death"));
  check("lurk excused: a teammate fell beside him 2 s before, they were there together", !has(pair(2), "lurk_death"));

  // Post-plant: B on T planted at (0,0), B2 dies 3v2.
  const post = (track: Track, death: number, more: Scene["kills"] = [[2000 + sec(1), B1, A2]]): Scene => ({
    a: "CT", plant: { tick: 2000, x: 0, y: 0 }, end: 5000, tracks: { [A1]: still(900, 0), [A2]: far, [A3]: far, [B1]: far, [B2]: track, [B3]: far },
    kills: [...more, [2000 + sec(death), A1, B2]],
  });
  check("post-plant: walked out to look for the fight → finding", has(play(post(walk(2000 + sec(6), [0, 0], [800, 0]), 10))(B2), "postplant_death"));
  const hunt = walk(2000 + sec(6), [0, 0], [800, 0]);
  check("post-plant excused: 3v3, nobody is a man up", !has(play(post(hunt, 10, []))(B2), "postplant_death"));
  check("post-plant excused: held his spot and lost the duel", play(post(still(0, 0), 10))(B2).moments.length === 0);
  check("post-plant excused: 4 s after the plant the site fight is still on", play(post(walk(2000, [0, 0], [800, 0]), 4))(B2).moments.length === 0);

  // Solo retake: A1 (CT) alone near the bomb.
  const retake = (death: number, more: Scene["kills"] = []): Scene => ({
    a: "CT", plant: { tick: 2000, x: 0, y: 0 }, end: 4600, tracks: { [A1]: still(300, 0), [A2]: far, [A3]: still(500, 0), [B1]: still(0, 0), [B2]: far, [B3]: far },
    kills: [...more, [2000 + sec(death), B1, A1]], goneAt: more.length > 0 ? {} : { [A3]: FREEZE },
  });
  check("retake alone, 12 s after the plant → finding", has(play(retake(12))(A1), "retake_solo"));
  check("retake excused: 3 s after the plant he was defending the site", !has(play(retake(3))(A1), "retake_solo"));
  check("retake excused: 7 s to the explosion he was running away", !has(play(retake(33))(A1), "retake_solo"));
  check("retake excused: a teammate went in with him and fell first", !has(play(retake(12, [[2000 + sec(10), B1, A3]]))(A1), "retake_solo"));

  // Clutch, CT: save.
  const clutch = (soloAt: number, death: number, more: Partial<Scene> = {}): Scene => ({
    a: "CT", plant: { tick: 2000, x: 0, y: 0 }, end: 4560, winReason: "BOMB_EXPLODED",
    tracks: { [A1]: still(900, 0), [A2]: still(800, 0), [A3]: still(850, 0), [B1]: still(0, 0), [B2]: far, [B3]: far },
    kills: [[2000 + sec(1), B1, A3], [2000 + sec(soloAt), B1, A2], [2000 + sec(death), B1, A1]], ...more,
  });
  check("clutch save: alone 8 s before the explosion, died 4 s later → finding", has(play(clutch(32, 36))(A1), "clutch_decision"));
  check("clutch save excused: alone with 20 s left, there was time to defuse", !has(play(clutch(20, 34))(A1), "clutch_decision"));
  check("clutch save excused: alone for 1 s in the same fight", !has(play(clutch(33, 34))(A1), "clutch_decision"));
  // Clutch, T: time.
  const hide = (track: Track, soloAt: number, death: number, end = 4400): Scene => ({
    a: "T", plant: { tick: 2000, x: 0, y: 0 }, end, winner: "CT", winReason: "BOMB_DEFUSED",
    tracks: { [A1]: track, [A2]: still(0, 0), [A3]: still(100, 0), [B1]: still(900, 0), [B2]: far, [B3]: far },
    kills: [[2000 + sec(1), B1, A3], [2000 + sec(soloAt), B1, A2], [2000 + sec(death), B1, A1]],
  });
  const out = walk(2000 + sec(9), [0, 0], [900, 0]);
  check("clutch time: left the hiding place with 28 s to go → finding", has(play(hide(out, 3, 12))(A1), "clutch_decision"));
  const hidden = hide(out, 3, 12);
  check("clutch time excused: a 1v1 is his to take", !has(play({ ...hidden, kills: [[1500, A2, B2], [1600, A2, B3], ...hidden.kills] })(A1), "clutch_decision"));
  check("clutch time excused: he had just killed one of them", !has(play({ ...hidden, kills: [...hidden.kills.slice(0, 2), [2000 + sec(10), A1, B2], hidden.kills[2]] })(A1), "clutch_decision"));
  check("clutch time excused: found in his hiding place", !has(play(hide(still(0, 0), 3, 12))(A1), "clutch_decision"));
  check("clutch time excused: alone for 2 s in the same fight", !has(play(hide(out, 10, 12))(A1), "clutch_decision"));
  check("clutch time excused: the CTs were defusing, he had to come out", !has(play(hide(out, 3, 12, 2000 + sec(15)))(A1), "clutch_decision"));

  // Early rotation: A1 leaves the site 30 s before the plant instead of 15.
  const early = (leave: number): Scene => ({
    a: "CT", plant: { tick: 4600, x: 0, y: 0 }, end: 5000, tracks: { [A1]: walk(leave, [0, 0], [3000, 0]), [A2]: far, [A3]: far, [B1]: still(100, 0), [B2]: far, [B3]: far }, kills: [],
  });
  check("rotation: left 12 s before the plant → finding", has(play(early(3700))(A1), "early_rotation"));
  check("rotation excused: 30 s before the plant is a change of setup", !has(play(early(2500))(A1), "early_rotation"));

  // Isolated aggression: A1 alone on B, pushes 900 u out and dies.
  const BA = { B: { x: 0, y: 0, z: 0 }, A: { x: 6000, y: 0, z: 0 } };
  const push = (track: Track, more: Partial<Scene> = {}): Scene => ({
    a: "CT", tracks: { [A1]: track, [A2]: still(4000, 3000), [A3]: still(4200, 3000), [B1]: still(-1500, 0), [B2]: far, [B3]: far },
    kills: [[2600, B1, A1]], opts: { sites: BA }, ...more,
  });
  const west = walk(2300, [0, 0], [-900, 0]);
  check("aggression: pushed out of an empty site → finding", has(play(push(west))(A1), "isolated_aggression"));
  check("aggression excused: a teammate had come to hold the site", !has(play(push(west, {
    tracks: { ...push(west).tracks, [A2]: (t) => ({ x: t < 2400 ? 4000 : 200, y: t < 2400 ? 3000 : 100 }) },
  }))(A1), "isolated_aggression"));
  check("aggression excused: on his way to the other site", !has(play(push(walk(2300, [0, 0], [1000, 0])))(A1), "isolated_aggression"));
  check("aggression excused: died on his own bombsite", !has(play(push(west, { opts: { sites: BA, placeOf: () => "BombsiteB" } }))(A1), "isolated_aggression"));
}

// ─── 16. One death, one finding; a habit needs more than one death ───
{
  const spot = (deaths: number[], mate: Track, me: Track = still(1000, 1000)): PlayerTactics => {
    const ks: TacticsKill[] = deaths.map((n) => ({
      tick: 2600, roundNumber: n, attackerSteamId: B1, victimSteamId: A1,
      attackerPosX: 4000, attackerPosY: 4000, attackerPosZ: 0, victimPosX: 1000, victimPosY: 1000, victimPosZ: 0,
    }));
    const rs: TacticsRound[] = [13, 14, 15, 16, 17, 18].map((n) => ({
      number: n, startTick: 0, endTick: 3000, winner: "CT", winReason: "ELIMINATION", ctScore: n, tScore: 0,
      frames: Array.from({ length: 751 }, (_, i) => ({
        tick: i * 4,
        players: [...A, ...B].map((id) => {
          const p = id === A1 ? me(i * 4) : id === B1 ? { x: 4000, y: 4000 } : id === A2 ? mate(i * 4) : { x: 9000, y: 9000 };
          return {
            steamId: id, team: A.includes(id) ? ("CT" as const) : ("T" as const), x: p.x, y: p.y, z: 0,
            velX: i * 4 >= FREEZE && id === B1 ? 100 : 0, velY: 0, isAlive: !(id === A1 && deaths.includes(n) && i * 4 >= 2600), spottedBy: [],
          };
        }),
      })),
    }));
    return analyzeTactics({ tickRate: TICK_RATE, rounds: rs, kills: ks, damages: [], bombs: [], economy: [], players, totalRounds: 24 })
      .find((p) => p.steamId === A1)!;
  };
  const close = still(1000, 1300);
  check("same spot, killed there twice → predictable", spot([17, 18], close).moments.filter((m) => m.type === "predictable_position").length === 2);
  const once = spot([17], close);
  check("same spot, one death there → not yet (the metric still counts it)", !once.moments.some((m) => m.type === "predictable_position") && once.sameSpotRounds === 6);
  // From the usual spot he walks 500 u at the enemy, away from the teammate behind him.
  const both = spot([17, 18], (t) => (t < 2400 ? { x: 500, y: 500 } : { x: -3000, y: -3000 }), walk(2280, [1000, 1000], [1350, 1350])).moments;
  check("walked out alone near the usual spot: one finding per death, the untraded death", both.length === 2 && both.every((m) => m.type === "untraded_death"));
}

// ─── Trade kills / multi-kills / buy sync (match page helpers) ───
{
  const team = new Map<string, "CT" | "T">([["a1", "CT"], ["a2", "CT"], ["b1", "T"], ["b2", "T"]]);
  const k = (id: string, roundId: string, tick: number, attackerSteamId: string, victimSteamId: string) =>
    ({ id, roundId, tick, attackerSteamId, victimSteamId });
  const res = detectTradeKills({
    tickRate: 64,
    teamBySteamId: team,
    kills: [
      k("k2", "r1", 1000 + 64 * 3, "a2", "b1"), // trade at exactly 3 s (unsorted input)
      k("k1", "r1", 1000, "b1", "a1"),
      k("k3", "r2", 1000, "b2", "a1"),
      k("k4", "r2", 1000 + 64 * 3 + 1, "a2", "b2"), // one tick too late
      k("k5", "r3", 1000, "b1", "a1"),
      k("k6", "r4", 1100, "a2", "b1"), // other round: never a trade
    ],
  });
  check("trade: revenge within the window", res.tradedKillIds.has("k1") && res.tradeKillIds.has("k2"));
  check("trade: one tick past the window is not a trade", !res.tradedKillIds.has("k3") && !res.tradeKillIds.has("k4"));
  check("trade: a kill in another round never trades", !res.tradedKillIds.has("k5"));
  const a1 = res.perPlayer.get("a1");
  const a2 = res.perPlayer.get("a2");
  check("trade: per-player counters", a1?.deaths === 3 && a1.deathsTraded === 1 && a2?.kills === 3 && a2.tradeKills === 1);

  const kill = (attackerSteamId: string, opts: { hs?: boolean; teamKill?: boolean } = {}) => ({
    attackerSteamId, attackerName: attackerSteamId, weapon: "ak47", headshot: !!opts.hs, teamKill: opts.teamKill,
  });
  const mks = detectMultiKills([
    { number: 1, kills: [kill("a1", { hs: true }), kill("a1"), kill("a1"), kill("b1"), kill("b1")] },
    { number: 2, kills: [kill("a1"), kill("a1"), kill("a1", { teamKill: true })] },
    { number: 3, kills: [1, 2, 3, 4, 5].map(() => kill("b2")) },
    { number: 4, kills: [1, 2, 3, 4].map(() => kill("a2")) },
  ]);
  check("multi-kill: 3k with headshots counted", mks.some((m) => m.roundNumber === 1 && m.steamId === "a1" && m.type === "3k" && m.headshots === 1));
  check("multi-kill: 2 kills are not a multi-kill", !mks.some((m) => m.steamId === "b1"));
  check("multi-kill: a team kill does not count", !mks.some((m) => m.roundNumber === 2));
  check("multi-kill: ace and 4k", mks.some((m) => m.type === "ace" && m.count === 5) && mks.some((m) => m.type === "4k"));
  check("multi-kill: indexed by round", multiKillsByRound(mks).get(3)?.[0].steamId === "b2" && !multiKillsByRound(mks).has(2));

  check("buy sync: all the same → 100", teamBuySyncScore(["FULL_BUY", "FULL_BUY", "FULL_BUY"]) === 100);
  check("buy sync: 3 of 5 → 60, empty → 0", teamBuySyncScore(["ECO", "ECO", "ECO", "FULL_BUY", "FORCE_BUY"]) === 60 && teamBuySyncScore([]) === 0);
}

// ─── Report ──────────────────────────────────────────────

let failed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  if (!ok) failed++;
}
console.log(`\n${checks.length - failed}/${checks.length} passed`);
if (failed > 0) process.exit(1);
