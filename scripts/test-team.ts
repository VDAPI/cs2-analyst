/**
 * Regression test for teams (S17). Run: npm run test:team
 *
 * Checks:
 * 1. roster and team matches: who counts as the team, how many must play
 *    together, rival matches, ownership hand-over, SteamID lists, invite codes,
 * 2. dashboard: per-round sides across halftime, pistols, post-plant /
 *    retakes, round-weighted player lines, mistakes per 10 rounds,
 * 3. anti-strat on a simulated rival: site preference, execute pace and
 *    utility, CT setups and stacks, retakes, buys after a lost pistol,
 *    typical positions for the board,
 * 4. tactic board data: validation and size bounds, world → board positions,
 *    strokes, steps, ids,
 * 5. navigation, then every team screen (scripts/team-tests).
 *
 * No demo file or database required — everything here is pure.
 */
import { run as runRival } from "./team-tests/rival";
import { run as runRivals } from "./team-tests/rivals";
import { run as runMatch } from "./team-tests/match";
import { run as runMap } from "./team-tests/map";
import { run as runOverview } from "./team-tests/overview";
import { run as runSquad } from "./team-tests/squad";
import { run as runTactics, runSaver } from "./team-tests/tactics";
import { run as runSilnik } from "./team-tests/silnik";
import { MIN_FOCUS, flatPoint, focusCrop, laneRoutes, layoutLabels, mapCrop, radarPoint, alongRoute, cleanRoute, splitByFloor } from "../src/lib/team/play-map";
import { readFileSync } from "node:fs";
import {
  ANTISTRAT_MIN_TOGETHER,
  canEditItem,
  canManageContent,
  canManageRivals,
  canManageTeam,
  isInviteCode,
  isSteamId64,
  minTogether,
  nextOwner,
  parseSteamIdList,
  rivalSideInMatch,
  rosterSteamIds,
  teamSideInMatch,
  type MatchPlayerSide,
} from "@/lib/team/roster";
import { newInviteCode } from "@/lib/team/invite";
import { afterPlant, buildTeamDashboard, isPistolRound, type TeamMatchInput } from "@/lib/team/stats";
import {
  analyzeRival,
  buyKind,
  paceOf,
  zoneOf,
  type AntiStratGrenade,
  type AntiStratMatch,
  type AntiStratMapContext,
  type RoundBreakdown,
} from "@/lib/team/antistrat";
import { buildHabits } from "@/lib/team/habits";
import { PREP_MOMENTS, buildPrep } from "@/lib/team/prep";
import { lossGroups, lossReason } from "@/lib/team/loss-reason";
import { nadeSpots } from "@/lib/team/plays";
import { spotVerdict } from "@/lib/team/spot-stats";
import type { TacticsBomb, TacticsEcon, TacticsFrame, TacticsRound } from "@/lib/analysis/tactics";
import {
  MAX_BOARD_BYTES,
  MAX_POINTS,
  MAX_STEPS,
  boardFromTokens,
  emptyBoard,
  newItemId,
  nextStep,
  parseBoardData,
  simplifyStroke,
  worldToBoard,
} from "@/lib/team/board";
import { playFrame, moveBoardItem, hitBoardItem } from "@/lib/canvas/board-draw";
import { makeWorldToCanvas } from "@/lib/canvas/radar";
import { ACTIVE_DUTY_MAPS, getMapConfig, radarConfigFor } from "@/lib/utils/maps";
import { lanesKey } from "@/lib/team/map-lanes";
import { mergeTeamZones, withZones } from "@/lib/team/zones";
import { navGroups } from "@/components/layout/nav-items";

const checks: [string, boolean][] = [];
const check = (label: string, ok: boolean) => checks.push([label, ok]);
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;

const sid = (n: number) => `7656119800000${String(n).padStart(4, "0")}`;
const OURS = [1, 2, 3, 4, 5].map(sid);
const THEM = [11, 12, 13, 14, 15].map(sid);

// ─── 1. Roster ───────────────────────────────────────────
{
  check("SteamID64 format", isSteamId64(OURS[0]) && !isSteamId64("123") && !isSteamId64("76561198x00000001"));
  const roster = rosterSteamIds(
    [
      { steamId: null, accountSteamId: OURS[0] },
      { steamId: OURS[1], accountSteamId: sid(99) }, // own pick wins over the linked account
      { steamId: null, accountSteamId: null }, // no Steam yet: not in the roster
    ],
    [OURS[2], OURS[1]]
  );
  check("roster: linked Steam, own pick, extras, de-duplicated", roster.length === 3 && roster.includes(OURS[0]) && roster.includes(OURS[1]) && !roster.includes(sid(99)));
  check("3 must play together in a full team, 2 in a duo", minTogether(5) === 3 && minTogether(3) === 3 && minTogether(2) === 2);

  const players = (ours: string[], side: "CT" | "T"): MatchPlayerSide[] => [
    ...ours.map((steamId) => ({ steamId, team: side })),
    ...THEM.map((steamId) => ({ steamId, team: side === "CT" ? ("T" as const) : ("CT" as const) })),
  ];
  check("team match: 3 of the roster on T", teamSideInMatch(players(OURS.slice(0, 3), "T"), OURS) === "T");
  check("not a team match: only 2 of a 5-man roster", teamSideInMatch(players(OURS.slice(0, 2), "CT"), OURS) === null);
  check("duo: 2 together is enough", teamSideInMatch(players(OURS.slice(0, 2), "CT"), OURS.slice(0, 2)) === "CT");
  check("a single SteamID is no team", teamSideInMatch(players(OURS.slice(0, 1), "CT"), OURS.slice(0, 1)) === null);
  const split: MatchPlayerSide[] = [
    { steamId: OURS[0], team: "CT" },
    { steamId: OURS[1], team: "T" },
    { steamId: OURS[2], team: "T" },
    { steamId: OURS[3], team: "T" },
  ];
  check("roster on both sides: the side with more of them", teamSideInMatch(split, OURS) === "T");
  check("rival match: 3 of theirs together", rivalSideInMatch(players(OURS.slice(0, 1), "CT"), THEM.slice(0, 3)) === "T");
  check("rival with fewer than 3 known players: all of them must play", rivalSideInMatch(players([], "CT"), THEM.slice(0, 2)) === "T" && ANTISTRAT_MIN_TOGETHER === 3);

  const members = [
    { userId: "a", role: "OWNER" as const, joinedAt: "2026-01-01" },
    { userId: "b", role: "PLAYER" as const, joinedAt: "2026-01-02" },
    { userId: "c", role: "COACH" as const, joinedAt: "2026-02-01" },
  ];
  check("owner leaves: the coach takes over", nextOwner(members, "a")?.userId === "c");
  check("no coach: the longest member", nextOwner(members.filter((m) => m.userId !== "c"), "a")?.userId === "b");
  check("last member: nobody", nextOwner([members[0]], "a") === null);
  check("roles: owner manages, coach edits content", canManageTeam("OWNER") && !canManageTeam("COACH") && canManageContent("COACH") && !canManageContent("PLAYER"));
  check("boards: author or owner/coach", canEditItem("PLAYER", "u1", "u1") && !canEditItem("PLAYER", "u1", "u2") && canEditItem("COACH", "u1", "u2") && !canEditItem("PLAYER", "u1", null));
  check("rivals: only owner and coach add them or change their players", canManageRivals("OWNER") && canManageRivals("COACH") && !canManageRivals("PLAYER"));
  {
    const post = readFileSync("src/app/api/teams/[teamId]/rivals/route.ts", "utf8");
    const patch = readFileSync("src/app/api/teams/[teamId]/rivals/[rivalId]/route.ts", "utf8");
    check("rival POST and steamIds PATCH check canManageRivals", /canManageRivals\(ctx\.role\)/.test(post) && /steamIds !== undefined && !canManageRivals/.test(patch));
  }

  const list = parseSteamIdList(` ${OURS[0]}, ${OURS[1]}\n${OURS[0]}; abc 123 `);
  check("SteamID list: valid de-duplicated, invalid reported", list.ids.length === 2 && list.invalid.join(",") === "abc,123");
  const codes = new Set(Array.from({ length: 50 }, () => newInviteCode()));
  check("invite codes: 12 URL-safe chars, unique", [...codes].every(isInviteCode) && codes.size === 50);
  check("invite code check refuses junk", !isInviteCode("short") && !isInviteCode("../../etc/pa") && !isInviteCode(null));
}

