/**
 * Regression test for round winners, win reasons and per-round sides.
 * Run: npm run test:sides
 *
 * - demoparser2 returns round_end winner/reason as NUMBERS (2 = T, 3 = CT;
 *   CS2 RoundEndReason). Treating them as strings made every round a CT
 *   elimination win.
 * - Sides are resolved per round: the live team_num samples first, then the
 *   MR12 + MR3-overtime rule counted back from the last round (so a match that
 *   ends before halftime has no swap, and OT halves swap correctly).
 * - Pages infer the same per-round sides from stored winners + scores.
 * - Grenade damage windows, bomb-site letters.
 * - A round played again after the server restored a backup counts once.
 * - The roster: no coaches, a team for everyone who left early.
}

 * - The match economy screen (src/lib/match/economy.ts): gear groups, loss bonus, advice.
 *
 * No demo file required — everything here is pure.
 */
import {
  assignGrenadeDamage,
  bombSiteLetter,
  pistolRoundNumbers,
  resolveTeamASides,
  scoreRounds,
} from "@/lib/parsers/demo-parser";
import { parseRoundWinner, parseWinReason } from "@/lib/parsers/round-end";
import { resolveRounds, roundForTick } from "@/lib/parsers/round-bounds";
import { resolveRoster } from "@/lib/parsers/roster";
import {
  createSideResolver,
  halfIndex,
  playerSideAtRound,
  ruleSideAtRound,
  sideInRound,
  teamASidesFromScores,
  type Side,
} from "@/lib/utils/sideSplit";
import { detectClutchesBySide } from "@/lib/utils/clutches";
import { axisMark, buildMatchOverview, liveStartsOf, type OverviewRoundInput } from "@/lib/match/overview";
import { buildEconomy, buyTypeOf, economyTotals, lossBonusAt, recordedBeforeBuyEnd, type EconomyInput } from "@/lib/match/economy";

const checks: [string, boolean][] = [];
const check = (label: string, ok: boolean) => checks.push([label, ok]);

// ─── 1. round_end rows as demoparser2 0.41 returns them ──────

const rawRows: Array<{ winner: unknown; reason: unknown; message: string }> = [
  { winner: 2, reason: 9, message: "#SFUI_Notice_Terrorists_Win" },
  { winner: 3, reason: 7, message: "#SFUI_Notice_Bomb_Defused" },
  { winner: 2, reason: 1, message: "#SFUI_Notice_Target_Bombed" },
  { winner: 3, reason: 8, message: "#SFUI_Notice_CTs_Win" },
  { winner: 3, reason: 12, message: "#SFUI_Notice_Target_Saved" },
  { winner: 2, reason: 18, message: "#SFUI_Notice_CTs_Surrender" },
];
const parsed = rawRows.map((r) => ({
  winner: parseRoundWinner(r.winner, r.message),
  reason: parseWinReason(r.reason, r.message),
}));
check(
  "numeric winners: 2 → T, 3 → CT",
  parsed.map((p) => p.winner).join(",") === "T,CT,T,CT,CT,T"
);
check(
  "numeric reasons map to the enum",
  parsed.map((p) => p.reason).join(",") ===
    "ELIMINATION,BOMB_DEFUSED,BOMB_EXPLODED,ELIMINATION,TIME_RAN_OUT,ELIMINATION"
);
check("string winners still work", parseRoundWinner("T") === "T" && parseRoundWinner("CT") === "CT");
check("numeric strings work", parseRoundWinner("2") === "T" && parseRoundWinner("3") === "CT");
check("draw / unknown winner → null", parseRoundWinner(1) === null && parseRoundWinner(null) === null);
check("winner from message when the field is missing", parseRoundWinner(undefined, "#SFUI_Notice_Bomb_Defused") === "CT");
check("string reasons still work", parseWinReason("bomb_defused") === "BOMB_DEFUSED" && parseWinReason("target_saved") === "TIME_RAN_OUT");

// ─── 2. MR12 + MR3 rule ──────────────────────────────────────

