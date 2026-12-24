/**
 * Regression test for the round state behind the replay's timeline.
 * Run: npx tsx --tsconfig tsconfig.json scripts/test-round-state.ts
 *
 * 1. moments(): one moment of a player = one entry, named by its most serious mistake.
 * 2. roundKills(): numbers before and after every kill, 4v5, leavers, by SteamID (equal nicks).
 * 3. criticalMoments(): the "!" rule, on both sides, and everything it leaves out.
 * 4. buildRoundState(): player lines, plant, result, surrender in freeze time, no frames.
 * 5. Timeline layout: scale, lanes, shared markers, hit test, ruler.
 * 6. Row of mistakes and notes: nothing twice, never crowded, notes beside mistakes.
 * 7. Stepping through the round's events, always a little before each.
 */
import type { FindingView } from "@/lib/findings/view";
import {
  aliveAt, buildRoundState, criticalMoments, deathKey, isGunKill, isLiving, lastKillIndex, listedMoments, moments, roundEvents, roundKills,
  roundPlayers, shownCritical, stepEvent,
} from "@/lib/replay/round-state";
import {
  deathGroups, deathTargets, freeX, hitTarget, lane, LINES_HEIGHT, MARK_GAP, MIDDLE, mistakeMarks, ROW_Y, rowTargets, rulerMarks,
  tappedDeath, thin, timeScale,
} from "@/components/replay/timeline/layout";
import type { KillEvent, ReplayBombEvent, RoundData, Side, TickFrame } from "@/lib/replay/types";
import { killFeed } from "@/app/(dashboard)/replay/[matchId]/kill-feed";
import { roundBuys } from "@/app/(dashboard)/replay/[matchId]/round-economy";

const checks: [string, boolean][] = [];
const check = (label: string, ok: boolean) => checks.push([label, ok]);

const FREEZE = 1280;
const at = (s: number) => FREEZE + s * 64;

/** ids "c1".."c5" are CT, "t1".."t5" T; every nick is the same on purpose. */
const kill = (s: number, by: string, victim: string, weapon = "ak47"): KillEvent => ({
  tick: at(s), attackerSteamId: by, attackerName: "x", victimSteamId: victim, victimName: "x",
  attackerX: 0, attackerY: 0, attackerZ: 0, victimX: 0, victimY: 0, victimZ: 0, weapon, headshot: false,
});

let ids = 0;
const finding = (s: number, steamId: string, severity: FindingView["severity"], type = "noise"): FindingView => ({
  id: `f${++ids}`, type, label: type, category: "", severity, steamId, targetSteamId: null, roundNumber: 1,
  tick: at(s), roundTime: 0, costly: false, values: [], detail: "", advice: "", proReady: false,
});

const bomb = (s: number, type: ReplayBombEvent["type"]): ReplayBombEvent => ({ tick: at(s), type, x: 0, y: 0, z: 0, site: "A" });

/** `leaves`: seconds after which a player is dead without a kill event. */
function round(opts: {
  kills?: KillEvent[]; end: number; ct?: number; t?: number; bombs?: ReplayBombEvent[]; leaves?: Record<string, number>;
}): RoundData & { freezeEnd: number } {
  const { kills = [], end, ct = 5, t = 5, bombs = [], leaves = {} } = opts;
  const team = (side: Side, n: number) => Array.from({ length: n }, (_, i) => ({ side, id: `${side === "CT" ? "c" : "t"}${i + 1}` }));
  const all = [...team("CT", ct), ...team("T", t)];
  const frames: TickFrame[] = [];
  for (let tick = 0; tick <= at(end); tick += 32) {
    frames.push({
      tick,
      players: all.map(({ side, id }) => ({
        steamId: id, name: "x", team: side, x: 0, y: 0, z: 0, yaw: 0, health: 100, weapon: "",
        isAlive: !kills.some((k) => k.victimSteamId === id && k.tick <= tick) && !(id in leaves && at(leaves[id]) <= tick),
      })),
    });
  }
  return { frames, kills, grenadeEvents: [], bombEvents: bombs, startTick: 0, endTick: at(end), freezeEnd: FREEZE };
}

const vs = (a: { CT: number; T: number }) => `${a.CT}v${a.T}`;

