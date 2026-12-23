/**
 * Regression test for the grenade verdicts and the target map data
 * (/grenades): npm run test:utility-verdict
 *
 * 1. throwVerdict: thresholds, own team, unknown data never guessed.
 * 2. throwEffects: a grenade gets its own damage, blinds, moments and kill.
 * 3. Targets: sums add up, unnamed landings cluster, "no effect" order.
 * 4. Repeats: same grenade ≥ 3 times, none of them working.
 * 5. Layout: markers apart and inside, captions off the markers.
 *
 * No database, browser or demo needed.
 */
import type { UtilityMoment } from "@/lib/analysis/utility";
import { effectKey, HE_MIN_HP, throwEffects, throwPrice, throwVerdict, type GrenadeRow } from "@/lib/analysis/utility-verdict";
import {
  groupTargets,
  middlePoint,
  placeCaption,
  playerRows,
  repeatedWaste,
  sourceBeams,
  spreadCircles,
  tally,
  throwerRoutes,
  wasteOf,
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
eq("molotov: damage, denied, empty, not analysed", [
  throwVerdict({ type: "MOLOTOV", damage: 3 }),
  throwVerdict({ type: "MOLOTOV", damage: 0, noEffect: false }),
  throwVerdict({ type: "MOLOTOV", damage: 0, noEffect: true }),
  throwVerdict({ type: "MOLOTOV", damage: 0, noEffect: null }),
], ["worked", "worked", "wasted", "none"]);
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
eq("INCENDIARY and MOLOTOV share a key; another player's moment doesn't count", [at(1, 1000, "MOLOTOV")?.noEffect, at(2, 1000, "MOLOTOV")?.noEffect], [true, false]);
eq("a match without analysis leaves molotovs open", throwEffects({ grenades, utility: [] }).get(effectKey("a", { roundNumber: 2, tick: 1000, type: "MOLOTOV" }))?.noEffect, null);

// 3. Targets
let id = 0;
const ev = (over: Partial<UtilityEvent>): UtilityEvent => ({
  id: `e${id++}`, matchId: "m", type: "FLASH", round: 1, side: "T", steamId: "a", player: "Ala", tick: 100, throwTick: 50, clock: 80,
  land: { x: 0, y: 0, z: 0 }, place: "Mid", from: { x: 900, y: 0, z: 0 }, fromPlace: "Alley",
  verdict: "wasted", cost: 200, damage: 0, kills: 0, flashed: 0, blindSec: 0, teamHp: 0, teamBlindSec: 0, ...over,
});
const events = [
  ev({ round: 1 }),
  ev({ round: 2 }),
  ev({ round: 3 }),
  ev({ round: 4, verdict: "worked", type: "HE", cost: 300, place: "Window" }),
  ev({ round: 4, verdict: "worked", type: "HE", cost: 300, place: "Window" }),
  ev({ round: 4, verdict: "worked", type: "HE", cost: 300, place: "Window" }),
  ev({ round: 4, verdict: "worked", type: "HE", cost: 300, place: "Window" }),
  ev({ round: 5, verdict: "team", steamId: "b", player: "Bob", place: "Window" }),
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

// 4. Repeats
eq("three empty flashes from one place are one repeat", repeatedWaste(events).map((r) => [r.player, r.fromPlace, r.place, r.events.length, r.cost]), [["Ala", "Alley", "Mid", 3, 600]]);
eq("one that worked clears it", repeatedWaste([...events, ev({ verdict: "worked" })]).length, 0);
eq("two are not a pattern", repeatedWaste(events.slice(0, 2)).length, 0);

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