// Regulation 13:11 (24 rounds), player finished CT.
check("24 rounds: round 1 swapped", ruleSideAtRound("CT", 1, 24) === "T");
check("24 rounds: round 13 as finished", ruleSideAtRound("CT", 13, 24) === "CT");
// Short match (surrender in round 10): nobody swapped.
check("10-round match: round 1 as finished", ruleSideAtRound("CT", 1, 10) === "CT");
// OT1 ends in round 30. Sides: 1-12 S, 13-27 !S, 28-30 S.
check("OT 30 rounds: round 1 as finished", ruleSideAtRound("CT", 1, 30) === "CT");
check("OT 30 rounds: round 20 swapped", ruleSideAtRound("CT", 20, 30) === "T");
check("OT 30 rounds: round 26 swapped", ruleSideAtRound("CT", 26, 30) === "T");
check("OT 30 rounds: round 29 as finished", ruleSideAtRound("CT", 29, 30) === "CT");
// OT2 ends in round 36. 31-33 same as 28-30, 34-36 swapped.
check("OT 36 rounds: round 1 swapped", ruleSideAtRound("CT", 1, 36) === "T");
check("OT 36 rounds: round 32 swapped", ruleSideAtRound("CT", 32, 36) === "T");
check("OT 36 rounds: round 35 as finished", ruleSideAtRound("CT", 35, 36) === "CT");

// ─── 3. Live samples beat the rule; scores credited per round ─

// teamA (finished CT) = a1, a2; teamB (finished T) = b1, b2.
const roster = new Map<string, { team: Side }>([
  ["a1", { team: "CT" }],
  ["a2", { team: "CT" }],
  ["b1", { team: "T" }],
  ["b2", { team: "T" }],
]);
const live = (aTeamNum: number) =>
  new Map([
    ["a1", aTeamNum],
    ["a2", aTeamNum],
    ["b1", 5 - aTeamNum],
    ["b2", 5 - aTeamNum],
  ]);

// Short match: 10 rounds, teamA was CT all along (no halftime).
{
  const roundNumbers = Array.from({ length: 10 }, (_, i) => i + 1);
  const sides = resolveTeamASides({
    roundNumbers,
    liveTeamsByRound: new Map(roundNumbers.map((n) => [n, live(3)])),
    playerRoster: roster,
  });
  check("short match: teamA CT in round 1 (live)", sides.get(1) === "CT");
  // Same match without samples: rule must agree.
  const ruled = resolveTeamASides({ roundNumbers, liveTeamsByRound: new Map(), playerRoster: roster });
  check("short match: rule fallback agrees", ruled.get(1) === "CT" && ruled.get(10) === "CT");

  // Ts win 8, CTs win 2 → teamB (T all match) 8, teamA 2.
  const winners: Side[] = ["T", "CT", "T", "T", "CT", "T", "T", "T", "T", "T"];
  const rounds = winners.map((w, i) => ({ number: i + 1, winner: w, ctScore: 0, tScore: 0 }));
  const score = scoreRounds(rounds, sides);
  check("short match score 2:8", score.teamA === 2 && score.teamB === 8);
  check("cumulative scores", rounds[1].ctScore === 1 && rounds[1].tScore === 1);

  // Page side inference from stored rounds agrees with the parser.
  const inferred = teamASidesFromScores(rounds);
  check("pages infer teamA CT in every round", [...inferred.values()].every((s) => s === "CT"));
}