// ─── 2. Dashboard ────────────────────────────────────────
{
  // Team finishes on CT (= teamA). Rounds 1–12 it plays T, 13–16 CT. Score 10–6.
  const winners: Array<"CT" | "T"> = ["T", "T", "CT", "T", "T", "CT", "T", "CT", "T", "T", "CT", "T", "CT", "CT", "T", "CT"];
  let a = 0;
  let b = 0;
  const rounds = winners.map((w, i) => {
    const n = i + 1;
    const teamASide = n <= 12 ? "T" : "CT";
    if (w === teamASide) a++;
    else b++;
    return { number: n, winner: w, ctScore: a, tScore: b, planted: n === 2 || n === 3 || n === 15 };
  });
  const match: TeamMatchInput = {
    matchId: "m1",
    map: "de_mirage",
    date: "2026-10-01T19:00:00Z",
    teamSide: "CT",
    scoreCT: a,
    scoreT: b,
    rounds,
    players: [
      { steamId: OURS[0], name: "one", team: "CT", kills: 20, deaths: 10, assists: 3, adr: 90, hltvRating: 1.3, firstKills: 4, firstDeaths: 2, clutchWins: 1, clutchAttempts: 2, utilityDamage: 50, flashAssists: 1 },
      { steamId: OURS[1], name: "two", team: "CT", kills: 10, deaths: 14, assists: 5, adr: 60, hltvRating: 0.9, firstKills: 1, firstDeaths: 3, clutchWins: 0, clutchAttempts: 1, utilityDamage: 80, flashAssists: 3 },
      { steamId: OURS[2], name: "three", team: "CT", kills: 12, deaths: 12, assists: 2, adr: 70, hltvRating: 1.0, firstKills: 2, firstDeaths: 2, clutchWins: 0, clutchAttempts: 0, utilityDamage: 10, flashAssists: 0 },
      { steamId: sid(50), name: "pug", team: "CT", kills: 5, deaths: 15, assists: 1, adr: 40, hltvRating: 0.6, firstKills: 0, firstDeaths: 4, clutchWins: 0, clutchAttempts: 0, utilityDamage: 0, flashAssists: 0 },
      { steamId: THEM[0], name: "rival", team: "T", kills: 18, deaths: 12, assists: 2, adr: 85, hltvRating: 1.2, firstKills: 5, firstDeaths: 1, clutchWins: 0, clutchAttempts: 0, utilityDamage: 0, flashAssists: 0 },
    ],
    trades: [
      { steamId: OURS[0], deaths: 10, tradedDeaths: 4, tradeChances: 5, tradesMade: 3 },
      { steamId: sid(50), deaths: 15, tradedDeaths: 5, tradeChances: 2, tradesMade: 1 },
      { steamId: THEM[0], deaths: 12, tradedDeaths: 6, tradeChances: 3, tradesMade: 2 },
    ],
    findings: [
      { steamId: OURS[0], type: "untraded_death", category: "teamplay", severity: "high" },
      { steamId: OURS[0], type: "untraded_death", category: "teamplay", severity: "medium" },
      { steamId: OURS[1], type: "untraded_death", category: "teamplay", severity: "medium" },
      { steamId: OURS[1], type: "smoke_early", category: "utility", severity: "low" },
      { steamId: THEM[0], type: "untraded_death", category: "teamplay", severity: "high" }, // the enemy's: not ours
      { steamId: sid(50), type: "untraded_death", category: "teamplay", severity: "high" }, // not in the roster
    ],
  };
  const second: TeamMatchInput = { ...match, matchId: "m2", date: "2026-10-02T19:00:00Z", map: "de_inferno", players: match.players.map((p) => (p.steamId === OURS[0] ? { ...p, adr: 120, hltvRating: 1.6, name: "one_new" } : p)), rounds: rounds.slice(0, 8), scoreCT: 6, scoreT: 2 };
  const d = buildTeamDashboard([match, second], OURS);

  const tRoundsWon = winners.slice(0, 12).filter((w) => w === "T").length;
  const ctRoundsWon = winners.slice(12).filter((w) => w === "CT").length;
  check("record: two wins", d.matches === 2 && d.wins === 2 && d.losses === 0);
  check("sides per round across halftime", d.t.played === 12 + 8 && d.t.won === tRoundsWon + winners.slice(0, 8).filter((w) => w === "T").length && d.ct.played === 4 && d.ct.won === ctRoundsWon);
  check("pistols: rounds 1 and 13", isPistolRound(1) && isPistolRound(13) && !isPistolRound(25) && d.pistols.played === 3 && d.pistols.won === 3);
  check("post-plant on T, retakes on CT", d.postPlant.played === 4 && d.postPlant.won === 2 && d.retakes.played === 1 && d.retakes.won === 0);
  {
    const k = (tick: number, attackerSteamId: string, victimSteamId: string) => ({ tick, attackerSteamId, victimSteamId });
    const five = new Set(OURS);
    const save = afterPlant(100, [k(50, THEM[0], OURS[0])], five);
    const fought = afterPlant(100, [k(50, THEM[0], OURS[0]), k(150, THEM[0], OURS[1])], five);
    const none = afterPlant(100, OURS.map((id, i) => k(50 + i, THEM[0], id)), five);
    check("after the plant: a save, a fight, nobody left", save.aliveAtPlant === 4 && save.saved && !fought.saved && none.aliveAtPlant === 0 && !none.saved);
    const rs = (x: Partial<TeamMatchInput["rounds"][number]>) => buildTeamDashboard([{ ...match, rounds: rounds.map((r) => (r.number === 15 ? { ...r, ...x } : r)) }], OURS).retakes.played;
    check("retakes leave out saves and rounds with nobody alive", rs({}) === 1 && rs({ aliveAtPlant: 3, saved: true }) === 0 && rs({ aliveAtPlant: 0 }) === 0 && rs({ aliveAtPlant: 3 }) === 1);
    const draw = buildTeamDashboard([{ ...match, scoreCT: 12, scoreT: 12 }], OURS);
    check("a draw shows on its map", draw.draws === 1 && draw.maps[0].draws === 1 && draw.maps[0].wins === 0);
  }
  check("maps sorted, newest name kept", d.maps.length === 2 && d.players.find((p) => p.steamId === OURS[0])?.name === "one_new");
  const one = d.players.find((p) => p.steamId === OURS[0])!;
  check("ADR / rating weighted by rounds", near(one.adr, Math.round(((90 * 16 + 120 * 8) / 24) * 10) / 10) && near(one.rating, Math.round(((1.3 * 16 + 1.6 * 8) / 24) * 100) / 100));
  check("only roster players get a line", d.players.length === 3 && !d.players.some((p) => p.steamId === sid(50) || p.steamId === THEM[0]));
  check("trades count the team's side (pug included), not the enemy", d.trades.deaths === 50 && d.trades.traded === 18);
  check("openings count the same players as trades (pug included), not the enemy", d.openings.kills === 14 && d.openings.deaths === 22);
  const untraded = d.findings.find((f) => f.type === "untraded_death")!;
  check("mistakes: roster only, most common first", d.findings[0].type === "untraded_death" && untraded.count === 6 && untraded.high === 2 && untraded.players[0].steamId === OURS[0]);
  check("mistakes per 10 rounds", near(untraded.per10, Math.round((6 / 24) * 100) / 10));
  check("recent matches newest first with own score", d.recent[0].matchId === "m2" && d.recent[1].own === a && d.recent[1].opp === b);
}

