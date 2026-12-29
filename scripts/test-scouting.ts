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
  roomMaps, mapIsOpen,
  summarizePlayer,
  type PlayStyle,
  type ScoutPlayer,
} from "@/lib/scouting/analysis";
import { summarizeDemos } from "@/lib/scouting/demos";
import { chooseMaps, findParties, lobbyElo, matchPlan, playersOnMap, regionOf, standout, type OwnDuels, type PlayerOnMap } from "@/lib/scouting/insights";
import { lineupDuels, mainPlayer } from "@/lib/scouting/ground";
import type { HeatEvent, Region, RegionBalance, ZoneVerdict } from "@/lib/analysis/duel-zones";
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
check("faction of viewer", factionOf(room, { faceitId: "b1", steamId: null }) === "faction2");
check("viewer not in room", factionOf(room, { faceitId: "zz", steamId: null }) === null && factionOf(room, { faceitId: null, steamId: null }) === null);

// ─── 3. Player summary ───────────────────────────────────
const stats: FaceitPlayerStats = {
  player_id: "a1",
  lifetime: { Matches: "200", "Win Rate %": "50", "Average K/D Ratio": "1.10", "Average Headshots %": "48", "Total Sniper Kills": "620", "Total Kills with extended stats": "2000", "Total Rounds with extended stats": "1600", "Sniper Kill Rate": "31", "Total Entry Count": "400", "Total Entry Wins": "210" },
  segments: [
    { label: "de_mirage", type: "Map", mode: "5v5", stats: { Matches: "80", Wins: "52", "Average K/D Ratio": "1.3", "Total 1v1 Count": "20", "Total 1v1 Wins": "12" } },
    { label: "Nuke", type: "Map", mode: "5v5", stats: { Matches: "20", "Win Rate %": "40" } },
    { label: "de_dust2", type: "Map", mode: "Wingman", stats: { Matches: "50", Wins: "50" } },
  ],
};
const games: FaceitPlayerGames = {
  items: [
    { stats: { Result: "1", Map: "de_mirage", "K/D Ratio": "1.5", ADR: "90", "Match Id": "m1" } },
    { stats: { Result: "1", Map: "de_vertigo", "K/D Ratio": "3", ADR: "120", "Game Mode": "Wingman" } },
    { stats: { Result: "0", Map: "de_nuke", "Game Mode": "5v5", "K/D Ratio": "0.5", ADR: "60" } },
    { stats: { Result: "1", Map: "de_mirage", "K/D Ratio": "1.0", ADR: "75" } },
  ],
};
const a1 = summarizePlayer({ player_id: "a1", nickname: "a1", game_skill_level: 8 }, null, stats, games);
check("map segments parsed (wingman ignored)", a1.maps.map((m) => m.map).join(",") === "de_mirage,de_nuke");
check("wins from winrate when Wins missing", a1.maps.find((m) => m.map === "de_nuke")?.wins === 8);
check("lifetime stats", a1.lifetime.matches === 200 && a1.lifetime.winRate === 50 && a1.lifetime.kd === 1.1);
check("recent K/D averaged", a1.recent.kd === 1);
check("recent per-map counts", a1.recent.maps.de_mirage?.matches === 2 && a1.recent.maps.de_mirage.wins === 2);
check("match ids carry the result", a1.recent.games.join() === "m1:W" && a1.style.sniper === 0.31 && a1.steamId === null);
check("first duels", a1.style.entry?.n === 400 && a1.style.entry.won === 210 && a1.style.entryRate === 0.25);
check("a statistic FACEIT didn't send is missing, not zero", a1.maps[1].style.entry === null);
check("level falls back to room roster", a1.level === 8 && a1.elo === null && a1.hasStats);
const ghost = summarizePlayer({ player_id: "g", nickname: "ghost" }, null, null, null);
check("player without stats is marked", !ghost.hasStats);

const fewKills = summarizePlayer({ player_id: "a1", nickname: "A", avatar: "" }, null, { ...stats, lifetime: { ...stats.lifetime, "Total Sniper Kills": "5", "Total Kills with extended stats": "20" } }, null);
const thousands = summarizePlayer({ player_id: "a1", nickname: "A", avatar: "" }, null, { ...stats, lifetime: { ...stats.lifetime, Matches: "1,177", "Average K/D Ratio": "1,17" } }, null);
check("a thousands comma and a decimal comma", thousands.lifetime.matches === 1177 && thousands.lifetime.kd === 1.17);
check("5 of 20 kills with a sniper make nobody an AWPer", fewKills.style.sniper === null && a1.style.sniper === 0.31);

