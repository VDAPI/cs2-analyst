/**
 * Regression test for the grenade verdicts and the target map data
 * (/grenades): npm run test:utility-verdict
 *
 * 1. throwVerdict: thresholds, own team, unknown data never guessed.
 * 2. throwEffects: a grenade gets its own damage, blinds, moments and kill;
 *    replay frames decide who stayed at a fire and which blinds were long.
 * 3. Targets: sums add up, unnamed landings cluster, "no effect" order.
 * 4. Repeats: the same groups as /lineups, ≥ 3 judged throws; "to change" only from CHANGE_FROM without effect.
 * 5. Layout: markers apart and inside, captions off the markers.
 *
 * No database, browser or demo needed.
 */
import type { UtilityFramePlayer, UtilityMoment } from "@/lib/analysis/utility";
import { placeUnder } from "@/lib/analysis/utility-place";
import {
  CHANGE_FROM,
  effectKey,
  FIRE_MIN_HP,
  FIRE_REACH,
  HE_MIN_HP,
  needsChange,
  throwEffects,
  throwPrice,
  throwVerdict,
  type GrenadeRow,
  type ThrowVerdict,
  type VerdictRound,
} from "@/lib/analysis/utility-verdict";
import {
  groupTargets,
  middlePoint,
  placeCaption,
  playerRows,
  repeatedThrows,
  sourceBeams,
  spreadCircles,
  tally,
  throwerRoutes,
  wasteOf,
  type ThrowElsewhere,
  type UtilityEvent,
} from "@/components/maps/utility-targets";

let failed = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (!ok) failed++;
  console.log(`${ok ? "✓" : "✗"} ${name}${ok ? "" : ` ${JSON.stringify(detail)}`}`);
}
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), { got, want });

// 1. Verdicts
eq("smoke is never judged", throwVerdict({ type: "SMOKE" }), "none");
eq("decoy is never judged", throwVerdict({ type: "DECOY", damage: 5 }), "none");
eq("no effect data → none", [throwVerdict(null), throwVerdict({ type: "HE" }), throwVerdict({ type: "FLASH" }), throwVerdict({ type: "MOLOTOV" })], ["none", "none", "none", "none"]);
eq("HE below the bar is empty", throwVerdict({ type: "HE", damage: HE_MIN_HP - 1 }), "wasted");
eq("HE at the bar works", throwVerdict({ type: "HE", damage: HE_MIN_HP }), "worked");
eq("HE that killed works from 1 HP", throwVerdict({ type: "HE", damage: 1, kills: 1 }), "worked");
eq("HE that hurt mates more is own team", throwVerdict({ type: "HE", damage: 25, teamHp: 40 }), "team");
eq("HE that hurt enemies more works", throwVerdict({ type: "HE", damage: 60, teamHp: 25 }), "worked");
eq("flash: blinded, empty, own team", [
  throwVerdict({ type: "FLASH", flashed: 1 }),
  throwVerdict({ type: "FLASH", flashed: 0 }),
  throwVerdict({ type: "FLASH", flashed: 1, teamBlindSec: 6 }),
], ["worked", "wasted", "team"]);
eq("molotov: damage, enemy at the fire, empty, nothing known", [
  throwVerdict({ type: "MOLOTOV", damage: FIRE_MIN_HP }),
  throwVerdict({ type: "MOLOTOV", damage: 0, enemyAtFire: true }),
  throwVerdict({ type: "MOLOTOV", damage: 0, noEffect: true }),
  throwVerdict({ type: "MOLOTOV", damage: 0 }),
], ["worked", "worked", "wasted", "none"]);
eq("molotov: a few HP say nothing, unless they killed or he stood there", [
  throwVerdict({ type: "MOLOTOV", damage: FIRE_MIN_HP - 1 }),
  throwVerdict({ type: "MOLOTOV", damage: 1, noEffect: true }),
  throwVerdict({ type: "MOLOTOV", damage: 3, kills: 1 }),
  throwVerdict({ type: "MOLOTOV", damage: 3, enemyAtFire: true }),
], ["none", "none", "worked", "worked"]);
const verdicts = (worked: number, wasted: number, none: number): ThrowVerdict[] => [...Array(worked).fill("worked"), ...Array(wasted).fill("wasted"), ...Array(none).fill("none")];
eq("worth changing: from CHANGE_FROM judged throws, none of which worked", [
  needsChange(verdicts(0, CHANGE_FROM, 0)),
  needsChange(verdicts(0, CHANGE_FROM - 1, 5)),
  needsChange(verdicts(0, 3, 0)),
  needsChange(verdicts(1, 20, 0)),
  needsChange([]),
], [true, false, false, false, false]);
eq("incendiary costs more", [throwPrice("MOLOTOV", "T"), throwPrice("MOLOTOV", "CT"), throwPrice("FLASH", "CT")], [400, 500, 200]);