// ─── 3. Anti-strat ───────────────────────────────────────
const TICK = 64;
const SITES = { A: { x: 1500, y: 0, z: 0 }, B: { x: -1500, y: 0, z: 0 } };
const ctx: AntiStratMapContext = {
  sites: SITES,
  place: (p) => (p.x > 1100 ? "Bombsite A" : p.x < -1100 ? "Bombsite B" : p.y > 600 ? "Palace" : "Mid"),
};

/** A round of frames every second: freeze 15 s, then `pos(id, second)` for every player. */
function simRound(
  number: number,
  winner: "CT" | "T",
  sides: Record<string, "CT" | "T">,
  pos: (id: string, s: number) => { x: number; y: number },
  seconds = 100
): TacticsRound {
  const startTick = number * 20_000;
  const frames: TacticsFrame[] = [];
  for (let s = 0; s <= seconds; s++) {
    const tick = startTick + s * TICK;
    frames.push({
      tick,
      players: Object.entries(sides).map(([steamId, team]) => {
        const p = s < 15 ? pos(steamId, 0) : pos(steamId, s - 15);
        const q = s < 15 ? p : pos(steamId, s - 14);
        return { steamId, team, x: p.x, y: p.y, z: 0, velX: (q.x - p.x) || (s >= 15 ? 5 : 0), velY: q.y - p.y, isAlive: true };
      }),
    });
  }
  return { number, startTick, endTick: startTick + seconds * TICK, winner, winReason: "elim", ctScore: 0, tScore: 0, frames };
}

const lerp = (a: { x: number; y: number }, b: { x: number; y: number }, k: number) => ({ x: a.x + (b.x - a.x) * Math.min(1, k), y: a.y + (b.y - a.y) * Math.min(1, k) });