// ─── 4. Maps ─────────────────────────────────────────────
const pool = ["de_ancient", "de_mirage", "de_nuke"];
const style = (over: Partial<PlayStyle> = {}): PlayStyle => ({ entry: null, entryRate: null, sniper: null, ...over });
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
    lifetime: { matches: 500, winRate: 50, kd: 1 },
    style: style(),
    recent: {
      matches: 20,
      wins: 10,
      kd: 1,
      maps: Object.fromEntries(Object.entries(recentMaps).map(([m, n]) => [m, { matches: n, wins: 0 }])),
      games: [],
    },
    maps: Object.entries(maps).map(([map, [matches, wins, kd]]) => ({ map, matches, wins, kd, style: style() })),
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
check("a player without data is said, not 'too few matches'", choice.known);
check("a small gap bans nothing", chooseMaps(us, us).ban === null);
const oneVeteran = buildTeam("faction1", "v", null, [980, 5, 5, 5, 5].map((n, i) => player(`v${i + 1}`, { de_nuke: [n, Math.round(n * 0.4), 1] })), pool);
const near = (wins: number) => squad("n", { de_nuke: [160, wins, 1] }, {});
check("the worst of seven maps has to clear chance", chooseMaps(near(76), near(84)).ban === null && chooseMaps(near(72), near(84)).ban === "de_nuke");
check("one veteran's winrate bans nothing for the other four", chooseMaps(oneVeteran, them).ban === null);
const rookies = squad("r", { de_nuke: [5, 5, 1] }, {});
check("few matches ban nothing and say so", chooseMaps(us, rookies).ban === null && !chooseMaps(us, rookies).compared && choice.compared);
check("a winrate from 25 matches isn't shown", choice.rows[2].ours === null && choice.rows[2].theirs === 0.5);

// ─── 5. Players and plan ─────────────────────────────────
const party = ["g1:W", "g2:L", "g3:W", "g4:W", "g5:W"];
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
    2: { style: style({ sniper: 0.35 }), recent: { ...base.recent, games: party } },
    3: { recent: { ...base.recent, kd: 1.3, games: party } },
    4: { recent: { ...base.recent, games: ["g1:L", "g2:W", "g3:L", "g4:L", "g5:L"] } },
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
  lobby({ 1: { failed: true, maps: [], lifetime: { matches: 0, winRate: null, kd: null } } }),
  "de_mirage",
  elo
);
const lostPlayer = lost.find((p) => p.player.nickname === "p1")!;
check("no statistics is not 'never plays the map'", lostPlayer.matches === null && !lostPlayer.tags.includes("newToMap"));
const recentOnly = playersOnMap(
  lobby({ 1: { failed: true, maps: [], lifetime: { matches: 0, winRate: null, kd: null }, recent: { ...base.recent, kd: 1.6 } } }),
  "de_mirage",
  elo
);
check("K/D of the last 20 alone names nobody", recentOnly.every((p) => !p.tags.includes("danger")) && matchPlan([], recentOnly).length === 0);
const gap = { ...them, players: them.players.map((p, i) => (i === 0 ? { ...p, failed: true } : p)) };
check("a player missing: no ban, no 'they don't play it'", chooseMaps(us, gap).ban === null && !chooseMaps(us, gap).complete && choice.complete);
const strong = playersOnMap(lobby({ 5: { lifetime: { ...base.lifetime, kd: 1.15 }, recent: { ...base.recent, kd: 1.15 } } }, { 1: [160, 90, 1.5], 2: [160, 90, 1.5], 3: [160, 90, 1.5], 4: [160, 90, 1.5], 5: [80, 40, 1.15] }), "de_mirage", elo);
check("K/D 1.15 is nobody to pick on", strong.every((p) => !p.tags.includes("weak")));

const same = { lifetime: { ...base.lifetime, kd: 1.05 }, recent: { ...base.recent, kd: 1.05 } };
const mostly = (kd: number, recent: number, matches: number, five: number) =>
  playersOnMap(
    lobby({ 1: same, 2: same, 3: same, 4: same, 5: { ...same, recent: { ...base.recent, kd: recent } } }, { 1: [300, 150, 1.05], 2: [300, 150, 1.05], 3: [300, 150, 1.05], 4: [300, 150, 1.05], 5: [matches, five, kd] }),
    "de_mirage",
    2000
  ).flatMap((p) => p.tags.filter((tag) => tag === "weak" || tag === "danger"));