// 2. Effects from stored rows
const row = (over: Partial<GrenadeRow>): GrenadeRow => ({
  throwerSteamId: "a", roundNumber: 1, tick: 1000, grenadeType: "HE", damageDealt: 0, playersFlashed: 0, duration: null, ...over,
});
const moment = (over: Partial<UtilityMoment>): UtilityMoment => ({
  type: "molotov_no_effect", roundNumber: 1, tick: 1000, roundTime: 0, clock: 0, side: "T", value: 0, costly: false, ...over,
});
const grenades = [
  row({}),
  row({ tick: 1400 }),
  row({ tick: 1000, grenadeType: "FLASH", playersFlashed: 2, duration: 3300 }),
  row({ tick: 1000, grenadeType: "INCENDIARY" }),
  row({ tick: 1000, grenadeType: "MOLOTOV", roundNumber: 2 }),
];
const effects = throwEffects({
  grenades,
  utility: [
    { steamId: "a", moments: [moment({ grenade: "MOLOTOV" }), moment({ type: "team_flash", grenade: "FLASH", value: 4 })] },
    { steamId: "b", moments: [moment({ grenade: "MOLOTOV", roundNumber: 2 })] },
  ],
  kills: [
    { attackerSteamId: "a", victimSteamId: "x", roundNumber: 1, tick: 1401, weapon: "hegrenade" },
    { attackerSteamId: "a", victimSteamId: "y", roundNumber: 1, tick: 1200, weapon: "ak47" },
  ],
});
const at = (roundNumber: number, tick: number, type: string) => effects.get(effectKey("a", { roundNumber, tick, type }));
check("the kill belongs to the HE that went off with it", at(1, 1400, "HE")?.kills === 1 && !at(1, 1000, "HE")?.kills, [...effects]);
eq("flash gets blind time and the team moment", [at(1, 1000, "FLASH")?.blindSec, at(1, 1000, "FLASH")?.teamBlindSec], [3.3, 4]);
eq("INCENDIARY and MOLOTOV share a key; another player's moment doesn't count", [at(1, 1000, "MOLOTOV")?.noEffect, at(2, 1000, "MOLOTOV")?.noEffect], [true, undefined]);
eq("no moment and no frames: a molotov has no verdict", throwVerdict(at(2, 1000, "MOLOTOV")), "none");

// Replay frames: who stayed at the fire, which blinds were long enough
const who = (steamId: string, team: "CT" | "T", over: Partial<UtilityFramePlayer> = {}): UtilityFramePlayer => ({
  steamId, team, x: 0, y: 0, z: 0, velX: 0, velY: 0, isAlive: true, flashDuration: 0, ...over,
});
const filmed = (seconds: number, players: (sec: number) => UtilityFramePlayer[]): VerdictRound => ({
  number: 1, endTick: 1e6, frames: Array.from({ length: seconds * 16 }, (_, i) => ({ tick: 1000 + i * 4, players: players(i / 16) })),
});
const fire = (round: VerdictRound, over: Partial<GrenadeRow> = {}) => {
  const g = row({ grenadeType: "MOLOTOV", landPosX: 0, landPosY: 0, landPosZ: 0, ...over });
  return throwVerdict(throwEffects({ grenades: [g], utility: [], rounds: [round] }).get(effectKey("a", { ...g, type: "MOLOTOV" })));
};
const thrower = who("a", "T", { x: 2000 });
eq("fire: enemy stays, runs past, is far, is a floor below, is dead, is a mate, comes after it burned out, no frames", [
  fire(filmed(7, () => [thrower, who("x", "CT", { x: FIRE_REACH - 10 })])),
  fire(filmed(7, (s) => [thrower, who("x", "CT", { x: 800 - 250 * s })])),
  fire(filmed(7, () => [thrower, who("x", "CT", { x: FIRE_REACH + 10 })])),
  fire(filmed(7, () => [thrower, who("x", "CT", { z: -200 })])),
  fire(filmed(7, () => [thrower, who("x", "CT", { isAlive: false })])),
  fire(filmed(7, () => [thrower, who("b", "T")])),
  fire(filmed(7, (s) => [thrower, who("x", "CT", { x: s > 3 ? 0 : 3000 })]), { duration: 2500 }),
  fire({ number: 1, endTick: 1e6, frames: [] }),
], ["worked", "none", "none", "none", "none", "none", "none", "none"]);
eq("fire: walks through slowly, runs in and stops, stops only for a moment, runs up and down beside it", [
  fire(filmed(7, (s) => [thrower, who("x", "CT", { x: 300 - 80 * s })])),
  fire(filmed(7, (s) => [thrower, who("x", "CT", { x: Math.max(200, 800 - 250 * s) })])),
  fire(filmed(7, (s) => [thrower, who("x", "CT", { x: s < 3 ? 800 - 250 * s : 50 - 250 * Math.max(0, s - 3.4) })])),
  fire(filmed(7, (s) => [thrower, who("x", "CT", { x: 200 * Math.abs((s % 2) - 1) })])),
], ["worked", "worked", "none", "none"]);
const flash = (n: number, ms: number, blinds?: number[]) => {
  const g = row({ grenadeType: "FLASH", playersFlashed: n, duration: ms, tick: 1002 });
  const rounds = blinds && [filmed(1, (s) => [thrower, ...blinds.map((d, i) => who(`x${i}`, "CT", { flashDuration: s > 0 ? d : 0 }))])];
  const e = throwEffects({ grenades: [g], utility: [], rounds }).get(effectKey("a", { ...g, type: "FLASH" }));
  return [e?.flashed, e?.blindSec, throwVerdict(e)];
};
eq("flash: only blinds of 1 s and longer count", flash(2, 1572, [0.39, 1.18]), [1, 1.2, "worked"]);
eq("flash: a sum over the bar can hide a short blind", flash(2, 5622, [4.97, 0.65]), [1, 5, "worked"]);
eq("flash: one short blind is empty, with and without frames", [flash(1, 745, [0.74]), flash(1, 745)], [[0, 0, "wasted"], [0, 0, "wasted"]]);
eq("flash: two blinds under 2 s together and no frames: nobody knows", flash(2, 1572), [null, undefined, "none"]);
eq("flash: frames that show other blinds leave the row alone", flash(2, 5100, [3, 3, 3]), [2, 5.1, "worked"]);

