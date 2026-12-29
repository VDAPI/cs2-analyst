/**
 * The team engine on rounds seen in real demos, reduced to five routes of
 * callouts: which bombsite a round was about, what the play was, who had the
 * AWP. Run by `npm run test:team`.
 */
import { analyzeRival, versusFull, type AntiStratGrenade, type AntiStratMatch, type AntiStratMapContext, type RoundBreakdown } from "../../src/lib/team/antistrat";
import { ctSpotOf, ctZoneOf, ctZoneOrder, mapLanes, placeKey, registerMapLanes, shortPlace, sideOfPlace } from "../../src/lib/team/map-lanes";
import { deriveLanes } from "../../src/lib/team/map-lanes-derive";
import { cellAreas, undrawnAreas } from "../../src/lib/team/board-places";
import { landingPlace } from "../../src/lib/team/landing";
import { evenAtPlant, lossReason } from "../../src/lib/team/loss-reason";
import { commonPlay, groupName, groupPaces, nadeUse, playGroups, playKey, playName, playOf, setupSpots, setupZones } from "../../src/lib/team/plays";
import { zoneProposals } from "../../src/lib/team/zone-proposals";
import { insidePolygon } from "../../src/lib/team/zones";
import { MAP_CONFIGS } from "../../src/lib/utils/maps";
import { createT } from "../../src/lib/i18n/translate";
import { humanizePlace, placeLookup, PLACE_CELL, type PlaceCell } from "../../src/lib/analysis/places";
import cellData from "../fixtures/callout-cells.json";
import infernoCells from "../fixtures/inferno-cells.json";

const TICK = 64;
const START = 10_000;
const FREEZE = 5;
const US = ["a", "b", "c", "d", "e"];
const THEM = ["v", "w", "x", "y", "z"];

/** "10 Ramp" = in Ramp from the tenth second on; "50 †" = dead from then on. */
type Route = string;

interface Scene {
  map: string;
  side?: "T" | "CT";
  /** Five routes, ours. */
  routes: Route[];
  plant?: { s: number; site: "A" | "B" };
  end?: number;
  won?: boolean;
  /** Seconds at which one of theirs dies. */
  theirDeaths?: number[];
  grenades?: Array<[s: number, type: string, place: string]>;
  equip?: number[];
  /** Where theirs stand all round, and what each of them has on. */
  theirs?: string[];
  theirEquip?: number;
  awpUse?: AntiStratMatch["awpUse"];
  round?: number;
}