// ─── moments ─────────────────────────────────────────────
{
  const kills = [kill(20, "t1", "c1")];
  const list = moments(
    [
      finding(19.5, "c1", "high", "late"), finding(18.5, "c1", "high", "early"), finding(19.8, "c1", "medium", "minor"),
      finding(17.9, "c1", "high", "before"), finding(19, "c2", "low", "mate"),
      finding(5, "c1", "low", "b"), finding(5, "c1", "medium", "a"),
    ],
    kills
  );
  check("same tick, or one death, is one moment", list.length === 4);
  check("moments come oldest first", list.map((m) => m.items[0].tick).every((t, i, a) => i === 0 || a[i - 1] <= t));
  check("named by the most serious mistake", list[0].top.type === "a" && list[0].items.length === 2);
  check("equally serious before a death: the nearest", list.find((m) => m.death)?.top.type === "late");
  check("2 s before the death is the limit", list.some((m) => m.top.type === "before" && !m.death));
  check("a teammate's mistake is their own moment", list.some((m) => m.top.type === "mate" && !m.death));
  const twice = moments([finding(20, "c1", "high"), finding(200, "c1", "high")], [...kills, kill(200, "t1", "c1")]);
  check("whole match: two deaths are two moments", twice.length === 2 && twice.every((m) => m.death?.tick === m.top.tick));
  check("no findings", moments([], kills).length === 0);
}

// ─── kills and numbers ───────────────────────────────────
{
  const r = round({ end: 40, kills: [kill(10, "t1", "c1"), kill(12, "c2", "t1"), kill(45, "t2", "c2")] });
  const k = roundKills(r);
  check("5v5 → 4v5 → 4v4 with equal nicks", vs(k[0].before) === "5v5" && vs(k[0].after) === "4v5" && vs(k[1].after) === "4v4");
  check("kills after the round's end don't count", k.length === 2);
  check("4v5 from the start", vs(roundKills(round({ end: 40, ct: 4, kills: [kill(10, "t1", "c1")] }))[0].before) === "4v5");
  const left = roundKills(round({ end: 40, leaves: { c5: 5 }, kills: [kill(10, "t1", "c1")] }))[0];
  check("somebody who left isn't counted alive", vs(left.before) === "4v5" && vs(left.after) === "3v5");
  const world = roundKills(round({ end: 40, kills: [kill(10, "", "c1", "world")] }))[0];
  check("the world has no side", world.attackerSide === null && vs(world.after) === "4v5");
  const same = roundKills(round({ end: 40, kills: [kill(10, "t1", "c1"), kill(10, "t1", "c2")] }));
  check("two kills on one tick", vs(same[0].after) === "4v5" && vs(same[1].after) === "3v5");
  check("last kill at a tick", lastKillIndex(k, at(9)) === -1 && lastKillIndex(k, at(10)) === 0 && lastKillIndex(k, at(99)) === 1);
  const slots = roundPlayers(r.frames);
  check("numbers 1–5 on each side in the frames' order", slots.find((p) => p.steamId === "t3")?.slot === 3 && slots.length === 10);
}

// ─── the "!" ─────────────────────────────────────────────
{
  const CT = ["c1", "c2", "c3", "c4", "c5"];
  const T = ["t1", "t2", "t3", "t4", "t5"];
  const marks = (kills: KillEvent[], f: FindingView[], own = CT) =>
    [...criticalMoments(f, roundKills(round({ end: 60, kills })), own).keys()].join();
  const shot = [kill(20, "t1", "c1")];
  const bad = finding(19, "c1", "high");
  check("serious mistake before being shot", marks(shot, [bad]) === "c1");
  check("works for a team on the T side", marks([kill(20, "c1", "t1")], [finding(19, "t1", "high")], T) === "t1");
  check("the enemy's mistakes get no mark", marks(shot, [bad], T) === "");
  check("no own team, no marks", marks(shot, [bad], []) === "");
  check("medium mistakes stay on the list", marks(shot, [finding(19, "c1", "medium")]) === "");
  check("more than 2 s before the death", marks(shot, [finding(17.5, "c1", "high")]) === "");
  for (const w of ["hegrenade", "inferno", "knife_karambit", "planted_c4", "world"])
    check(`death from ${w} doesn't count`, marks([kill(20, "t1", "c1", w)], [bad]) === "");
  check("silenced and prefixed weapons are guns", isGunKill("m4a1_silencer_off") && isGunKill("weapon_ak47") && isGunKill("usp_silencer"));
  check("shot by a teammate doesn't count", marks([kill(20, "c2", "c1")], [bad]) === "");
  const down = [kill(5, "t1", "c2"), kill(6, "t1", "c3")];
  check("3v5 (two more enemies) still counts", marks([...down, ...shot], [bad]) === "c1");
  check("2v5 doesn't", marks([...down, kill(7, "t1", "c4"), ...shot], [bad]) === "");
}