check("0.70 from 12 matches makes nobody the weakest", mostly(0.7, 0.95, 12, 5).length === 0 && mostly(0.7, 0.8, 300, 120).join() === "weak");
check("1.40 from 11 matches makes nobody the most dangerous", mostly(1.4, 1.15, 11, 7).length === 0 && mostly(1.4, 1.3, 300, 170).join() === "danger");

const parties = findParties(enemy);
check("party: same matches with the same result", parties.length === 1 && parties[0].players.join() === "p2,p3" && parties[0].matches === 5 && parties[0].of === 5);
const chain = lobby({
  1: { recent: { ...base.recent, games: ["a:W", "b:W", "c:W", "a2:W", "b2:W"] } },
  2: { recent: { ...base.recent, games: ["a:W", "b:W", "c:W", "a2:W", "b2:W", "d:W", "e:W", "f:W", "d2:W", "e2:W"] } },
  3: { recent: { ...base.recent, games: ["d:W", "e:W", "f:W", "d2:W", "e2:W"] } },
});
check("A with B and B with C is not a party of three", findParties(chain).length === 1 && findParties(chain)[0].players.length === 2);
check("no match ids, no parties", findParties(us).length === 0);

check("plan of a flat lobby is empty", matchPlan(flat, flat).length === 0);
check("plan: form, with the usual K/D next to it", matchPlan(flat, onMirage).some((p) => p.kind === "pairs" && p.players.some((x) => x.why === "hot" && x.name === "p3" && x.kd === 1.3 && x.usual === 1)));

// First duels: p1 opens most and loses them, p2 wins them.
const duelists = (own: [number, number], other: [number, number]) =>
  playersOnMap(
    lobby({
      1: { style: style({ entry: { n: own[1], won: own[0] }, entryRate: 0.27 }) },
      2: { style: style({ entry: { n: other[1], won: other[0] }, entryRate: 0.15 }) },
    }),
    "de_mirage",
    elo
  );
const swap = matchPlan(duelists([360, 800], [330, 600]), flat).find((p) => p.kind === "open");
check("plan: the first duel goes to who wins it", swap?.kind === "open" && swap.name === "p2" && swap.insteadOf?.name === "p1");
check("plan: nobody is swapped on a gap that may be chance", !matchPlan(duelists([48, 100], [54, 100]), flat).some((p) => p.kind === "open"));
check("plan: too few first duels say nothing", !matchPlan(duelists([10, 80], [70, 80]), flat).some((p) => p.kind === "open"));
const opens = (list: PlayerOnMap[]) => matchPlan(flat, list).flatMap((p) => (p.kind === "pairs" ? p.players : [])).find((p) => p.why === "opener")?.name;
check("plan: their opener only when they really win them", opens(duelists([460, 800], [1, 2])) === "p1" && !opens(duelists([400, 800], [1, 2])));

// ─── 6. Own demos ────────────────────────────────────────
const demo = (matchId: string, places: string[], map = "de_mirage") => ({
  steamId: enemy.players[1].steamId!,
  map,
  matchId,
  places: places.map((name, i) => ({ name, round: i + 1, at: [i * 100, 0, 0] as [number, number, number] })),
});
const [habit] = summarizeDemos([demo("new", ["Palace", "Palace", "Connector"]), demo("old", ["Palace", "Palace", "Market"])]);
check("CT habit over several demos", habit.matches === 2 && habit.matchId === "new" && habit.ctSpot?.place === "Palace" && habit.ctSpot.rounds === 4 && habit.ctSpot.of === 6);
check("no habit from scattered rounds", summarizeDemos([demo("a", ["A", "B", "C", "D", "A"])])[0].ctSpot === null);
const withDemo = playersOnMap(enemy, "de_mirage", elo, [habit]);
check("plan: the CT spot from the demos", matchPlan(flat, withDemo).some((p) => p.kind === "awp" && p.spot?.place === "Palace" && p.name === "p2"));
check("the replay opens at a round in that spot", habit.round === 1);
check("the spot is where they really stood", habit.ctSpot?.at?.[0] === 100);

