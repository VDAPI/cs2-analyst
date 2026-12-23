/**
 * Regression test for stored lineup groups and the /lineups screen (no DB).
 * Run: npm run test:lineups
 *
 * 1. which throws are one way: 50 u from the middle, the landing, the view, the technique,
 * 2. a group can't creep along a wall, and the order of matches doesn't glue two ways together,
 * 3. only a throw that repeats from one spot can be trained,
 * 4. "mastered" marks from before group ids find their group,
 * 5. one match: repeated / different techniques / twice, and only the chosen side and matches,
 * 6. the result: n of m judged, never for smokes; what is worth keeping, what needs a change,
 * 7. the team's set: who can throw it (three of the same throw, any grenade), roster players only,
 * 8. whose throws: our side, the rivals, a match without anybody of ours,
 * 9. the common base: a team's own lineup never gets there, with or without a Team here, whoever
 *    threw and uploaded; independent sides and pros do,
 * 10. setpos: from the throws the viewer may see, never the middle of everybody's,
 * 11. numbers: only where a name repeats, a new match only adds some,
 * 12. the list: best result first, then "to change", then smokes; rows of one name told apart by a true fact,
 * 13. a link from /grenades: the match's right side and the right row,
 * 14. the map: on a real Nuke match no circle covers another at 360 px, and "to change" is never in a group.
 */
import { buildLineups, canTrain, fitsGroup, placeThrow, type LineupThrow, type ThrowGroup } from "@/lib/analysis/lineups";
import { nearestLegacyGroup } from "@/lib/lineups/legacy";
import type { SeenMatch } from "@/lib/lineups/load";
import { commonDemos, partiesOf, throwingSide, wayOf, type AimedThrow, type LineupDemo, type PartyTeam } from "@/lib/lineups/shared";
import { clockRange, effectOf, knowsIt, matchLineups, numberLineups, rowOfLineup, teamSet, worthKeeping, type FirstRepeat, type LineupNames, type SeenThrow, type Way } from "@/lib/lineups/view";
import { cameraOn, WHOLE_MAP } from "@/components/maps/utility-layout";
import { collide, CSS_PX, isGroup, layoutNodes, openGroup, SIZE, type Member } from "@/components/lineups/map-layout";
import { tellApart } from "@/components/lineups/tell-apart";
import type { LineupItem, Px } from "@/components/lineups/types";
import { byResult, chooseSide, matchScore, mixedItem, wayItem, whoThrew } from "../src/app/(dashboard)/lineups/data";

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

check("standing and a jump on the spot can be trained", canTrain({ technique: "stand", speed: 0 }) && canTrain({ technique: "jump", speed: 20 }) && !canTrain({ technique: "jump", speed: 61 }));
check("an unknown speed may have been a run: no training", !canTrain({ technique: "stand", speed: null }) && !canTrain({ technique: "jump", speed: null }) && !canTrain({ technique: "stand" }));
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
check("one player, one spot, three ways = different techniques", at.mixed.length === 1 && at.mixed[0].steamId === "p3" && at.mixed[0].techniques.length === 3);
check("two throws the same way wait as a pair", at.pairs.map((p) => p.key).join() === "flash,s1" || at.pairs.map((p) => p.key).join() === "s1,flash");
check("a throw without its group is skipped, not a crash", !JSON.stringify(at).includes("gone"));
check("in the other match nothing repeats", matchLineups(list, ways, new Set(["m2"]), () => null).repeated.length === 0);
const twice = [
  ...[1, 2].map(() => seen("s1", "m1", "p5", { verdict: "none" })),
  seen("s2", "m1", "p5", { verdict: "none" }), seen("s3", "m1", "p5", { verdict: "none" }),
];
check("two the same way and two others are a pair, not a mix", matchLineups(twice, ways, new Set(["m1"]), () => "Mid").mixed.length === 0 && matchLineups(twice, ways, new Set(["m1"]), () => "Mid").pairs.length === 1);
const threeWays = (verdicts: SeenThrow["verdict"][]) => matchLineups(verdicts.map((verdict, i) => seen(`m${i}`, "m1", "p6", { verdict })), new Map(verdicts.map((_, i) => [`m${i}`, way(`m${i}`)])), new Set(["m1"]), () => "Mid").mixed;
check("different techniques that work need no section", threeWays(["worked", "worked", "wasted"]).length === 0 && threeWays(["worked", "wasted", "wasted"]).length === 1);
check("three empty throws in three ways are chance, eight are to change", threeWays(["wasted", "team", "wasted"])[0].change === 0 && threeWays(Array(8).fill("wasted"))[0].change === 8);
check("a repeated decoy is not a lineup", matchLineups([1, 2, 3].map(() => seen("d", "m1", "p1")), new Map([["d", way("d", { type: "DECOY" })]]), new Set(["m1"]), () => null).repeated.length === 0);
check("no throws → empty", matchLineups([], ways, new Set(["m1"]), () => null).repeated.length === 0);

