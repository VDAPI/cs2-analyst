/** Team overview: both teams' tries in a round, what goes to training, the rival to prepare, where the old screen leads. */
import { analyzeTactics, type TacticsInput } from "@/lib/analysis/tactics";
import {
  MIN_TRIES,
  bigLeadTick,
  buildTopics,
  clearlyBelow,
  deathsOf,
  enoughRounds,
  flip,
  isStrength,
  newestMissed,
  openingsBySide,
  oldScreenTarget,
  opponentOf,
  rankMistakes,
  rivalToPrepare,
  sideScores,
  splitTopics,
  triesOf,
  verdict,
  type PlayedRound,
  type Topic,
} from "@/lib/team/overview";
import type { RivalRow } from "@/lib/team/rival-list";
import { bestLead } from "@/lib/team/loss-reason";
import type { RoundBreakdown } from "@/lib/team/antistrat";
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
  check("three seconds to trade, exit frags after the round are nobody's trade", deathsOf(late).map((d) => d.traded).join() === "false,true,false");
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
    "the team's trades are the ones in its players' reports",
    report.reduce((n, s) => n + s.deaths, 0) === deathsOf(late).length && report.reduce((n, s) => n + s.tradedDeaths, 0) === deathsOf(late).filter((d) => d.traded).length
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
  check("nobody left at the plant is no retake", tryOf(round(plant, US.map((id, i) => [10 + i, "t1", id])), "retake").length === 0);
  check("pistols and forces by each team's own buy", tryOf(round({ number: 13, buy: "pistol" }), "pistol").length === 1 && tryOf(round({ theirBuy: "force" }), "force").length === 0 && tryOf(flip(round({ theirBuy: "force" })), "force").length === 1);

  // ─── Many rounds ───
  const topics = buildTopics([
    { matchId: "m2", map: "de_nuke", rounds: [round({ matchId: "m2", number: 3 }, [[10, "t1", "u1"], [20, "t1", "u2"]])] },
    { matchId: "m1", map: "de_mirage", rounds: [traded] },
  ]);
  const trade = topics.find((x) => x.key === "trade")!;
  check("tries of both teams, per map, weakest first", trade.us.played === 4 && trade.us.won === 1 && trade.them.won === 0 && trade.them.played === 2 && trade.maps[0].map === "de_nuke");
  check("a round is watched once, newest match first, a few seconds early", newestMissed(trade).map((m) => `${m.matchId}.${m.round}`).join() === "m2.3,m1.5" && trade.missed[0].tick === at(6));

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
  check("the rest keep their numbers, without what never happened", split.rest.map((x) => x.key).join() === "postPlant,trade" && split.check === null);
  const unsure = splitTopics([
    topic("retake", [9, 12], [6, 12]),
    topic("firstKill", [44, 90], [46, 90]),
    topic("lead", [27, 27], [22, 24]),
    topic("pistol", [3, 8], [5, 8]),
    topic("force", [9, 21], [10, 15]),
    topic("postPlant", [0, 3], [3, 3]),
  ]);
  check("nothing certain: the biggest gap over too few tries is worth a look", unsure.train.length === 0 && unsure.check?.key === "force");
  check("then what can be compared, the furthest behind first", unsure.rest.map((x) => x.key).join() === "firstKill,lead,postPlant,pistol,retake");
  check("a gap over a few tries or in a compared topic is not", splitTopics([topic("postPlant", [0, 3], [3, 3]), topic("retake", [10, 25], [15, 27]), topic("pistol", [3, 8], [5, 8])]).check === null);
  check("a map's side is red only when it is clearly below our average", clearlyBelow({ won: 3, played: 24 }, { won: 60, played: 120 }) && !clearlyBelow({ won: 2, played: 5 }, { won: 60, played: 120 }) && !clearlyBelow({ won: 5, played: 20 }, { won: 5, played: 20 }));

  // ─── Matches, players ───
  // Two rounds as T, one as CT, finished on CT: 1:1 and 1:0.
  const half = [
    { number: 11, winner: "CT", ctScore: 0, tScore: 1 },
    { number: 12, winner: "T", ctScore: 1, tScore: 1 },
    { number: 13, winner: "CT", ctScore: 2, tScore: 1 },
  ];
  const own = sideScores({ teamSide: "CT", scoreCT: 2, scoreT: 1, rounds: half });
  const theirs = sideScores({ teamSide: "T", scoreCT: 2, scoreT: 1, rounds: half });
  check("rounds per side, from both teams", own?.T.join(":") === "1:1" && own.CT.join(":") === "1:0" && theirs?.CT.join(":") === "1:1" && theirs.T.join(":") === "0:1");
  check("pistols of the match", own?.pistols.join(":") === "1:0" && theirs?.pistols.join(":") === "0:1");
  check("rounds that don't add up to the score say nothing", sideScores({ teamSide: "CT", scoreCT: 13, scoreT: 1, rounds: half }) === null);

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
  const old = rivalToPrepare([played, rival("empty", null, null)]);
  check("only teams we have played: the last one, not called the next", old?.rival.name === "played" && old.next === false);
  check("demos on their way count, no rivals at all is nobody", rivalToPrepare([rival("new", null, null, 2)])?.next === true && rivalToPrepare([]) === null);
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
  check("the team's mistakes come before each player's own", rankMistakes(mistakes).map((f) => f.type).join() === "bad_force,noise");
}