/** One analysed round. Every callout is a point of its own, so a position has exactly the name the route says. */
export function play(scene: Scene): RoundBreakdown {
  const places: string[] = [];
  const at = (place: string) => {
    if (!places.includes(place)) places.push(place);
    return places.indexOf(place) * 1000;
  };
  const place = (p: { x: number }) => places[Math.round(p.x / 1000)] ?? null;
  const side = scene.side ?? "T";
  const routes = scene.routes.map((r) => r.split(", ").map((step): [number, string] => [Number(step.split(" ")[0]), step.slice(step.indexOf(" ") + 1)]));
  const end = scene.end ?? 100;
  const tick = (s: number) => START + (FREEZE + s) * TICK;
  const where = (route: Array<[number, string]>, s: number) => route.filter(([from], i) => i === 0 || from <= s).at(-1)![1];
  const frames = Array.from({ length: end + FREEZE + 1 }, (_, i) => {
    const s = i - FREEZE;
    return {
      tick: tick(s),
      players: [
        ...routes.map((route, k) => {
          const here = where(route, s);
          return { steamId: US[k], team: side, x: here === "†" ? 0 : at(here), y: k * 40, z: 0, velX: s >= 0 ? 200 : 0, velY: 0, isAlive: here !== "†" };
        }),
        ...(scene.theirs ?? []).map((here, k) => ({ steamId: THEM[k], team: side === "T" ? ("CT" as const) : ("T" as const), x: at(here), y: k * 40, z: 0, velX: 0, velY: 0, isAlive: !(scene.theirDeaths ?? []).some((d, i) => THEM[4 - i] === THEM[k] && d <= s) })),
      ],
    };
  });
  const kill = (s: number, victim: string, attacker: string) => ({ tick: tick(s), roundNumber: scene.round ?? 5, attackerSteamId: attacker, victimSteamId: victim, attackerPosX: 0, attackerPosY: 0, attackerPosZ: 0, victimPosX: 0, victimPosY: 0, victimPosZ: 0, weapon: "ak47" });
  const deaths = routes.flatMap((route, k) => route.filter(([, p]) => p === "†").map(([s]) => kill(s, US[k], THEM[0])));
  const won = scene.won ?? false;
  const winner = won ? side : side === "T" ? ("CT" as const) : ("T" as const);
  const grenades: AntiStratGrenade[] = (scene.grenades ?? []).map(([s, type, p]) => ({ roundNumber: scene.round ?? 5, tick: tick(s), throwerSteamId: "a", type, landX: at(p), landY: 0, landZ: 0 }));
  const match: AntiStratMatch = {
    matchId: "m",
    map: scene.map,
    date: "2026-12-23T00:00:00Z",
    tickRate: TICK,
    scoreCT: 0,
    scoreT: 0,
    rivalSide: side,
    rounds: [{ number: scene.round ?? 5, startTick: START, endTick: tick(end), winner, winReason: "ELIMINATION", ctScore: 0, tScore: 0, frames }],
    kills: [...deaths, ...(scene.theirDeaths ?? []).map((s, i) => kill(s, THEM[4 - i], "a"))].sort((x, y) => x.tick - y.tick),
    bombs: scene.plant ? [{ tick: tick(scene.plant.s), roundNumber: scene.round ?? 5, type: "PLANTED", playerSteamId: "a", posX: at(`Bombsite ${scene.plant.site}`), posY: 0, posZ: 0, site: scene.plant.site }] : [],
    grenades,
    economy: [...US.map((steamId, i) => ({ steamId, equipValue: scene.equip?.[i] ?? 5000 })), ...THEM.map((steamId) => ({ steamId, equipValue: scene.theirEquip ?? 5000 }))].map((e) => ({ ...e, roundNumber: scene.round ?? 5, money: 0 })),
    players: [...US.map((steamId) => ({ steamId, team: side })), ...THEM.map((steamId) => ({ steamId, team: side === "T" ? ("CT" as const) : ("T" as const) }))].map((p) => ({ ...p, name: p.steamId, kills: 0, deaths: 0, adr: 0, hltvRating: 1, firstKills: 0, firstDeaths: 0 })),
    ...(scene.awpUse ? { awpUse: scene.awpUse } : {}),
  };
  const ctx: AntiStratMapContext = { sites: {}, place, ctSpot: (p) => ctSpotOf(scene.map, p), side: (p) => sideOfPlace(scene.map, p) };
  return analyzeRival({ rival: US, matches: [match], maps: { [scene.map]: ctx } }).rounds[0];
}

const nuke = (routes: Route[], over: Partial<Scene> = {}) => play({ map: "de_nuke", routes, ...over });
const inferno = (routes: Route[], over: Partial<Scene> = {}) => play({ map: "de_inferno", routes, ...over });
const t = createT("pl");

/** "Split A: Vents 2, Mini 1": the play as a coach would write it down. */
const told = (map: string, r: RoundBreakdown) => {
  const p = playOf(map, r);
  return `${playName(t, p)}: ${p.lanes.map((l) => `${l.lane} ${l.ids.length}`).join(", ")}`;
};
const setup = (map: string, places: string[]) =>
  setupZones(map, { positions: places.map((place, i) => ({ steamId: US[i], place, x: undefined, y: undefined })) as never })
    .map((z) => `${z.ids.length} ${z.zone}`)
    .join(" · ");