// ─── 6. Result ───────────────────────────────────────────

const effect = effectOf(at.repeated[0].throws);
check("2 of 3 worked", effect?.worked === 2 && effect.judged === 3);
check("smokes are never rated", effectOf(at.mixed[0].throws) === null);
check("worth keeping: works at least half the time and can be trained", worthKeeping(at.repeated[0]) && !worthKeeping({ ...at.repeated[0], technique: "run" }) && !worthKeeping({ ...at.repeated[0], throws: [seen("rep", "m1", "p1", { verdict: "team" })] }));
check("an unrated smoke may still be kept", worthKeeping({ technique: "stand", speed: 0, throws: at.mixed[0].throws }));
const thrice = (verdicts: SeenThrow["verdict"][], elsewhere: SeenThrow["verdict"][] = []) =>
  matchLineups([...verdicts.map((verdict) => seen("rep", "m1", "p1", { verdict })), ...elsewhere.map((verdict) => seen("rep", "m2", "p1", { verdict }))], ways, new Set(["m1"]), () => null).repeated[0];
const empty = (n: number) => Array<SeenThrow["verdict"]>(n).fill("wasted");
check("0 of 3 and 0 of 7 are plain numbers, 0 of 8 is to change", thrice(["wasted", "wasted", "team"]).change === 0 && thrice(empty(7)).change === 0 && thrice(empty(8)).change === 8);
check("one that worked, or unrated ones, are nothing to change", thrice([...empty(9), "worked"]).change === 0 && thrice(Array(9).fill("none")).change === 0);
check("the count reaches over every match", thrice(empty(3), empty(5)).change === 8);
check("not to change when it worked in another match", thrice(empty(8), ["worked"]).change === 0);
check("can throw it: three times the same, whatever it gave", knowsIt({ n: 3 }) && !knowsIt({ n: 2 }));
const itemCtx = { config: null, names: new Map([["p1", "Ala"]]), mastered: new Set<string>(), inSet: new Set<string>(), named: { of: new Map([["rep", { place: "Window", n: 2 }]]) } };
const failing = thrice(empty(8));
check("rivals get facts, not advice", wayItem(failing, itemCtx).change === 8 && wayItem(failing, { ...itemCtx, rivals: true }).change === 0 && mixedItem(threeWays(empty(8))[0], { ...itemCtx, rivals: true }).change === 0);
check("a stored lineup has its fixed number, a mix has none", wayItem(failing, itemCtx).number === 2 && mixedItem(threeWays(empty(8))[0], itemCtx).number === null);
check("round clock runs down", JSON.stringify(clockRange([{ clock: 97 }, { clock: 105 }, { clock: null }])) === '{"from":105,"to":97}' && clockRange([{ clock: null }]) === null);

// ─── 7. The set ──────────────────────────────────────────