// Overtime 16:14 in round 30: teamA T in 1-12, CT in 13-27, T in 28-30.
{
  const roundNumbers = Array.from({ length: 30 }, (_, i) => i + 1);
  const teamASide = (n: number): Side => (n <= 12 || n >= 28 ? "T" : "CT");
  const sides = resolveTeamASides({
    roundNumbers,
    liveTeamsByRound: new Map(roundNumbers.map((n) => [n, live(teamASide(n) === "CT" ? 3 : 2)])),
    playerRoster: roster,
  });
  check("OT: live sides used per round", roundNumbers.every((n) => sides.get(n) === teamASide(n)));

  // teamA wins exactly rounds 1-16, so 16:14.
  const rounds = roundNumbers.map((n) => ({
    number: n,
    winner: n <= 16 ? teamASide(n) : teamASide(n) === "CT" ? ("T" as Side) : ("CT" as Side),
    ctScore: 0,
    tScore: 0,
  }));
  const score = scoreRounds(rounds, sides);
  check("OT score 16:14 credited to teamA", score.teamA === 16 && score.teamB === 14);

  const sideAt = createSideResolver(rounds);
  check("OT page resolver: a1 T in round 5", sideAt("CT", 5) === "T");
  check("OT page resolver: a1 CT in round 26", sideAt("CT", 26) === "CT");
  check("OT page resolver: b1 CT in round 29", sideAt("T", 29) === "CT");

  // Clutch in round 29: teamB (CT there) left 1v2 and loses (T win).
  const clutches = detectClutchesBySide({
    rounds: [
      {
        id: "r29",
        number: 29,
        winner: "T",
        kills: [{ tick: 1, attackerSteamId: "a1", victimSteamId: "b1" }],
      },
    ],
    finalTeamBySteamId: new Map([...roster].map(([id, v]) => [id, v.team])),
    sideAt,
  });
  check(
    "OT clutch: b2 on CT, lost",
    clutches.length === 1 && clutches[0].clutcherSteamId === "b2" && clutches[0].clutcherTeam === "CT" && !clutches[0].won
  );
}

// ─── 4. Grenade damage windows ───────────────────────────────

{
  const dmg = assignGrenadeDamage(
    [
      { index: 0, kind: "MOLOTOV", throwerSteamId: "a1", startTick: 1000, endTick: 1450 },
      { index: 1, kind: "MOLOTOV", throwerSteamId: "a1", startTick: 1200, endTick: 1650 },
      { index: 2, kind: "HE", throwerSteamId: "a1", startTick: 1100, endTick: 1108 },
    ],
    [
      // Burn damage spread over seconds — all belongs to molotov 0 …
      { attackerSteamId: "a1", tick: 1010, kind: "MOLOTOV", damage: 8 },
      { attackerSteamId: "a1", tick: 1150, kind: "MOLOTOV", damage: 8 },
      // … until molotov 1 starts burning; then the latest one gets it
      { attackerSteamId: "a1", tick: 1500, kind: "MOLOTOV", damage: 5 },
      // HE on the detonate tick
      { attackerSteamId: "a1", tick: 1100, kind: "HE", damage: 40 },
      // Another player's fire never counts for a1
      { attackerSteamId: "b1", tick: 1010, kind: "MOLOTOV", damage: 30 },
    ]
  );
  check("molotov collects its whole burn", dmg.get(0) === 16);
  check("overlapping molotov gets the later hits", dmg.get(1) === 5);
  check("HE damage on detonate tick", dmg.get(2) === 40);
}

// ─── 5. Bomb site letters ────────────────────────────────────

check("site entity index + place name → letter", bombSiteLetter(184, "BombsiteA") === "A");
check("letter passes through", bombSiteLetter("B", undefined) === "B");
check("unknown index without place → undefined", bombSiteLetter(185, "CTSpawn") === undefined);

// ─── sideSplit edge cases ────────────────────────────────────

