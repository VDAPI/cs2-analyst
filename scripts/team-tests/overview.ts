/** Team overview: both teams' tries in a round, what goes to training, the rival to prepare, where the old screen leads. */
import { TRADE_WINDOW_S, analyzeTactics, type TacticsInput } from "@/lib/analysis/tactics";
import {
  MIN_TRIES,
  bigLeadTick,
  buildTopics,
  clearlyBelow,
  deathsOf,
  enoughRounds,
  flip,
  isStrength,
  leakLeads,
  mistakeMoments,
  openingsBySide,
  oldScreenTarget,
  opponentOf,
  rankMistakes,
  rivalToPrepare,
  sideLeak,
  slipTick,
  splitTopics,
  triesOf,
  verdict,
  type PlayedRound,
  type Topic,
} from "@/lib/team/overview";
import type { RivalRow } from "@/lib/team/rival-list";
import { bestLead } from "@/lib/team/loss-reason";
import type { AntiStratReport, RoundBreakdown } from "@/lib/team/antistrat";
import { rivalHeadline } from "@/lib/team/overview-rival";
import { answerLineup, leakStage, leakWhy } from "@/lib/team/overview-why";
import { buildTeamDashboard, type TeamMatchInput } from "@/lib/team/stats";

const US = ["u1", "u2", "u3", "u4", "u5"];
const THEM = ["t1", "t2", "t3", "t4", "t5"];
const TICK = 64;
const START = 1000;
const at = (s: number) => START + (15 + s) * TICK;

function round(over: Partial<Omit<PlayedRound, "kills">> = {}, kills: Array<[number, string, string]> = []): PlayedRound {
  return {
    matchId: "m1",
    number: 5,
    side: "CT",
    won: false,
    buy: "full",
    theirBuy: "full",
    tickRate: TICK,
    startTick: START,
    endTick: at(100),
    plantTick: null,
    us: new Set(US),
    them: new Set(THEM),
    kills: kills.map(([s, attackerSteamId, victimSteamId]) => ({ tick: at(s), attackerSteamId, victimSteamId })),
    ...over,
  };
}
const tryOf = (r: PlayedRound, key: string) => triesOf(r).filter((x) => x.key === key);
const topic = (key: Topic["key"], us: [number, number], them: [number, number]): Topic => ({
  key,
  us: { won: us[0], played: us[1] },
  them: { won: them[0], played: them[1] },
  recent: { won: 0, played: 0 },
  maps: [],
  missed: [],
});