const set = teamSet([ways.get("rep")!, ways.get("s3")!], [...list, seen("rep", "m2", "rival"), seen("rep", "m2", "rival"), seen("rep", "m2", "rival")], ["p1", "p2"]);
check("three throws the same way = can throw it", set[0].known === 1 && knowsIt(set[0].players[0]) && set[0].players.find((p) => p.steamId === "p1")?.n === 3 && set[0].players.find((p) => p.steamId === "p2")?.n === 1);
const setOf = (id: string, verdict: SeenThrow["verdict"]) => teamSet([ways.get(id)!], [1, 2, 3].map(() => seen(id, "m1", "p1", { verdict })), ["p1"])[0];
check("three smokes = can throw it, with no result", setOf("s1", "none").known === 1 && wayItem(setOf("s1", "none"), itemCtx).players[0].effect === null);
check("three empty flashes = can throw it, the result says 0/3", setOf("flash", "wasted").known === 1 && wayItem(setOf("flash", "wasted"), itemCtx).players[0].effect?.worked === 0 && wayItem(setOf("flash", "wasted"), itemCtx).players[0].effect?.judged === 3);
check("a rival in the same group isn't counted", !set[0].players.some((p) => p.steamId === "rival") && set[0].total.throws === 4);
check("a lineup nobody of ours threw stays in the set", set[1].known === 0 && set[1].throws.length === 0);

// ─── 8. Whose throws ─────────────────────────────────────

const match = (id: string, ourSide: SeenMatch["ourSide"], sides: Record<string, "CT" | "T">): SeenMatch => ({ id, date: new Date(0), scoreCT: 5, scoreT: 13, ourSide, lineupNames: { CT: "Rywal +4", T: "Ala +4" }, team: false, sideOf: new Map(Object.entries(sides)), ready: true });
const label = { us: "Nasi", them: "Rywale" };
const ours = match("m1", "T", { p1: "T", r1: "CT" });
check("ours by default, theirs on request", chooseSide([ours], undefined, label).keep(seen("rep", "m1", "p1")) && !chooseSide([ours], undefined, label).keep(seen("rep", "m1", "r1")) && chooseSide([ours], "them", label).keep(seen("rep", "m1", "r1")));
const switched = match("m2", "CT", { p1: "CT", r1: "T" });
check("over several matches the side is each match's own", [ours, switched].every((m) => chooseSide([ours, switched], undefined, label).keep(seen("rep", m.id, "p1"))));
check("totals beyond the match follow its players", chooseSide([ours], "them", label).keep(seen("rep", "m9", "r1")) && !chooseSide([ours], "them", label).keep(seen("rep", "m9", "r2")) && !chooseSide([ours], undefined, label).keep(seen("rep", "m9", "r1")));
const strangers = chooseSide([match("m3", null, { p1: "T", r1: "CT" })], undefined, label);
check("nobody of ours: the winners first, both lineups by name", strangers.keep(seen("rep", "m3", "p1")) && !strangers.keep(seen("rep", "m3", "r1")) && strangers.choices.map((c) => c.label).join("|") === "Ala +4|Rywal +4");
check("our result first, else the winners'", matchScore(ours) === "13:5" && matchScore(switched) === "5:13" && matchScore(match("m3", null, {})) === "13:5");

// ─── 9. Who may see a lineup ─────────────────────────────

const isCommon = (demos: LineupDemo[]) => commonDemos(demos).length > 0;
const accounts = [{ id: "ua", steamId: "sa" }, { id: "ub", steamId: "sb" }, { id: "uc", steamId: null }];
const teams: PartyTeam[] = [{ id: "wolves", userIds: ["ua", "ub"], steamIds: ["extra"] }];
const demo = (userIds: string[], steamIds: string[], pro = false) => ({ pro, parties: partiesOf({ userIds, steamIds }, accounts, teams) });
check("two matches of one account stay private", !isCommon([demo(["uc"], ["x"]), demo(["uc"], ["y"])]));
check("two accounts of one team stay private", !isCommon([demo(["ua"], ["x"]), demo(["ub"], ["y"]), demo(["ua"], ["z"])]));
check("two independent accounts and players make it common", isCommon([demo(["ua"], ["x"]), demo(["uc"], ["y"])]));
check("one demo uploaded by two people is one demo", !isCommon([demo(["ua", "uc"], ["x"])]) && !isCommon([demo(["ua", "uc"], ["x"]), demo(["ua"], ["y"])]));
check("a team's play in its rival's uploads stays private", !isCommon([demo(["ua"], ["sb"]), demo(["uc"], ["sa"])]) && !isCommon([demo(["ua"], ["x"]), demo(["uc"], ["extra"])]) && !isCommon([demo(["uc"], ["x"]), demo(["ud"], ["x"])]));
check("a pro demo makes it common", isCommon([demo(["ua"], ["x"]), demo(["pool"], ["pro"], true)]) && !isCommon([]));