// The place under a landing
const ground = placeUnder("de_mirage", (p) => (p.z < 40 ? "Mid" : null));
eq("a flash in the air is named after the ground, too high is nameless", [ground({ x: 0, y: 0, z: 700 }), ground({ x: 0, y: 0, z: 3000 })], ["Mid", null]);
eq("Nuke: never the name of the floor below", placeUnder("de_nuke", (p) => (p.z < -500 ? "B" : null))({ x: 0, y: 0, z: -400 }), null);

// 3. Targets
let id = 0;
const ev = (over: Partial<UtilityEvent>): UtilityEvent => ({
  id: `e${id++}`, matchId: "m", type: "FLASH", round: 1, side: "T", steamId: "a", player: "Ala", tick: 100, throwTick: 50, clock: 80,
  land: { x: 0, y: 0, z: 0 }, place: "Mid", from: { x: 900, y: 0, z: 0 }, fromPlace: "Alley", way: { id: "g1", technique: "stand" },
  verdict: "wasted", cost: 200, damage: 0, kills: 0, flashed: 0, blindSec: 0, teamHp: 0, teamBlindSec: 0, ...over,
});
const events = [
  ev({ round: 1 }),
  ev({ round: 2 }),
  ev({ round: 3 }),
  ev({ round: 4, verdict: "worked", type: "HE", cost: 300, place: "Window", way: { id: "g2", technique: "stand" } }),
  ev({ round: 4, verdict: "worked", type: "HE", cost: 300, place: "Window", way: { id: "g2", technique: "stand" } }),
  ev({ round: 4, verdict: "worked", type: "HE", cost: 300, place: "Window", way: { id: "g2", technique: "stand" } }),
  ev({ round: 4, verdict: "worked", type: "HE", cost: 300, place: "Window", way: { id: "g2", technique: "stand" } }),
  ev({ round: 5, verdict: "team", steamId: "b", player: "Bob", place: "Window", way: { id: "g3", technique: "stand" } }),
  ev({ round: 5, verdict: "none", type: "SMOKE", cost: 300, place: null, land: { x: 5000, y: 0, z: 0 }, from: null, fromPlace: null }),
  ev({ round: 6, verdict: "none", type: "SMOKE", cost: 300, place: null, land: { x: 5100, y: 0, z: 0 } }),
];
const total = tally(events);
eq("worked + empty + own team = judged; smokes outside", [total.worked, total.wasted, total.team, total.judged, total.neutral], [4, 3, 1, 8, 2]);
eq("cost of what gave nothing, of judged only", [total.wasteCost, total.cost], [800, 2000]);
const targets = groupTargets(events);
eq("busiest first, unnamed smokes become one target", targets.map((t) => [t.name, t.judged, t.neutral]), [["Window", 5, 0], ["Mid", 3, 0], [null, 0, 2]]);
eq("most wasted first", groupTargets(events, true)[0].name, "Mid");
eq("targets add up to the total", targets.reduce((s, t) => s + wasteOf(t), 0), wasteOf(total));
eq("the marker sits on a real landing", middlePoint([{ x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 0 }, { x: 100, y: 0, z: 0 }]), { x: 10, y: 0, z: 0 });
eq("routes: who and from where", throwerRoutes(targets[0].events).map((r) => [r.player, r.events.length]), [["Ala", 4], ["Bob", 1]]);
eq("an unknown throw draws no beam", sourceBeams(targets[2].events).reduce((s, b) => s + b.count, 0), 1);
eq("players add up", playerRows(events, true).map((p) => [p.player, wasteOf(p), p.judged, p.byType.SMOKE]), [["Ala", 3, 7, 2], ["Bob", 1, 1, 0]]);

