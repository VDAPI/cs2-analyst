/** Tactics: board edits across steps, playback, label room, autosave without races; run by `npm run test:team`. */
import { BoardSaver, type SaveState, type SendResult } from "../../src/components/team/tactics/board-saver";
import { WHOLE, between, closeUp, fitSize, placeMap } from "../../src/components/team/tactics/board-camera";
import { axisDots } from "../../src/components/team/tactics/axis-dots";
import { planLabels, playFrame, spreadTokens, throwSpot, tokenGap, tokenNumbers } from "../../src/lib/canvas/board-draw";
import {
  MAX_BOARD_BYTES, MAX_ITEMS, MAX_POINTS, MAX_STEPS,
  addPlayer, boardBytes, boardFromTokens, clockText, deleteStep, emptyBoard, endOf, fitBoard, insertStep, movePlayer, nextStep, parseBoardData, parseClock,
  playerIn, removeItem, renamePlayer, setNadeClock, setStepClock, setThrower, setWay, simplifyStroke, spawnSpots, stepName, tellingStep, wayOf, worldToBoard,
  type BoardArrow, type BoardData, type BoardItem, type BoardNade, type BoardStep, type XY,
} from "../../src/lib/team/board";
import { boardTitle, castBoard, castSlots, firstCast, isTheirs, swapCast, uncast, type BoardCast } from "../../src/lib/team/board-cast";
import { placeAt } from "../../src/lib/team/board-place-name";
import { boardFromPlay, cleanRun, phases, type PlayedRound } from "../../src/lib/team/board-play";
import { nadeLeft, playClock, stepMs, throwsOf } from "../../src/lib/team/board-time";
import { earlyShares, floorCut, layWays, onWay, shareAt } from "../../src/lib/team/board-ways";
import { zoneProposals } from "../../src/lib/team/zone-proposals";
import { ACTIVE_DUTY_MAPS, getMapConfig } from "../../src/lib/utils/maps";

type Check = (label: string, ok: boolean) => void;
const player = (id: string, x: number, y: number, label = id): BoardItem => ({ id, kind: "player", side: "T", label, x, y });
const way = (id: string, by: string, ...points: XY[]): BoardArrow & { by: string } => ({ id, kind: "arrow", color: "t", by, points });
/** Key order does not matter to a stored board. */
const sorted = (v: unknown): unknown => (Array.isArray(v) ? v.map(sorted) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, sorted(x)])) : v);
const cut = floorCut(null);
/** The laid out ways of a step, as the stage makes them. */
const laid = (step: BoardStep, size = 700) => layWays(step.items, { size, cut });
const at = (steps: BoardStep[], step: number, id: string) => {
  const p = playerIn(steps[step], id);
  return p ? `${p.x},${p.y}` : null;
};

export function run(check: Check) {
  data(check);
  editing(check);
  casting(check);
  playback(check);
  played(check);
  ways(check);
  labels(check);
  axis(check);
  camera(check);
  size(check);
  saver(check);
}