/** One match of two fives: the demo as the base reads it, from who threw and who uploaded. */
const played = (uploader: string, throwers: string[], t: string[], ct: string[]): LineupDemo => ({
  pro: false,
  parties: partiesOf({ userIds: [uploader], steamIds: throwingSide(throwers, [...t.map((steamId) => ({ steamId, team: "T" })), ...ct.map((steamId) => ({ steamId, team: "CT" }))]) }, accounts, teams),
});
const five = (p: string) => [1, 2, 3, 4, 5].map((i) => `${p}${i}`);
check("the same five, other throwers and uploaders = private", !isCommon([played("x", ["w1"], five("w"), five("r")), played("y", ["w2"], five("w"), five("q"))]));
check("the same five uploaded by two of their rivals = private", !isCommon([played("rival1", ["w1"], five("w"), five("r")), played("rival2", ["w2"], five("w"), five("q"))]));
check("the same five after the sides swapped = private", !isCommon([played("rival1", ["w1"], five("w"), five("r")), played("rival2", ["w2"], five("q"), five("w"))]));
check("one player in common is enough to keep it private", !isCommon([played("x", ["w1"], five("w"), five("r")), played("y", ["s2"], ["s1", "s2", "s3", "s4", "w5"], five("q"))]));
check("two fives with nobody in common = common, also when they met", isCommon([played("x", ["w1"], five("w"), five("r")), played("y", ["s1"], five("s"), five("q"))]) && isCommon([played("x", ["w1"], five("w"), five("s")), played("y", ["s1"], five("s"), five("q"))]));
check("a thrower missing from the scoreboard counts everybody", throwingSide(["ghost"], [{ steamId: "a", team: "T" }, { steamId: "b", team: "CT" }]).sort().join() === "a,b,ghost");

// ─── 10. Where to stand ──────────────────────────────────

const demosOf = [{ ...played("x", ["w1"], five("w"), five("r")), id: 1 }, { ...played("y", ["s1"], five("s"), five("q")), id: 2 }, { ...played("y", ["w2"], [...five("w").slice(0, 4), "s5"], five("q")), id: 3 }, { ...demo(["pool"], ["pro"], true), id: 4 }];
check("a pro lineup is shown from the pro demos only", commonDemos(demosOf).map((d) => d.id).join() === "4");
check("a common one from the demos that have strangers for a pair", commonDemos(demosOf.slice(0, 3)).map((d) => d.id).join() === "1,2");
const aimed = (x: number, yaw: number): AimedThrow => ({ x, y: 0, z: 0, pitch: -30, yaw, speed: 0, land: { x: 1000 + x, y: 0, z: 0 } });
const spot = wayOf({ id: "g", type: "SMOKE", technique: "stand" }, [aimed(0, 10), aimed(4, 11), aimed(20, 12)], () => null);
check("the setpos is one real throw of those given, the nearest to their middle", spot.key === "g" && spot.x === 4 && spot.yaw === 11 && spot.land.x === 1008);

// ─── 11. Numbers ─────────────────────────────────────────

const again = (key: string, at: number, here: number, tick: number, over: Partial<FirstRepeat> = {}): FirstRepeat => ({ key, at, here, tick, type: "SMOKE", place: "Outside", ...over });
const firstMatch = [again("late", 1, 3, 500), again("pair", 1, 2, 100), again("early", 1, 4, 200), again("he", 1, 3, 50, { type: "HE" }), again("else", 1, 3, 60, { place: "Squeaky" })];
const numbered = numberLineups(firstMatch, []);
const n = (names: LineupNames, ...keys: string[]) => keys.map((k) => names.of.get(k)?.n ?? "-").join();
check("lineups of one name are numbered, repeated before pairs; the only one of its name isn't", n(numbered, "early", "late", "pair", "he", "else") === "1,2,3,-,-");
const more = numberLineups([again("new", 2, 9, 1), ...firstMatch], [{ key: "base", type: "SMOKE", place: "Outside" }, { key: "early", type: "SMOKE", place: "Outside" }]);
check("a newer match and the base only add numbers", n(more, "early", "late", "pair", "new", "base") === "1,2,3,4,5");