const reg = (region: Region, wins: number, losses: number, verdict: ZoneVerdict): RegionBalance => ({ region, wins, losses, verdict, zones: [] });
const own: OwnDuels = {
  players: ["p1", "p2"],
  sides: { T: { mean: 0.5, regions: [reg("B", 20, 40, "bad"), reg("A", 120, 80, "good")] }, CT: { mean: 0.5, regions: [reg("B", 20, 45, "bad"), reg("A", 30, 28, null)] } },
  regions: { Palace: "A", Ramp: "A", Market: "B" },
  spots: { Palace: { x: 0, y: 0, z: 0 }, Market: { x: 2000, y: 0, z: 0 } },
};
const ours = matchPlan(flat, flat, own);
check("plan: attack through our best site, help the worst one on CT", ours[0].kind === "site" && ours[0].site === "A" && ours[1].kind === "help" && ours[1].site === "B");
check("plan: nothing about sites that don't stand out", matchPlan(flat, flat, { ...own, sides: { T: { mean: 0.5, regions: [reg("A", 30, 28, null)] }, CT: { mean: 0.5, regions: [reg("A", 60, 40, "good")] } } }).length === 0);

// Their weakest player (p5) on CT.
const spotOf = (i: number, place: string, rounds = 8, of = 13) => ({ steamId: enemy.players[i - 1].steamId!, map: "de_mirage", matches: 2, matchId: "m", round: 1, ctSpot: { place, rounds, of, at: null } });
const weakTeam = lobby({ 5: { lifetime: { ...base.lifetime, kd: 0.7 }, recent: { ...base.recent, kd: 0.7 } }, 2: { style: style({ sniper: 0.4 }) } }, { 5: [4, 1, 0.2] });
const against = (demos: ReturnType<typeof spotOf>[], duels: OwnDuels | null = null) => matchPlan(flat, playersOnMap(weakTeam, "de_mirage", elo, demos), duels).filter((p) => p.kind === "target" || p.kind === "spot" || (p.kind === "awp" && p.spot !== null));
const noSite: OwnDuels = { ...own, sides: { T: { mean: 0.5, regions: [] }, CT: { mean: 0.5, regions: [] } } };
const [goThere] = against([spotOf(5, "Palace"), spotOf(2, "Market")], noSite).filter((p) => p.kind === "target");
check("plan: not when their AWP was never seen on CT", !against([spotOf(5, "Palace")], noSite).some((p) => p.kind === "target"));
check("plan: go for their weakest player, the K/D marked as from every map", goThere?.kind === "target" && goThere.place === "Palace" && goThere.kd === 0.7 && goThere.overall);
check("plan: not where their AWP stands too", !against([spotOf(5, "Palace"), spotOf(2, "Palace")]).some((p) => p.kind === "target"));
const withAwp = matchPlan(flat, playersOnMap(weakTeam, "de_mirage", elo, [spotOf(5, "Palace"), spotOf(2, "Ramp")]), own);
check("plan: nobody is sent to a site their AWP holds from another spot", withAwp[0].kind === "site" && !withAwp[0].weak && withAwp.some((p) => p.kind === "awp" && p.spot?.place === "Ramp"));
check("plan: nor when it isn't known which site either of them holds", !against([spotOf(5, "Palace"), spotOf(2, "Ramp")]).some((p) => p.kind === "target"));
const shared = matchPlan(flat, playersOnMap(weakTeam, "de_mirage", elo, [spotOf(5, "Palace"), spotOf(4, "Ramp", 12)]), own)[0];
check("plan: the numbers under the title are of the player in it", shared.kind === "site" && shared.weak === "p5" && shared.holder?.name === "p5");
check("plan: a weak player's spot doesn't hide the AWP's", against([spotOf(5, "Palace"), spotOf(2, "Market")], own).some((p) => p.kind === "awp"));
check("plan: a habit from one match is no advice", against([{ ...spotOf(5, "Palace"), matches: 1 }]).length === 0);
check("a spot the team named itself still has its part of the map", regionOf(own, { place: "Nasz kąt", at: [1900, 50, 0] }) === "B");
check("plan: not on a habit under half of the rounds", against([spotOf(5, "Palace", 6, 14)]).length === 0);
check("plan: not away from our own best site", against([spotOf(5, "Market")], own).length === 0 && against([spotOf(5, "Palace")], own).length === 0);
const joined = matchPlan(flat, playersOnMap(weakTeam, "de_mirage", elo, [spotOf(5, "Palace")]), own)[0];
check("plan: our best site and their weakest player there are one line", joined.kind === "site" && joined.weak === "p5" && joined.holder?.rounds === 8);
const even = playersOnMap(lobby({ 2: { recent: { ...base.recent, games: party } }, 3: { recent: { ...base.recent, games: party } } }, { 1: [80, 40, 1.08], 4: [6, 3, 1] }), "de_mirage", elo);
const comeback = lobby({ 5: { lifetime: { ...base.lifetime, kd: 0.65 }, recent: { ...base.recent, kd: 0.95 } } }, { 5: [80, 30, 0.65] });
const back = matchPlan(flat, playersOnMap(comeback, "de_mirage", elo));
check("plan: better than usual but still weak is nobody to fear", back.some((p) => p.kind === "weak" && p.name === "p5") && !back.some((p) => p.kind === "pairs"));
const lowElo = playersOnMap(lobby({ 5: { elo: 1500, lifetime: { ...base.lifetime, kd: 0.98 }, recent: { ...base.recent, kd: 0.98 } } }, { 5: [80, 40, 0.98] }), "de_mirage", elo);
check("a low ELO with the same K/D as the others isn't the weakest", lowElo.every((p) => !p.tags.includes("weak")));
check("plan: an even lobby plays around our best player", matchPlan(playersOnMap(lobby({}, { 1: [160, 90, 1.2] }), "de_mirage", elo), even).some((p) => p.kind === "ours" && p.name === "p1"));
const lucky = playersOnMap(lobby({}, { 1: [700, 380, 1.36], 2: [11, 8, 1.6] }), "de_mirage", elo);
check("plan: 1.60 from 11 matches isn't our best player", matchPlan(lucky, even).some((p) => p.kind === "ours" && p.name === "p1"));
const calm = matchPlan(flat, even);
check("plan: an even lobby still gets something to do", calm.map((p) => p.kind).join() === "rare");
check("plan: 1.08 against 1.00 may be chance", !calm.some((p) => p.kind === "pairs"));
const evenPlan = (over: Parameters<typeof lobby>[0], maps?: Parameters<typeof lobby>[1], ourOver: Parameters<typeof lobby>[0] = {}, ourMaps?: Parameters<typeof lobby>[1]) =>
  matchPlan(playersOnMap(lobby(ourOver, ourMaps), "de_mirage", 2000), playersOnMap(lobby(over, maps), "de_mirage", 2000));