function data(check: Check) {
  const mirage = getMapConfig("de_mirage")!;
  for (const map of ACTIVE_DUTY_MAPS) {
    const config = getMapConfig(map)!;
    for (const side of ["CT", "T"] as const) {
      const spots = spawnSpots(map, side) ?? [];
      const zone = zoneProposals(map).find((z) => z.name === `${side} Spawn`)!.points.map((p): XY => { const b = worldToBoard(config, p[0], p[1]); return [b.x, b.y]; });
      const places = [{ name: "Spawn", points: zone }];
      check(`tactics: ${map} ${side} starts at its spawn`, spots.length === 5 && spots.every((s) => placeAt(places, s) != null || zone.some(([x, y]) => Math.hypot(x - s[0], y - s[1]) < 0.06)));
      // 360 × 436 px is the map's box on a 360 px phone; a token with its edge is 26 px wide.
      const px = fitSize(config, 360, 436);
      check(`tactics: ${map} ${side} tokens stand apart on a phone`, spots.every((a, i) => spots.every((b, k) => k <= i || Math.hypot(a[0] - b[0], a[1] - b[1]) * px >= 26)));
    }
  }
  const ours = emptyBoard("", { map: "de_mirage", side: "T", names: ["Kuba", "", "Olo"] }).steps[0].items;
  check("tactics: a board with a side starts with our five, by name", ours.length === 5 && ours.every((i) => i.kind === "player" && i.side === "T") && ours.map((i) => (i.kind === "player" ? i.label : "")).join() === "Kuba,2,Olo,4,5");
  check("tactics: every start fits the map", ACTIVE_DUTY_MAPS.every((map) => parseBoardData(emptyBoard("", { map }), map) != null) && parseBoardData(emptyBoard("", { map: "de_unknown", side: "CT" }), "de_unknown") != null);

  const old = { v: 2, steps: [{ name: "1", items: [player("a", 0.2, 0.3), { id: "s", kind: "util", type: "SMOKE", x: 0.5, y: 0.5 }, { id: "l", kind: "arrow", color: "lime", points: [[0.1, 0.1], [0.2, 0.2]] }] }, { name: "Wejście", items: [] }] };
  check("tactics: boards from before clocks and throwers open as they are", JSON.stringify(parseBoardData(old, "de_mirage")) === JSON.stringify(old));
  const timed = { v: 2, steps: [{ name: "Wejście", clock: 90, items: [player("a", 0.2, 0.3), { id: "s", kind: "util", type: "SMOKE", x: 0.5, y: 0.5, by: "a", from: [0.3, 0.3], clock: 88.4, air: 3.1 }, { ...way("w", "a", [0.2, 0.3], [0.4, 0.4]), clocks: [90, 81.5] }] }], source: { matchId: "m", round: 3, tick: 5 } };
  check("tactics: clocks of throws and ways are kept", JSON.stringify(sorted(parseBoardData(timed, "de_mirage"))) === JSON.stringify(sorted(timed)));
  // What an open board is saved as after a change that has nothing to do with it.
  const edited = parseBoardData(JSON.parse(JSON.stringify({ ...parseBoardData(old, "de_mirage")!, steps: renamePlayer(parseBoardData(old, "de_mirage")!.steps, "a", "Kuba") })), "de_mirage");
  check("tactics: an old board saved again only has the change", JSON.stringify(edited) === JSON.stringify(old).replace('"label":"a"', '"label":"Kuba"'));
  check("tactics: version 1 boards open too", parseBoardData({ ...old, v: 1 }, "de_mirage")?.v === 2);
  const who = (id: string) => ({ id, kind: "player" as const, side: "T" as const, label: `Gracz ${id}`, x: 0.5, y: 0.5 });
  const all = ["a", "b", "c", "d", "e"].map(who);
  const kept = tokenNumbers([{ items: all }, { items: all.filter((p) => p.id !== "d") }]);
  check("tactics: a player keeps his number after another one dies", kept.get("d") === "4" && kept.get("e") === "5");
  check("tactics: numbers are not step names", stepName({ name: "2", items: [] }) === "" && stepName({ name: "Split B", items: [] }) === "Split B");

  const vs = boardFromTokens(mirage, "CT", [{ name: "ropz", x: -500, y: -2000 }], ["Kuba"]);
  check("tactics: against a rival's setup we stand on the other side", vs.steps[0].items.filter((i) => i.kind === "player" && i.side === "CT").length === 1 && vs.steps[0].items.filter((i) => i.kind === "player" && i.side === "T").length === 5);

  check("tactics: clock text", parseClock("0:45") === 45 && parseClock("145") === 105 && parseClock("1:55") === 115 && parseClock("2:10") === null && parseClock("0:75") === null && parseClock("x") === null);
  const square = (name: string, a: number, b: number) => ({ name, points: [[a, a], [b, a], [b, b], [a, b]] as XY[] });
  const places = [square("Tetris", 0.4, 0.45), square("A", 0.3, 0.6)];
  check("tactics: the smallest callout wins, just outside still counts, far away does not", placeAt(places, [0.42, 0.42]) === "Tetris" && placeAt(places, [0.5, 0.5]) === "A" && placeAt(places, [0.61, 0.61]) === "A" && placeAt(places, [0.9, 0.9]) === null);
}

function editing(check: Check) {
  const first: BoardStep = { name: "", items: [player("a", 0.1, 0.1), player("b", 0.5, 0.5), way("aw", "a", [0.1, 0.1], [0.3, 0.3]), { id: "s", kind: "util", type: "SMOKE", x: 0.6, y: 0.6, by: "a" }, { id: "f", kind: "util", type: "FLASH", x: 0.7, y: 0.7 }, { id: "l", kind: "line", color: "lime", points: [[0, 0], [1, 1]] }] };
  const second = nextStep(first, "");
  check("tactics: a new step starts at the arrow's tip, keeps the smoke, drops flash and drawing", second.items.map((i) => i.id).join() === "a,b,s" && playerIn(second, "a")!.x === 0.3 && !("by" in second.items[2]));
  const steps = insertStep(insertStep([first], 0), 1);
  check("tactics: steps are inserted after the open one", steps.length === 3 && deleteStep(steps, 1).length === 2 && deleteStep([first], 0).length === 1);
  check("tactics: no more than the limit of steps", insertStep(Array.from({ length: MAX_STEPS }, () => first), 0).length === MAX_STEPS);

  const longer = setWay(steps, 0, way("aw2", "a", [0.1, 0.1], [0.4, 0.2]));
  check("tactics: a redrawn way moves where the player starts next", at(longer, 1, "a") === "0.4,0.2" && at(longer, 2, "a") === "0.4,0.2" && longer[0].items.filter((i) => i.kind === "arrow").length === 1);
  const placed = movePlayer(steps, 1, "a", 0.9, 0.9);
  const again = setWay(placed, 0, way("aw3", "a", [0.1, 0.1], [0.2, 0.8]));
  check("tactics: a player put elsewhere on purpose stays there", at(placed, 0, "a") === "0.1,0.1" && at(placed, 2, "a") === "0.9,0.9" && at(again, 1, "a") === "0.9,0.9");
  const dragged = movePlayer(steps, 0, "a", 0.15, 0.2);
  check("tactics: dragging a player pulls the start of his way along", wayOf(dragged[0], "a")!.points.map((p) => p.join("/")).join() === "0.15/0.2,0.3/0.3" && at(dragged, 1, "a") === "0.3,0.3");

  const noWay = removeItem(steps, 0, "aw");
  check("tactics: without his way the player waits where he stood", at(noWay, 1, "a") === "0.1,0.1" && endOf(noWay[0], "a")!.join() === "0.1,0.1");
  const gone = removeItem(steps, 0, "a");
  check("tactics: a removed player leaves later steps too, his smoke stays", gone.every((s) => !playerIn(s, "a")) && !gone[0].items.some((i) => i.id === "aw") && gone[0].items.some((i) => i.id === "s" && i.kind === "util" && !i.by));
  check("tactics: removing from a later step keeps the earlier ones", !!playerIn(removeItem(steps, 1, "b")[0], "b") && !playerIn(removeItem(steps, 1, "b")[2], "b"));
  check("tactics: a new player joins from the open step on", addPlayer(steps, 1, { id: "r1", kind: "player", side: "CT", label: "1", x: 0.8, y: 0.8 }).map((s) => !!playerIn(s, "r1")).join() === "false,true,true");
  const thrown = (s: BoardStep, id: string) => { const n = s.items.find((i) => i.id === id); return n?.kind === "util" ? `${n.by ?? "-"} ${n.from ? "spot" : "-"}` : null; };
  const fromSpot: BoardStep = { name: "", items: [...first.items, { id: "h", kind: "util", type: "HE", x: 0.2, y: 0.2, by: "a", from: [0.9, 0.9] }] };
  check("tactics: a grenade gets, changes and loses its thrower; the old throw spot goes with him", thrown(setThrower(first, "f", "b"), "f") === "b -" && thrown(setThrower(fromSpot, "h", "b"), "h") === "b -" && thrown(setThrower(first, "s", null), "s") === "- -" && first.items.length === setThrower(first, "f", "b").items.length);
  check("tactics: one name on all steps", renamePlayer(steps, "b", "Olo").every((s) => playerIn(s, "b")!.label === "Olo"));
}