check("halfIndex: regulation halves", halfIndex(1) === 0 && halfIndex(12) === 0 && halfIndex(13) === 1 && halfIndex(24) === 1);
check("halfIndex: MR3 overtime halves", halfIndex(25) === 2 && halfIndex(27) === 2 && halfIndex(28) === 3 && halfIndex(31) === 4);
check("rule: round past lastRound treated as the last half", ruleSideAtRound("T", 20, 12) === "T");
check("rule: entering OT keeps the side (24 → 25)", ruleSideAtRound("CT", 24, 27) === ruleSideAtRound("CT", 25, 27));
check("rule: 28-round OT, round 24 as finished", ruleSideAtRound("CT", 24, 28) === "T" && ruleSideAtRound("CT", 28, 28) === "CT");
check("playerSideAtRound defaults to a 24-round match", playerSideAtRound("CT", 1) === "T" && playerSideAtRound("CT", 13) === "CT");
{
  // sideInRound reads a Map or a plain record, and falls back to the rule.
  const asRecord: Record<number, Side> = { 1: "T", 2: "CT" };
  check("sideInRound: record, teamA (finished CT)", sideInRound("CT", 1, asRecord, 24) === "T");
  check("sideInRound: record, teamB is the other side", sideInRound("T", 2, asRecord, 24) === "T");
  check("sideInRound: missing round falls back to the rule", sideInRound("CT", 5, new Map<number, Side>(), 24) === "T");
}
{
  // A round whose score moves by 2 (data glitch) or has no winner uses the rule;
  // unsorted input is fine.
  const rounds = [
    { number: 2, winner: "CT", ctScore: 1, tScore: 1 },
    { number: 1, winner: "T", ctScore: 1, tScore: 0 },
    { number: 3, winner: "", ctScore: 1, tScore: 2 },
    { number: 4, winner: "CT", ctScore: 3, tScore: 2 },
  ];
  const sides = teamASidesFromScores(rounds);
  check("scores: teamA scored as T in round 1", sides.get(1) === "T");
  check("scores: teamB scored as CT in round 2 → teamA T", sides.get(2) === "T");
  check("scores: no winner → rule fallback", sides.get(3) === ruleSideAtRound("CT", 3, 4));
  check("scores: +2 jump → rule fallback", sides.get(4) === ruleSideAtRound("CT", 4, 4));
  check("scores: empty match → empty map", teamASidesFromScores([]).size === 0);
  const resolve = createSideResolver(rounds);
  check("resolver: teamB player is the other side", resolve("T", 1) === "CT" && resolve("CT", 1) === "T");
}

// ─── Pistol rounds follow the match format ───────────────────

{
  const sidesOf = (half: number, last: number) =>
    new Map(
      Array.from({ length: last }, (_, i): [number, Side] => [i + 1, i + 1 <= half ? "T" : "CT"])
    );
  const set = (s: Set<number>) => [...s].sort((a, b) => a - b).join(",");
  check("MR12: pistols 1 and 13", set(pistolRoundNumbers(sidesOf(12, 24))) === "1,13");
  check("wingman MR8: pistols 1 and 9", set(pistolRoundNumbers(sidesOf(8, 16))) === "1,9");
  check("short match without halftime: only round 1", set(pistolRoundNumbers(sidesOf(10, 10))) === "1");
  check("empty match: no pistols", pistolRoundNumbers(new Map()).size === 0);
  // Overtime halves swap too but start with full money: not pistol rounds.
  const ot = resolveTeamASides({
    roundNumbers: Array.from({ length: 30 }, (_, i) => i + 1),
    liveTeamsByRound: new Map(),
    playerRoster: roster,
  });
  check("OT 30 rounds (rule fallback): pistols 1 and 13 only", set(pistolRoundNumbers(ot)) === "1,13");
  // A gap in the round list never fakes a swap.
  const gap = new Map<number, Side>([[1, "T"], [2, "T"], [4, "CT"], [5, "CT"]]);
  check("gap in rounds is not a swap", set(pistolRoundNumbers(gap)) === "1");
}

// ─── Restored rounds ─────────────────────────────────────────