export function run(check: (label: string, ok: boolean) => void) {
  // ── Which bombsite the round was about.
  {
    // Three die on the way to B, the last one alive walks over and plants on A.
    const lastMan = nuke(["0 Outside, 20 Secret, 70 Observation, 82 †", "0 Outside, 20 Secret, 90 Vents, 100 Bombsite A", "0 Silo, 14 †", "0 Outside, 25 Secret, 70 Decon, 87 †", "0 Lobby, 50 Trophy, 66 †"], { plant: { s: 107, site: "A" }, end: 130, theirDeaths: [16, 54] });
    check("aim: the last one alive planting on A doesn't make it an A round", lastMan.aim === "B" && lastMan.plantSite === "A");
    check("alive at the plant, both sides", lastMan.aliveAtPlant?.ours === 1 && lastMan.aliveAtPlant.theirs === 3);
    const died = nuke(["0 Outside, 40 Secret, 80 Decon, 97 †", "0 Outside, 60 †", "0 Lobby, 50 Secret, 90 Tunnels, 104 †", "0 Lobby, 80 Control, 85 †", "0 Outside, 40 Secret, 80 Decon, 96 †"], { end: 105 });
    check("aim: a round that died on the way still had a site", died.aim === "B" && died.plantSite === null && died.aliveAtPlant === null);
    const even = nuke(["0 Lobby, 20 Squeaky", "0 Lobby, 20 Hut", "0 Outside, 20 Secret", "0 Outside, 20 Tunnels", "0 Outside"]);
    check("aim: two and two is no direction, one alone neither", even.aim === null && nuke(["0 Lobby, 20 Squeaky", "0 Lobby", "0 Lobby", "0 Lobby", "0 Lobby"]).aim === null);
    check("aim: only for T rounds", play({ map: "de_nuke", side: "CT", routes: ["0 Ramp", "0 Ramp", "0 Heaven", "0 Hut", "0 Outside"] }).aim === null);
    check("sides: mid leads to both on Mirage, Ramp is B on Nuke, Ruins is B on Inferno", sideOfPlace("de_mirage", "Middle") === null && sideOfPlace("de_nuke", "Ramp") === "B" && sideOfPlace("de_nuke", "Outside") === null && sideOfPlace("de_inferno", "Ruins") === "B" && sideOfPlace("de_x", "Bombsite A") === "A");
    check("sides: a team's own key reads the same map", sideOfPlace("de_nuke@team", "Secret") === "B" && placeKey("Hut Roof") === "hutroof");
  }

  // ── Who had the AWP.
  {
    const five = ["0 Ramp", "0 Outside", "0 Heaven", "0 Bombsite A", "0 Hut"];
    const shots = [{ roundNumber: 5, steamId: "c" }, { roundNumber: 5, steamId: "c" }, { roundNumber: 5, steamId: "b" }, { roundNumber: 4, steamId: "d" }, { roundNumber: 5, steamId: "v" }];
    check("AWP: who used it most this round, never an opponent", play({ map: "de_nuke", side: "CT", routes: five, awpUse: shots, equip: [5000, 6400, 6400, 5000, 5000] }).awp === "c");
    check("AWP: picked up during the round is not their AWP", play({ map: "de_nuke", side: "CT", routes: five, awpUse: shots, equip: [5000, 6000, 5100, 5000, 5000] }).awp === "b" && play({ map: "de_nuke", side: "CT", routes: five, awpUse: shots }).awp === null);
    check("AWP: never fired, but nothing else costs that much", play({ map: "de_nuke", side: "CT", routes: five, equip: [5000, 5700, 6600, 5000, 5000] }).awp === "c");
    check("AWP: rifles and full utility are no AWP", play({ map: "de_nuke", side: "CT", routes: five, equip: [5000, 5700, 6000, 5000, 5000] }).awp === null);
  }

  // ── The other team: what they bought and who waited on the bombsite.
  {
    const go = ["0 Banana", "0 Banana", "0 Banana", "0 Banana", "0 Mid"];
    const theirs = ["Bombsite B", "Bombsite B", "Bombsite B", "Arch", "Bombsite A"];
    const r = inferno(go, { theirs, end: 90 });
    check("their buy by the same rules as ours", r.theirBuy === "full" && versusFull(r) && inferno(go, { theirEquip: 1000 }).theirBuy === "eco" && !versusFull(inferno(go, { theirEquip: 3000 })) && inferno(go, { round: 1 }).theirBuy === "pistol");
    check("three on B at 1:15, the dead don't count", r.theirsOnSite?.B === 3 && r.theirsOnSite.A === 1 && inferno(go, { theirs: ["Bombsite A", "Arch", "Bombsite B", "Bombsite B", "Bombsite B"], theirDeaths: [20], end: 90 }).theirsOnSite?.B === 2);
    check("over or planted before 1:15: nothing to count", inferno(go, { theirs, end: 35 }).theirsOnSite === null && inferno(go, { theirs, plant: { s: 30, site: "B" } }).theirsOnSite === null);
    const save = play({ map: "de_inferno", side: "CT", routes: ["0 Banana", "0 Bombsite B", "0 Arch", "0 Pit, 50 †", "0 Apartments, 52 †"], plant: { s: 60, site: "A" }, end: 100, theirDeaths: [103] });
    check("a frag after the bomb went off is no retake", save.retake?.result === "saved" && save.duels.length === 2);
    const fought = play({ map: "de_inferno", side: "CT", routes: ["0 Banana", "0 Bombsite B", "0 Arch", "0 Pit, 50 †", "0 Apartments, 52 †"], plant: { s: 60, site: "A" }, end: 100, theirDeaths: [90] });
    check("one before it is", fought.retake?.result === "lost");
  }

  // ── A grenade has one name and one count.
  {
    const throws = (side: "T" | "CT", list: Array<[number, string, string]>) => play({ map: "de_nuke", side, routes: ["0 Ramp", "0 Ramp", "0 Ramp", "0 Ramp", "0 Ramp"], grenades: list });
    const rounds = [throws("CT", [[12, "SMOKE", "Trophy"], [70, "SMOKE", "Ramp"]]), throws("CT", [[14, "SMOKE", "Ramp"], [18, "SMOKE", "Trophy"], [20, "DECOY", "Ramp"]]), throws("CT", [[10, "HE", "Lobby"]])];
    const [ramp, he] = nadeUse("de_nuke", rounds);
    check("Smoke Ramp: Trophy and Ramp close the same position, counted by round", ramp.type === "SMOKE" && ramp.place === "Ramp" && ramp.n === 2 && ramp.of === 3 && ramp.hits.length === 4 && he.place === "Lobby");
    check("the hour is the first throw's", ramp.s === 14 && ramp.first.map((f) => f.g.s).join() === "12,14" && ramp.by.n === 2);
    check("two at once only when thrown together", nadeUse("de_nuke", [rounds[1]])[0].perRound === 2 && nadeUse("de_nuke", [rounds[0]])[0].perRound === 1);
    check("a T smoke goes by its callout", nadeUse("de_nuke", [throws("T", [[12, "SMOKE", "Trophy"]])])[0].place === "Trophy");
  }

  // ── What the play was: Nuke, where five rounds had five wrong names.
  {
    const same = (label: string, got: string, want: string) => check(got === want ? label : `${label} (got "${got}")`, got === want);
    const ramp = ["0 Lobby, 16 Trophy, 19 Control, 22 Ramp, 29 Bombsite B", "0 Lobby, 21 Trophy, 22 Control, 24 Ramp, 29 Bombsite B", "0 Lobby, 14 Trophy, 18 Control, 20 Ramp, 30 Bombsite B", "0 Lobby, 19 Control, 21 Ramp, 30 Bombsite B", "0 Lobby, 18 Trophy, 22 Ramp, 34 Bombsite B"];
    same("Ramp: five through Lobby and Control are one way in", told("de_nuke", nuke(ramp, { plant: { s: 42, site: "B" } })), "Wejście B: Ramp 5");
    const fake = (grenades: Scene["grenades"], routes = ramp) => playOf("de_nuke", nuke(routes, { plant: { s: 42, site: "B" }, grenades })).fake;
    check("a fake: two grenades on A right before four go in on B", fake([[18, "HE", "Squeaky"], [19, "MOLOTOV", "Bombsite A"]]) === "A");
    check("one grenade, or the ones thrown at the start of a default, are no fake", fake([[18, "HE", "Squeaky"]]) === null && fake([[3, "HE", "Squeaky"], [4, "MOLOTOV", "Bombsite A"]]) === null);
    check("two men over there is no fake but a split team", fake([[18, "HE", "Squeaky"], [19, "MOLOTOV", "Bombsite A"]], [...ramp.slice(0, 3), "0 Lobby, 15 Squeaky", "0 Lobby, 15 Hut"]) === null);
    const vents = nuke(["0 Outside, 34 †", "0 Lobby, 15 Squeaky, 27 Bombsite A, 30 †", "0 Lobby, 19 Outside, 38 Secret, 41 Tunnels, 53 Vents, 72 Bombsite A", "0 Outside, 37 Secret, 41 Tunnels, 74 Vents, 79 Bombsite A", "0 Lobby, 16 Outside, 60 Mini, 71 Bombsite A"], { plant: { s: 85, site: "A" }, end: 116 });
    same("who died in the first fight 40 s earlier is no part of the hit", told("de_nuke", vents), "Default → Split A: Vents 2, Mini 1");
    const lone = nuke(["0 Outside, 12 Silo, 39 †", "0 Outside, 53 Roof, 62 Lobby, 67 Hut, 68 Bombsite A, 73 †", "0 Lobby, 33 Trophy, 42 Control, 44 Ramp, 45 †", "0 Lobby, 41 Trophy, 43 Control, 46 Ramp, 56 Control, 61 †", "0 Lobby, 15 Trophy, 42 Control, 54 Trophy, 55 †"], { plant: { s: 71, site: "A" }, end: 97 });
    same("three die on Ramp, the last one plants on A: a failed B, no split of Hut and Ramp", told("de_nuke", lone), "B: bez wejścia: Ramp 3");
    check("that plant is no hit, but it is a plant", lone.site === null && lone.hitS === null && lone.plantSite === "A" && lone.plantS === 71);
    const lobby = nuke(["0 Outside, 33 Lobby, 54 Hut, 55 Bombsite A", "0 Lobby, 10 Trophy, 21 Lobby, 40 Roof, 52 Lobby, 55 Hut, 57 Bombsite A", "0 Lobby, 14 Trophy, 20 Lobby, 51 Hut, 55 Bombsite A", "0 Outside, 57 Lobby, 60 Hut, 62 Bombsite A", "0 Lobby, 53 Squeaky"], { plant: { s: 69, site: "A" } });
    same("Hut and Squeaky are two doors of Lobby", told("de_nuke", lobby), "Wejście A: Lobby 5");
    const failed = nuke(["0 Outside, 28 Secret, 42 Tunnels, 61 Decon, 63 †", "0 Lobby, 46 Trophy, 61 Control, 65 †", "0 Outside, 40 Secret, 45 Tunnels, 62 Decon, 64 †", "0 Lobby, 28 Trophy, 55 Control, 68 †", "0 Lobby, 30 Trophy, 49 Control, 57 †"], { end: 68 });
    same("nobody reached the bombsite: still the way they went", told("de_nuke", failed), "Split B: bez wejścia: Ramp 3, Secret 2");
    const reached = nuke(["0 Outside, 28 Secret, 42 Tunnels, 61 Decon, 63 Bombsite B", "0 Lobby, 46 Trophy, 58 Control, 60 Ramp, 63 Bombsite B", "0 Outside, 40 Secret, 45 Tunnels, 62 Bombsite B", "0 Lobby, 28 Trophy, 55 Control, 60 Ramp, 64 Bombsite B", "0 Lobby, 30 Trophy, 49 Control, 57 †"], { plant: { s: 66, site: "B" }, end: 90 });
    check("the same play with and without the hit has one key", playKey(playOf("de_nuke", reached)) === playKey(playOf("de_nuke", failed)));
    const both = [playOf("de_nuke", failed), playOf("de_nuke", reached), playOf("de_nuke", reached)];
    check("a group is named after most of its rounds, never the failed ones", commonPlay(both).kind === "split" && commonPlay([both[0], both[0], both[1]]).kind === "split" && commonPlay([both[0]]).kind === "none");
  }

  // ── Inferno: ways in, and no mid to hold.
  {
    const same = (label: string, got: string, want: string) => check(got === want ? label : `${label} (got "${got}")`, got === want);
    const banana = (from: number, bySite: number, end = 110) => inferno([`0 Middle, 9 Banana, ${bySite} Bombsite B`, `0 T Ramp, ${from} Banana, ${bySite} Bombsite B`, `0 T Ramp, ${from + 2} Banana, ${bySite + 1} Bombsite B`, `0 Second Mid, 14 Apartments, 30 Middle, ${from + 8} Banana`, `0 T Ramp, ${from + 1} Banana, ${from + 6} †`], { plant: { s: bySite + 10, site: "B" }, end });
    const early = playOf("de_inferno", banana(20, 42));
    const late = playOf("de_inferno", banana(40, 94, 140));
    check("Banana early and late is one play", early.lanes.map((l) => l.lane).join() === "Banana" && playKey(early) === playKey(late));
    const groups = playGroups("de_inferno", [banana(20, 42), banana(40, 94, 140), banana(41, 95, 141), inferno(["0 Banana, 70 †", "0 Banana, 72 †", "0 Banana, 74 †", "0 Middle", "0 Middle"], { end: 80 })]);
    check("a group is called by its way in, how each round went is counted beside it", groups.length === 1 && groupName(t, groups[0]) === "B przez Banana" && groupPaces(t, groups[0]) === "bez defaultu 1 · po defaulcie 2 · nie weszli 1" && groups[0].paces.map((p) => p.rounds.length).join() === "1,2,1");
    // Two on Banana, two through Arch and CT, no plant, time ran out.
    const round10 = inferno(["0 Middle, 75 Top of Mid, 88 Arch, 96 CT Spawn", "0 Banana, 59 Middle, 75 Top of Mid, 84 Arch, 90 CT Spawn, 105 Ruins, 112 Bombsite B", "0 Middle, 74 Top of Mid, 82 †", "0 T Ramp, 24 Banana, 88 Bombsite B, 97 †", "0 T Ramp, 33 Banana, 58 Middle, 77 Banana, 103 Bombsite B, 107 †"], { end: 115 });
    same("coming round through Arch and CT Spawn is a way into B", told("de_inferno", round10), "Split B: bez wejścia: CT 2, Banana 2");
    check("CT Spawn itself says nothing about the bombsite", sideOfPlace("de_inferno", "CT Spawn") === null);
    same("two through Apps, two through mid: a real split", told("de_inferno", inferno(["0 Second Mid, 15 Apartments, 41 Balcony, 60 Bombsite A", "0 Middle, 24 Top of Mid, 30 †", "0 Second Mid, 15 Apartments, 27 Top of Mid, 28 †", "0 Middle, 40 Top of Mid, 55 Arch, 62 Bombsite A", "0 Middle, 33 Top of Mid, 49 Second Mid, 51 Apartments, 58 Balcony, 61 Bombsite A"], { plant: { s: 67, site: "A" } })), "Split A: Apps 2, Mid 1");
    same("Short and Arch both come from mid", told("de_inferno", inferno(["0 Middle, 77 Top of Mid, 91 Bombsite A", "0 Middle, 59 Top of Mid, 79 Arch, 95 Bombsite A", "0 Middle, 72 Top of Mid, 75 †", "0 Middle, 68 Top of Mid, 84 Quad, 90 Bombsite A", "0 Middle, 77 Top of Mid, 93 Quad, 95 Bombsite A"], { end: 113 })), "Default → Wejście A: Mid 4");
    same("CT: three on A, two on B", setup("de_inferno", ["Top of Mid", "Bombsite B", "Balcony", "Bombsite B", "Quad"]), "3 A · 2 B");
    same("CT: Banana is B, Arch and Apps are A", setup("de_inferno", ["Ruins", "Balcony", "Banana", "Arch", "Banana"]), "2 A · 3 B");
    check("CT Spawn on Inferno belongs to A, never to a mid", setup("de_inferno", ["CT Spawn", "Bombsite B", "Bombsite A", "Bombsite B", "Arch"]) === "3 A · 2 B");
    check("short names: CT, Top Mid, Alt mid, Apps", ["Ruins", "Top of Mid", "Second Mid", "Apartments", "Bombsite B", "Banana"].map((p) => shortPlace("de_inferno", p)).join() === "CT,Top Mid,Alt mid,Apps,B,Banana");
    check("Mirage keeps its own words", shortPlace("de_mirage", "Apartments") === "B Apps" && shortPlace("de_overpass", "Top of Mid") === "Top Mid");
  }

  // ── CT setups by where they stand.
  {
    check("Nuke: Outside and Ramp, never mid", setup("de_nuke", ["Outside", "Catwalk", "Bombsite A", "Ramp", "Bombsite A"]) === "2 A · 2 Outside · 1 Ramp");
    check("Nuke pistol: two on Ramp", setup("de_nuke", ["Ramp", "Ramp", "Catwalk", "Bombsite A", "Hut"]) === "2 A · 1 Outside · 2 Ramp");
    check("Mirage still has a mid", setup("de_mirage", ["Bombsite B", "Connector", "Snipers Nest", "Stairs", "Bombsite A"]) === "2 A · 2 Mid · 1 B");
    check("a map nobody described: what the callout says", setup("de_unknown", ["Bombsite A", "Pit", "Bombsite B", "Bombsite B", "Pit"]).startsWith("1 A · 2 B"));
    // Vents: a hole over A, a room behind B.
    check("Nuke Vents: A at the top, B at the bottom, unknown without a floor", ctZoneOf("de_nuke", "Vents", "upper")?.name === "A" && ctZoneOf("de_nuke", "Vents", "lower")?.name === "B" && sideOfPlace("de_nuke", "Vents") === null);
    const zones = new Set(["de_mirage", "de_nuke", "de_inferno", "de_dust2", "de_ancient", "de_anubis", "de_cache"].flatMap((map) => zoneProposals(map).filter((p) => p.ctSpot && !describes(map, p.ctSpot)).map((p) => `${map} ${p.ctSpot}`)));
    check(`every CT position of the proposals is in a part of the map (missing: ${[...zones].join()})`, zones.size === 0);
    const spots = setupSpots("de_inferno", { positions: [{ steamId: "a", place: "Banana" }, { steamId: "b", place: "Ruins" }] } as never);
    check("positions stay one step finer than parts", spots.map((s) => s.spot).join() === "Banana,B");
  }

  // ── One truth: the tables say what the zone proposals say.
  {
    type Packed = { places: string[]; cells: number[][] };
    const packed = cellData as Record<string, Packed>;
    // callout-cells.json keeps [cx, cy, place, count, 1 = the lower floor]; the Inferno file [cx, cy, cz, place, count].
    const flat = (d: Packed): PlaceCell[] => d.cells.map(([cx, cy, place, count, low]) => ({ cx, cy, cz: low ? -6 : -2, place: d.places[place], count }));
    const inferno3d: PlaceCell[] = (infernoCells as Packed).cells.map(([cx, cy, cz, place, count]) => ({ cx, cy, cz, place: infernoCells.places[place], count }));
    const named = (groups: Array<{ name: string; places: string[] }>, key: string) => groups.find((g) => g.places.includes(key))?.name ?? "";
    // The balcony hangs over Pit: on a grid 128 units high the two share cells.
    const known = new Set(["de_inferno balcony"]);
    for (const [map, cells] of [["de_mirage", flat(packed.de_mirage)], ["de_nuke", flat(packed.de_nuke)], ["de_inferno", inferno3d]] as const) {
      const table = mapLanes(map)!;
      const own = deriveLanes(map, cells, zoneProposals(map))!;
      const wrong = [...new Set(cells.map((c) => placeKey(humanizePlace(c.place))))].filter((key) => {
        if (known.has(`${map} ${key}`)) return false;
        const a = named(table.ctSpots, key);
        const b = named(own.ctSpots, key);
        return a !== "" && b !== "" && a !== b;
      });
      check(`${map}: positions worked out from the proposals agree with the table (${wrong.join()})`, wrong.length === 0 && own.ctSpots.some((s) => s.places.length > 1));
    }
    // The tactic board names a spot like the reports do, also where the proposals are coarse or silent.
    {
      const cells = flat(packed.de_nuke);
      const areas = undrawnAreas(zoneProposals("de_nuke"), cellAreas("de_nuke", cells, MAP_CONFIGS.de_nuke.lower!.below));
      const named = (c: PlaceCell) => areas.find((a) => a.level === (c.cz < -4 ? "lower" : "upper") && insidePolygon((c.cx + 0.5) * PLACE_CELL, (c.cy + 0.5) * PLACE_CELL, a.points))?.name;
      const rooms = cells.filter((c) => ["Lobby", "Squeaky"].includes(c.place) && c.count >= 20);
      const right = rooms.filter((c) => named(c) === c.place).length;
      check(`board: Lobby and Squeaky on Nuke, not "T Outside" (${right}/${rooms.length})`, rooms.length > 0 && right >= rooms.length * 0.8);
      check("board: no cell a player stood on is nameless, small drawn spots stay", cells.every((c) => named(c)) && ["Big Box", "Headshot", "Tetris"].every((n) => areas.findIndex((a) => a.name === n) < areas.findIndex((a) => a.name === "Lobby")));
    }
    check("no proposals or no demo of the map yet: no table", deriveLanes("de_train", inferno3d, []) === null && deriveLanes("de_dust2", [], zoneProposals("de_dust2")) === null);

    // ── Grenades take the name of the ground under them.
    const land = landingPlace("de_inferno", placeLookup(inferno3d), inferno3d);
    const at = (place: string) => {
      const c = inferno3d.filter((x) => x.place === place).sort((a, b) => b.count - a.count)[0];
      return { x: (c.cx + 0.5) * PLACE_CELL, y: (c.cy + 0.5) * PLACE_CELL, z: (c.cz + 0.5) * PLACE_CELL };
    };
    const over = at("Banana");
    check("a flash bursting over Banana is at Banana", land({ ...over, z: over.z + 300 }) === "Banana");
    check("the smoke on CT is called CT", shortPlace("de_inferno", land(at("Ruins"))!) === "CT");
    check("off every callout: the nearest one, no guess", land({ x: over.x, y: over.y + 5000, z: over.z }) !== null && landingPlace("de_inferno", () => null, [])(over) === null);
  }

  // ── After the plant: a round already lost says nothing about how they play it.
  {
    const planted = (ours: number, theirs: number, side: "T" | "CT" = "T") => ({ ...nuke(["0 Lobby", "0 Lobby", "0 Lobby", "0 Lobby", "0 Lobby"]), side, buy: "full" as const, won: false, duels: [], plantS: 60, aliveAtPlant: { ours, theirs }, retake: side === "CT" ? { alive: ours, result: "lost" as const } : null });
    const why = (r: RoundBreakdown) => lossReason(r, () => undefined);
    check("even or ahead at the plant counts, behind doesn't", evenAtPlant(planted(3, 3)) && evenAtPlant(planted(4, 2)) && !evenAtPlant(planted(4, 5)) && !evenAtPlant(planted(1, 3)));
    check("a lone CT has no retake to run", !evenAtPlant(planted(1, 1, "CT")) && evenAtPlant(planted(2, 2, "CT")) && evenAtPlant(planted(1, 1)));
    check("lost after the plant: 3v3 and 4v5 yes, 2v3 and 1v3 no", why(planted(3, 3)) === "postPlant" && why(planted(4, 5)) === "postPlant" && why(planted(2, 3)) === "other" && why(planted(1, 3)) === "other");
    check("lost retake: 3v3 yes, 2v4 no", why(planted(3, 3, "CT")) === "retake" && why(planted(2, 4, "CT")) === "other");
  }
}

/** The CT position is told as part of a setup, not left as a word of its own. */
function describes(map: string, spot: string): boolean {
  const key = `${map}@silnik`;
  registerMapLanes(key, { names: {}, ctSpots: [{ name: spot, places: ["here"] }], lanes: { A: [], B: [] } });
  const zone = ctZoneOf(key, "here")?.name;
  registerMapLanes(key, null);
  return zone != null && ctZoneOrder(map).includes(zone);
}