/** Our five in a rival's round. */
function casting(check: Check) {
  const names = ["dgt", "max", "luchov", "meyern", "HUASOPEEK"];
  const five = names.map((n, i) => player(`p${i + 1}`, 0.1 * i, 0.5, n));
  const theirs: BoardData = { v: 2, steps: [{ name: "Default", items: [...five, way("w1", "p1", [0, 0.5], [0.3, 0.3]), { id: "s", kind: "util", type: "SMOKE", x: 0.6, y: 0.6, by: "p2", clock: 90 }] }, { name: "Wejście", items: five.slice(0, 4) }], source: { matchId: "m", round: 6, tick: 10 } };
  const cast: BoardCast = { five: ["Ala", "Bob", "Cyd", "Dan", "Ewa"].map((name) => ({ name, role: name === "Dan" ? { role: "awp", site: null } : name === "Ala" ? { role: "entry", site: null } : null })), bench: [{ name: "Fox", role: null }], slots: { luchov: { role: "entry", site: null }, meyern: { role: "awp", site: null } } };
  check("tactics: a round under the rival's nicks is theirs, whatever nick one of them had that day", isTheirs(theirs, "T", ["dgtgod", ...names.slice(1)]) && !isTheirs(theirs, "T", ["ropz"]) && !isTheirs(theirs, null, names) && !isTheirs({ ...theirs, theirs: false }, "T", names) && isTheirs({ ...theirs, theirs: true }, "T", []));
  const slots = castSlots(theirs.steps, "T");
  const first = firstCast(slots, cast);
  check("tactics: our entry and our AWP get the same jobs, the rest go in order", slots.map((s) => first.get(s.id)).join() === "Bob,Cyd,Ala,Dan,Ewa");
  const ours = castBoard(theirs, first);
  const label = (d: BoardData, id: string, step = 0) => playerIn(d.steps[step], id)?.label;
  check("tactics: putting our five in only changes the nicks: numbers, ways, throws and clocks stay", !isTheirs(ours, "T", names) && [...tokenNumbers(ours.steps)].join() === [...tokenNumbers(theirs.steps)].join() && label(ours, "p3", 1) === "Ala" && JSON.stringify(ours.steps).replace(/"label":"[^"]*"/g, "") === JSON.stringify(theirs.steps).replace(/"label":"[^"]*"/g, "") && ours.was?.p3 === "luchov");
  const swapped = swapCast(ours, "p1", "p3");
  check("tactics: two of ours swap jobs on every step, whose jobs they were stays known", label(swapped, "p1") === "Ala" && label(swapped, "p3", 1) === "Bob" && swapped.was?.p1 === "dgt" && swapped.was?.p3 === "luchov" && swapCast(ours, "p1", "p1") === ours);
  const saved = parseBoardData(JSON.parse(JSON.stringify(swapped)), "de_inferno");
  check("tactics: the lineup is saved with the board", saved?.was?.p3 === "luchov" && saved.theirs === false);
  check("tactics: and can be taken back", JSON.stringify(uncast(swapped)) === JSON.stringify(theirs) && isTheirs(uncast(swapped), "T", names));
  const partly = castBoard(theirs, new Map([["p2", "Dan"]]));
  const rest = firstCast(castSlots(partly.steps, "T"), cast);
  check("tactics: who already has a job keeps it", !rest.has("p2") && ![...rest.values()].includes("Dan") && rest.size === 4);
  const plain = castBoard({ v: 2, steps: [{ name: "", items: [player("a", 0.1, 0.1, "1")] }] }, new Map([["a", "Ala"]]));
  check("tactics: a number is nobody's nick to go back to", !plain.was && label(plain, "a") === "Ala");
  check("tactics: the name goes without the rival and the round", boardTitle("Default → Exec B · 9z · R6", { rival: "9z", round: 6 }) === "Default → Exec B" && boardTitle("A 2 · mid 1 · B 2 · R16", { rival: "9z", round: 16 }) === "A 2 · mid 1 · B 2" && boardTitle("9z", { rival: "9z" }) === "9z" && boardTitle("Exec B · R6", {}) === "Exec B · R6");
}

const phase = (steps: BoardStep[], step: number, t: number, id: string) => playFrame(steps, step, t, laid(steps[step])).nades.get(id)?.phase;