{
  // Rounds 1-3 are played, then the server goes back to the start of round 2:
  // round 2 and 3 are played again. Counter values as on a real demo.
  const at = (tick: number) => ({ tick });
  const end = (tick: number, winner: number, played: number | undefined) => ({ tick, winner, reason: 8, total_rounds_played: played });
  const input = {
    roundStarts: [100, 5000, 10000, 15000, 20000].map(at),
    freezeEnds: [1400, 6300, 11300, 16300, 21300].map(at),
    matchStartTick: 100,
    roundEnds: [end(4500, 3, 1), end(9500, 3, 2), end(14500, 3, 3), end(14900, 0, 1), end(19500, 2, 2), end(24500, 2, 3)],
  };
  const rounds = resolveRounds(input);
  check("restored rounds count once", rounds.length === 3 && rounds.map((r) => r.number).join() === "1,2,3");
  check("the replayed version is the one kept", rounds.map((r) => r.winner).join() === "CT,T,T");
  check("replayed rounds keep their own ticks", rounds[1].startTick === 15000 && rounds[1].freezeEndTick === 16300 && rounds[1].endTick === 19500);
  check("events of void rounds belong to no round", roundForTick(7000, rounds) === null && roundForTick(12000, rounds) === null);
  check("events just after a round end stay with it", roundForTick(4500 + 300, rounds) === 1);
  check("events of the replayed round", roundForTick(17000, rounds) === 2);

  const plain = resolveRounds({ ...input, roundEnds: input.roundEnds.map(({ tick, winner, reason }) => ({ tick, winner, reason })) });
  check("without the game's counter every won round is kept", plain.length === 5);
  check("a round before the match start is skipped", resolveRounds({ ...input, matchStartTick: 4600 }).every((r) => r.startTick >= 5000));
}

// ─── Roster ──────────────────────────────────────────────────

{
  const info = [
    { name: "a", steamid: "a", team_number: 3 },
    { name: "b", steamid: "b", team_number: 3 },
    { name: "left", steamid: "left", team_number: 0 },
    { name: "x", steamid: "x", team_number: 2 },
    { name: "Coach", steamid: "coach", team_number: 2 },
    { name: "GOTV", steamid: "", team_number: 1 },
  ];
  // "left" played round 1 with x, on CT; the sides swapped later (x finished on T).
  const live = new Map([
    [1, new Map([["a", 2], ["b", 2], ["left", 3], ["x", 3], ["coach", 3]])],
    [2, new Map([["a", 3], ["b", 3], ["x", 2], ["coach", 2]])],
  ]);
  const roster = resolveRoster(info, new Set(["a", "b", "left", "x"]), live);
  check("a coach is not a player", !roster.has("coach") && roster.size === 4);
  check("who left early keeps their teammates' team", roster.get("left")?.team === "T");
  check("final sides from the demo", roster.get("a")?.team === "CT" && roster.get("x")?.team === "T");
  check("everyone counts when the ticks can't be read", resolveRoster(info, null, live).size === 5);
}

// ─── Match screen: rounds from one team's view (R01) ─────────