// 4. Repeats: the groups of /lineups, with their plain result
const lineup = (events: UtilityEvent[], elsewhere?: ThrowElsewhere[]) =>
  repeatedThrows(events, elsewhere).map((r) => [r.players.join("+"), r.fromPlace, r.place, `${r.worked}/${r.events.length}`, r.change]);
const same = events.slice(0, 3);
const alaMid = (result: string, change = false) => ["Ala", "Alley", "Mid", result, change];
eq("repeats show their result; three empty ones are no verdict", lineup(events), [["Ala", "Alley", "Window", "4/4", false], alaMid("0/3")]);
eq("one that worked counts in", lineup([...same, ev({ verdict: "worked" })]), [alaMid("1/4")]);
eq("two are not a pattern", lineup(events.slice(0, 2)), []);
eq("an unrated one is not counted", lineup([...same, ev({ verdict: "none" })]), [alaMid("0/3")]);
eq("smokes are never listed", lineup([1, 2, 3].map((round) => ev({ round, type: "SMOKE", verdict: "none" }))), []);
eq("one group thrown by two players", lineup([...same, ev({ steamId: "b", player: "Bob" })]), [["Ala+Bob", "Alley", "Mid", "0/4", false]]);
const apart = (x: number, way: string) => ev({ way: { id: way, technique: "run" }, land: { x, y: 0, z: 0 } });
eq("thrown differently at one spot: a repeat", lineup([apart(0, "a"), apart(60, "b"), apart(100, "c")]), [alaMid("0/3")]);
eq("eight different ways at one spot for nothing: to change, as on /lineups", lineup(Array.from({ length: 8 }, (_, i) => apart(i, `w${i}`))), [alaMid("0/8", true)]);
eq("the same callout but other spots: no repeat", lineup([apart(0, "a"), apart(400, "b"), apart(800, "c")]), []);
eq("throws outside any group are left out", lineup(same.map((e) => ({ ...e, way: null }))), []);
const other = (over: Partial<ThrowElsewhere> = {}): ThrowElsewhere => ({ wayId: "g1", matchId: "m2", steamId: "a", verdict: "wasted", ...over });
const five = Array.from({ length: 5 }, () => other());
eq("to change from 8 empty throws in all matches, not from 7", [lineup(same, five), lineup(same, five.slice(1))], [[alaMid("0/3", true)], [alaMid("0/3")]]);
eq("one that worked elsewhere takes it back", lineup(same, [...five, other({ verdict: "worked" })]), [alaMid("0/3")]);
eq("other players, ways and unrated throws elsewhere don't count", lineup(same, five.map((t, i) => ({ ...t, ...[{ steamId: "b" }, { wayId: "g9" }, { verdict: "none" as const }, {}, {}][i] }))), [alaMid("0/3")]);
eq("the total over matches", repeatedThrows(same, five)[0].total, { worked: 0, judged: 8, matches: 2 });
eq("only this match: no total", repeatedThrows(same)[0].total, null);

// 5. Layout
const circles = spreadCircles([{ x: 5, y: 500, r: 30 }, { x: 10, y: 505, r: 30 }, { x: 500, y: 500, r: 30 }, { x: 500, y: 500, r: 30 }], 4, 1024);
check("circles end up apart", Math.hypot(circles[2].x - circles[3].x, circles[2].y - circles[3].y) >= 63.5, circles);
check("circles stay inside", circles.every((c) => c.x >= c.r && c.y >= c.r && c.x <= 1024 - c.r), circles);
const taken: Array<[number, number, number, number]> = circles.map((c) => [c.x - c.r, c.y - c.r, c.x + c.r, c.y + c.r]);
const markers = taken.length;
const boxes = circles.map((c) => placeCaption(c, 90, 20, circles.filter((o) => o !== c), taken, 1024, 40));
check("every caption finds a place", boxes.every(Boolean), boxes);
check(
  "captions cover no marker and no other caption",
  taken.every((a, i) => taken.every((b, j) => i >= j || (i < markers && j < markers) || !(a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]))),
  taken
);

if (failed) {
  console.error(`\n${failed} failed`);
  process.exit(1);
}
console.log("\nAll utility verdict tests passed");