// ─── the whole round ─────────────────────────────────────
{
  const s = buildRoundState(
    round({ end: 60, kills: [kill(20, "t1", "c2"), kill(10, "t1", "c4"), kill(30, "c1", "t5")], bombs: [bomb(25, "PLANTED"), bomb(60, "DEFUSED")] }),
    [], ["c1"]
  );
  check("first to die is the first line, survivors last", s.lines.CT.map((l) => l.steamId).join() === "c4,c2,c1,c3,c5");
  check("a line ends at the death", s.lines.CT[0].until === at(10) && s.lines.CT[4].until === at(60));
  check("timeline runs from freeze time's end to the round's end", s.start === FREEZE && s.end === at(60));
  check("plant and defuse", s.plant?.tick === at(25) && s.result?.reason === "defused" && s.result.winner === "CT");
  check("alive at a tick", vs(aliveAt(s, at(9))) === "5v5" && vs(aliveAt(s, at(10))) === "4v5" && vs(aliveAt(s, at(60))) === "3v4");
  check("no mistakes, no marks", s.critical.size === 0);

  // The kill ends the round, so no later sample says the victim is dead.
  const r = round({ end: 45.2, kills: [kill(45.1, "t1", "c1")], leaves: { t5: 12 } });
  const last = buildRoundState(r, [], []);
  const everyone = roundPlayers(r.frames);
  check("the last victim is dead at the round's end, whatever the last sample says",
    r.frames.at(-1)?.players.find((p) => p.steamId === "c1")?.isAlive === true && !isLiving(last, "c1", at(45.2)) && isLiving(last, "c1", at(44)));
  check("the rosters count the same as the clock", [0, 11, 13, 45, 45.1, 45.2].every((sec) => {
    const n = (side: Side) => everyone.filter((p) => p.side === side && isLiving(last, p.steamId, at(sec))).length;
    return vs({ CT: n("CT"), T: n("T") }) === vs(aliveAt(last, at(sec)));
  }) && !isLiving(last, "nobody", at(1)));
}
{
  const wipe = (side: "c" | "t") => [1, 2, 3, 4, 5].map((i) => kill(10 + i, side === "c" ? "t1" : "c1", `${side}${i}`));
  const res = (r: RoundData & { freezeEnd: number }) => { const x = buildRoundState(r, [], []).result; return x && `${x.reason} ${x.winner}`; };
  check("CT eliminated", res(round({ end: 15, kills: wipe("c") })) === "elimination T");
  check("T eliminated", res(round({ end: 15, kills: wipe("t") })) === "elimination CT");
  check("bomb exploded a few ticks late", res({ ...round({ end: 60, bombs: [bomb(20, "PLANTED"), bomb(60.2, "EXPLODED")] }) }) === "exploded T");
  check("time ran out", res(round({ end: 115 })) === "time CT");
  check("surrender: no reason shown", res(round({ end: 30 })) === null);
  const surrender = buildRoundState({ ...round({ end: -10 }), kills: [] }, [], []);
  check("round over in freeze time still has a length", surrender.start === 0 && surrender.end > 0 && surrender.lines.T.length === 5);
  const empty = buildRoundState({ ...round({ end: 60, kills: [kill(10, "t1", "c1")] }), frames: [] }, [finding(9, "c1", "high")], ["c1"]);
  check("no frames: an empty timeline, no crash", empty.lines.CT.length === 0 && empty.kills.length === 0 && empty.critical.size === 0);
  const gone = buildRoundState(round({ end: 60, leaves: { t2: 12 } }), [], []);
  check("a leaver's line ends without a death", gone.lines.T[0].steamId === "t2" && !gone.lines.T[0].kill && vs(aliveAt(gone, at(20))) === "5v4");
  check("somebody who never spawned has no line", buildRoundState(round({ end: 60, leaves: { t2: -99 } }), [], []).lines.T.length === 4);
}

