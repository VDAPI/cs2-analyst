/**
 * Regression test for S23: pre-match scouting. Run: npm run test:scouting
 *
 * 1. parseRoomInput() reads room links in every shape FACEIT hands out.
 * 2. normalizeMapName() / roomMaps() turn segment labels and veto entities into de_* names.
 * 3. summarizePlayer() reads FACEIT's string stats (per-map segments, recent form).
 * 4. chooseMaps() bans one map, and only on a gap that is more than noise.
 * 5. The plan for a map: who is dangerous, weak, in form, on the AWP, in a party.
 * 6. CT habits from the viewer's own demos.
 *
 * No database, demo file or network needed.
 */
import {
  DEFAULT_MAP_POOL,
  buildTeam,
  factionOf,
  normalizeMapName,
  parseRoomInput,
  roomMaps,
  summarizePlayer,
  type ScoutPlayer,
} from "@/lib/scouting/analysis";
import { summarizeDemos } from "@/lib/scouting/demos";
import { chooseMaps, findParties, lobbyElo, matchPlan, playersOnMap } from "@/lib/scouting/insights";
import type { FaceitMatchRoom, FaceitPlayerGames, FaceitPlayerStats } from "@/lib/faceit/types";

const checks: [string, boolean][] = [];
const check = (label: string, ok: boolean) => checks.push([label, ok]);

const ID = "1-0b2c3d4e-5f60-4718-9a2b-3c4d5e6f7a8b";

// ─── 1. Room input ───────────────────────────────────────
check("full room link", parseRoomInput(`https://www.faceit.com/pl/cs2/room/${ID}`) === ID);
check("room link with /scoreboard and query", parseRoomInput(`https://www.faceit.com/en/cs2/room/${ID}/scoreboard?x=1`) === ID);
check("bare match id with spaces", parseRoomInput(`  ${ID}  `) === ID);
check("uppercase id is lowercased", parseRoomInput(ID.toUpperCase()) === ID);
check("bare uuid accepted", parseRoomInput(ID.slice(2)) === ID.slice(2));
check("random text rejected", parseRoomInput("https://www.faceit.com/pl/players/s1mple") === null);
check("empty rejected", parseRoomInput("   ") === null);

// ─── 2. Map names ────────────────────────────────────────
check("de_ name kept", normalizeMapName("de_mirage") === "de_mirage");
check("display name", normalizeMapName("Mirage") === "de_mirage");
check("Dust II alias", normalizeMapName("Dust II") === "de_dust2");
check("blank is null", normalizeMapName(" ") === null);

const room: FaceitMatchRoom = {
  match_id: ID,
  status: "VOTING",
  teams: {
    faction1: { name: "team_a", roster: [{ player_id: "a1", nickname: "a1", avatar: "", game_player_id: "", game_player_name: "" }] },
    faction2: { name: "team_b", roster: [{ player_id: "b1", nickname: "b1", avatar: "", game_player_id: "", game_player_name: "" }] },
  },
  voting: {
    map: {
      entities: [{ class_name: "de_mirage" }, { game_map_id: "de_nuke" }, { name: "Dust II" }],
      pick: ["de_nuke"],
    },
  },
};
const rm = roomMaps(room);
check("pool from veto entities", rm.pool.join(",") === "de_mirage,de_nuke,de_dust2");
check("picked map", rm.picked === "de_nuke");
check("default pool when room lists none", roomMaps({ ...room, voting: undefined }).pool === DEFAULT_MAP_POOL);
check("faction of viewer", factionOf(room, "b1") === "faction2");
check("viewer not in room", factionOf(room, "zz") === null && factionOf(room, null) === null);