{
  const rounds: TacticsRound[] = [];
  const bombs: TacticsBomb[] = [];
  const grenades: AntiStratGrenade[] = [];
  const economy: TacticsEcon[] = [];
  const spawnT = { x: 0, y: -2000 };
  // Rival = THEM, finishing on CT: T in rounds 1–12, CT in 13–24.
  for (let n = 1; n <= 24; n++) {
    const rivalSide = n <= 12 ? "T" : "CT";
    const sides: Record<string, "CT" | "T"> = {};
    for (const id of THEM) sides[id] = rivalSide;
    for (const id of OURS) sides[id] = rivalSide === "T" ? "CT" : "T";
    let pos: (id: string, s: number) => { x: number; y: number };
    let winner: "CT" | "T";
    if (rivalSide === "T") {
      // Rounds 1–8: fast B (4 on B by 20 s, plant at 22 s) after a smoke on B; 9–10: late A; 11–12: nothing.
      const target = n <= 8 ? SITES.B : n <= 10 ? SITES.A : { x: 0, y: 0 };
      const arrive = n <= 8 ? 20 : 80;
      pos = (id, s) => {
        if (THEM.includes(id)) {
          const i = THEM.indexOf(id);
          // Player 5 lurks far away on every T round.
          if (i === 4) return { x: 2500, y: 2500 };
          // B: walk straight in; A: wait in spawn, then go late.
          const k = n <= 8 ? s / arrive : Math.max(0, (s - (arrive - 10)) / 10);
          return lerp(spawnT, { x: target.x + i * 40, y: target.y + i * 40 }, k);
        }
        return { x: 0, y: 1500 };
      };
      winner = n <= 6 || n === 9 ? "T" : "CT";
      if (n <= 10) {
        const site = n <= 8 ? "B" : "A";
        const plantS = n <= 8 ? 22 : 82;
        bombs.push({ tick: n * 20_000 + (15 + plantS) * TICK, roundNumber: n, type: "PLANTED", playerSteamId: THEM[0], posX: target.x, posY: target.y, posZ: 0, site });
      }
      if (n <= 8) grenades.push({ roundNumber: n, tick: n * 20_000 + (15 + 12) * TICK, throwerSteamId: THEM[1], type: "SMOKE", landX: -1300, landY: 300, landZ: 0 });
    } else {
      // CT setup 2-1-2 on every CT round; the enemy plants A in 13–18 and the rival wins only 13.
      const spots = [SITES.A, { x: SITES.A.x + 100, y: 50 }, { x: 0, y: 0 }, SITES.B, { x: SITES.B.x - 100, y: 50 }];
      pos = (id) => (THEM.includes(id) ? spots[THEM.indexOf(id)] : { x: 0, y: -2000 });
      winner = n === 13 || n >= 19 ? "CT" : "T";
      if (n <= 18) bombs.push({ tick: n * 20_000 + 60 * TICK, roundNumber: n, type: "PLANTED", playerSteamId: OURS[0], posX: SITES.A.x, posY: SITES.A.y, posZ: 0, site: "A" });
      if (n === 13 || n === 14) grenades.push({ roundNumber: n, tick: n * 20_000 + 20 * TICK, throwerSteamId: THEM[2], type: "INCENDIARY", landX: 0, landY: 800, landZ: 0 });
    }
    rounds.push(simRound(n, winner, sides, pos));
    // Pistol lost (rounds 1 → false for 13? see below); round 14 after a lost 13? Rival won 13, so only round 2 counts.
    const equip = n === 1 || n === 13 ? 800 : n === 2 ? 2500 : 5000;
    for (const id of THEM) economy.push({ roundNumber: n, steamId: id, equipValue: equip, money: 1000 });
  }
  // Round 1 is lost by the rival here, to check the force after a lost pistol.
  rounds[0].winner = "CT";
  // Scores: teamA (finished CT) = the rival.
  let a = 0;
  let b = 0;
  for (const r of rounds) {
    const rivalSide = r.number <= 12 ? "T" : "CT";
    if (r.winner === rivalSide) a++;
    else b++;
    r.ctScore = a;
    r.tScore = b;
  }
  const kills: AntiStratMatch["kills"] = [];
  // Round 3: rival's first kill at "Palace"; the AWPer (THEM[0]) gets 6 AWP kills out of 10.
  kills.push({ tick: 3 * 20_000 + 18 * TICK, roundNumber: 3, attackerSteamId: THEM[2], victimSteamId: OURS[0], attackerPosX: 0, attackerPosY: 900, attackerPosZ: 0, victimPosX: 0, victimPosY: 1500, victimPosZ: 0, weapon: "ak47" });
  for (let i = 0; i < 10; i++) {
    kills.push({ tick: (14 + i) * 20_000 + 40 * TICK, roundNumber: 14 + (i % 10), attackerSteamId: THEM[0], victimSteamId: OURS[i % 5], attackerPosX: 1500, attackerPosY: 0, attackerPosZ: 0, victimPosX: 900, victimPosY: -500, victimPosZ: 0, weapon: i < 6 ? "awp" : "m4a1" });
  }
  // The rival fights for the bomb in 14–17 (a failed retake); in 18 nobody shoots after the plant and they live: a save.
  for (let n = 14; n <= 17; n++)
    kills.push({ tick: n * 20_000 + 70 * TICK, roundNumber: n, attackerSteamId: OURS[1], victimSteamId: THEM[3], attackerPosX: 1500, attackerPosY: 300, attackerPosZ: 0, victimPosX: 1200, victimPosY: 0, victimPosZ: 0, weapon: "ak47" });
  const match: AntiStratMatch = {
    matchId: "r1",
    map: "de_mirage",
    date: "2026-10-01T19:00:00Z",
    tickRate: TICK,
    scoreCT: a,
    scoreT: b,
    rivalSide: "CT",
    rounds,
    kills,
    bombs,
    grenades,
    economy,
    players: THEM.map((steamId, i) => ({ steamId, name: `rival_${i + 1}`, team: "CT" as "CT" | "T", kills: i === 0 ? 10 : 5, deaths: 8, adr: 80, hltvRating: 1.1, firstKills: 2, firstDeaths: 1 })).concat(
      OURS.map((steamId, i) => ({ steamId, name: `our_${i + 1}`, team: "T" as "CT" | "T", kills: 5, deaths: 8, adr: 70, hltvRating: 1, firstKills: 1, firstDeaths: 1 }))
    ),
  };
  const report = analyzeRival({ rival: THEM, matches: [match], maps: { de_mirage: ctx } });
  const m = report.maps[0];

  check("zones: plant spots, mid, callout fallback", zoneOf({ x: 1400, y: 100, z: 0 }, ctx) === "A" && zoneOf({ x: 0, y: 0, z: 0 }, ctx) === "mid" && zoneOf({ x: 0, y: 0, z: 0 }, { sites: {}, place: () => "Bombsite B" }) === "B");
  check("buy kinds", buyKind(1, 900) === "pistol" && buyKind(2, 1000) === "eco" && buyKind(2, 2500) === "force" && buyKind(5, 5000) === "full");
  check("pace", paceOf(20) === "fast" && paceOf(50) === "default" && paceOf(90) === "late");
  check("T rounds and CT rounds split per round", m.t.rounds === 12 && m.ct.rounds === 12);
  check("site hits: B 8, A 2, none 2", m.t.sites.B === 8 && m.t.sites.A === 2 && m.t.sites.none === 2);
  const fastB = m.t.executes[0];
  check("main execute: fast B", fastB.site === "B" && fastB.pace === "fast" && fastB.rounds === 8 && fastB.planted === 8);
  check("execute timing ≈ when 2 Ts reach the site", fastB.hitS > 5 && fastB.hitS <= 22);
  check("execute utility: the B smoke in every round", fastB.utility[0]?.type === "SMOKE" && fastB.utility[0].place === "Bombsite B" && fastB.utility[0].rounds === 8);
  check("execute examples open the replay at the hit", fastB.examples.length > 0 && fastB.examples[0].matchId === "r1" && fastB.examples[0].round === 1);
  check("late A execute found", m.t.executes.some((e) => e.site === "A" && e.pace === "late" && e.rounds === 2));
  check("lurker found on T", m.t.lurkRounds === 12);
  check("CT setup 2-1-2 every round", m.ct.setups[0].A === 2 && m.ct.setups[0].mid === 1 && m.ct.setups[0].B === 2 && m.ct.setups[0].rounds === 12);
  check("no stacks with 2 per site", m.ct.stacks.A === 0 && m.ct.stacks.B === 0);
  check("retakes: 1 of 5 won, the save counted apart", m.ct.retakes.rounds === 5 && m.ct.retakes.won === 1 && m.ct.retakes.saved === 1);
  check("CT early utility counted (incendiary as molotov)", m.ct.utility[0]?.type === "MOLOTOV" && m.ct.utility[0].place === "Palace" && m.ct.utility[0].rounds === 2);
  check("pistols: T lost, CT won", m.pistols.t.of === 1 && m.pistols.t.n === 0 && m.pistols.ct.of === 1 && m.pistols.ct.n === 1);
  check("force after the lost pistol", m.afterPistolLoss.force === 1 && m.afterPistolLoss.eco === 0);
  check("opening on T named by callout", m.t.openings[0]?.place === "Palace" && m.t.openings[0].kills === 1);
  check("defaults name the spots at 15 s", m.t.defaults.length > 0 && m.t.defaults.every((d) => d.of === 12));

  const awper = report.players.find((p) => p.steamId === THEM[0])!;
  check("AWPer and anchor roles", awper.awpKills === 6 && awper.roles.includes("awp") && awper.roles.includes("anchor") && awper.ctSpot?.place === "Bombsite A");
  check("lurker role", report.players.find((p) => p.steamId === THEM[4])!.roles.includes("lurk"));

  check("board tokens: five CT spots, median positions", m.ct.board.length === 5 && m.ct.board.some((tkn) => tkn.x === SITES.A.x && tkn.y === SITES.A.y));

  const r3 = report.rounds.find((r) => r.round === 3)!;
  check("plant time is the plant, not the hit", r3.plantS === 22 && r3.hitS != null && r3.hitS < 22 && r3.plantSite === "B");
  check("duels: who, where, when", r3.duels.length === 1 && r3.duels[0].killer === THEM[2] && !r3.duels[0].ours && r3.duels[0].s === 3 && r3.duels[0].kPlace === "Palace");
  check("routes carry points up to the site", r3.paths.length === 5 && r3.paths[0].points.length > 5 && r3.paths[0].points.every((q, i, a) => i === 0 || q[2] >= a[i - 1][2]));
  check("score is the analysed team's first", report.rounds.find((r) => r.round === 24)!.score.join() === `${a},${b}`);
  check("everyone in the match has a name", report.names[THEM[0]] === "rival_1" && report.names[OURS[4]] === "our_5");

  // ── The false "Rush": two Ts parked at the ramp exit (850 u from the plant spot) from 12 s on, never on the site.
  {
    const ramp = { x: SITES.A.x - 850, y: 0 };
    const named: AntiStratMapContext = { sites: SITES, place: (p) => (p.x > 1200 ? "Bombsite A" : p.x > 500 ? "T Ramp" : "Middle") };
    const sides = Object.fromEntries([...THEM.map((id) => [id, "T"]), ...OURS.map((id) => [id, "CT"])]) as Record<string, "CT" | "T">;
    const pos = (id: string, s: number) => (THEM.indexOf(id) >= 0 && THEM.indexOf(id) < 2 ? lerp(spawnT, ramp, s / 12) : THEM.includes(id) ? { x: 0, y: -200 } : { x: 1400, y: 0 });
    const parked: AntiStratMatch = { ...match, rivalSide: "T", rounds: [simRound(3, "CT", sides, pos)], kills: [], bombs: [], grenades: [], economy: [], players: match.players.map((p) => ({ ...p, team: p.team === "CT" ? "T" : "CT" })) };
    const only = (c: AntiStratMapContext) => analyzeRival({ rival: THEM, matches: [parked], maps: { de_mirage: c } }).rounds[0];
    check("ramp exit is no hit (callouts)", only(named).site === null && only(named).hitS === null);
    check("ramp exit is no hit (no callouts, distance only)", only({ sites: SITES, place: () => null }).site === null);
    // A single planter long after: the hit is the plant.
    const planted = analyzeRival({ rival: THEM, matches: [{ ...parked, bombs: [{ tick: 3 * 20_000 + 75 * TICK, roundNumber: 3, type: "PLANTED", playerSteamId: THEM[2], posX: 1500, posY: 0, posZ: 0, site: "A" }] }], maps: { de_mirage: named } }).rounds[0];
    check("no early hit before a late plant", planted.site === "A" && planted.hitS === 60 && planted.plantS === 60);
  }

  // ── CT setup with an early death; jungle is not "on A"; spots are per map.
  {
    const inferno: AntiStratMatch = { ...match, matchId: "r2", map: "de_inferno", rounds: match.rounds.map((r) => ({ ...r })) };
    // The A player of Mirage plays B on Inferno.
    const mirrored: AntiStratMapContext = { sites: SITES, place: (p) => (p.x > 1100 ? "Bombsite B" : p.x < -1100 ? "Bombsite A" : "Mid") };
    const both = analyzeRival({ rival: THEM, matches: [match, inferno], maps: { de_mirage: ctx, de_inferno: mirrored } });
    const p0 = both.players.find((p) => p.steamId === THEM[0])!;
    check("a player's spot is counted per map", p0.ctSpot?.rounds === 12 && p0.ctSpot.of === 12 && !!p0.ctSpot.map && p0.roles.includes("anchor"));
    const dead = { ...match, rounds: match.rounds.map((r) => (r.number < 13 ? r : { ...r, frames: r.frames.map((f) => ({ ...f, players: f.players.map((q) => (q.steamId === THEM[2] && f.tick > r.startTick + 25 * TICK ? { ...q, isAlive: false } : q)) })) })) };
    const early = analyzeRival({ rival: THEM, matches: [dead], maps: { de_mirage: ctx } });
    check("setup stays five when one dies before the probe", early.maps[0].ct.setups.length === 1 && early.maps[0].ct.setups[0].rounds === 12 && early.rounds.find((r) => r.round === 15)!.positions.filter((p) => p.dead).length === 1);
    const spots: AntiStratMapContext = { ...ctx, ctSpot: (place) => (place === "Bombsite A" ? "A" : place === "Bombsite B" ? "B" : place === "Mid" ? "Con" : null) };
    check("named CT positions decide the zone, not the distance", zoneOf({ x: 1000, y: 0, z: 0 }, spots) === "mid" && zoneOf({ x: 1000, y: 0, z: 0 }, { sites: SITES, place: () => null }) === "A");
  }

  // ── Prep sheet and the habits on top of it.
  {
    const cells = buildPrep(report, "de_mirage");
    const cell = (mo: string, side: string) => cells.find((c) => c.moment === mo && c.side === side)!;
    check("prep: every moment on both sides", cells.length === PREP_MOMENTS.length * 2);
    check("prep: one pistol a side is shown as one round", cell("pistol", "T").of === 1 && cell("pistol", "T").sample?.round === 1);
    const fullT = cell("full", "T");
    const site = fullT.lines[0];
    check("prep: full buys on T: site, usual smoke", fullT.of === 10 && site?.kind === "site" && site.site === "B" && site.n >= 6 && fullT.nades[0]?.type === "SMOKE" && fullT.nades[0].of === site.n);
    check("prep: the round after the pistol, with the buy", cell("afterLoss", "T").of === 1 && cell("afterLoss", "T").buys[0].buy === "force" && cell("afterWin", "CT").of === 1);
    const fullCt = cell("full", "CT");
    const setup = fullCt.lines[0];
    check("prep: CT setup and a real round for the map", setup?.kind === "setup" && setup.n === fullCt.of && setup.spots.reduce((n, s) => n + s.n, 0) === 5 && fullCt.sample?.positions.length === 5);
    const { top } = buildHabits({ all: [report], open: { map: "de_mirage", lanes: "de_mirage", report } });
    check("habits: numbers and rounds behind each", top.length > 0 && top.length <= 5 && top.every((h) => h.of >= h.n && h.rounds.length > 0));
    check("empty report: empty cells, nothing to say", buildPrep({ ...report, rounds: [] }, "de_mirage").every((c) => c.of === 0 && !c.sample) && buildHabits({ all: [{ ...report, rounds: [] }], open: null }).top.length === 0);
  }

  // ── Why rounds were lost.
  {
    const base: RoundBreakdown = { ...report.rounds.find((r) => r.round === 3)!, won: false, buy: "full", round: 5, plantS: null, duels: [], retake: null, endReason: "ELIMINATION" };
    const duel = (s: number, ours: boolean, traded = false): RoundBreakdown["duels"][number] => ({ s, ours, traded, killer: ours ? OURS[0] : THEM[0], victim: ours ? THEM[1] : OURS[1], weapon: "ak47", k: [0, 0], v: [0, 0], kPlace: "Mid", vPlace: "Mid" });
    const why = (r: Partial<RoundBreakdown>, prev: Array<Partial<RoundBreakdown>> = []) => lossReason({ ...base, ...r }, (n) => { const p = prev.find((x) => x.round === n); return p ? { ...base, ...p } : undefined; });
    check("lost: won rounds have no reason", why({ won: true }) === null);
    check("lost: pistol, and the bad buy after it", why({ buy: "pistol" }) === "pistol" && why({ buy: "force", round: 2 }, [{ round: 1, buy: "pistol" }]) === "afterPistol" && why({ buy: "full", round: 2 }, [{ round: 1, buy: "pistol" }]) !== "afterPistol");
    check("lost: 5v3 thrown away", why({ duels: [duel(10, false), duel(20, false), duel(30, true), duel(35, true)] }) === "advantage");
    check("lost: a lead traded at once is no lead", why({ duels: [duel(10, false), duel(11, true), duel(30, true)] }) === "other");
    check("lost: bomb down", why({ plantS: 60, duels: [duel(10, true, true)] }) === "postPlant");
    check("lost: retake with two left, not with one", why({ side: "CT", plantS: 60, retake: { alive: 3, result: "lost" } }) === "retake" && why({ side: "CT", plantS: 60, retake: { alive: 1, result: "lost" } }) === "other");
    check("lost: first death nobody traded", why({ duels: [duel(10, true)] }) === "opening" && why({ duels: [duel(10, true, true)] }) === "other");
    check("lost: out of time on T", why({ endReason: "TIME_RAN_OUT" }) === "time");
    const groups = lossGroups(report.rounds);
    check("lost rounds: each in exactly one group", groups.reduce((n, g) => n + g.rounds.length, 0) === report.rounds.filter((r) => !r.won).length);
  }

  // Same match, but the rival only known by 2 players: still analysed per round (sides from frames).
  const two = analyzeRival({ rival: THEM.slice(0, 2), matches: [{ ...match }], maps: { de_mirage: ctx } });
  check("partial rival roster still splits sides", two.maps[0].t.rounds === 12 && two.maps[0].ct.rounds === 12);
  const empty = analyzeRival({ rival: THEM, matches: [], maps: {} });
  check("no matches: empty report", empty.matches.length === 0 && empty.maps.length === 0);
  // No frames at all (old matches): rounds still count from the stored scores, no positions.
  const noFrames = analyzeRival({ rival: THEM, matches: [{ ...match, rounds: match.rounds.map((r) => ({ ...r, frames: [] })) }], maps: { de_mirage: ctx } });
  check("rounds without frames: sides from scores, plants still give sites", noFrames.maps[0].t.rounds === 12 && noFrames.maps[0].t.sites.B === 8 && noFrames.maps[0].ct.setups.length === 0);
}