const kinds = (plan: ReturnType<typeof matchPlan>) => plan.map((p) => p.kind).join();
const high = evenPlan({ 3: { elo: 2400 } })[0];
check("plan: 360 ELO above the lobby is nobody to meet alone", high.kind === "pairs" && high.players[0].why === "elo" && high.players[0].name === "p3" && high.players[0].above === 360);
check("plan: 90 ELO above the lobby is nothing", evenPlan({ 3: { elo: 2100 } }).length === 0);
const rare = evenPlan({}, { 5: [6, 3, 1] })[0];
check("plan: go for the one who barely knows the map", rare.kind === "rare" && rare.name === "p5" && rare.matches === 6 && rare.others === 80);
check("plan: 45 matches is no newcomer", evenPlan({}, { 5: [45, 22, 1] }).length === 0);
const good = (kd: number, recent = kd) => ({ lifetime: { ...base.lifetime, kd }, recent: { ...base.recent, kd: recent } });
check("plan: nobody is sent at a good player new to the map", !evenPlan({ 5: good(1.4) }, { 5: [6, 3, 1] }).some((p) => p.kind === "rare"));
check("plan: nobody is sent at a 1.50 player who had 1.20 lately", !evenPlan({ 1: good(1.6), 2: good(1.5, 1.2) }, { 1: [400, 200, 1.6], 2: [400, 200, 1.5] }).some((p) => p.kind === "cold"));
const best = evenPlan({ 1: good(1.14) }, { 1: [600, 300, 1.14], 2: [600, 300, 1], 3: [600, 300, 1] })[0];
check("plan: their best K/D when the lead is no chance", best?.kind === "pairs" && best.players[0].name === "p1");
check("plan: our own newcomer plays in a pair", kinds(evenPlan({}, {}, {}, { 5: [6, 3, 1] })) === "newcomer");
check("plan: go for the one below their level", kinds(evenPlan({ 4: { recent: { ...base.recent, kd: 0.7 } } })) === "cold");
check("1.22 against the usual 1.00 in 20 matches is no form", playersOnMap(lobby({ 2: { recent: { ...base.recent, kd: 1.22 } } }), "de_mirage", 2000).every((p) => !p.tags.includes("hot")));
check("plan: 52% of 2,500 first duels is nothing to act on", matchPlan(duelists([1300, 2500], [1200, 2500]), flat).length === 0 && !opens(duelists([1300, 2500], [1200, 2500])) && opens(duelists([1450, 2500], [1200, 2500])) === "p1");
check("plan: the best of four needs a clearer lead", !matchPlan(duelists([72, 150], [88, 150]), flat).some((p) => p.kind === "open" && p.insteadOf));
const lowest = (over: Partial<PlayStyle>) => evenPlan({ 5: { ...good(0.7), style: style(over) } }, { 5: [300, 120, 0.7] });
const orders = (plan: ReturnType<typeof matchPlan>) => plan.flatMap((p) => ("players" in p ? p.players.map((x) => x.name) : "name" in p ? [p.name] : []));
check("plan: the lowest K/D is the one to look for", lowest({}).some((p) => p.kind === "weak" && p.name === "p5"));
check("plan: one order per opponent: who wins first duels isn't the weakest", orders(lowest({ entry: { n: 800, won: 480 }, entryRate: 0.3 })).join() === "p5" && !lowest({ entry: { n: 800, won: 480 }, entryRate: 0.3 }).some((p) => p.kind === "weak"));
check("plan: one order per opponent: the AWP isn't the weakest", orders(lowest({ sniper: 0.4 })).join() === "p5" && lowest({ sniper: 0.4 })[0].kind === "awp");
check("plan: our best player isn't told to play in a pair", orders(evenPlan({}, {}, { 5: good(1.5) }, { 5: [5, 3, 1.5] })).filter((n) => n === "p5").length <= 1);
check("plan: the best of three sites needs more than its colour", standout({ mean: 0.5, regions: [reg("A", 60, 40, "good")] }, "T") === null);
const hereOnly = evenPlan({}, { 1: [300, 150, 1] }).length;
const snipesHere = playersOnMap(lobby(Object.fromEntries([1, 2, 3, 4, 5].map((i) => [i, { style: style({ sniper: 0.05 }), maps: [{ map: "de_mirage", matches: 80, wins: 40, kd: 1, style: style({ sniper: i === 2 ? 0.25 : 0.05 }) }] }]))), "de_mirage", 2000);
check("plan: an AWP on this map and 'nobody AWPs' never together", hereOnly === 0 && kinds(matchPlan(flat, snipesHere)) === "awp");
const two = evenPlan({ 3: { elo: 2500 }, 4: { elo: 2400 }, 5: { elo: 2300 } })[0];
check("plan: up to two with much more ELO", two.kind === "pairs" && two.players.map((p) => p.name).join() === "p3,p4");
check("plan: play around ours in form", kinds(evenPlan({}, {}, { 2: { recent: { ...base.recent, kd: 1.3 } } })) === "form");
const snipers = (share: number | null) => evenPlan({ 1: { style: style({ sniper: share }) }, 2: { style: style({ sniper: 0.02 }) }, 3: { style: style({ sniper: 0.02 }) }, 4: { style: style({ sniper: 0.02 }) }, 5: { style: style({ sniper: 0.02 }) } });
check("plan: long angles only when nobody of them AWPs", kinds(snipers(0.05)) === "noAwp" && snipers(0.12).length === 0 && snipers(null).length === 0);
const three = matchPlan(flat, playersOnMap(weakTeam, "de_mirage", elo, [spotOf(5, "Palace", 12), spotOf(4, "Ramp", 11), spotOf(2, "Ramp", 8)]), own)[0];
check("plan: the AWP is named even as the third one there", three.kind === "site" && three.strong === "p2" && three.holder?.name === "p2");
check("plan: 14 duels don't pick a site", standout({ mean: 0.5, regions: [reg("mid", 12, 2, "good")] }, "T") === null);