// ─── layout ──────────────────────────────────────────────
{
  const s = buildRoundState(
    round({ end: 60, kills: [kill(10, "t1", "c4"), kill(20, "t1", "c2"), kill(20.5, "t1", "c1"), kill(60, "c3", "t1")], bombs: [bomb(30, "PLANTED")] }),
    [], []
  );
  const scale = timeScale(s.start, s.end, 600);
  check("tick ↔ x round trip, clamped", scale.tickToX(at(30)) === 300 && scale.xToTick(300) === at(30) && scale.tickToX(0) === 0 && scale.xToTick(9999) === s.end);
  const groups = deathGroups(s, scale);
  check("close deaths of one side share a marker", groups.map((g) => g.marks.map((m) => m.slot).join("+")).join() === "4,2+1,1");
  check("markers stay by the timeline's ends", groups.every((g) => g.x - g.width / 2 >= -8 && g.x + g.width / 2 <= 608));
  const deaths = deathTargets(groups);
  check("a finger catches a marker 24 px away, a mouse doesn't", hitTarget(deaths, 122, groups[0].y, true)?.slot === 4 && hitTarget(deaths, 122, groups[0].y, false) === null);
  const LEAD = 128;
  const pill = groups[1];
  const tapped = (aim: string | null, sec: number) => tappedDeath(pill, aim, at(sec), LEAD).slot;
  check("tapping a shared marker: the first death, then the next, then around", tapped(null, 0) === 2 && tapped(deathKey("c2"), 18) === 1 && tapped(deathKey("c1"), 18.5) === 2);
  check("a tap after the playhead went elsewhere starts from the first", tapped(deathKey("c2"), 40) === 2 && tapped(deathKey("c4"), 8) === 2);
  check("a finger on the T half doesn't catch a CT death", hitTarget(deaths, 100, MIDDLE + 5, true) === null);
  const lanes = (["CT", "T"] as const).flatMap((side) => [4, 5, 7].flatMap((n) => Array.from({ length: n }, (_, i) => lane(side, i, n))));
  check("every line fits, also 4 or 7 a side", lanes.every((l) => l.y >= 0 && l.y + l.height <= LINES_HEIGHT));
  check("the last alive are next to the middle", lane("CT", 3, 4).y === lane("CT", 4, 5).y && lane("T", 3, 4).y === lane("T", 4, 5).y);
  for (const [w, gap] of [[330, 60], [930, 100]] as const) {
    const marks = rulerMarks(s, timeScale(s.start, s.end, w), gap).sort((a, b) => a.x - b.x);
    check(`ruler at ${w} px: labels don't touch`, marks.every((m, i) => i === 0 || m.x - marks[i - 1].x >= 42) && marks.some((m) => m.label === "A 0:40"));
  }
  for (const [w, gap] of [[330, 60], [930, 100], [700, 100]] as const) {
    for (const end of [40, 66, 72, 90, 115]) {
      const long = buildRoundState(round({ end }), [], []);
      const xs = rulerMarks(long, timeScale(long.start, long.end, w), gap).map((m) => m.x);
      check(`ruler ${w} px, ${end} s: the first label keeps clear of 1:55`, xs[0] === 0 && (xs[1] ?? 999) >= 72);
    }
  }
  const after = rulerMarks(s, scale, 60);
  check("seconds after the plant are the bomb's", after.filter((m) => m.x > 300).every((m) => m.kind === "bomb") && after.some((m) => m.kind === "bomb"));
  for (const [plantAtS, end] of [[55, 95], [40, 80], [70, 100], [60, 86]]) {
    const late = buildRoundState(round({ end, bombs: [bomb(plantAtS, "PLANTED")] }), [], []);
    const marks = rulerMarks(late, timeScale(late.start, late.end, 336), 60).sort((a, b) => a.x - b.x);
    check(`phone, plant at ${plantAtS} s of ${end}: a time between it and the end, nothing touches`,
      marks.some((m) => m.kind === "bomb") && marks.every((m, i) => i === 0 || m.x - marks[i - 1].x >= 40) && marks.every((m) => m.x <= 302));
  }
  const early = buildRoundState(round({ end: 40, bombs: [bomb(1, "PLANTED")] }), [], []);
  check("plant in the first seconds replaces 1:55", rulerMarks(early, timeScale(early.start, early.end, 330), 60)[0].kind === "plant");
}