export function run(check: (label: string, ok: boolean) => void) {
  // ─── One round, two teams ───
  const traded = round({}, [
    [10, "t1", "u1"],
    [12, "u2", "t1"],
    [30, "t2", "u2"],
    [40, "u3", "t2"],
  ]);
  check("a trade: the killer dies to a teammate in time", deathsOf(traded).map((d) => d.traded).join() === "true,false");
  check("the same kills from the other side", deathsOf(flip(traded)).map((d) => d.steamId).join() === "t1,t2" && flip(flip(traded)).side === "CT");
  check("the first kill is one team's win and the other's loss", !tryOf(traded, "firstKill")[0].won && tryOf(flip(traded), "firstKill")[0].won);
  const late = round({}, [
    [10, "t1", "u1"],
    [14, "u2", "t1"],
    [20, "t2", "u2"],
    [23, "u3", "t2"],
    [99, "t3", "u3"],
    [101, "u4", "t3"],
    [103, "t4", "u4"],
  ]);
  check("five seconds to trade, exit frags after the round are nobody's trade", deathsOf(late).map((d) => d.traded).join() === "true,true,false");
  const report = analyzeTactics({
    tickRate: TICK,
    players: [...US.map((steamId) => ({ steamId, name: steamId, team: "CT" as const })), ...THEM.map((steamId) => ({ steamId, name: steamId, team: "T" as const }))],
    rounds: [{ number: 5, startTick: START, endTick: late.endTick, winner: "T", winReason: "", ctScore: 0, tScore: 1, frames: [] }],
    kills: late.kills.map((k) => ({ ...k, roundNumber: 5, weapon: "ak47", attackerPosX: 0, attackerPosY: 0, attackerPosZ: 0, victimPosX: 0, victimPosY: 0, victimPosZ: 0 })),
    damages: [],
    shots: [],
    reloads: [],
    smokes: [],
    bombs: [],
    economy: [],
  } as TacticsInput).filter((s) => US.includes(s.steamId));
  check(
    "with the reports' window, the team's trades are the ones in its players' reports",
    report.reduce((n, s) => n + s.deaths, 0) === deathsOf(late).length && report.reduce((n, s) => n + s.tradedDeaths, 0) === deathsOf(late, TRADE_WINDOW_S).filter((d) => d.traded).length
  );
  const accidents = round({}, [
    [5, "u1", "u2"],
    [9, "world", "u3"],
    [20, "u4", "t1"],
  ]);
  check("team kills and falls are neither a first kill nor a death to trade", tryOf(accidents, "firstKill")[0].tick === at(20) && deathsOf(accidents).length === 0);

  const opened = openingsBySide([accidents, traded, round({ side: "T" }, [[10, "u4", "t1"]])], "u4");
  check("a player's first duels, per side", opened.CT.won === 1 && opened.CT.played === 1 && opened.T.won === 1 && openingsBySide([traded], "u1").CT.played === 1);

  const lead = round({}, [
    [10, "u1", "t1"],
    [20, "u1", "t2"],
    [40, "t3", "u1"],
  ]);
  const gone = round({}, [
    [10, "u1", "t1"],
    [20, "u1", "t2"],
    [22, "t3", "u1"],
  ]);
  check("a lead of two that lasts counts, one traded back at once doesn't", bigLeadTick(lead) === at(20) && bigLeadTick(gone) === null && bigLeadTick(flip(lead)) === null);
  const breakdown = (r: PlayedRound) => ({ endS: 100, duels: r.kills.map((k) => ({ s: (k.tick - at(0)) / TICK, ours: r.us.has(k.victimSteamId) })) }) as unknown as RoundBreakdown;
  check("the same lead as the match screen's reasons see", [lead, gone, traded].every((r) => (bigLeadTick(r) != null) === ((bestLead(breakdown(r)) ?? { us: 0, them: 0 }).us - (bestLead(breakdown(r)) ?? { us: 0, them: 0 }).them >= 2)));
  check("a lead won in the last second is not a lead to keep", bigLeadTick(round({ endTick: at(21) }, [[10, "u1", "t1"], [20, "u1", "t2"]])) === null);

  const plant = { plantTick: at(50) };
  check("their plant is our retake, ours is theirs", tryOf(round(plant, [[60, "t1", "u1"]]), "retake").length === 1 && tryOf(flip(round(plant, [[60, "t1", "u1"]])), "postPlant").length === 1);
  check("a save is no retake", tryOf(round(plant, [[10, "t1", "u1"]]), "retake").length === 0);
  const behind = round(plant, [[10, "t1", "u1"], [20, "t1", "u2"], [60, "u3", "t1"]]);
  check("two men down at the plant: the round was lost before it, for both teams", tryOf(behind, "retake").length === 0 && tryOf(flip(round(plant, [[10, "u1", "t1"], [20, "u1", "t2"]])), "postPlant").length === 0 && tryOf(flip(behind), "postPlant").length === 1);
  check("nobody left at the plant is no retake", tryOf(round(plant, US.map((id, i) => [10 + i, "t1", id])), "retake").length === 0);
  check("pistols and forces by each team's own buy", tryOf(round({ number: 13, buy: "pistol" }), "pistol").length === 1 && tryOf(round({ theirBuy: "force" }), "force").length === 0 && tryOf(flip(round({ theirBuy: "force" })), "force").length === 1);

  // ─── Many rounds ───
  const topics = buildTopics([
    { matchId: "m2", map: "de_nuke", rounds: [round({ matchId: "m2", number: 3 }, [[10, "t1", "u1"], [20, "t1", "u2"]])] },
    { matchId: "m1", map: "de_mirage", rounds: [traded] },
  ]);
  const trade = topics.find((x) => x.key === "trade")!;
  check("tries of both teams, per map, weakest first", trade.us.played === 4 && trade.us.won === 1 && trade.them.won === 0 && trade.them.played === 2 && trade.maps[0].map === "de_nuke");
  check("a round is watched once, newest match first, a few seconds early", trade.missed.map((m) => `${m.matchId}.${m.round}`).join() === "m2.3,m1.5" && trade.missed[0].tick === at(6));

  // ─── What goes to training ───
  check("a clear gap is worse, the same gap over few tries can't be told", verdict(topic("retake", [10, 45], [30, 57])) === -1 && verdict(topic("retake", [2, 9], [5, 10])) === 0);
  check("a small gap over few tries is chance", verdict(topic("retake", [10, 25], [13, 27])) === 0);
  check("better than them is said too", isStrength(topic("lead", [90, 100], [60, 100])));
  check("a rare thing done a bit less rarely than them is no strength", verdict(topic("trade", [40, 333], [20, 333])) === 1 && !isStrength(topic("trade", [40, 333], [20, 333])));
  check("a pistol gap is judged against an even split", verdict(topic("pistol", [6, 24], [18, 24])) === -1 && verdict(topic("pistol", [10, 22], [12, 22])) === 0);
  check("not a try under the limit", MIN_TRIES === 20 && verdict(topic("force", [0, 19], [40, 40])) === 0);
  const many = (key: Topic["key"]) => topic(key, [15, 30], [15, 30]);
  check("one match is too few rounds to say there is no gap", !enoughRounds([many("trade"), many("firstKill"), topic("retake", [3, 4], [2, 4])]) && enoughRounds([many("trade"), many("firstKill"), many("lead"), many("retake")]));
  const split = splitTopics([
    topic("retake", [10, 45], [30, 57]),
    topic("postPlant", [27, 57], [35, 45]),
    topic("trade", [100, 800], [200, 800]),
    topic("lead", [20, 60], [55, 60]),
    topic("force", [5, 60], [30, 60]),
    topic("pistol", [0, 0], [0, 0]),
  ]);
  check("three biggest gaps, a retake and a post-plant never both", split.train.map((x) => x.key).join() === "lead,force,retake");
  check("the rest keep their numbers, without what never happened", split.rest.map((x) => x.key).join() === "postPlant,trade");
  const unsure = splitTopics([
    topic("retake", [9, 12], [6, 12]),
    topic("firstKill", [44, 90], [46, 90]),
    topic("lead", [27, 27], [22, 24]),
    topic("pistol", [3, 8], [5, 8]),
    topic("force", [9, 21], [10, 15]),
    topic("postPlant", [0, 3], [3, 3]),
  ]);
  check("nothing certain is trained: only numbers, what can be compared first, the furthest behind on top", unsure.train.length === 0 && unsure.rest.map((x) => x.key).join() === "firstKill,lead,postPlant,force,pistol,retake");
  check("a map's side is red only when it is clearly below our average", clearlyBelow({ won: 3, played: 24 }, { won: 60, played: 120 }) && !clearlyBelow({ won: 2, played: 5 }, { won: 60, played: 120 }) && !clearlyBelow({ won: 5, played: 20 }, { won: 5, played: 20 }));

  // ─── The weak side ───
  const slips = round({}, [[10, "u1", "t1"], [20, "t2", "u1"], [30, "t2", "u2"], [40, "t3", "u3"]]);
  check("a lost round slips at the last kill that put them ahead", slipTick(slips) === at(30) && slipTick(round()) === at(0));
  /** `won` of `n` rounds on a side; the lost ones open with our death, the won ones with a plant and theirs. */
  const half = (matchId: string, side: "CT" | "T", won: number, n: number) =>
    Array.from({ length: n }, (_, i) =>
      round({ matchId, number: i + 1 + (side === "CT" ? 100 : 0), side, won: i < won, plantTick: (side === "T") === i < won ? at(50) : null, buy: i === n - 1 ? "eco" : "full" }, [i < won ? [10, "u1", "t1"] : [10, "t1", "u1"]])
    );
  const played2 = (ct: [number, number], tSide: [number, number]) => [{ matchId: "m1", map: "de_nuke", rounds: [...half("m1", "CT", ...ct), ...half("m1", "T", ...tSide)] }];
  const leak = sideLeak(played2([24, 30], [8, 30]));
  check("a side surely under half and under the other one is what costs us", leak?.side === "T" && leak.map === null && leak.us.won === 8 && leak.other.won === 24 && leak.lost.here === 22 && leak.lost.all === 28);
  check("their number on it is what they won on it against us", leak?.them.won === 6 && leak.them.played === 30);
  check("step by step: first kill, plant, after it", leak?.steps.map((s) => `${s.key}${s.us.won}/${s.us.played}`).join() === "firstKill8/30,plant8/30,postPlant8/8");
  check("rounds to watch are the lost ones we had money for", leak?.missed.length === 21);
  check("lost before the bomb went down or after it", leak?.lostAt.before === 22 && leak.lostAt.after === 0);
  check("a step is behind only when that is certain", leak?.steps.map((s) => s.worse).join() === "true,false,false" || leak?.steps.every((s) => !s.worse) === true);
  check("alike sides, a decent weaker side or a few rounds are no leak", !sideLeak(played2([12, 30], [8, 30])) && !sideLeak(played2([27, 30], [15, 30])) && !sideLeak(played2([10, 12], [2, 12])));
  const onNuke = (won: number) => [
    { matchId: "m2", map: "de_nuke", rounds: [...half("m2", "CT", won, 30), ...half("m2", "T", 15, 30)] },
    { matchId: "m3", map: "de_mirage", rounds: [...half("m3", "CT", 20, 30), ...half("m3", "T", 14, 30)] },
  ];
  const oneMap = sideLeak(onNuke(6));
  check("one map's side, next to the same side on our other maps", oneMap?.map === "de_nuke" && oneMap.side === "CT" && oneMap.us.won === 6 && oneMap.other.won === 20 && oneMap.them.won === 15 && oneMap.missed.every((x) => x.matchId === "m2"));
  check("a map that only looks bad among many is not one", sideLeak(onNuke(11)) === null);
  check("it leads unless a training costs more rounds", leakLeads(leak, []) && leakLeads(leak, [topic("retake", [10, 20], [14, 20])]) && !leakLeads(leak, [topic("force", [5, 60], [30, 60])]) && !leakLeads(null, []));

  // ─── Why it loses ───
  type Duel = RoundBreakdown["duels"][number];
  const ourDeath = (over: Partial<Duel> = {}): Duel => ({ s: 8, killer: "t1", victim: "u1", ours: true, weapon: "awp", k: [-1150, -720], v: [380, -250], kPlace: "Snipers Nest", vPlace: "Top of Mid", traded: false, ...over });
  const lostT = (n: number, duels: Duel[], smokeS?: number): RoundBreakdown =>
    ({
      matchId: "m1", round: n, side: "T", buy: "full", won: false, tick: 5000, hitS: null, plantS: null, endS: 60, endReason: "ELIMINATION", aliveAtPlant: null, retake: null, duels,
      thrown: smokeS == null ? [] : [{ type: "SMOKE", place: "Snipers Nest", s: smokeS, by: "u2", from: null, x: -1150, y: -700 }],
    }) as unknown as RoundBreakdown;
  const why = (rounds: RoundBreakdown[]) =>
    leakWhy({ side: "T", map: null, lostAt: { before: rounds.length, after: 0 } }, [{ map: "de_mirage", report: { matches: [{ map: "de_mirage" }], rounds } as unknown as AntiStratReport }], [{ matchId: "m1", tickRate: 64 }]);
  const fromWindow = [3, 4, 5, 6].map((n) => lostT(n, [ourDeath()], 8));
  const found = why([...fromWindow, lostT(7, [ourDeath({ vPlace: "Palace Interior", kPlace: "Stairs" })])]);
  check("the shared reason with its place and where they shoot from", found?.reason === "opening" && found.n === 5 && found.of === 5 && found.at?.place === "Top Mid" && found.at.n === 4 && found.from?.place === "Window" && found.from.awp === 4);
  check("walking out while our smoke is still landing: wait for it", found?.answer === "smokeFirst");
  check("shot through a standing smoke, or at arm's length: no such advice", why(fromWindow.map((r) => ({ ...r, thrown: r.thrown.map((g) => ({ ...g, s: 4 })) })))?.answer === null && why(fromWindow.map((r) => ({ ...r, duels: [ourDeath({ k: [300, -250] })] })))?.answer === null);
  check("two rounds share nothing yet, and money rounds are no way to play", why(fromWindow.slice(0, 2)) === null && why(fromWindow.map((r) => ({ ...r, buy: "eco" as const }))) === null);
  check("the moments open in the replay just before it", found?.moments.length === 5 && found.moments[0].round === 3 && found.moments[0].tick < 5000);
  check("the stage most rounds are lost at", leakStage({ lostAt: { before: 3, after: 9 } }) === "after");

  // ─── Rival ───
  const rival = (name: string, lastDemo: string | null, met: string | null, busy = 0): RivalRow => ({
    id: name,
    name,
    folderId: null,
    players: [],
    maps: [],
    demos: lastDemo ? 1 : 0,
    lastDemo,
    lastMeeting: met ? { date: met, us: 13, them: 5 } : null,
    busy,
  });
  const played = rival("played", "2026-12-20", "2026-12-20");
  check("the rival scouted since we last met goes first", rivalToPrepare([played, rival("next", "2026-12-18", null)])?.rival.name === "next");
  check("the captain's pick wins, even one we have just played", rivalToPrepare([rival("next", "2026-12-18", null), { ...played, pinned: true }])?.rival.name === "played");
  const old = rivalToPrepare([played, rival("empty", null, null)]);
  check("only teams we have played: the last one, not called the next", old?.rival.name === "played" && old.next === false);
  check("demos on their way count, no rivals at all is nobody", rivalToPrepare([rival("new", null, null, 2)])?.next === true && rivalToPrepare([]) === null);
  // ─── What to know about the rival ───
  /** `b` of `n` full buys on attack go B, every one of those won. */
  const sheet = (map: string, b: number, n: number) => ({
    map,
    report: {
      map,
      names: {},
      matches: [{ matchId: map }],
      rounds: Array.from({ length: n }, (_, i) => ({
        matchId: map, round: 3 + i, side: "T", buy: "full", won: i < b, aim: i < b ? "B" : "A", awp: null, awpKills: [], hitS: null, playersOnSite: 0,
        paths: [], positions: [], thrown: [], duels: [], aggression: [],
      })),
    } as unknown as AntiStratReport,
  });
  const head = rivalHeadline([sheet("de_nuke", 5, 8), sheet("de_inferno", 8, 9)]);
  check("the rival's strongest habit over every map, with the sheet it is on", head?.map === "de_inferno" && head.habit.kind === "aim" && head.habit.n === 8 && head.habit.answer != null);
  check("nothing certain about the rival is not a headline", rivalHeadline([sheet("de_nuke", 2, 3)]) === null && rivalHeadline([]) === null);
  const names = [...THEM.map((id) => ({ steamId: id, name: `nick_${id}` }))];
  check("an opponent is a known rival or the players' nicks", opponentOf(names, [{ name: "Orka", steamIds: ["t1", "t2", "t3", "x"] }]).name === "Orka" && opponentOf(names, [{ name: "Szum", steamIds: [] }]).name.startsWith("nick_t1, nick_t2"));

  // ─── Old screen ───
  check("the old screen leads to a team that can take the folders", oldScreenTarget([{ id: "a", role: "PLAYER" }, { id: "b", role: "COACH" }], true) === "/team/b/rivals");
  check("who can't move them keeps them", oldScreenTarget([{ id: "a", role: "PLAYER" }], true) === null && oldScreenTarget([], true) === null);
  check("nothing old: the team, or starting one", oldScreenTarget([{ id: "a", role: "PLAYER" }], false) === "/team/a/rivals" && oldScreenTarget([], false) === "/team");

  // ─── Mistakes ───
  const input: TeamMatchInput = {
    matchId: "m",
    map: "de_mirage",
    date: "2026-12-20",
    teamSide: "CT",
    scoreCT: 1,
    scoreT: 0,
    rounds: [{ number: 1, winner: "CT", ctScore: 1, tScore: 0, planted: false }],
    players: US.map((steamId) => ({ steamId, name: steamId, team: "CT", kills: 0, deaths: 0, assists: 0, adr: 0, hltvRating: 1, firstKills: 0, firstDeaths: 0, clutchWins: 0, clutchAttempts: 0, utilityDamage: 0, flashAssists: 0 })),
    trades: [],
    findings: [
      ...US.map((steamId) => ({ steamId, type: "bad_force", category: "economy", severity: "high", roundNumber: 4 })),
      ...[1, 2, 3, 4].map((roundNumber) => ({ steamId: "u1", type: "noise", category: "sound", severity: "low", roundNumber })),
    ],
  };
  const mistakes = buildTeamDashboard([input], US).findings;
  const force = mistakes.find((f) => f.type === "bad_force")!;
  check("one bad force of the team is one mistake, not five", force.count === 1 && force.high === 1 && force.players.length === 5);
  const smoke = (key: string, x: number, over: object = {}) => ({ key, type: "SMOKE" as const, side: "T" as const, technique: "stand" as const, speed: 0, land: { x, y: 0, z: 0 }, ...over });
  const lineupAt = (...base: ReturnType<typeof smoke>[]) => answerLineup(base, { x: 1000, y: 0 }, (x, y) => [x, y])?.key ?? null;
  check("the advice's lineup lands on the shooter, the most thrown one first", lineupAt(smoke("far", 100), smoke("a", 1200), smoke("b", 1000)) === "a" && lineupAt(smoke("far", 100)) === null);
  check("the advice's lineup is the attack's smoke that can be trained", lineupAt(smoke("ct", 1000, { side: "CT" }), smoke("fl", 1000, { type: "FLASH" }), smoke("run", 1000, { technique: "run", speed: 240 })) === null);
  const watch = mistakeMoments(
    [{ matchId: "m", map: "de_mirage", rounds: [round({ matchId: "m" })] }],
    new Map([["m", [...input.findings, { steamId: "stranger", type: "noise", category: "sound", severity: "low", roundNumber: 9 }].map((f, i) => ({ ...f, roundNumber: f.roundNumber!, tick: 9000 - i }))]]),
    US
  );
  check("a mistake plays exactly the moments it counts, in order", mistakes.every((f) => watch.get(f.type)?.length === f.count) && watch.get("noise")!.every((m, i, a) => i === 0 || m.tick >= a[i - 1].tick));
  check("the team's mistakes come before each player's own", rankMistakes(mistakes).map((f) => f.type).join() === "bad_force,noise");
}
