/**
 * Regression test for stored lineup groups and the /lineups screen (no DB).
 * Run: npm run test:lineups
 *
 * 1. which throws are one way: 50 u from the middle, the landing, the view, the technique,
 * 2. a group can't creep along a wall, and the order of matches doesn't glue two ways together,
 * 3. only a throw that repeats from one spot can be trained,
 * 4. "mastered" marks from before group ids find their group,
 * 5. one match: repeated / different every time / twice, and only the chosen side and matches,
 * 6. the result: n of m judged, never for smokes; what is worth keeping,
 * 7. the team's set: who can throw it, roster players only,
 * 8. whose throws: roster side, the other side, a match without anybody of ours.
 */
import { buildLineups, canTrain, fitsGroup, placeThrow, type LineupThrow, type ThrowGroup } from "@/lib/analysis/lineups";
import { nearestLegacyGroup } from "@/lib/lineups/legacy";
import type { SeenMatch } from "@/lib/lineups/load";
import { clockRange, effectOf, matchLineups, teamSet, worthKeeping, type SeenThrow, type Way } from "@/lib/lineups/view";
import { chooseSide } from "../src/app/(dashboard)/lineups/data";

const checks: [string, boolean][] = [];
const check = (label: string, ok: boolean) => checks.push([label, ok]);

// ─── 1–2. Grouping ───────────────────────────────────────

const base: ThrowGroup = { type: "SMOKE", technique: "stand", x: 0, y: 0, z: 0, pitch: -30, yaw: 179, land: { x: 1000, y: 0, z: 0 }, speed: 0, n: 1 };
const throwAt = (over: Partial<ThrowGroup>) => ({ ...base, ...over });

check("a step off (60 u from the first, 30 u from the middle) is the same way", fitsGroup(base, throwAt({ x: 60 })));
check("60 u from the middle of a big group is another way", !fitsGroup({ ...base, n: 50 }, throwAt({ x: 60 })));
check("landing inside a smoke's radius fits, outside doesn't", fitsGroup(base, throwAt({ land: { x: 1140, y: 0, z: 0 } })) && !fitsGroup(base, throwAt({ land: { x: 1150, y: 0, z: 0 } })));
check("the view is compared across 180 degrees", fitsGroup(base, throwAt({ yaw: -179 })) && !fitsGroup(base, throwAt({ yaw: 165 })));
check("a lob and a flat throw stay apart", !fitsGroup(base, throwAt({ pitch: -5 })));
check("another floor is another way", !fitsGroup(base, throwAt({ z: 120 })) && !fitsGroup(base, throwAt({ land: { x: 1000, y: 0, z: -400 } })));
check("technique and grenade split", !fitsGroup(base, throwAt({ technique: "walk" })) && !fitsGroup(base, throwAt({ type: "MOLOTOV" })));
check("a jump on the spot and a run-up jump split", !fitsGroup({ ...base, technique: "jump", speed: 0 }, throwAt({ technique: "jump", speed: 220 })));
const near = { ...base, id: "near", x: 10 };
check("the nearest fitting group takes the throw", placeThrow(throwAt({ x: 12 }), [{ ...base, id: "far", x: -30 }, near]) === near);
check("nothing fits → a new group", placeThrow(throwAt({ x: 500 }), [near]) === null);

const raw = (matchId: string, x: number, i: number): LineupThrow => ({
  type: "SMOKE", technique: "stand", side: "T", roundNumber: i, throwTick: i * 100, detTick: i * 100 + 50, x, y: 0, z: 0, pitch: -30, yaw: 0, land: { x: 1000, y: 0, z: 0 }, matchId, steamId: `p${i}`, speed: 0,
} as LineupThrow);
const wall = Array.from({ length: 12 }, (_, i) => raw(`m${String(i).padStart(2, "0")}`, i * 30, i));
const spread = buildLineups(wall);
check("throws every 30 u along a wall don't chain into one lineup", spread.length > 1 && spread.every((l) => l.samples <= 6));
const twoWays = [0, 8, -6, 200, 206, 195].map((x, i) => raw(`m${i % 3}`, x, i));
const forward = buildLineups(twoWays);
const backward = buildLineups([...twoWays].reverse());
check("two ways 200 u apart are two lineups in any order", forward.length === 2 && JSON.stringify(forward) === JSON.stringify(backward));