// ─── 12. The list ────────────────────────────────────────

const listed = (key: string, effect: string | null, over: Partial<LineupItem> = {}): LineupItem => ({ ...wayItem(at.repeated[0], itemCtx), key, change: 0, effect: effect ? { worked: Number(effect.split("/")[0]), judged: Number(effect.split("/")[1]) } : null, ...over });
const sorted = byResult([listed("smoke", null), listed("0/5", "0/5"), listed("3/4", "3/4"), listed("0/9", "0/9", { change: 9 }), listed("3/3", "3/3"), listed("1/3", "1/3"), listed("7/7", "7/7"), listed("1/2", "1/2")]);
check("best result first, then to change, smokes, the rest", sorted.map((i) => i.key).join(" ") === "7/7 3/3 3/4 1/2 0/9 smoke 1/3 0/5");
const apart = tellApart([
  { key: "a", name: "Smoke Outside", facts: ["drop +2", "z miejsca", "18"] },
  { key: "b", name: "Smoke Outside", facts: ["drop +2", "z miejsca", "22"] },
  { key: "c", name: "Smoke Outside", facts: ["chay", "z miejsca", "18"] },
  { key: "d", name: "Smoke Control", facts: ["drop", "w biegu", "1"] },
  { key: "g", name: "Flash Mid", facts: ["", "", "38", "5"] },
  { key: "h", name: "Flash Mid", facts: ["", "", "38", "9"] },
  { key: "i", name: "Flash Mid", facts: ["", "", "40", "5"] },
  { key: "e", name: "HE A", facts: ["", "w biegu", "1"] },
  { key: "f", name: "HE A", facts: ["", "w biegu", "1"] },
]);
check("one name: told apart by who, else by the next fact nobody shares", apart.get("c") === "chay" && apart.get("b") === "22");
check("no such fact: two of them together", apart.get("a") === "drop +2 · 18" && apart.get("g") === "38 · 5" && apart.get("h") === "9" && apart.get("i") === "40");
check("alike in everything, or alone with the name = no tag", ["d", "e", "f"].every((k) => !apart.has(k)));

// ─── 13. A link from /grenades ───────────────────────────

check("the side that threw it opens", whoThrew(ours, ["p1"]) === undefined && whoThrew(ours, ["r1"]) === "them" && whoThrew(ours, ["r1", "p1"]) === undefined && whoThrew(ours, []) === undefined);
const foreign = match("m3", null, { p1: "T", r1: "CT" });
check("nobody of ours: the lineup's own five", whoThrew(foreign, ["p1"]) === undefined && whoThrew(foreign, ["r1"]) === "CT" && chooseSide([foreign], whoThrew(foreign, ["r1"]), label).keep(seen("rep", "m3", "r1")));
check("the row: its own, the mix it is a part of, or none", rowOfLineup(at, "rep") === "rep" && rowOfLineup(at, "flash") === "flash" && rowOfLineup(at, "s3") === at.mixed[0].key && rowOfLineup(at, "nothing") === null);

// ─── 14. The map ─────────────────────────────────────────