function playback(check: Check) {
  const from: BoardStep = { name: "", clock: 60, items: [player("a", 0, 0), way("w", "a", [0, 0], [0.5, 0], [0.5, 0.5]), { id: "s", kind: "util", type: "SMOKE", x: 0.8, y: 0.8, by: "a" }] };
  const steps = [from, { ...nextStep(from, ""), clock: 50 }, { ...nextStep(from, ""), clock: 30 }];
  const pos = (t: number) => { const p = playFrame(steps, 0, t, laid(steps[0])).items[0]; return p.kind === "player" ? [p.x, p.y].map((v) => v.toFixed(3)).join() : ""; };
  // The corner is drawn a little rounded.
  const near = (at: string, x: number, y: number) => Math.hypot(Number(at.split(",")[0]) - x, Number(at.split(",")[1]) - y) < 0.02;
  check("tactics: players follow their arrow, corner included", pos(0) === "0.000,0.000" && near(pos(0.5), 0.5, 0) && pos(1) === "0.500,0.500");
  check("tactics: a grenade flies from its thrower and lands before the step ends", phase(steps, 0, 0.1, "s") === "fly" && phase(steps, 0, 0.6, "s") === "live" && phase(steps, 1, 0.1, "s") === "live");
  check("tactics: a thrown spot beats the thrower", throwSpot(from.items, { id: "x", kind: "util", type: "HE", x: 0, y: 0, by: "a", from: [0.9, 0.9] })?.join() === "0.9,0.9");
  const nade = (id: string, type: BoardNade["type"], clock?: number): BoardNade => ({ id, kind: "util", type, x: 0.7, y: 0.7, by: "a", ...(clock == null ? {} : { clock }) });
  const exec: BoardStep[] = [{ name: "Wejście", clock: 80, items: [player("a", 0, 0), nade("f", "FLASH", 62), nade("s", "SMOKE", 78), nade("m", "MOLOTOV", 66)] }, { name: "Plant", clock: 55, items: [player("a", 0, 0)] }];
  check("tactics: grenades are listed by the clock they are thrown at", throwsOf(exec, 0).map((n) => n.id).join() === "s,m,f" && throwsOf([{ name: "", items: [nade("x", "HE"), nade("y", "SMOKE", 50)] }], 0).map((n) => n.id).join() === "x,y");
  // 78 = 8% of the step, 66 = 56%, 62 = 72%.
  check("tactics: each grenade flies at its own time", ["s", "m", "f"].map((id) => phase(exec, 0, 0.12, id)).join() === "fly,wait,wait" && ["s", "m", "f"].map((id) => phase(exec, 0, 0.6, id)).join() === "live,fly,wait" && phase(exec, 0, 0.75, "f") === "fly" && phase(exec, 0, 0.9, "f") === "live");
  check("tactics: another clock for the step takes its throws along, a throw's own clock can go", throwsOf([setStepClock(exec[0], 70)], 0).map((n) => n.clock).join() === "68,56,52" && setNadeClock(exec[0], "f", undefined).items.every((i) => i.kind !== "util" || i.id !== "f" || !("clock" in i)));
  const busy = { ...exec[0], name: "" };
  check("tactics: the hit is what a tactic is about", tellingStep([busy, exec[0]]) === 1 && tellingStep([busy, exec[1], { ...exec[1], name: "Exec B" }]) === 2 && tellingStep([{ ...exec[1], name: "Hitbox" }, busy]) === 1);
  const ct = [{ ...busy, name: "Start" }, { ...exec[1], name: "Ustawienie" }];
  check("tactics: on CT it is the setup, not the way there", tellingStep(ct, "CT") === 1 && tellingStep(ct) === 0 && tellingStep([{ ...busy, name: "Ustawienie" }, exec[1]], "CT") === 0);
  check("tactics: the most telling step is the one with the most action, the later one on a tie", tellingStep([busy, exec[1], busy]) === 2 && tellingStep([exec[1], busy]) === 1 && tellingStep([busy, exec[1]]) === 0);

  const smoke = steps[1].items.find((i) => i.kind === "util")!;
  check("tactics: a smoke has 18 s from the clocks, then it is gone", smoke.kind === "util" && nadeLeft(steps, 0, smoke) === null && nadeLeft(steps, 1, smoke) === 8 && nadeLeft(steps, 2, smoke) === 0);
  check("tactics: long steps play longer, within bounds", stepMs(steps, 1) > stepMs(steps, 0) && stepMs([{ ...from, clock: 110 }, { ...from, clock: 5 }], 0) === 3600 && stepMs(exec, 0) > 5000 && playClock(steps, 0, 0.5) === 55);

  const crowd = Array.from({ length: 5 }, (_, i) => player(`p${i}`, 0.5 + i * 0.01, 0.5, "Aposthrophe"));
  const plan = (w: number) => planLabels(crowd, new Map(), { size: w, ui: 1, unitPx: w / 5120, visible: { x: 0, y: 0, w, h: w } }).names.size;
  check("tactics: a crowd on a phone drops names without room, a large map keeps them", plan(340) < 5 && plan(340) > 0 && plan(900) === 5);
  const stairs: BoardItem[] = [["s1", 0.5, 0.5], ["s2", 0.53, 0.5], ["s3", 0.8, 0.8]].map(([id, x, y]) => ({ id: String(id), kind: "util", type: "SMOKE", x: Number(x), y: Number(y) }));
  const said = (items: BoardItem[]) => planLabels(items, new Map(stairs.map((s) => [s.id, "Stairs"])), { size: 360, ui: 1, unitPx: 0.07, visible: { x: 0, y: 0, w: 360, h: 360 } }).callouts;
  check("tactics: smokes next to each other say their place once, one with a player under it says it above", said(stairs).size === 2 && said(stairs).get("s3")![1] > 0 && said([...stairs, player("a", 0.8, 0.86)]).get("s3")![1] < 0);
  const edge = planLabels([player("a", 0.99, 0.5, "Zoob1119"), player("b", 0.9, 0.5, "daMAGE")], new Map(), { size: 340, ui: 1, unitPx: 0.07, visible: { x: 0, y: 0, w: 340, h: 340 } }).names.get("a");
  check("tactics: a name at the edge moves back onto the screen", !edge || edge[0] < 0);
}