// ─── 3. Player summary ───────────────────────────────────
const stats: FaceitPlayerStats = {
  player_id: "a1",
  lifetime: { Matches: "200", "Win Rate %": "50", "Average K/D Ratio": "1.10", "Average Headshots %": "48", "Sniper Kill Rate": "0.31" },
  segments: [
    { label: "de_mirage", type: "Map", mode: "5v5", stats: { Matches: "80", Wins: "52", "Average K/D Ratio": "1.3" } },
    { label: "Nuke", type: "Map", mode: "5v5", stats: { Matches: "20", "Win Rate %": "40" } },
    { label: "de_dust2", type: "Map", mode: "Wingman", stats: { Matches: "50", Wins: "50" } },
  ],
};
const games: FaceitPlayerGames = {
  items: [
    { stats: { Result: "1", Map: "de_mirage", "K/D Ratio": "1.5", ADR: "90", "Match Id": "m1" } },
    { stats: { Result: "0", Map: "de_nuke", "K/D Ratio": "0.5", ADR: "60" } },
    { stats: { Result: "1", Map: "de_mirage", "K/D Ratio": "1.0", ADR: "75" } },
  ],
};
const a1 = summarizePlayer({ player_id: "a1", nickname: "a1", game_skill_level: 8 }, null, stats, games);
check("map segments parsed (wingman ignored)", a1.maps.map((m) => m.map).join(",") === "de_mirage,de_nuke");
check("wins from winrate when Wins missing", a1.maps.find((m) => m.map === "de_nuke")?.wins === 8);
check("lifetime stats", a1.lifetime.matches === 200 && a1.lifetime.winRate === 50 && a1.lifetime.kd === 1.1);
check("recent form newest first", a1.recent.results.join("") === "WLW");
check("recent K/D and ADR averaged", a1.recent.kd === 1 && a1.recent.adr === 75);
check("recent per-map counts", a1.recent.maps.de_mirage?.matches === 2 && a1.recent.maps.de_mirage.wins === 2);
check("match ids carry the result", a1.recent.games.join() === "m1:W" && a1.sniperRate === 0.31 && a1.steamId === null);
check("level falls back to room roster", a1.level === 8 && a1.elo === null && a1.hasStats);
const ghost = summarizePlayer({ player_id: "g", nickname: "ghost" }, null, null, null);
check("player without stats is marked", !ghost.hasStats && ghost.recent.results.length === 0);

// ─── 4. Maps ─────────────────────────────────────────────
const pool = ["de_ancient", "de_mirage", "de_nuke"];
/** maps: [matches, wins, K/D]; recent: map → matches in the last 20. */
function player(
  id: string,
  maps: Record<string, [number, number, number]>,
  over: Partial<ScoutPlayer> = {},
  recentMaps: Record<string, number> = {}
): ScoutPlayer {
  return {
    playerId: id,
    steamId: `7656119800000000${id.replace(/\D/g, "")}`,
    nickname: id,
    avatar: null,
    country: null,
    level: 10,
    elo: 2000,
    hasStats: true,
    failed: false,
    lifetime: { matches: 500, winRate: 50, kd: 1, hs: 50 },
    sniperRate: null,
    recent: {
      matches: 20,
      wins: 10,
      kd: 1,
      adr: 75,
      results: [],
      maps: Object.fromEntries(Object.entries(recentMaps).map(([m, n]) => [m, { matches: n, wins: 0 }])),
      games: [],
    },
    maps: Object.entries(maps).map(([map, [matches, wins, kd]]) => ({ map, matches, wins, kd })),
    ...over,
  };
}
const squad = (prefix: string, maps: Record<string, [number, number, number]>, recent: Record<string, number>) =>
  buildTeam("faction1", prefix, null, [1, 2, 3, 4, 5].map((i) => player(`${prefix}${i}`, maps, {}, recent)), pool);