const noDemos = matchPlan(flat, playersOnMap(weakTeam, "de_mirage", elo));
check("plan: without demos the weakest player and the AWP are still there", noDemos.some((p) => p.kind === "weak" && p.name === "p5") && noDemos.some((p) => p.kind === "awp" && p.name === "p2" && p.spot === null));
check("plan: a spot under half of the rounds is no order", withAwp.some((p) => p.kind === "awp" && p.spot?.sure) && !matchPlan(flat, playersOnMap(weakTeam, "de_mirage", elo, [spotOf(2, "Ramp", 7, 15)])).some((p) => p.kind === "awp" && p.spot?.sure));
const silent = lobby({ 1: { style: style({ entry: { n: 800, won: 480 } }) } });
check("no entry rate from FACEIT: nobody is called the opener", !opens(playersOnMap(silent, "de_mirage", elo)));

check("a room state we don't know is still before the pick", mapIsOpen({ status: "CAPTAIN_PICK" }) && mapIsOpen({ status: "VOTING" }) && !mapIsOpen({ status: "READY" }));
check("plan: advice through a site names the strong player holding it", withAwp[0].kind === "site" && withAwp[0].strong === "p2" && joined.kind === "site" && !joined.strong);
check("plan: advice through a site says who holds it", withAwp[0].kind === "site" && withAwp[0].holder?.name === "p2");
const mixedUs = lobby({ 1: { style: style({ entry: { n: 800, won: 480 }, entryRate: 0.27 }) } });
const crowded = lobby(
  { 1: { style: style({ entry: { n: 800, won: 480 }, entryRate: 0.3 }) }, 2: { style: style({ sniper: 0.4 }) }, 3: { recent: { ...base.recent, kd: 1.3 } }, 5: { lifetime: { ...base.lifetime, kd: 0.7 }, recent: { ...base.recent, kd: 0.7 } } },
  { 1: [160, 90, 1.4], 5: [4, 1, 0.2] }
);
const full = matchPlan(playersOnMap(mixedUs, "de_mirage", elo), playersOnMap(crowded, "de_mirage", elo, [spotOf(2, "Ramp"), spotOf(5, "Market")]), own);
check("plan: a full plan keeps the AWP's spot and who is dangerous", full.length === 5 && full.findIndex((p) => p.kind === "awp") === 2 && full.some((p) => p.kind === "pairs"));
const solo = matchPlan(flat, playersOnMap(weakTeam, "de_mirage", elo, [spotOf(5, "Palace")]), { ...own, players: ["p1"] });
check("plan: duels of one player don't hide their weakest", solo.some((p) => p.kind === "weak" && p.name === "p5" && p.spot?.place === "Palace"));