// ─── 4. Board data ───────────────────────────────────────
{
  const board = emptyBoard();
  check("empty board: 5 CT + 5 T tokens", board.steps[0].items.filter((i) => i.kind === "player").length === 10);
  check("empty board is valid", parseBoardData(board, "de_mirage") != null);
  check("coordinates outside the map are refused", parseBoardData({ v: 2, steps: [{ name: "1", items: [{ id: "a", kind: "util", type: "SMOKE", x: 1.2, y: 0.5 }] }] }, "de_mirage") === null);
  check("unknown item kinds are refused", parseBoardData({ v: 2, steps: [{ name: "1", items: [{ id: "a", kind: "script", x: 0.1, y: 0.1 }] }] }, "de_mirage") === null);
  check("too many steps are refused", parseBoardData({ v: 2, steps: Array.from({ length: MAX_STEPS + 1 }, () => ({ name: "x", items: [] })) }, "de_mirage") === null);
  check("no steps is refused", parseBoardData({ v: 2, steps: [] }, "de_mirage") === null);
  const big = {
    v: 2,
    steps: Array.from({ length: MAX_STEPS }, (_, s) => ({
      name: String(s),
      items: Array.from({ length: 6 }, (_, i) => ({ id: `l${s}_${i}`, kind: "line", color: "lime", points: Array.from({ length: MAX_POINTS }, (_, k) => [k / MAX_POINTS, 0.123456]) })),
    })),
  };
  check("boards over the size limit are refused", JSON.stringify(big).length > MAX_BOARD_BYTES && parseBoardData(big, "de_mirage") === null);

  const mirage = getMapConfig("de_mirage")!;
  {
    // A version 1 board kept fractions of the game's uncropped 1024 px radar (Mirage: -3230, 1713, 5 u/px).
    const [x, y] = [(-300 + 3230) / 5 / 1024, (1713 + 1000) / 5 / 1024];
    const old = { v: 1, steps: [{ name: "1", items: [{ id: "a", kind: "player", side: "CT", label: "1", x, y }, { id: "b", kind: "line", color: "lime", points: [[x, y], [0, 0]] }] }] };
    const [dot, line] = parseBoardData(old, "de_mirage")!.steps[0].items;
    const want = worldToBoard(mirage, -300, -1000);
    check("a version 1 board keeps its places on the cropped radar", "x" in dot && near(dot.x, want.x, 2e-4) && near(dot.y, want.y, 2e-4) && "points" in line && near(line.points[0][0], want.x, 2e-4) && line.points[1][0] === 0);
  }
  const p = worldToBoard(mirage, -300, -1000);
  const c = makeWorldToCanvas(mirage, 1024)(-300, -1000);
  check("world → board matches the radar transform", near(p.x, Math.round((c.x / 1024) * 10000) / 10000) && near(p.y, Math.round((c.y / 1024) * 10000) / 10000));
  const fromRival = boardFromTokens(mirage, "CT", [{ name: "rival_awp", x: -300, y: -1000 }, { name: "x", x: 99999, y: 99999 }]);
  const rivalTokens = fromRival.steps[0].items.filter((i) => i.kind === "player" && i.side === "CT");
  check("board from a rival: their tokens on their side, ours on the other", rivalTokens.length === 2 && fromRival.steps[0].items.filter((i) => i.kind === "player" && i.side === "T").length === 5);
  check("off-map rival positions are clamped onto the map", parseBoardData(fromRival, "de_mirage") != null);

  const stroke = Array.from({ length: 1000 }, (_, i) => [i / 1000, Math.sin(i / 50) / 4 + 0.5] as [number, number]);
  const simple = simplifyStroke(stroke);
  check("strokes are thinned to the point limit, ends kept", simple.length <= MAX_POINTS && simple.length >= 2 && near(simple[0][0], 0) && near(simple[simple.length - 1][0], 0.999));

  const withDrawing = { ...board.steps[0], items: [...board.steps[0].items, { id: "d1", kind: "line" as const, color: "lime" as const, points: [[0.1, 0.1], [0.2, 0.2]] as Array<[number, number]> }] };
  const next = nextStep(withDrawing, "2");
  check("next step keeps players, drops drawings", next.items.length === 10 && !next.items.some((i) => i.kind === "line"));
  check("new item ids are unique", !board.steps[0].items.some((i) => i.id === newItemId(board.steps[0].items.map((x) => x.id))));

  const moved = moveBoardItem({ id: "p", kind: "player", side: "CT", label: "1", x: 0.95, y: 0.5 }, 0.2, 0);
  check("moving clamps to the map", moved.kind === "player" && moved.x === 1);
  const mid = playFrame([0, 1].map((at) => ({ name: "", items: [{ id: "p", kind: "player" as const, side: "CT" as const, label: "1", x: at, y: at }] })), 0, 0.5, new Map()).items;
  check("step playback moves tokens between steps", mid[0].kind === "player" && near(mid[0].x, 0.5));
  const hit = hitBoardItem(
    [{ id: "l", kind: "arrow", color: "lime", points: [[0.1, 0.1], [0.5, 0.1]] }, { id: "p", kind: "player", side: "T", label: "1", x: 0.3, y: 0.1 }],
    0.3,
    0.105,
    0.02,
    1 / 5120
  );
  check("tap picks the player above the arrow", hit?.id === "p");
}

