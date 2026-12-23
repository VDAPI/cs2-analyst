/**
 * The team engine on rounds seen in real demos, reduced to five routes of
 * callouts: which bombsite a round was about, what the play was, who had the
 * AWP. Run by `npm run test:team`.
 */
import { analyzeRival, type AntiStratGrenade, type AntiStratMatch, type AntiStratMapContext, type RoundBreakdown } from "../../src/lib/team/antistrat";
import { ctSpotOf, placeKey, sideOfPlace } from "../../src/lib/team/map-lanes";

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
    economy: US.map((steamId, i) => ({ roundNumber: scene.round ?? 5, steamId, equipValue: scene.equip?.[i] ?? 5000, money: 0 })),
    players: [...US.map((steamId) => ({ steamId, team: side })), ...THEM.map((steamId) => ({ steamId, team: side === "T" ? ("CT" as const) : ("T" as const) }))].map((p) => ({ ...p, name: p.steamId, kills: 0, deaths: 0, adr: 0, hltvRating: 1, firstKills: 0, firstDeaths: 0 })),
    ...(scene.awpUse ? { awpUse: scene.awpUse } : {}),
  };
  const ctx: AntiStratMapContext = { sites: {}, place, ctSpot: (p) => ctSpotOf(scene.map, p), side: (p) => sideOfPlace(scene.map, p) };
  return analyzeRival({ rival: US, matches: [match], maps: { [scene.map]: ctx } }).rounds[0];
}

const nuke = (routes: Route[], over: Partial<Scene> = {}) => play({ map: "de_nuke", routes, ...over });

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
    check("AWP: who used it most this round, never an opponent", play({ map: "de_nuke", side: "CT", routes: five, awpUse: shots }).awp === "c");
    check("AWP: never fired, but nothing else costs that much", play({ map: "de_nuke", side: "CT", routes: five, equip: [5000, 5700, 6600, 5000, 5000] }).awp === "c");
    check("AWP: rifles and full utility are no AWP", play({ map: "de_nuke", side: "CT", routes: five, equip: [5000, 5700, 6000, 5000, 5000] }).awp === null);
  }
}