// ─── the row of mistakes and notes ───────────────────────
{
  const kills = [kill(20, "t1", "c1"), kill(40, "t1", "c2", "hegrenade")];
  const r = round({ end: 60, kills, bombs: [bomb(30, "PLANTED")] });
  const f = [finding(19, "c1", "high"), finding(39, "c2", "high"), finding(10, "c3", "low"), finding(50, "t2", "high")];
  const s = buildRoundState(r, f, ["c1", "c2", "c3"]);
  const listed = listedMoments(f, s.kills, ["c1", "c2", "c3"], null);
  const scale = timeScale(s.start, s.end, 600);
  check("listed: our players; the selected one; everyone in a foreign match",
    listed.length === 3 && listedMoments(f, s.kills, ["c1"], "t2").length === 1 && listedMoments(f, s.kills, [], null).length === 4);
  const marks = mistakeMarks(listed, s.critical, scale);
  check('a mistake with a "!" isn\'t repeated in the row', s.critical.has("c1") && marks.map((m) => m.x).join() === "100,390");

  const many = Array.from({ length: 40 }, (_, i) => finding(1 + i * 1.4, "c3", i % 3 === 0 ? "high" : "medium"));
  for (const w of [330, 600, 1000]) {
    const row = mistakeMarks(listedMoments(many, [], ["c3"], null), new Map(), timeScale(s.start, s.end, w));
    check(`40 mistakes at ${w} px: few, apart, serious only`,
      row.length <= 14 && row.length >= 4 && row.every((m, i) => i === 0 || m.x - row[i - 1].x >= MARK_GAP) &&
      row.every((m) => m.items.every((x) => x.top.severity === "high")) && row.reduce((n, m) => n + m.items.length, 0) === 14);
  }
  const mild = Array.from({ length: 40 }, (_, i) => finding(1 + i * 1.4, "c3", "medium"));
  check("many mild mistakes still show", mistakeMarks(listedMoments(mild, [], ["c3"], null), new Map(), scale).reduce((n, m) => n + m.items.length, 0) === 40);
  const pair = mistakeMarks(listedMoments([finding(10, "c3", "low"), finding(10.5, "c2", "high")], [], [], null), new Map(), scale);
  check("a shared mark takes the colour and place of the worst", pair.length === 1 && pair[0].items[0].top.severity === "high" && pair[0].x === 105);

  check("a note moves beside a mistake, not onto it", Math.abs(freeX(100, [100], 600) - 100) === MARK_GAP && freeX(100, [150], 600) === 100);
  check("also between two and by the edge", Math.abs(freeX(100, [95, 108], 600) - 95) >= MARK_GAP && freeX(0, [5], 600) === 5 + MARK_GAP);
  check("seven notes of one moment are one mark", thin([1, 1, 1, 1, 1, 1, 1], (x) => x, MARK_GAP).length === 1);
  const row = rowTargets(marks);
  check("a finger above picks the mistake, below the death", hitTarget(row, 110, ROW_Y + 10, true) === marks[0] && hitTarget(row, 100, 40, true) === null);

  const events = roundEvents(s, listed);
  check("events: deaths, the plant, serious mistakes; a mistake that ended in a death is one",
    events.map((e) => e.tick).join() === [at(20), at(30), at(40)].join() && events[0].finding === f[0] && events[2].finding === f[1]);
  const LEAD = 128;
  const step = (sec: number, dir: 1 | -1, aim: string | null = null) => stepEvent(events, at(sec), dir, LEAD, aim)?.tick ?? null;
  check("next and previous from between events", step(22, 1) === at(30) && step(25, -1) === at(20));
  check("standing at an event moves on, both ways", step(28, 1) === at(40) && step(28, -1) === at(20));
  check("quick presses while playing move on", step(28.8, -1, "plant") === at(20) && step(28.8, 1, "plant") === at(40));
  check("later, previous rewinds the current one", step(33, -1, "plant") === at(30));
  check("nothing before the first or after the last", step(1, -1) === null && step(50, 1) === null);
  const twin = [{ tick: at(5), key: "a", finding: null }, { tick: at(5), key: "b", finding: null }, { tick: at(9), key: "c", finding: null }];
  check("two events on one tick don't trap the step", stepEvent(twin, at(3), 1, LEAD, "a")?.key === "b" && stepEvent(twin, at(3), 1, LEAD, "b")?.key === "c");
}

