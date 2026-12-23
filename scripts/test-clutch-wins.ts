/**
 * Regression test for parser invariants that are easy to "fix" wrongly.
 * Run: npm run test:clutches
 *
 * 1. computeClutchWins() — half-swap logic.
 *    parsePlayerInfo reports the side a player FINISHED on, but round.winner is
 *    an absolute side. Crediting clutches against the roster verbatim silently
 *    inverts the won/lost flag for every first-half round. The control case at
 *    the bottom proves the swap logic is load-bearing.
 *
 * 2. computeAssistCounts() — assists and flashAssists are disjoint.
 *    A flash-assisted kill must increment flashAssists ONLY. This is a
 *    deliberate divergence from HLTV, which folds flash assists into assists.
 *
 * 3. computeKast() / matchRating(), blindsFromTicks().
 *
 * No demo file required — everything here is pure.
 */
import {
  blindsFromTicks,
  computeClutchWins,
  computeClutchStats,
  computeAssistCounts,
  markFirstKills,
} from "@/lib/parsers/demo-parser";
import { computeKast, matchRating } from "@/lib/parsers/rating";

const checks: [string, boolean][] = [];
const check = (label: string, ok: boolean) => checks.push([label, ok]);

// ─── 1. Clutch wins across the halftime swap ─────────────
//
// Roster sides are END-OF-MATCH: p1/p2 finish CT, p3/p4 finish T.
// So in the FIRST half p1/p2 play T and p3/p4 play CT.

const playerRoster = new Map<string, { team: "CT" | "T" }>([
  ["p1", { team: "CT" }],
  ["p2", { team: "CT" }],
  ["p3", { team: "T" }],
  ["p4", { team: "T" }],
]);

// teamA (finished on CT: p1/p2) played T in round 1 and CT in round 13.
const teamASideByRound = new Map<number, "CT" | "T">([
  [1, "T"],
  [13, "CT"],
]);

const rounds = [
  // First half: p3/p4 play CT here. p1 kills p3 → p4 alone vs p1+p2 → 1v2.
  { number: 1, winner: "CT" as const, endTick: 1000 },
  // Second half: p1/p2 play CT here. p3 kills p1 → p2 alone vs p3+p4 → 1v2.
  { number: 13, winner: "CT" as const, endTick: 9000 },
];

const clutchKills = [
  { tick: 10, roundNumber: 1, attackerSteamId: "p1", victimSteamId: "p3" },
  { tick: 20, roundNumber: 13, attackerSteamId: "p3", victimSteamId: "p1" },
];

const clutchWins = computeClutchWins({
  rounds,
  kills: clutchKills,
  playerRoster,
  teamASideByRound,
});

console.log("clutchWins:", Object.fromEntries(clutchWins));

check(
  "first-half clutch credited despite swapped sides (p4 = 1)",
  clutchWins.get("p4") === 1
);
check("second-half clutch credited (p2 = 1)", clutchWins.get("p2") === 1);
check(
  "losers get nothing (p1, p3 absent)",
  !clutchWins.has("p1") && !clutchWins.has("p3")
);

// Control: collapse both halves into "second half". The first-half clutch must
// disappear — if it survives, the swap logic has stopped doing anything.
const naive = computeClutchWins({
  rounds,
  kills: clutchKills,
  playerRoster,
  teamASideByRound: new Map([
    [1, "CT"],
    [13, "CT"],
  ]),
});
check(
  "control: roster-verbatim sides drop the first-half clutch",
  (naive.get("p4") ?? 0) === 0
);

// Attempts count every clutch, won or lost (compare page Clutch%).
const stats = computeClutchStats({ rounds, kills: clutchKills, playerRoster, teamASideByRound });
check("attempts recorded for the winner (p4 = 1/1)", stats.get("p4")?.attempts === 1 && stats.get("p4")?.wins === 1);

// Overtime: round 28 is the second half of OT1, teamA back on its first-half
// side. A rule keyed on "round > 12 = final side" inverts it.
const otStats = computeClutchStats({
  rounds: [{ number: 28, winner: "T" as const }],
  kills: [{ tick: 30, roundNumber: 28, attackerSteamId: "p1", victimSteamId: "p3" }],
  playerRoster,
  teamASideByRound: new Map([[28, "T"]]),
});
check("OT round: p4 (CT there) left alone and loses", otStats.get("p4")?.attempts === 1 && otStats.get("p4")?.wins === 0);

// ─── 2. Assists and flashAssists are disjoint ────────────

const assistKills = [
  // Regular assist → assists only.
  { assisterSteamId: "p1", flashAssisted: false },
  // Flash assist → flashAssists only, assists untouched.
  { assisterSteamId: "p1", flashAssisted: true },
  // Unassisted kill → neither.
  { assisterSteamId: undefined, flashAssisted: false },
  // Flash assist by someone outside the roster → ignored entirely.
  { assisterSteamId: "ghost", flashAssisted: true },
];

const assists = computeAssistCounts(assistKills, playerRoster.keys());
const p1 = assists.get("p1");

console.log("assistCounts p1:", p1);