/** A played round: steps, clocks, ways as they were run. */
function played(check: Check) {
  const mirage = getMapConfig("de_mirage")!;
  const round = {
    matchId: "m1", round: 14, side: "T" as const, tick: 9000.4, hitS: 40, plantS: 48, plantAt: [-400, -2000] as [number, number], duels: [],
    positions: [{ steamId: "1", place: "Ramp", x: 0, y: -1500 }],
    paths: [{ steamId: "1", path: [], onSite: true, points: [[1200, -500, 0], [600, -1500, 12], [0, -1700, 30], [-400, -2000, 42]] as Array<[number, number, number]> }],
    thrown: [
      { type: "SMOKE", place: "CT", s: 30, by: "1", from: null, x: -1500, y: -2000, fx: 200, fy: -1600 },
      { type: "INCENDIARY", place: "Default", s: 43, by: "9", from: null, x: -600, y: -2100 },
    ],
  };
  const names = { start: "Start", setup: "Ustawienie", default: "Default", fake: "Fake", hit: "Wejście", site: "Na bombsicie", plant: "Plant" };
  const detail: PlayedRound = {
    tracks: new Map([["1", Array.from({ length: 121 }, (_, i): [number, number, number] => [1200 - i * 14, -500 - i * 12, i / 2])]]),
    throws: [{ type: "SMOKE", by: "1", s: 28.3, air: 3.4, x: -1500, y: -2000, from: [200, -1600] }, { type: "INCENDIARY", by: "9", s: 41, x: -600, y: -2100 }],
  };
  for (const [what, tracks] of [["with replay data", detail], ["from the report alone", null]] as const) {
    const board = boardFromPlay(mirage, round, tracks, () => "Kuba", names)!;
    check(`tactics: a round ${what} becomes start, default, hit and plant with the round clock`, board.steps.map((s) => `${s.name} ${clockText(s.clock!)}`).join() === "Start 1:55,Default 1:40,Wejście 1:27,Plant 1:07");
    check(`tactics: a round ${what} is a valid board and knows its replay moment`, parseBoardData(board, "de_mirage") != null && board.source?.round === 14 && board.source.tick === 9000);
    const nades = throwsOf(board.steps, 2);
    check(`tactics: a round ${what} has its grenades in order, with clock, thrower and spot`, nades.map((n) => `${n.type} ${n.by ?? "-"} ${n.from ? "spot" : "-"} ${clockText(n.clock!)}`).join() === "SMOKE p1 spot 1:27,MOLOTOV - - 1:14");
    check(`tactics: a round ${what}: the smoke still stands in the next step without its thrower`, board.steps[3].items.some((i) => i.kind === "util" && i.type === "SMOKE" && !i.by && !i.from && i.clock == null) === (nadeLeft(board.steps, 3, nades[0]) !== 0));
    check(`tactics: a round ${what}: ways start at the player and have a clock per point`, board.steps.some((s) => wayOf(s, "p1")) && board.steps.every((s) => { const w = wayOf(s, "p1"), p = playerIn(s, "p1"); return !w || (p != null && w.points[0].join() === [p.x, p.y].join() && w.clocks?.length === w.points.length && w.clocks.every((c, i) => i === 0 || c <= w.clocks![i - 1])); }));
  }
  const away = (s: number, x: number) => ({ type: "SMOKE", by: "1", s, x, y: 0 });
  const long = { side: "T" as const, hitS: 73, plantS: 90, plantAt: [0, 0] as [number, number] };
  const named = (throws: PlayedRound["throws"]) => phases(long, throws.map((g) => g.s), throws).map((p) => `${p.name} ${p.s}`).join();
  check("tactics: grenades for the other half of the map before the hit are a fake of their own", named([away(58, 2100), away(62, 2300), away(70, 2900), away(78, 500), away(86, 300)]) === "start 0,default 15,fake 58,hit 71,plant 90");
  check("tactics: one stray grenade or a mix of both is not", named([away(58, 2100), away(78, 500), away(86, 300)]) === "start 0,default 15,hit 58,plant 90" && named([away(58, 2100), away(62, 2300), away(70, 500), away(78, 2500)]) === "start 0,default 15,hit 58,plant 90");
  check("tactics: a quick hit has no default, a late plant gets the fight for the site", phases({ side: "T", hitS: 12, plantS: 20 }, [3]).map((p) => p.name).join() === "hit,plant" && phases({ side: "T", hitS: 50, plantS: 90 }, []).map((p) => p.name).join() === "start,default,hit,site,plant" && phases({ side: "CT", hitS: 50, plantS: null }, []).map((p) => p.name).join() === "start,setup");
  const peek: Array<[number, number, number]> = [[0.1, 0.1, 0], [0.2, 0.1, 1], [0.24, 0.1, 2], [0.2, 0.1, 3], [0.23, 0.1, 4], [0.2, 0.1, 5], [0.2, 0.3, 7]];
  const run = cleanRun(peek);
  check("tactics: peeks from a spot are standing there, and he leaves when he really left", run.map((p) => p.join("/")).join() === "0.1/0.1/0,0.2/0.1/1,0.2/0.1/5,0.2/0.3/7");
}