// 6. The kill list's rows and what each side bought (replay screen).
{
  const feed = (bombs: ReplayBombEvent[], end: number, kills = [kill(20, "t1", "c1"), kill(35, "c2", "t1")]) =>
    killFeed(roundKills(round({ kills, end, bombs })), bombs, at(end)).map((e) => (e.kind === "bomb" ? `${e.type[0]}${e.site}` : e.kill.victimSteamId)).join();
  check("the plant stands between the kills, the defuse ends the list", feed([bomb(30, "PLANTED"), bomb(50, "DEFUSED")], 50) === "c1,PA,t1,DA");
  check("a plant after the round's end is left out", feed([bomb(41, "PLANTED")], 40) === "c1,t1");
  check("the blast stored just after the end still counts, before the death it caused",
    feed([bomb(30, "PLANTED"), bomb(70.2, "EXPLODED")], 70, [kill(70, "", "c1", "planted_c4")]) === "PA,EA,c1");

  const roster = [{ steamId: "a", name: "a", team: "CT" }, { steamId: "b", name: "b", team: "T" }];
  const bought = (number: number, ct: number, t: number, pistol = false) => ({
    id: `r${number}`, number, winner: "CT", ctScore: number, tScore: 0, ctEquipVal: ct * 5, tEquipVal: t * 5, ctMoney: 0, tMoney: 0,
    buyType_CT: pistol ? "PISTOL" : "UNKNOWN", players: [], kills: [{ tick: 500 }],
  });
  const match = [bought(1, 800, 800, true), bought(2, 5000, 700), bought(3, 0, 0)];
  const buys = roundBuys(match, roster, []);
  check("buys carry the economy screen's names", buys[1].T.buy === "PISTOL" && buys[2].CT.buy === "FULL_BUY" && buys[2].CT.gear === 25000 && buys[2].T.buy === "ECO");
  check("no amounts recorded: nothing to show", buys[3] === undefined);
  const early = roundBuys(match.map((r) => ({ ...r, players: [{ steamId: "b", equipValue: 200, money: 0 }] })), roster, [{ roundId: "r2", steamId: "b", weapon: "weapon_ak47", tick: 100 }]);
  check("amounts read before the buying ended are not shown at all", Object.keys(early).length === 0);
}

// ─── selected player, several notes on one mark ──────────
{
  const critical = new Map([["c1", finding(5, "c1", "high")], ["c2", finding(9, "c2", "high")]]);
  check('nobody selected: every "!" shows', shownCritical(critical, null).size === 2);
  check('a selected player keeps only their "!"', [...shownCritical(critical, "c2").keys()].join() === "c2" && shownCritical(critical, "t1").size === 0);

  const tail = 9;
  check("a mark with a number keeps its place when nothing is near", freeX(100, [], 300, tail) === 100);
  for (const other of [92, 100, 108, 115]) {
    const x = freeX(100, [other], 300, tail);
    check(`its number stays off a mark at ${other}`, x - other >= MARK_GAP || other - x >= MARK_GAP + tail);
  }
  check("its number stays on the timeline", freeX(300, [], 300, tail) + tail <= 295);
}

console.log();
let failed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  if (!ok) failed++;
}
console.log(`\n${checks.length - failed}/${checks.length} passed`);
process.exit(failed > 0 ? 1 : 0);