{
  const players = [1, 2, 3, 4, 5].flatMap((n) => [
    { steamId: `a${n}`, name: `A${n}`, team: "CT" },
    { steamId: `b${n}`, name: `B${n}`, team: "T" },
  ]);
  const kill = (id: string, tick: number, attacker: string, victim: string) => ({
    id,
    tick,
    attackerSteamId: attacker,
    attackerName: attacker,
    victimSteamId: victim,
    victimName: victim,
    weapon: "ak47",
    headshot: false,
    wallbang: false,
    throughSmoke: false,
    noScope: false,
  });
  /** 30 rounds, regulation 12:12 with a swap after 12, then an overtime 4:2 for team A. */
  const sidesA = (n: number): Side => ruleSideAtRound("CT", n, 30);
  const rounds: OverviewRoundInput[] = [];
  let a = 0;
  let b = 0;
  for (let n = 1; n <= 30; n++) {
    const aWins = n <= 24 ? n % 2 === 0 : n <= 28;
    if (aWins) a++;
    else b++;
    rounds.push({
      id: `r${n}`,
      number: n,
      winner: aWins ? sidesA(n) : sidesA(n) === "CT" ? "T" : "CT",
      winReason: "ELIMINATION",
      endTick: n * 1000 + 900,
      ctScore: a,
      tScore: b,
      ctEquipVal: 1000,
      tEquipVal: 2000,
      buyType_CT: "ECO",
      buyType_T: "FULL_BUY",
      kills: [],
      bombs: [],
    });
  }
  // Round 2 (A wins): A1 alone against two after four A deaths, wins with a 3K.
  rounds[1].kills = [
    kill("k1", 2100, "a1", "b1"),
    kill("k2", 2110, "b2", "a2"),
    kill("k3", 2120, "a3", "b2"),
    kill("k4", 2130, "b3", "a3"),
    kill("k5", 2140, "a4", "b3"),
    kill("k6", 2150, "b4", "a4"),
    kill("k7", 2160, "b4", "a5"),
    kill("k8", 2170, "a1", "b4"),
    kill("k9", 2180, "a1", "b5"),
    kill("k10", 2950, "b5", "b1"),
  ];
  rounds[1].bombs = [
    { tick: 2145, type: "PLANTED", playerSteamId: "b4", site: "A" },
    { tick: 2990, type: "PLANTED", playerSteamId: "b4", site: "B" },
    { tick: 2146, type: "DROPPED", playerSteamId: "b4", site: null },
  ];
  const input = { tickRate: 64, players, rounds };
  const mine = buildMatchOverview({ ...input, viewerId: "a1" });
  const theirs = buildMatchOverview({ ...input, viewerId: "b1" });
  const nobody = buildMatchOverview({ ...input, viewerId: "x" });
  const shape = (o: typeof mine) => o.segments.map((s) => `${s.kind}${s.index}${s.side ?? ""} ${s.score.join(":")}`).join(", ");
  check("overview: halves and the overtime, own team first", shape(mine) === `half1${sidesA(1)} 6:6, half2${sidesA(13)} 6:6, overtime1 4:2`);
  check("overview: the other team sees the mirror", shape(theirs) === `half1${sidesA(13)} 6:6, half2${sidesA(1)} 6:6, overtime1 2:4`);
  check("overview: viewer outside the match is neutral, CT finishers first", !nobody.viewer && shape(nobody) === shape(mine));
  const r2 = mine.segments[0].rounds[1];
  check("overview: own buy follows the side played", r2.own.buy === (sidesA(2) === "CT" ? "ECO" : "FULL_BUY") && r2.own.buy !== r2.opp.buy);
  check("overview: events in time order, late plant dropped, late kill marked",
    r2.events.map((e) => e.kind[0]).join("") === "kkkkkpkkkkk" && r2.events.filter((e) => e.late).length === 1 && r2.plantTick === 2145);
  check("overview: a team kill is marked and is no frag", r2.events.some((e) => e.kind === "kill" && e.teamKill) && r2.marks.every((m) => m.name !== "B5"));
  check("overview: axis shows the won 1vX or 3K, never a lost 1vX",
    axisMark(r2)?.steamId === "a1" && axisMark({ marks: [{ label: "1v3", steamId: "b1", name: "B1", own: false, me: false, won: false }] }) === null);
  check("overview: a round without events has no known ending", mine.segments[0].rounds[0].end === null && r2.end === "elimination");
  check("overview: traded deaths are counted", mine.tradedDeaths.a2 === 1);
  const coach = buildMatchOverview({ ...input, viewerId: null, ourTeam: "T" });
  check("overview: a coach sees the match from the team's side, with no plays of their own", coach.viewer && coach.ownTeam === "T" && shape(coach) === shape(theirs) && coach.segments.every((s) => s.rounds.every((r) => r.marks.every((m) => !m.me))));
  check("overview: no rounds, no segments", buildMatchOverview({ ...input, rounds: [], viewerId: null }).segments.length === 0);
  const starts = liveStartsOf(
    [
      { roundNumber: 1, tick: 500, roundTime: 0 },
      { roundNumber: 1, tick: 1640, roundTime: 10 },
      { roundNumber: 2, tick: 9000, roundTime: 0 },
    ],
    64
  );
  check("live start: read back from a finding, a clamped 0 says nothing", starts.get(1) === 1000 && !starts.has(2));
}