/** Ways next to each other, readable from start to tip. */
function ways(check: Check) {
  const items: BoardItem[] = [player("a", 0.1, 0.5), player("b", 0.1, 0.56), player("c", 0.9, 0.9), way("wa", "a", [0.1, 0.5], [0.3, 0.5], [0.8, 0.5]), way("wb", "b", [0.1, 0.56], [0.3, 0.5], [0.8, 0.5]), way("wc", "c", [0.9, 0.9], [0.9, 0.7])];
  const size = 700;
  const all = layWays(items, { size, cut });
  const [a, b, c] = ["a", "b", "c"].map((id) => all.get(id)!);
  const gap = (p: XY, line: XY[]) => Math.min(...line.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1]))) * size;
  const middle = a.points.filter(([x]) => x > 0.4 && x < 0.74);
  check("tactics: two ways in one corridor run side by side", middle.length > 10 && middle.every((p) => gap(p, b.points) > 5));
  check("tactics: their tips have room for a number each", gap(a.points.at(-1)!, [b.points.at(-1)!]) > 16 && a.far && b.far);
  check("tactics: a way starts at its player and stays near where it was drawn", ([[a, 0.5], [b, 0.56]] as const).every(([w, y]) => Math.hypot(w.points[0][0] - 0.1, w.points[0][1] - y) < 1e-6) && a.points.every(([, y]) => Math.abs(y - 0.5) * size < 14));
  check("tactics: a way on its own is not touched", c.points.every(([x]) => Math.abs(x - 0.9) < 1e-6) && Math.abs(c.points.at(-1)![1] - 0.7) < 1e-6);
  const nuke = getMapConfig("de_nuke")!;
  const box = nuke.lower!.box!;
  const below: XY = [(box.x + box.w / 2) / 1024, (box.y + box.h / 2) / 1024];
  const above: XY = [0.5, 0.2];
  const down = layWays([player("a", 0.45, 0.2), way("w", "a", [0.45, 0.2], above, below, [below[0] + 0.05, below[1]])], { size, cut: floorCut(nuke) }).get("a")!;
  check("tactics: a way to the other floor is not drawn across the picture", down.cuts.size === 1 && down.points.every((p, i) => i === 0 || down.cuts.has(i) || Math.hypot(p[0] - down.points[i - 1][0], p[1] - down.points[i - 1][1]) * size < 20));
  check("tactics: and nobody walks between the floors", Array.from({ length: 50 }, (_, k) => onWay(down, k / 49)).every((p) => gap(p, down.points) < 20));
  const timed: BoardArrow = { ...way("w", "a", [0, 0], [0.5, 0], [0.5, 0], [1, 0]), clocks: [100, 90, 60, 50] };
  const w = layWays([player("a", 0, 0), timed], { size, cut }).get("a")!;
  const far = earlyShares([timed], new Map([["a", w]]), { from: 100, to: 50 });
  check("tactics: what was walked long before the end of a long step steps back", far.get("a")?.toFixed(2) === "0.50" && earlyShares([timed], new Map([["a", w]]), { from: 75, to: 50 }).size === 0);
  check("tactics: a player waits where he waited", [100, 95, 80, 60, 55, 40].map((clock) => shareAt(timed, w, clock)!.toFixed(2)).join() === "0.00,0.25,0.50,0.50,0.75,1.00" && shareAt(way("w", "a", [0, 0], [1, 0]), w, 90) === null);
}