const us = squad("u", { de_mirage: [200, 116, 1], de_nuke: [200, 90, 1], de_ancient: [5, 5, 1] }, {});
const them = squad("t", { de_mirage: [200, 96, 1], de_nuke: [160, 84, 1], de_ancient: [40, 20, 1] }, { de_mirage: 12, de_nuke: 8 });
const choice = chooseMaps(us, them);
check("rows by how often the opponents play the map", choice.rows.map((r) => r.map).join() === "de_mirage,de_nuke,de_ancient");
check("appearances out of 5 × 20", choice.rows[0].played === 60 && choice.total === 100);
check("a map nobody of them played lately shows 0", choice.rows[2].played === 0);
check("one ban, the worst gap", choice.ban === "de_nuke");
check("a small gap bans nothing", chooseMaps(us, us).ban === null);
const rookies = squad("r", { de_nuke: [5, 5, 1] }, {});
check("few matches ban nothing and say so", chooseMaps(us, rookies).ban === null && !chooseMaps(us, rookies).compared && choice.compared);
check("a winrate from 25 matches isn't shown", choice.rows[2].ours === null && choice.rows[2].theirs === 0.5);

// ─── 5. Players and plan ─────────────────────────────────
const party = ["g1:W", "g2:L", "g3:W", "g4:W"];
const lobby = (over: Partial<Record<number, Partial<ScoutPlayer>>>, maps: Partial<Record<number, [number, number, number]>> = {}) =>
  buildTeam(
    "faction2",
    "them",
    null,
    [1, 2, 3, 4, 5].map((i) => player(`p${i}`, { de_mirage: maps[i] ?? [80, 40, 1] }, over[i])),
    pool
  );
const base = player("x1", {});
const enemy = lobby(
  {
    2: { sniperRate: 0.35, recent: { ...base.recent, games: party } },
    3: { recent: { ...base.recent, kd: 1.3, games: party } },
    4: { recent: { ...base.recent, games: ["g1:L", "g2:W"] } },
  },
  { 1: [160, 90, 1.4], 5: [4, 1, 0.5] }
);
const elo = lobbyElo([us, enemy]);
const onMirage = playersOnMap(enemy, "de_mirage", elo);
const tagsOf = (id: string) => onMirage.find((p) => p.player.nickname === id)!.tags;
check("best K/D on the map is the most dangerous", onMirage[0].player.nickname === "p1" && tagsOf("p1").includes("danger"));
check("AWP by share of sniper kills", tagsOf("p2").includes("awp") && !tagsOf("p1").includes("awp"));
check("form: last 20 far above the whole history", tagsOf("p3").includes("hot"));
check("4 matches on the map = rarely plays it", tagsOf("p5").includes("newToMap"));
check("a bad K/D from 4 matches barely counts", onMirage.at(-1)!.threat! > 0.9);
const flat = playersOnMap(lobby({}), "de_mirage", elo);
check("equal players: nobody is singled out", flat.every((p) => p.tags.length === 0));
check("ELO breaks a tie", playersOnMap(lobby({ 4: { elo: 2600 } }), "de_mirage", 2000)[0].player.nickname === "p4");
const hidden = playersOnMap(lobby({ 1: { hasStats: false } }), "de_mirage", elo);
check("a player without statistics goes last, untagged", hidden[4].threat === null && hidden[4].tags.length === 0);

const lost = playersOnMap(
  lobby({ 1: { failed: true, maps: [], lifetime: { matches: 0, winRate: null, kd: null, hs: null } } }),
  "de_mirage",
  elo
);
const lostPlayer = lost.find((p) => p.player.nickname === "p1")!;
check("no statistics is not 'never plays the map'", lostPlayer.matches === null && !lostPlayer.tags.includes("newToMap"));
check("no totals compared with a player missing", !matchPlan(lost, playersOnMap(rookies, "de_mirage", elo), []).some((p) => p.kind === "experience"));
const recentOnly = playersOnMap(
  lobby({ 1: { failed: true, maps: [], lifetime: { matches: 0, winRate: null, kd: null, hs: null }, recent: { ...base.recent, kd: 1.6 } } }),
  "de_mirage",
  elo
);
check("K/D of the last 20 alone names nobody", recentOnly.every((p) => !p.tags.includes("danger")) && matchPlan([], recentOnly, []).length === 0);
const gap = { ...them, players: them.players.map((p, i) => (i === 0 ? { ...p, failed: true } : p)) };
check("a player missing: no ban, no 'they don't play it'", chooseMaps(us, gap).ban === null && !chooseMaps(us, gap).complete && choice.complete);
const strong = playersOnMap(lobby({ 5: { lifetime: { ...base.lifetime, kd: 1.15 }, recent: { ...base.recent, kd: 1.15 } } }, { 1: [160, 90, 1.5], 2: [160, 90, 1.5], 3: [160, 90, 1.5], 4: [160, 90, 1.5], 5: [80, 40, 1.15] }), "de_mirage", elo);
check("K/D 1.15 is nobody to pick on", strong.every((p) => !p.tags.includes("weak")));