// ─── 4b. A team's own positions ────────────────────────
{
  const zone = (id: string, name: string) => ({ id, name, points: [[0, 0], [10, 0], [0, 10]] as Array<[number, number]>, ctSpot: "", laneA: "", laneB: "" });
  const shared = [zone("a", "Window"), zone("b", "Short"), zone("c", "Con")];
  const merged = mergeTeamZones(shared, [
    { ...zone("t1", "Okno"), replacesZoneId: "a" },
    { ...zone("t2", "Short"), replacesZoneId: "b", hidden: true },
    { ...zone("t3", "Nasza"), replacesZoneId: null },
  ]);
  check("team zones: own version replaces, hidden removes, new adds", merged.map((z) => z.name).join() === "Con,Okno,Nasza");
  check("team zones are marked, shared ones are not", merged[0].team === undefined && merged[1].team === true);
  check("no team rows: shared zones unchanged", mergeTeamZones(shared, []).length === 3);
  check("lanes key: scoped to a team, plain without one", lanesKey("de_mirage", "t") !== "de_mirage" && lanesKey("de_mirage") === "de_mirage");
  const tri = [[0, 0], [100, 0], [0, 100]] as Array<[number, number]>;
  const up = { ...zone("u", "Heaven"), points: tri, level: "upper" };
  const down = { ...zone("d", "Ramp"), points: tri, level: "lower" };
  const anyFloor = { ...zone("e", "Silo"), points: [[-50, -50], [200, -50], [-50, 200]] as Array<[number, number]>, level: "" };
  const onNuke = withZones([up, down], () => null, "de_nuke");
  check("floors: same spot, name by height", onNuke({ x: 10, y: 10, z: 0 }) === "Heaven" && onNuke({ x: 10, y: 10, z: -700 }) === "Ramp");
  check("floors: the split is the game's", onNuke({ x: 10, y: 10, z: -495 }) === "Heaven" && onNuke({ x: 10, y: 10, z: -496 }) === "Ramp");
  check("floors: a zone without a level covers both", withZones([anyFloor], () => null, "de_nuke")({ x: 10, y: 10, z: -700 }) === "Silo");
  check("floors: a one-floor map ignores height", withZones([down], () => null, "de_mirage")({ x: 10, y: 10, z: 500 }) === "Ramp");
  check("every map of the pool has a radar", ACTIVE_DUTY_MAPS.every((m) => getMapConfig(m)?.name === m));
}