function labels(check: Check) {
  const o = { size: 360, ui: 1, unitPx: 0.07, visible: { x: 0, y: 0, w: 360, h: 360 } };
  // Arrows to the right and to the left of him: the name goes above or below.
  const between = planLabels([player("a", 0.5, 0.5, "longnick10"), way("w", "a", [0.5, 0.5], [0.95, 0.5]), way("v", "z", [0.05, 0.51], [0.47, 0.51])], new Map(), o).names.get("a")!;
  check("tactics: a name stays off the whole arrow, not only its tip", Math.abs(between[1]) > 15);
  const smoke = (id: string, x: number, y: number): BoardItem => ({ id, kind: "util", type: "SMOKE", x, y });
  const crossed = planLabels([smoke("s", 0.5, 0.5), way("w", "a", [0.2, 0.56], [0.8, 0.56])], new Map([["s", "Con"]]), o).callouts;
  check("tactics: no callout on an arrow, it goes to the other side of the smoke", crossed.get("s")![1] < 0 && planLabels([smoke("s", 0.5, 0.5)], new Map([["s", "Con"]]), o).callouts.has("s"));
  const walled = planLabels([smoke("site", 0.5, 0.5), way("w", "a", [0.2, 0.56], [0.8, 0.56]), way("v", "b", [0.2, 0.44], [0.8, 0.44])], new Map([["site", "0:38 CT"]]), o).callouts.get("site")!;
  check("tactics: between two ways it stands next to the smoke", Math.abs(walled[0]) > 20 && walled[1] === 0);
  const listed = planLabels([player("a", 0.5, 0.5, "longnick10"), smoke("s", 0.5, 0.58)], new Map([["s", "Window"]]), { ...o, names: false });
  check("tactics: with a list next to the map only places are written on it", listed.names.size === 0 && listed.callouts.has("s"));
  const pile: BoardItem[] = [{ id: "f", kind: "util", type: "FLASH", x: 0.5, y: 0.5 }, { id: "h", kind: "util", type: "HE", x: 0.52, y: 0.5 }, smoke("s1", 0.2, 0.2), smoke("s2", 0.2, 0.21), smoke("s3", 0.8, 0.8)];
  const { marks } = planLabels(pile, new Map(), o);
  check("tactics: grenades on top of each other share one mark", marks.get("f")?.text === "F+HE" && marks.get("h")?.text === "" && Math.round(marks.get("f")!.at[0]) === 184 && marks.get("s1")?.text === "S×2" && !marks.has("s3"));

  const older = planLabels([smoke("new", 0.2, 0.2), smoke("old", 0.2, 0.21), smoke("alone", 0.8, 0.8)], new Map(), { ...o, thrown: new Set(["new"]) }).marks;
  check("tactics: what is left of an older smoke is not counted with a new one", !older.has("new") && older.get("old")?.text === "" && !older.has("alone"));
  const c4 = (x: number): BoardItem => ({ id: "c4", kind: "text", color: "white", text: "C4", x, y: 0.5 });
  const bomb = (x: number) => planLabels([player("a", 0.5, 0.5), c4(x)], new Map(), o).bomb.get("c4")!;
  check("tactics: the bomb makes room for the player on it", Math.abs(bomb(0.5)[0]) > 15 && bomb(0.8).join() === "0,0");

  const crowd: BoardItem[] = [...[0, 1, 2, 3, 4].map((i) => player(`p${i}`, 0.5 + (i > 2 ? 0.01 : 0), 0.5)), way("w0", "p0", [0.5, 0.5], [0.7, 0.7]), player("far", 0.9, 0.9)];
  const gap = tokenGap(360);
  const apart = spreadTokens(crowd, gap);
  const spots = apart.flatMap((i): XY[] => (i.kind === "player" ? [[i.x, i.y]] : []));
  check("tactics: tokens on one spot stand next to each other, their arrow starts at them", spots.every((a, i) => spots.every((b, k) => k <= i || Math.hypot(a[0] - b[0], a[1] - b[1]) > gap * 0.9)) && wayOf({ name: "", items: apart }, "p0")!.points[0].join() === spots[0].join() && spots.slice(0, 5).every(([x, y]) => Math.hypot(x - 0.5, y - 0.5) < 2 * gap));
  check("tactics: tokens with room are not moved", spots[5].join() === "0.9,0.9" && spreadTokens([crowd[0], crowd[6]], gap).every((i, n) => i === [crowd[0], crowd[6]][n]));
}

function axis(check: Check) {
  const dots = axisDots([{ x: 60, type: "FLASH" }, { x: 20, type: "SMOKE" }, { x: 23, type: "SMOKE" }, { x: 26, type: "FLASH" }], { from: 0, to: 100 });
  check("axis: grenades that would touch are one mark with a number, of no kind when mixed", dots.map((d) => `${d.n}${d.type}`).join() === "3null,1FLASH");
  check("axis: two of one kind keep it", axisDots([{ x: 20, type: "SMOKE" }, { x: 22, type: "SMOKE" }], { from: 0, to: 100 })[0].type === "SMOKE");
  const edge = axisDots([{ x: -5, type: "HE" }, { x: 99, type: "HE" }], { from: 6, to: 90 });
  check("axis: a grenade never lies on a step's own dot", edge[0].x === 10 && edge[1].x === 86);
}

function camera(check: Check) {
  const config = getMapConfig("de_mirage")!;
  const box = { w: 360, h: 436 };
  const fit = fitSize(config, box.w, box.h);
  const step: BoardStep = { name: "", items: [player("a", 0.5, 0.4), player("lurk", 0.98, 0.88), way("w", "a", [0.5, 0.4], [0.4, 0.55]), { id: "s", kind: "util", type: "SMOKE", x: 0.38, y: 0.5, by: "a" }] };
  const view = closeUp([step], 0, "T", fit, box.w, box.h);
  const g = placeMap(config, fit, box, view);
  const seen = ([x, y]: XY) => x * g.size + g.ox >= 39 && x * g.size + g.ox <= box.w - 39 && y * g.size + g.oy >= 39 && y * g.size + g.oy <= box.h - 39;
  check("tactics: a phone opens a step on its action, with room for names", view.zoom > 1.8 && ([[0.5, 0.4], [0.4, 0.55], [0.38, 0.5]] as XY[]).every(seen));
  const near = closeUp([{ ...step, items: step.items.map((i) => (i.id === "lurk" ? player("lurk", 0.6, 0.7) : i)) }], 0, "T", fit, box.w, box.h);
  const n = placeMap(config, fit, box, near);
  check("tactics: a teammate nearby stays in the picture", near.zoom > 1.2 && 0.7 * n.size + n.oy < box.h - 30 && 0.6 * n.size + n.ox < box.w - 30);
  check("tactics: a step without action shows the whole map", closeUp([{ name: "", items: [player("a", 0.5, 0.4)] }], 0, "T", fit, box.w, box.h) === WHOLE && closeUp([], 0, null, fit, box.w, box.h) === WHOLE);
  const wide: BoardStep = { name: "", items: [way("w", "a", [0.05, 0.4], [0.95, 0.5])] };
  check("tactics: an action across the map shows the whole map", closeUp([wide], 0, null, fit, box.w, box.h) === WHOLE);
  check("tactics: the camera ends where the next step opens", between(view, WHOLE, 0).zoom === view.zoom && Math.abs(between(view, WHOLE, 1).zoom - 1) < 1e-9 && Math.abs(between(WHOLE, view, 1).cx - view.cx) < 1e-9);
}