const parties = findParties(enemy);
check("party: same matches with the same result", parties.length === 1 && parties[0].players.join() === "p2,p3" && parties[0].matches === 4 && parties[0].of === 4);
const chain = lobby({
  1: { recent: { ...base.recent, games: ["a:W", "b:W", "c:W"] } },
  2: { recent: { ...base.recent, games: ["a:W", "b:W", "c:W", "d:W", "e:W", "f:W"] } },
  3: { recent: { ...base.recent, games: ["d:W", "e:W", "f:W"] } },
});
check("A with B and B with C is not a party of three", findParties(chain).length === 1 && findParties(chain)[0].players.length === 2);
check("no match ids, no parties", findParties(us).length === 0);

const plan = matchPlan(playersOnMap(us, "de_mirage", elo), onMirage, parties);
check("plan: danger first with the map's K/D", plan[0].kind === "danger" && plan[0].name === "p1" && plan[0].kd === 1.4 && !plan[0].overall);
const fresh = matchPlan(flat, playersOnMap(lobby({ 5: { lifetime: { ...base.lifetime, kd: 0.7 }, recent: { ...base.recent, kd: 0.7 } } }, { 5: [4, 1, 0.2] }), "de_mirage", elo), []);
check("plan: with 4 matches on the map it quotes the overall K/D and says so", fresh.some((p) => p.kind === "weak" && p.kd === 0.7 && p.overall && p.matches === 4));
check("plan: AWP and party", plan.some((p) => p.kind === "awp" && p.pct === 35) && plan.some((p) => p.kind === "party"));
check("plan of a flat lobby is empty", matchPlan(flat, flat, []).length === 0);
const strangers = playersOnMap(rookies, "de_mirage", elo);
check("plan: who knows the map", matchPlan(flat, strangers, []).some((p) => p.kind === "experience" && p.ours === 400));
check("plan: opponents know the map", matchPlan(strangers, flat, []).some((p) => p.kind === "inexperience"));

// ─── 6. Own demos ────────────────────────────────────────
const demo = (matchId: string, places: string[], map = "de_mirage") => ({ steamId: enemy.players[1].steamId!, map, matchId, places });
const [habit] = summarizeDemos([demo("new", ["Palace", "Palace", "Connector"]), demo("old", ["Palace", "Palace", "Market"])]);
check("CT habit over several demos", habit.matches === 2 && habit.matchId === "new" && habit.ctSpot?.place === "Palace" && habit.ctSpot.rounds === 4 && habit.ctSpot.of === 6);
check("no habit from scattered rounds", summarizeDemos([demo("a", ["A", "B", "C", "D", "A"])])[0].ctSpot === null);
const withDemo = playersOnMap(enemy, "de_mirage", elo, [habit]);
check("plan: the CT spot from the demos", matchPlan(flat, withDemo, []).some((p) => p.kind === "spot" && p.place === "Palace" && p.name === "p2"));
check("demos of another map stay out", playersOnMap(enemy, "de_nuke", elo, [habit]).every((p) => p.demo === null));
check("team averages", us.avgElo === 2000 && us.avgLevel === 10);

console.log();
let failed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  if (!ok) failed++;
}
console.log(`\n${checks.length - failed}/${checks.length} passed`);
process.exit(failed > 0 ? 1 : 0);