// ─── 3. Training ─────────────────────────────────────────

check("standing and a jump on the spot can be trained", canTrain({ technique: "stand" }) && canTrain({ technique: "jump", speed: 20 }) && canTrain({ technique: "jump", speed: null }));
check("walking, running and a run-up jump can't", !canTrain({ technique: "walk", speed: 100 }) && !canTrain({ technique: "run", speed: 240 }) && !canTrain({ technique: "jump", speed: 200 }));

// ─── 4. Old marks ────────────────────────────────────────

const legacy = [
  { id: "a", type: "SMOKE", technique: "jump", x: -200, y: 640, landX: 200, landY: -1150 },
  { id: "b", type: "SMOKE", technique: "jump", x: -160, y: 640, landX: 200, landY: -1150 },
  { id: "c", type: "SMOKE", technique: "stand", x: -200, y: 640, landX: 200, landY: -1150 },
];
check("an old key finds the nearest group of its kind", nearestLegacyGroup("SMOKE:jump:-12:40:3:-18", legacy) === "a" && nearestLegacyGroup("SMOKE:stand:-12:40:3:-18", legacy) === "c");
check("an old key with no such lineup waits", nearestLegacyGroup("SMOKE:jump:99:40:3:-18", legacy) === null && nearestLegacyGroup("FLASH:jump:-12:40:3:-18", legacy) === null);
check("an id or rubbish is not an old key", nearestLegacyGroup("0f8fad5b-d9cb-469f-a165-70867728950e", legacy) === null && nearestLegacyGroup("SMOKE:jump:1", legacy) === null);

// ─── 5. One match ────────────────────────────────────────

const way = (key: string, over: Partial<Way> = {}): Way => ({ key, type: "MOLOTOV", technique: "stand", x: 0, y: 0, z: 0, pitch: 0, yaw: 0, speed: 0, land: { x: 1000, y: 0, z: 0 }, landPlace: "Window", throwPlace: "Mid", ...over });
let tick = 0;
const seen = (groupId: string, matchId: string, steamId: string, over: Partial<SeenThrow> = {}): SeenThrow => ({ groupId, matchId, steamId, side: "T", round: 1, tick: (tick += 100), clock: 90, verdict: "worked", x: 0, y: 0, z: 0, land: { x: 1000, y: 0, z: 0 }, ...over });
const ways = new Map([way("rep"), way("flash", { type: "FLASH" }), way("s1", { type: "SMOKE", technique: "run" }), way("s2", { type: "SMOKE", technique: "jump" }), way("s3", { type: "SMOKE", technique: "stand" })].map((w) => [w.key, w]));
const list = [
  seen("rep", "m1", "p1", { verdict: "team" }), seen("rep", "m1", "p1"), seen("rep", "m1", "p2"), seen("rep", "m2", "p1"),
  seen("flash", "m1", "p1"), seen("flash", "m1", "p1"),
  seen("s1", "m1", "p3", { verdict: "none" }), seen("s2", "m1", "p3", { verdict: "none" }), seen("s3", "m1", "p3", { verdict: "none" }),
  seen("s1", "m1", "p4", { verdict: "none" }),
  seen("gone", "m1", "p1"),
];
const at = matchLineups(list, ways, new Set(["m1"]), () => "Mid");
check("three times the same way = repeated", at.repeated.length === 1 && at.repeated[0].key === "rep" && at.repeated[0].throws.length === 3);
check("totals and players reach over every match", at.repeated[0].total.throws === 4 && at.repeated[0].total.matches === 2 && at.repeated[0].players[0].steamId === "p1" && at.repeated[0].players[0].n === 3);
check("one player, one spot, three ways = different every time", at.mixed.length === 1 && at.mixed[0].steamId === "p3" && at.mixed[0].techniques.length === 3);
check("two throws the same way wait as a pair", at.pairs.map((p) => p.key).join() === "flash,s1" || at.pairs.map((p) => p.key).join() === "s1,flash");
check("a throw without its group is skipped, not a crash", !JSON.stringify(at).includes("gone"));
check("in the other match nothing repeats", matchLineups(list, ways, new Set(["m2"]), () => null).repeated.length === 0);
check("no throws → empty", matchLineups([], ways, new Set(["m1"]), () => null).repeated.length === 0);