/** Landings of a real match on de_nuke, px of the radar picture: ours and the rivals' in the order of the list, and what was thrown twice. */
const NUKE: Array<{ list: Px[]; twice: Px[]; change: number }> = [
  { list: [[470.5, 547.1], [492.9, 521.3], [571.5, 301.4], [535.7, 375], [510.2, 390.3], [505.4, 397.9], [619.2, 480.2], [643.3, 513.6], [504.6, 390.1], [608.4, 541.8], [609.5, 534], [489.2, 244.4], [557.5, 501.1], [533.7, 406.6], [492.4, 406.9], [535, 157.5], [591.3, 522.6], [539.8, 394.2], [594.1, 518.2], [621.4, 482.9], [491.2, 234.8], [495.1, 205.1]], twice: [[535.8, 315.7], [549.2, 144.7], [543.7, 367.6], [614.6, 533.9], [650.2, 508.2], [582.7, 298.4], [543.2, 201.7], [567.4, 423.5], [505.1, 400.4], [645.5, 526], [642.6, 513.9], [536.2, 518.6], [490.1, 248.3], [557.6, 500.5], [489.3, 408.3], [567.4, 433.7], [627.9, 538.9], [495.6, 407.3], [530.6, 368.6], [514.3, 360.1], [506.5, 210.1], [506.1, 399.7], [530.8, 329.9], [652.1, 556.9], [497.5, 522.5], [517.4, 359.6]], change: 5 },
  { list: [[494.7, 516.4], [448.5, 494], [533.8, 307.9], [535.9, 375.6], [505.4, 397.9], [643.3, 513.6], [619.2, 480.2], [504.5, 388.7], [580.1, 520.6], [495.6, 407.3], [526.8, 524.4], [533.9, 403.2], [491.1, 253.6], [490.1, 248.3], [497.5, 522.5], [471.7, 284.2], [473.5, 281.1], [510.2, 390.3], [539.8, 394.2], [535.8, 403.8], [514.5, 359.2], [591.3, 522.6], [499.3, 401.1]], twice: [[612.6, 416.3], [500.3, 513.7], [215.9, 753.4], [582.8, 297], [644, 529.4], [487.2, 391.3], [609.5, 534], [568.5, 437], [492.2, 260.8], [498.1, 391.6], [516.7, 356.6], [619.4, 476.6], [514.3, 360.1]], change: 4 },
];
/** The map is 312 CSS px wide on a 360 px phone, 513 on a 1280 px screen. */
const uiAt = (width: number) => Math.min(2.4, Math.max(1, 720 / width));
const membersOf = (px: Px[], minor: Px[], change: number): Member[] => [...px, ...minor].map((land, i) => ({ item: listed(String(i), null, { land, change: i === change ? 9 : 0 }), no: i + 1, minor: i >= px.length }));
const cameraFor = (px: Px[]) => cameraOn(px.map(([x, y]) => ({ x, y })), SIZE);
const clear = (nodes: ReturnType<typeof layoutNodes>, ui: number) => nodes.every((a, i) => nodes.slice(i + 1).every((b) => !collide(a, b, ui * CSS_PX)));
const maps = NUKE.flatMap(({ list, twice, change }) => [312, 513].flatMap((w) => [[], twice].flatMap((minor) => [cameraFor([...list, ...minor]), WHOLE_MAP].map((camera) => ({ members: membersOf(list, minor, change), camera, ui: uiAt(w), nodes: layoutNodes(membersOf(list, minor, change), camera, uiAt(w)) })))));
check("Nuke: no number under another circle, on a phone and a desktop, close up and whole", maps.every((m) => clear(m.nodes, m.ui)));
check("Nuke: every lineup is on the map once, alone or in a group", maps.every((m) => m.nodes.flatMap((n) => n.members.map((x) => x.no)).sort((a, b) => a - b).join() === m.members.map((x) => x.no).join()));
const phone = NUKE.map(({ list, change }) => layoutNodes(membersOf(list, [], change), cameraFor(list), uiAt(312)));
check("Nuke at 360 px opens close up: a circle for each of our 22, the rivals' 23 in at most one group", NUKE.every(({ list }) => cameraFor(list).k > 1.25) && phone[0].length === 22 && phone[1].filter(isGroup).length <= 1);
check("what is to be changed keeps its own circle and is drawn last", maps.every((m) => m.nodes.at(-1)!.members.length === 1 && m.nodes.at(-1)!.members[0].item.change === 9));
const groupsOf = maps.flatMap((m) => m.nodes.filter(isGroup).map((g) => ({ ...m, ring: openGroup(g, m.camera, m.ui), g })));
check("a group opens into separate circles inside the picture", groupsOf.length > 0 && groupsOf.every(({ ring, g, ui }) => ring.length === g.members.length && clear(ring, ui) && ring.every((n) => n.x >= n.r - 1 && n.y >= n.r - 1 && n.x <= SIZE - n.r + 1 && n.y <= SIZE - n.r + 1)));

let failed = 0;
for (const [labelText, ok] of checks) {
  if (!ok) failed++;
  console.log(`${ok ? "✓" : "✗"} ${labelText}`);
}
console.log(`\n${checks.length - failed}/${checks.length} passed`);
if (failed > 0) process.exit(1);