// ─── 4c. Repeated grenades and spot verdicts ───────────
{
  const g = (type: string, x: number, s: number, by = THEM[0]) => ({ type, place: "Jungle", s, by, from: "T Ramp", x, y: 0, fx: 10, fy: 20 });
  const rounds = [1, 2, 3].map((n) => ({ round: n, thrown: [g("SMOKE", n * 60, 30 + n), g("SMOKE", 2000, 50), g("FLASH", n * 60, 31)].slice(0, n === 3 ? 1 : 3) })) as unknown as RoundBreakdown[];
  const spots = nadeSpots("de_mirage", rounds);
  check("same grenade: by type and landing point, counted once a round", spots[0].type === "SMOKE" && spots[0].n === 3 && spots[0].of === 3 && spots.length === 3 && spots[0].s === 32 && spots[0].from?.x === 10);
  check("spot verdict needs ten duels and a clear gap to the average", spotVerdict({ kills: 4, deaths: 0 }, 0.5) === null && spotVerdict({ kills: 9, deaths: 2 }, 0.5) === "good" && spotVerdict({ kills: 2, deaths: 9 }, 0.5) === "bad" && spotVerdict({ kills: 6, deaths: 5 }, 0.5) === null && spotVerdict({ kills: 9, deaths: 2 }, 0.75) === null);
}