function size(check: Check) {
  const wave = Array.from({ length: 600 }, (_, i): XY => [i / 600, 0.5 + 0.2 * Math.sin(i / 40)]);
  const thin = simplifyStroke(wave);
  const off = Math.max(...wave.map(([x, y]) => Math.min(...thin.slice(1).map((b, i) => { const a = thin[i]; const k = Math.min(1, Math.max(0, ((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / ((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1))); return Math.hypot(x - a[0] - k * (b[0] - a[0]), y - a[1] - k * (b[1] - a[1])); }))));
  check("tactics: a stroke keeps its shape with a fraction of the points", thin.length < 60 && off < 0.003 && thin[0][0] === 0);
  const scribble = Array.from({ length: 4000 }, (_, i): XY => [(i * 7919) % 1000 / 1000, (i * 104729) % 1000 / 1000]);
  check("tactics: even a scribble stays under the point limit", simplifyStroke(scribble).length <= MAX_POINTS);

  const line = (id: string, n: number): BoardItem => ({ id, kind: "line", color: "lime", points: Array.from({ length: MAX_POINTS }, (_, i) => [Math.round(i * 80) / 10_000, Math.round(5000 + 60 * Math.sin(i / 3 + n)) / 10_000]) });
  const heavy = (steps: number, lines: number): BoardData => ({ v: 2, steps: Array.from({ length: steps }, (_, s) => ({ name: "", items: Array.from({ length: lines }, (_, i) => line(`l${s}_${i}`, i)) })) });
  const big = heavy(6, 8);
  const fitted = fitBoard(big);
  check("tactics: a board over the limit gets coarser lines instead of being refused", boardBytes(big) > MAX_BOARD_BYTES && !!fitted && boardBytes(fitted) <= MAX_BOARD_BYTES && fitted.steps.every((s) => s.items.length === 8) && parseBoardData(fitted, "de_mirage") != null);
  const small = heavy(1, 1);
  check("tactics: a board that fits is not touched", fitBoard(small) === small);
  const hopeless: BoardData = { v: 2, steps: Array.from({ length: MAX_STEPS }, () => ({ name: "", note: "ż".repeat(400), items: Array.from({ length: MAX_ITEMS }, (_, i) => player(`p${i}`, 0.1234, 0.5678, "Aposthrophe")) })) };
  check("tactics: too much for any line trimming is said before it is lost", fitBoard(hopeless) === null);
}

/** The saver with sends answered by hand. The waits are 0 or endless, so only the order of calls matters. */
function setup(wait: number) {
  const sent: Array<{ doc: string; base: string; answer: (r: SendResult<string>) => Promise<void> }> = [];
  const states: SaveState[] = [];
  const saver = new BoardSaver<string>({
    base: "v0", idle: wait, gap: wait, retry: 1e6,
    send: (doc, base) => new Promise((done) => sent.push({ doc, base, answer: async (r) => { done(r); for (let i = 0; i < 5; i++) await Promise.resolve(); } })),
    onState: (s) => states.push(s),
  });
  return { saver, sent, states };
}

/** Awaited by the runner through `tacticsSaver`; `run` only checks what is known at once. */
function saver(check: Check) {
  const a = setup(0);
  a.saver.change("1");
  a.saver.change("2");
  check("tactics: a change during a save waits for it", a.sent.length === 1 && a.sent[0].base === "v0" && a.saver.state === "saving");
  const b = setup(1e6);
  b.saver.change("1");
  check("tactics: typing is not sent at every key", b.sent.length === 0 && b.saver.state === "saving");
  b.saver.flush();
  check("tactics: leaving sends at once", b.sent.length === 1);
  b.saver.accept("v9");
}

export async function runSaver(check: Check) {
  const a = setup(0);
  a.saver.change("1");
  a.saver.change("2");
  a.saver.change("3");
  await a.sent[0].answer({ kind: "ok", updatedAt: "v1" });
  check("tactics: the next save carries the last change on top of the stored version", a.sent.length === 2 && a.sent[1].doc === "3" && a.sent[1].base === "v1" && a.saver.state === "saving" && !a.states.includes("saved"));
  await a.sent[1].answer({ kind: "ok", updatedAt: "v2" });
  check("tactics: saved only when nothing is left", a.saver.state === "saved" && a.sent.length === 2);

  a.saver.change("4");
  await a.sent[2].answer({ kind: "conflict", theirs: "X", updatedAt: "v7" });
  a.saver.change("5");
  a.saver.flush();
  check("tactics: nothing is sent during a conflict", a.saver.state === "conflict" && a.sent.length === 3 && a.saver.theirs?.doc === "X");
  a.saver.accept("v7");
  a.saver.change("6");
  check("tactics: after taking the newer version saves build on it", a.sent[3]?.base === "v7" && a.sent[3].doc === "6");
  await a.sent[3].answer({ kind: "error" });
  check("tactics: a failed save is kept", a.saver.state === "error");
  a.saver.flush();
  check("tactics: and sent again on demand", a.sent[4]?.doc === "6" && a.sent[4].base === "v7");
  await a.sent[4].answer({ kind: "gone" });
  a.saver.change("7");
  check("tactics: a removed board stops saving", a.saver.state === "gone" && a.sent.length === 5);
}