// p1 has enough first duels on this map, p2 only overall: compared over every map.
const mixed = lobby({
  1: { style: style({ entry: { n: 800, won: 440 }, entryRate: 0.27 }), maps: [{ map: "de_mirage", matches: 80, wins: 40, kd: 1, style: style({ entry: { n: 200, won: 80 }, entryRate: 0.27 }) }] },
  2: { style: style({ entry: { n: 600, won: 330 }, entryRate: 0.15 }) },
});
check("plan: this map's share is never compared with one from every map", !matchPlan(playersOnMap(mixed, "de_mirage", elo), flat).some((p) => p.kind === "open" && p.insteadOf));
const duel = (id: string, by: string, victim: string, team: "CT" | "T"): HeatEvent =>
  ({ match: id, round: 1, tick: 1, kind: "duel", team, side: team, by: { id: by, x: 0, y: 0, z: 0, place: "A" }, victim: { id: victim, x: 0, y: 0, z: 0, place: "A" }, traded: false, hs: false, weapon: "ak47" }) as HeatEvent;
const mineOnly = lineupDuels([duel("m", "me", "foe", "T"), duel("m", "foe", "me", "CT"), duel("m", "random", "foe", "T"), duel("m", "foe", "random", "CT")], new Map([["m", "CT"]]), new Set(["me"]));
const sides = new Map([["m", "CT" as const]]);
check("own duels: one player with nearly all of them is named", mainPlayer(mineOnly, sides) === "me" && mainPlayer([duel("m", "me", "foe", "T"), duel("m", "mate", "foe", "T")], sides) === null);
check("own duels: a random teammate's don't count", mineOnly.length === 2);
check("demos of another map stay out", playersOnMap(enemy, "de_nuke", elo, [habit]).every((p) => p.demo === null));
check("team averages", us.avgElo === 2000);

console.log();
let failed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  if (!ok) failed++;
}
console.log(`\n${checks.length - failed}/${checks.length} passed`);
process.exit(failed > 0 ? 1 : 0);