// ─── 4d. Play map geometry ─────────────────────────────
{
  const at = radarPoint("de_mirage");
  const mirage = radarConfigFor("de_mirage")!;
  check("play map: world to radar pixels", at(mirage.posX, mirage.posY).join() === "0,0" && at(mirage.posX + 512 * mirage.scale, mirage.posY).join() === "512,0");
  {
    // Nuke's lower floor is drawn next to the upper one: the same spot, one floor down, is somewhere else on the picture.
    const nuke = radarConfigFor("de_nuke")!;
    const flat = flatPoint("de_nuke");
    const [x, y, up, down] = [600, -700, nuke.lower!.below + 200, nuke.lower!.below - 50];
    const px = (z: number) => radarPoint("de_nuke")(...flat(x, y, z));
    const want = makeWorldToCanvas(nuke, 1024)(x, y, down);
    check("play map: a lower-floor point lands on the lower floor's drawing", flat(x, y, up).join() === `${x},${y}` && near(px(down)[0], want.x, 0.3) && near(px(down)[1], want.y, 0.3) && Math.hypot(px(up)[0] - px(down)[0], px(up)[1] - px(down)[1]) > 100);
    const parts = splitByFloor("de_nuke", [px(up), px(up), px(down), px(down)]);
    check("play map: a route is cut where it changes floors", parts.length === 2 && parts[1].length === 2 && splitByFloor("de_mirage", [[0, 0], [900, 900]]).length === 1);
  }
  const full = focusCrop("de_mirage", []);
  const zoom = focusCrop("de_mirage", [[300, 400], [340, 420]], 1);
  const wide = focusCrop("de_mirage", [[100, 160], [940, 890]], 16 / 9);
  check("play map: no marks = whole map, few marks = a zoom no tighter than MIN_FOCUS", full.w === getMapConfig("de_mirage")!.content!.w && zoom.w === MIN_FOCUS && zoom.h === MIN_FOCUS);
  check("play map: the zoom stays inside the map and keeps its shape", zoom.x >= full.x && zoom.x + zoom.w <= full.x + full.w && Math.abs(wide.w / wide.h - 16 / 9) < 0.01);
  const edge = focusCrop("de_mirage", [[300, full.y + 4], [600, full.y + full.h - 60]], 1.18);
  check("play map: a mark at the edge of the map is not cut", edge.y <= full.y + 4 - 20 && Math.abs(edge.w / edge.h - 1.18) < 0.01);
  check("play map: every mark is inside the zoom", wide.x <= 100 && wide.x + wide.w >= 940 && wide.y <= 160 && wide.y + wide.h >= 890);
  const ask = (x: number, y: number, over = {}) => ({ at: [x, y] as [number, number], w: 60, h: 14, r: 8, ...over });
  const width = 360;
  const boxes = (asks: ReturnType<typeof ask>[]) =>
    layoutLabels(asks, full, width).map((l, i) => {
      const k = width / full.w;
      const [x, y] = l ? [(l.at[0] - full.x) * k + l.dx, (l.at[1] - full.y) * k + l.dy] : [NaN, NaN];
      return [x - asks[i].w / 2, y - asks[i].h / 2, x + asks[i].w / 2, y + asks[i].h / 2];
    });
  const crowd = boxes([ask(300, 400), ask(340, 400), ask(320, 420), ask(full.x + full.w - 4, 500), ask(500, full.y + full.h)]);
  check("play map: labels are never cut by the edge of the picture", crowd.every(([x0, y0, x1, y1]) => x0 >= 0 && y0 >= 0 && x1 <= width && y1 <= (width * full.h) / full.w));
  check("play map: labels never cover each other", crowd.every((a, i) => crowd.every((b, j) => i === j || a[0] >= b[2] - 1 || b[0] >= a[2] - 1 || a[1] >= b[3] - 1 || b[1] >= a[3] - 1)));
  check("play map: a label with no room is left out", layoutLabels(Array.from({ length: 40 }, () => ask(500, 500)), full, width).includes(null));
  check("play map: a mark outside the picture gets no label", layoutLabels([ask(full.x + full.w + 40, 500), ask(500, 500)], full, width).map((l) => !!l).join() === "false,true");
  const [two, four] = boxes([ask(500, 500, { on: true, w: 8 }), ask(526, 500, { on: true, w: 8 })]);
  check("play map: two numbers side by side never read as one", four[0] - two[2] >= 4 || Math.abs(four[1] - two[1]) >= 13);
  check("play map: a count sits on its mark, a second one on the same spot does not", ((l) => l[0]?.dx === 0 && l[0]?.dy === 0 && (l[1]?.dx !== 0 || l[1]?.dy !== 0))(layoutLabels([ask(500, 500, { on: true, w: 20 }), ask(500, 500, { on: true, w: 20 })], full, width)));
  check("play map: a route's count sits part of the way along it", alongRoute([[0, 0], [0, 60], [30, 60]], 2 / 3).join() === "0,60" && alongRoute([[0, 0], [0, 90]], 2 / 3).join() === "0,60");
  check("play map: walking back and forth is not drawn", cleanRoute([[0, 0], [100, 0], [100, 80], [104, 2], [200, 0]]).every((p) => p[1] <= 12) && cleanRoute([[0, 0], [100, 0], [100, 100]]).join("|") === "0,0|100,0|100,100");
  const upper = mapCrop("de_nuke", [[500, 300], [560, 340]]);
  check("play map: two floors on one picture = zoomed to the marks in the same shape, one floor = the whole map", mapCrop("de_mirage", [[300, 400]]).w === full.w && upper.w < 500 && Math.abs(upper.w / upper.h - focusCrop("de_nuke", []).w / focusCrop("de_nuke", []).h) < 0.01);
  const way = (steamId: string, onSite: boolean, n: number) => ({ steamId, onSite, path: [], points: Array.from({ length: n }, (_, i) => [i * 200, 0, i] as [number, number, number]) });
  const lanes = laneRoutes(
    { kind: "split", late: false, site: "A", lanes: [{ lane: "Con", ids: ["a", "b"] }, { lane: "Rampa", ids: ["c"] }], rest: [{ place: "Mid", ids: ["d", "e"], lurk: false }], fake: null },
    { paths: [way("a", false, 9), way("b", true, 5), way("c", true, 4), way("d", false, 3), way("e", false, 1)] }
  );
  check("play map: one arrow per lane, the rest faint, no route from one point", lanes.map((l) => l.badge ?? "-").join() === "-,×2,×1" && lanes[1].points.length === 5 && lanes[0].faint === true);
  const late = laneRoutes({ kind: "hit", late: true, site: "A", lanes: [{ lane: "Con", ids: ["a"] }], rest: [], fake: null }, { hitS: 90, paths: [way("a", true, 95)] });
  check("play map: a late hit draws the way in, not the minute of waiting", late[0].points[0][2] === 65 && late[0].points.at(-1)![2] === 94);
}

// ─── 5. Copy and navigation ──────────────────────────────
{
  const team = navGroups.flatMap((g) => g.items).find((i) => i.href === "/team");
  check("Drużyna is in the menu", !!team);
}

// ─── 6. One file per screen ──────────────────────────────
for (const run of [runRival, runRivals, runMatch, runMap, runOverview, runSquad, runTactics, runSilnik]) run(check);

/** The board's autosave answers later, so its checks do too. */
void runSaver(check).then(() => {
  let failed = 0;
  for (const [label, ok] of checks) {
    if (!ok) failed++;
    console.log(`${ok ? "✓" : "✗"} ${label}`);
  }
  console.log(`\n${checks.length - failed}/${checks.length} checks passed`);
  if (failed) process.exit(1);
});