// ─── Match economy screen ─────────────────────────────────────

{
  check(
    "full buy: rifle + vest over the starting pistol (CT $3,750, T $3,550 of gear)",
    buyTypeOf(3750, "CT") === "FULL_BUY" && buyTypeOf(3700, "CT") === "FORCE_BUY" &&
      buyTypeOf(3550, "T") === "FULL_BUY" && buyTypeOf(3500, "T") === "FORCE_BUY" &&
      buyTypeOf(999, "CT") === "ECO" && buyTypeOf(1000, "CT") === "HALF_BUY"
  );

  // A real match's shape: we are CT the whole match (2:8, surrendered before R10 went live).
  const winners = "TCTTCTTTTT";
  type Money = [gear: number, left: number];
  const flat = (gear: number, left: number): Money[] => Array.from({ length: 5 }, () => [gear, left] as Money);
  const make = (
    custom: Record<number, { us?: Money[]; them?: Money[]; died?: string[] }>,
    opts: { early?: boolean; team?: Side; seq?: string } = {}
  ) => {
    let a = 0;
    let b = 0;
    const rounds: EconomyInput["rounds"] = [...(opts.seq ?? winners)].map((w, i) => {
      const n = i + 1;
      if (w === "C") a++;
      else b++;
      const us = custom[n]?.us ?? flat(4500, 0);
      const them = custom[n]?.them ?? flat(4500, 0);
      const sum = (list: Money[], k: 0 | 1) => list.reduce((s, m) => s + m[k], 0);
      return {
        number: n, winner: w === "C" ? "CT" : "T", ctScore: a, tScore: b,
        ctEquipVal: sum(us, 0), tEquipVal: sum(them, 0), ctMoney: sum(us, 1), tMoney: sum(them, 1),
        buyType_CT: n === 1 ? "PISTOL" : "FULL_BUY",
        players: [
          ...us.map(([equipValue, money], j) => ({ steamId: `a${j}`, equipValue, money })),
          ...them.map(([equipValue, money], j) => ({ steamId: `b${j}`, equipValue, money })),
        ],
        died: custom[n]?.died ?? ["a0", "a1", "a2", "a3", "a4"],
      };
    });
    const roster = ["a", "b"].flatMap((k) =>
      [0, 1, 2, 3, 4].map((j) => ({ steamId: `${k}${j}`, name: `${k}${j}`, team: k === "a" ? "CT" : "T" }))
    );
    return buildEconomy({ rounds, roster, team: opts.team ?? "CT", early: opts.early ?? false });
  };
  const adviceAt = (e: ReturnType<typeof make>, n: number) => e.rounds[n - 1].advice;

  const econ = make({
    1: { us: flat(850, 0), them: flat(300, 0) },
    2: { us: flat(800, 0) },
    3: { us: flat(5300, 0), them: flat(3400, 0) },
    4: { us: flat(500, 0) },
    5: { us: flat(2500, 0) },
    6: { us: flat(5000, 0), them: flat(4600, 0) },
    7: { us: flat(3000, 0) },
    8: { us: [[200, 2200], [1000, 1200], [2200, 0], [500, 2100], [200, 1900]] },
    9: { us: flat(3000, 0) },
    10: { us: [], them: [] },
  });
  check(
    "gear groups: pistol and empty rounds out, ±10% is similar",
    econ.rounds[0].group === null && econ.rounds[9].group === null && econ.rounds[9].us === null &&
      econ.rounds[5].group === "similar" && econ.rounds[2].group === "pricier" &&
      JSON.stringify(econ.groups) ===
        JSON.stringify({ cheaper: { won: 2, total: 6 }, similar: { won: 0, total: 1 }, pricier: { won: 0, total: 1 } })
  );
  check(
    "loss bonus: lost pistol pays 1900, after a win 1400 / 1900 / 2400",
    [1, 3, 4, 6, 7, 8].map((n) => lossBonusAt(econ.rounds, n)).join(",") === "1900,1400,1900,1400,1900,2400"
  );
  // Lost three (2900 for the last), won one: the next loss pays 2400. A new half starts over.
  const streak = [..."LLLWLL"].map((c, i) => ({ number: i + 9, half: i < 5 ? 0 : 1, won: c === "W" }));
  check("loss bonus: a win takes one step off, a new half starts over", lossBonusAt(streak, 13) === 2400 && lossBonusAt(streak, 14) === 1900);
  const save = adviceAt(econ, 8);
  check(
    "eco advice: the one who spent keeps price - bonus ($3,550 - $2,400)",
    save?.kind === "save" && save.steamId === "a2" && save.amount === 1150 && save.left === 0
  );
  const eco: Money[] = [[200, 2200], [1000, 1200], [2200, 0], [500, 2100], [200, 1900]];
  check("no eco advice for gear carried from a survived round", adviceAt(make({ 7: { died: ["a0"] }, 8: { us: eco } }), 8) === null);
  check("no eco advice when the rivals are on match point", adviceAt(make({ 14: { us: eco } }, { seq: "CTTTTTTTTTTTTTT" }), 14) === null);
  check("no eco advice in the last round of a half", adviceAt(make({ 12: { us: eco } }, { seq: "CTCTCTCTCTTTTC" }), 12) === null);

  const drop: Money[] = [[4500, 300], [4500, 4400], [4500, 200], [4500, 0], [500, 900]];
  check(
    "drop advice names the broke player and the mate with a rifle's worth of cash",
    ((a) => a?.kind === "drop" && a.steamId === "a4" && a.mate === "a1" && a.amount === 4400)(adviceAt(make({ 7: { us: drop } }), 7))
  );
  const lazy: Money[] = [[4500, 0], [4500, 0], [4500, 0], [4500, 0], [200, 3600]];
  check("a player with cash who didn't buy with the team is told to", adviceAt(make({ 7: { us: lazy } }), 7)?.kind === "buy");
  const early = make({ 7: { us: lazy }, 9: { us: drop } }, { early: true });
  check(
    "an early record blames nobody for cheap gear",
    adviceAt(early, 7) === null && adviceAt(early, 9) === null && early.rounds[6].us!.players.every((p) => p.off === null)
  );
  check(
    "the rivals' view mirrors the groups",
    ((e) => e.groups.pricier.total === 1 && e.groups.pricier.won === 1)(make({ 4: { us: flat(500, 0) } }, { team: "T" }))
  );
  check("no rounds: zero totals", make({}, { seq: "" }).rounds.length === 0 && economyTotals([]).ct === 0);
  const awps: Money[] = [[7000, 0], [7000, 0], [7000, 0], [4500, 4000], [4500, 0]];
  check("a full buy next to AWPs gets no advice", adviceAt(make({ 7: { us: awps } }), 7) === null);

  // 12:12, then overtime: sides swap after R12, R27; score and side per round stay ours.
  const ot = make({}, { seq: "CCCCCCCCCCCC" + "CCCCCCCCCCCC" + "CCC" + "TTT" });
  check("overtime rounds are their own halves", ot.rounds[23].half === 1 && ot.rounds[24].half === 2 && ot.rounds[27].half === 3);

  const shot = { round: 8, steamId: "a4", weapon: "weapon_deagle", tick: 100 };
  const round8 = { number: 8, firstDeathTick: 200, players: [{ steamId: "a4", equipValue: 200 }] };
  check(
    "early record: a Deagle fired before the first death with $200 of gear",
    recordedBeforeBuyEnd([shot], [round8]) &&
      !recordedBeforeBuyEnd([{ ...shot, tick: 300 }], [round8]) &&
      !recordedBeforeBuyEnd([shot], [{ ...round8, players: [{ steamId: "a4", equipValue: 700 }] }])
  );
}

// ─── Report ──────────────────────────────────────────────────

console.log();
let failed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  if (!ok) failed++;
}
console.log(`\n${checks.length - failed}/${checks.length} passed`);

process.exit(failed > 0 ? 1 : 0);