check("flash assist increments flashAssists (p1.flashAssists = 1)", p1?.flashAssists === 1);
check("flash assist does NOT increment assists (p1.assists = 1)", p1?.assists === 1);
check("unknown assister is ignored", !assists.has("ghost"));
check(
  "player with no assists is present and zeroed",
  assists.get("p2")?.assists === 0 && assists.get("p2")?.flashAssists === 0
);

// ─── 3. Opening kill: one per round, also on a collateral ─
{
  const fk = [
    // Round 1: team kill first (not an opening), then an AWP collateral on one tick.
    { tick: 90, roundNumber: 1, attackerSteamId: "p3", victimSteamId: "p4", isFirstKill: false },
    { tick: 100, roundNumber: 1, attackerSteamId: "p1", victimSteamId: "p3", isFirstKill: false },
    { tick: 100, roundNumber: 1, attackerSteamId: "p1", victimSteamId: "p4", isFirstKill: false },
    { tick: 150, roundNumber: 1, attackerSteamId: "p3", victimSteamId: "p2", isFirstKill: false },
    { tick: 300, roundNumber: 2, attackerSteamId: "p4", victimSteamId: "p2", isFirstKill: false },
  ];
  const team = (id: string) => playerRoster.get(id)?.team;
  markFirstKills(fk, (k) => k.attackerSteamId === k.victimSteamId || team(k.attackerSteamId) === team(k.victimSteamId));
  check(
    "collateral on the opening tick gives exactly one opening kill (round 1)",
    fk.filter((k) => k.roundNumber === 1 && k.isFirstKill).length === 1 && fk[1].isFirstKill
  );
  check("team kill is never the opening kill", !fk[0].isFirstKill);
  check("round 2 has its own opening kill", fk[4].isFirstKill);
}

// ─── 4. KAST and rating ──────────────────────────────────
{
  const teams = new Map<string, "CT" | "T">([["p1", "CT"], ["p2", "CT"], ["p3", "T"], ["p4", "T"]]);
  const kill = (roundNumber: number, tick: number, attackerSteamId: string, victimSteamId: string, assisterSteamId: string | null = null) => ({
    roundNumber, tick, attackerSteamId, victimSteamId, assisterSteamId,
  });
  const kast = computeKast(
    [1, 2, 3, 4],
    [
      // R1: p1 dies, p2 trades within 5 s. p3 had the kill, p4 survives.
      kill(1, 1000, "p3", "p1"), kill(1, 1000 + 5 * 64, "p2", "p3"),
      // R2: the same, one tick too late for a trade.
      kill(2, 1000, "p3", "p1"), kill(2, 1001 + 5 * 64, "p2", "p3"),
      // R3: p1 dies after an assist; p4 falls to his death.
      kill(3, 900, "p2", "p3", "p1"), kill(3, 1000, "p4", "p1"), kill(3, 1100, "p4", "p4"),
      // R4: a team kill counts for nobody: p1 kills p2, then dies to p3 whom nobody trades.
      kill(4, 900, "p1", "p2"), kill(4, 1000, "p3", "p1"),
    ],
    teams,
    64
  );
  check("KAST: traded, not traded, assisted, team kill (p1 = 2 of 4)", kast.get("p1") === 50);
  check("KAST: a teammate's victim is not traded by anyone (p2 = 3 of 4)", kast.get("p2") === 75);
  check("KAST: killer who died still counts (p3 = 3 of 4)", kast.get("p3") === 75);
  check("KAST: suicide after a kill counts by the kill (p4 = 4 of 4)", kast.get("p4") === 100);

  const line = { kills: 20, deaths: 16, assists: 5, adr: 80, rounds: 24 };
  check("rating grows with KAST", matchRating({ ...line, kast: 80 }) - matchRating({ ...line, kast: 60 }) > 0.1);
  check("rating is never negative, 0 without rounds", matchRating({ kills: 0, deaths: 13, assists: 0, adr: 0, kast: 0, rounds: 13 }) === 0 && matchRating({ ...line, kast: 70, rounds: 0 }) === 0);
}

// ─── 5. Blinds from the ticks (demos without player_blind) ─
{
  const rows = [
    { tick: 99, steamid: "p1", flash_duration: 0, is_alive: true },
    { tick: 101, steamid: "p1", flash_duration: 2.5, is_alive: true },
    // Still blind from an earlier flash: not this one's.
    { tick: 99, steamid: "p2", flash_duration: 3, is_alive: true },
    { tick: 101, steamid: "p2", flash_duration: 3, is_alive: true },
    { tick: 99, steamid: "p3", flash_duration: 0, is_alive: false },
    { tick: 101, steamid: "p3", flash_duration: 2, is_alive: false },
  ];
  const blinds = blindsFromTicks([{ tick: 100, entityid: 7, user_steamid: "p4" }], rows);
  check(
    "only the alive player whose blindness changed",
    blinds.length === 1 && blinds[0].user_steamid === "p1" && blinds[0].attacker_steamid === "p4" && blinds[0].entityid === 7 && blinds[0].blind_duration === 2.5
  );
}

// ─── Report ──────────────────────────────────────────────

console.log();
let failed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  if (!ok) failed++;
}
console.log(`\n${checks.length - failed}/${checks.length} passed`);

process.exit(failed > 0 ? 1 : 0);