// ─── 6. Result ───────────────────────────────────────────

const effect = effectOf(at.repeated[0].throws);
check("2 of 3 worked", effect?.worked === 2 && effect.judged === 3);
check("smokes are never rated", effectOf(at.mixed[0].throws) === null);
check("worth keeping: works at least half the time and can be trained", worthKeeping(at.repeated[0]) && !worthKeeping({ ...at.repeated[0], technique: "run" }) && !worthKeeping({ ...at.repeated[0], throws: [seen("rep", "m1", "p1", { verdict: "team" })] }));
check("an unrated smoke may still be kept", worthKeeping({ technique: "stand", speed: 0, throws: at.mixed[0].throws }));
check("round clock runs down", JSON.stringify(clockRange([{ clock: 97 }, { clock: 105 }, { clock: null }])) === '{"from":105,"to":97}' && clockRange([{ clock: null }]) === null);

// ─── 7. The set ──────────────────────────────────────────

const set = teamSet([ways.get("rep")!, ways.get("s3")!], [...list, seen("rep", "m2", "rival"), seen("rep", "m2", "rival"), seen("rep", "m2", "rival")], ["p1", "p2"]);
check("three throws = can throw it", set[0].known === 1 && set[0].players.find((p) => p.steamId === "p1")?.n === 3 && set[0].players.find((p) => p.steamId === "p2")?.n === 1);
check("a rival in the same group isn't counted", !set[0].players.some((p) => p.steamId === "rival") && set[0].total.throws === 4);
check("a lineup nobody of ours threw stays in the set", set[1].known === 0 && set[1].throws.length === 0);

// ─── 8. Whose throws ─────────────────────────────────────

const match = (id: string, ourSide: SeenMatch["ourSide"], sides: Record<string, "CT" | "T">): SeenMatch => ({ id, date: new Date(0), scoreCT: 5, scoreT: 13, ourSide, team: false, sideOf: new Map(Object.entries(sides)) });
const names = new Map([["p1", "Ala"], ["r1", "Rywal"]]);
const label = { us: "My", them: "Rywale" };
const ours = match("m1", "T", { p1: "T", r1: "CT" });
check("ours by default, theirs on request", chooseSide([ours], undefined, names, label).keep(seen("rep", "m1", "p1")) && !chooseSide([ours], undefined, names, label).keep(seen("rep", "m1", "r1")) && chooseSide([ours], "them", names, label).keep(seen("rep", "m1", "r1")));
const switched = match("m2", "CT", { p1: "CT", r1: "T" });
check("over several matches the side is each match's own", [ours, switched].every((m) => chooseSide([ours, switched], undefined, names, label).keep(seen("rep", m.id, "p1"))));
const strangers = chooseSide([match("m3", null, { p1: "T", r1: "CT" })], undefined, names, label);
check("nobody of ours: the winner first, sides named by score and a player", strangers.keep(seen("rep", "m3", "p1")) && strangers.choices.map((c) => c.label).join("|") === "13 · Ala|5 · Rywal");

let failed = 0;
for (const [labelText, ok] of checks) {
  if (!ok) failed++;
  console.log(`${ok ? "✓" : "✗"} ${labelText}`);
}
console.log(`\n${checks.length - failed}/${checks.length} passed`);
if (failed > 0) process.exit(1);
