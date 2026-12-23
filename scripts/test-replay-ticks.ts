/**
 * Regression test for the stored replay data that replaces live .dem parsing.
 * Run: npm run test:replay
 *
 * 1. encodeRoundTicks() / decodeRoundTicks() round-trip — the 2D replay must
 *    look the same from the DB as it did from the demo: positions to the unit,
 *    angles to 1/100°, yaw across the ±180° seam, per-tick side (team_num), a
 *    player missing for a few frames, spectators dropped, clamping not wrapping.
 * 2. subsampleFrames() — the replay's interval=32 view keeps the last frame.
 * 3. roundForTick() / shotsFromEvents() / damagesFromEvents() — events land in
 *    the right round, warmup and post-match are dropped, world damage is kept.
 * 1b. Format v2 extras (clip, spotted-by) round-trip; v1 blobs still decode;
 *    lossy numeric SteamIDs still match the right player.
 * 4. Storage size for a synthetic full match (printed, with a loose budget).
 *
 * No demo file or database required — everything here is pure.
 */
import { clockAt, freezeEndTick } from "@/lib/replay/clock";
import { playersAt } from "@/lib/replay/frames";
import type { TickFrame } from "@/lib/replay/types";
import {
  decodeRoundTicks,
  encodeRoundTicks,
  sampleTickList,
  spottedMask,
  REPLAY_BASE_VERSION,
  REPLAY_FORMAT_VERSION,
  subsampleFrames,
  REPLAY_SAMPLE_INTERVAL,
} from "@/lib/replay/round-ticks";
import {
  damagesFromEvents,
  matchEndTickFor,
  reloadsFromEvents,
  reloadsFromTicks,
  shotsFromEvents,
} from "@/lib/parsers/replay-data";
import { roundForTick } from "@/lib/parsers/round-bounds";
import { economyTicks, readEconomy } from "@/lib/parsers/round-samples";

const checks: [string, boolean][] = [];
const check = (label: string, ok: boolean) => checks.push([label, ok]);
const near = (a: number, b: number, eps: number) => Math.abs(a - b) <= eps;

// ─── 1. Round-trip ───────────────────────────────────────

const START = 1000;
const END = 1400; // 101 frames at interval 4
const IV = REPLAY_SAMPLE_INTERVAL;

function row(tick: number, steamid: string, extra: Record<string, unknown> = {}) {
  const f = (tick - START) / IV;
  return {
    tick,
    steamid,
    name: `name-${steamid}`,
    X: -1500.4 + f * 3.3,
    Y: 2200.6 - f * 1.7,
    Z: 64.2,
    velocity_X: 250 * Math.cos(f / 10),
    velocity_Y: -120.5,
    velocity_Z: 0,
    pitch: -12.3456,
    // Sweeps through the ±180° seam around frame 50.
    yaw: ((170 + f * 0.4 + 180) % 360) - 180,
    health: Math.max(0, 100 - f),
    armor_value: 100,
    is_alive: f < 100,
    team_num: f < 60 ? 3 : 2, // side flips mid-data: must follow team_num per tick
    active_weapon_name: f < 30 ? "Glock-18" : "AK-47",
    flash_duration: f === 40 ? 2.71 : 0,
    ...extra,
  };
}

const rows: Record<string, unknown>[] = [];
for (const t of sampleTickList(START, END, IV)) {
  rows.push(row(t, "a"));
  // b is missing on frames 20..24 (e.g. reconnect).
  const f = (t - START) / IV;
  if (f < 20 || f > 24) rows.push(row(t, "b", { X: 99999, Y: -99999 }));
  // Spectator / GOTV: must never appear.
  rows.push(row(t, "spec", { team_num: 1 }));
}
// Off-grid tick: must be ignored, not rounded into a frame.
rows.push(row(START + 2, "a", { X: 0 }));

const enc = encodeRoundTicks(rows, START, END, IV);
const frames = decodeRoundTicks(enc);

check("frame count = (end-start)/interval + 1", enc.frameCount === 101 && frames.length === 101);
check("frame ticks follow the grid", frames.every((fr, i) => fr.tick === START + i * IV));
check("spectators are dropped", !enc.players.some((p) => p.steamId === "spec"));

const a = (f: number) => frames[f].players.find((p) => p.steamId === "a")!;
const b = (f: number) => frames[f].players.find((p) => p.steamId === "b");
let posOk = true;
let angleOk = true;
for (let f = 0; f < frames.length; f++) {
  const src = row(START + f * IV, "a");
  const s = a(f);
  if (!near(s.x, src.X, 0.5) || !near(s.y, src.Y, 0.5) || !near(s.velX, src.velocity_X / IV, 0.5)) posOk = false;
  if (!near(s.yaw, src.yaw, 0.005) || !near(s.pitch, src.pitch, 0.005)) angleOk = false;
}
check("positions/velocity within 0.5 unit on every frame", posOk);
{
  // demoparser2 gives (move since the previous requested tick) × 64, so a
  // 250 u/s run sampled every 4 ticks arrives as 1000. Decoded speed must be
  // the real one, in both formats, including blobs stored long ago.
  const RUN = 250;
  const runRows = sampleTickList(START, START + 40, IV).map((t, f) =>
    row(t, "a", { X: (f * IV * RUN) / 64, Y: 0, velocity_X: f === 0 ? null : ((IV * RUN) / 64) * 64, velocity_Y: 0 })
  );
  for (const extras of [false, true]) {
    const fr = decodeRoundTicks(encodeRoundTicks(runRows, START, START + 40, IV, extras));
    const v = (f: number) => fr[f].players[0].velX;
    const moved = (f: number) => ((fr[f].players[0].x - fr[f - 1].players[0].x) * 64) / IV;
    check(`speed = distance / time (${extras ? "v2" : "v1"})`, [2, 5, 9].every((f) => near(v(f), RUN, 0.5) && near(moved(f), v(f), 20)));
  }
}
check("pitch/yaw within 0.005° on every frame (incl. ±180° seam)", angleOk);
check("off-grid tick ignored (frame 0 x not overwritten by 0)", near(a(0).x, -1500.4, 0.5));
check("per-tick side follows team_num", a(59).team === "CT" && a(60).team === "T");
check("health / alive survive", a(10).health === 90 && a(99).isAlive && !a(100).isAlive);
check("weapon names via table", a(29).weapon === "Glock-18" && a(30).weapon === "AK-47");
check("flash duration to 1/100 s", near(a(40).flashDuration, 2.71, 0.005) && a(41).flashDuration === 0);
check("player absent on missing frames", b(19) !== undefined && b(20) === undefined && b(24) === undefined && b(25) !== undefined);
check("out-of-range values clamp, not wrap", b(0)!.x === 32767 && b(0)!.y === -32768);

// Corrupt blobs must fail loudly, not render garbage.
let threw = false;
try {
  decodeRoundTicks({ ...enc, frameCount: enc.frameCount + 1 });
} catch {
  threw = true;
}
check("size mismatch throws", threw);

// ─── 1b. Format v2: clip and spotted-by ──────────────────

check("default encode is the v1 base format", enc.version === REPLAY_BASE_VERSION && a(0).spottedBy === undefined && a(0).ammo === undefined);

const v2rows: Record<string, unknown>[] = [];
for (const t of sampleTickList(START, START + 40, IV)) {
  const f = (t - START) / IV;
  // a is seen by b on frames ≥ 5; b by a always (SteamIDs as strings).
  v2rows.push(row(t, "76561198000000001", { active_weapon_ammo: 30 - f, approximate_spotted_by: f >= 5 ? ["76561198000000002"] : [] }));
  // Numbers that lost precision (> 2^53) and a bigint must still match.
  v2rows.push(row(t, "76561198000000002", { active_weapon_ammo: null, approximate_spotted_by: f % 2 ? [76561198000000001] : [BigInt("76561198000000001")] }));
}
const enc2 = encodeRoundTicks(v2rows, START, START + 40, IV, true);
const fr2 = decodeRoundTicks(enc2);
const p1 = (f: number) => fr2[f].players.find((p) => p.steamId === "76561198000000001")!;
const p2 = (f: number) => fr2[f].players.find((p) => p.steamId === "76561198000000002")!;
check("extras encode as the current format", enc2.version === REPLAY_FORMAT_VERSION);
check("clip round-trips, no clip = -1", p1(0).ammo === 30 && p1(7).ammo === 23 && p2(3).ammo === -1);
check("spotted-by follows the frames", p1(4).spottedBy!.length === 0 && p1(5).spottedBy![0] === "76561198000000002");
check("spotted-by with lossy numbers / bigint", p2(0).spottedBy![0] === "76561198000000001" && p2(1).spottedBy![0] === "76561198000000001");
check("v2 base columns unchanged", near(p1(3).x, row(START + 12, "x").X, 0.5) && p1(3).weapon === "Glock-18");
check("v1 blob still decodes after the format bump", decodeRoundTicks(enc).length === 101);
check(
  "spottedMask: unknown ids ignored, bits per player index",
  spottedMask(["1", "b"], [{ steamId: "a", name: "" }, { steamId: "b", name: "" }]) === 2 &&
    spottedMask(null, []) === 0
);

// ─── 2. Subsampling for interval=32 ──────────────────────

const sub = subsampleFrames(frames, 32 / IV);
check(
  "subsample keeps first, every 8th and the last frame",
  sub[0].tick === START && sub[1].tick === START + 32 && sub[sub.length - 1].tick === END
);
check("subsample step 1 is identity", subsampleFrames(frames, 1).length === frames.length);

// ─── 3. Event → round assignment ─────────────────────────

const rounds = [
  { number: 1, startTick: 1000, endTick: 5000 },
  { number: 2, startTick: 5500, endTick: 9000 },
];
check("warmup tick dropped", roundForTick(900, rounds) === null);
check("in-round tick", roundForTick(1200, rounds) === 1);
check("post-round-end tick stays with its round", roundForTick(5200, rounds) === 1);
check("after last round end dropped", roundForTick(9100, rounds) === null);

const shots = shotsFromEvents(
  [
    { tick: 6000, user_steamid: "a", weapon: "ak47", user_X: 1, user_Y: 2, user_Z: 3, user_pitch: 4, user_yaw: 5, user_velocity_X: 130, user_velocity_Y: 0, user_velocity_Z: 0 },
    { tick: 1200, user_steamid: "a", weapon: "glock", user_velocity_X: 0 },
    { tick: 500, user_steamid: "a", weapon: "glock" },
    { tick: 1300, weapon: "glock" },
  ],
  rounds
);
check("shots: warmup and anonymous dropped, sorted by tick", shots.length === 2 && shots[0].tick === 1200);
{
  const fire = (tick: number, weapon: string) => ({ tick, user_steamid: "76561198000000001", weapon, user_is_airborne: tick === 130 });
  const win = [{ number: 1, startTick: 100, endTick: 200 }];
  const [gun, nade] = shotsFromEvents([fire(120, "weapon_ak47"), fire(130, "weapon_flashbang")], win, 200, [
    { tick: 120, user_steamid: "76561198000000002", inaccuracy: 0.5, spread: 0.5 },
    { tick: 120, user_steamid: "76561198000000001", inaccuracy: 0.0134, spread: 0.002 },
  ]);
  check("shots: the game's inaccuracy and spread, own shot only", gun.inaccuracy === 0.0134 && gun.spread === 0.002 && gun.airborne === false);
  check("shots: none for a grenade, airborne kept", nade.inaccuracy === null && nade.spread === null && nade.airborne === true);
}
check("shots: shooter velocity kept", shots[1].roundNumber === 2 && shots[1].velX === 130 && shots[1].yaw === 5);

const damages = damagesFromEvents(
  [
    { tick: 1500, user_steamid: "b", attacker_steamid: "a", weapon: "ak47", dmg_health: 27, dmg_armor: 3, health: 73, armor: 97, hitgroup: "chest", attacker_X: 10, user_X: 20 },
    { tick: 1600, user_steamid: "b", weapon: "world", dmg_health: 5, health: 68 },
  ],
  rounds
);
check("damage: attacker fields kept", damages[0].attackerSteamId === "a" && damages[0].attackerX === 10 && damages[0].healthAfter === 73);
check("damage: world damage kept with null attacker", damages[1].attackerSteamId === null && damages[1].attackerX === null);

// Match-end cutoff = the parser's rule for kills/damage/grenades/bombs: the
// first win panel at/after the last round_end, else round_end + 5 s.
check("match end: no win panel → last round end + 5 s", matchEndTickFor(9000, 64, []) === 9320);
check("match end: win panel before the last round end ignored", matchEndTickFor(9000, 64, [8000]) === 9320);
check("match end: earliest win panel after the last round end", matchEndTickFor(9000, 64, [9700, 9100]) === 9100);
check("match end: 128-tick grace", matchEndTickFor(9000, 128, []) === 9640);
check("match end: no rounds → no cutoff", matchEndTickFor(-Infinity, 64, []) === Infinity);
{
  const end = matchEndTickFor(9000, 64, []);
  check("late last-round tick kept with the parser's cutoff", roundForTick(9100, rounds, end) === 2);
  check("tick after the parser's cutoff dropped", roundForTick(9400, rounds, end) === null);
  check("cutoff only affects the last round", roundForTick(900, rounds, end) === null && roundForTick(5200, rounds, end) === 1);
  const late = shotsFromEvents([{ tick: 9200, user_steamid: "a", weapon: "ak47" }, { tick: 9500, user_steamid: "a", weapon: "ak47" }], rounds, end);
  check("shots: late last-round shot kept, after match end dropped", late.length === 1 && late[0].roundNumber === 2);
  const lateDmg = damagesFromEvents([{ tick: 9300, user_steamid: "b", attacker_steamid: "a", weapon: "ak47", dmg_health: 10 }], rounds, end);
  check("damage: late last-round hit kept (matches Kill)", lateDmg.length === 1 && lateDmg[0].roundNumber === 2);
  const lateReload = reloadsFromEvents([{ tick: 9250, user_steamid: "a", user_active_weapon_name: "ak47" }], rounds, end);
  check("reloads: late last-round reload kept", lateReload.length === 1 && lateReload[0].roundNumber === 2);
}

// ─── 4. Size of a synthetic full match ───────────────────

// 24 rounds × 100 s × 64 tick, 10 players moving/turning smoothly.
let matchBytes = 0;
let rawBytes = 0;
for (let r = 0; r < 24; r++) {
  const start = 0;
  const end = 100 * 64;
  const rr: Record<string, unknown>[] = [];
  for (const t of sampleTickList(start, end, IV)) {
    for (let p = 0; p < 10; p++) {
      const s = t / 64 + p * 7 + r;
      rr.push({
        tick: t,
        steamid: `p${p}`,
        name: `p${p}`,
        X: 1000 * Math.sin(s / 13),
        Y: 1000 * Math.cos(s / 11),
        Z: 50 + 20 * Math.sin(s / 5),
        velocity_X: 250 * Math.cos(s / 13),
        velocity_Y: -250 * Math.sin(s / 11),
        velocity_Z: 0,
        pitch: 5 * Math.sin(s),
        yaw: ((s * 20) % 360) - 180,
        health: 100,
        armor_value: 100,
        is_alive: true,
        team_num: p < 5 ? 2 : 3,
        active_weapon_name: "AK-47",
        flash_duration: 0,
      });
    }
  }
  const e = encodeRoundTicks(rr, start, end, IV);
  matchBytes += e.data.byteLength;
  rawBytes += e.players.length * e.frameCount * 14 * 2;
}
console.log(
  `synthetic match: ${(rawBytes / 1024 / 1024).toFixed(1)} MiB raw → ${(matchBytes / 1024 / 1024).toFixed(2)} MiB stored`
);
check("synthetic full match stores under 4 MiB", matchBytes < 4 * 1024 * 1024);

// ─── Game clock, frames ──────────────────────────────────

{
  const at = (tick: number, x: number): TickFrame => ({
    tick,
    players: [{ steamId: "1", name: "a", team: "CT", x, y: 0, z: 0, yaw: x === 0 ? 170 : -170, health: 100, isAlive: true, weapon: "" }],
  });
  // Teleport to spawn, stand still, then walk from tick 1280.
  const frames = [at(0, 9000), at(8, 0), at(16, 0), at(1280, 0), at(1288, 20), at(1296, 40)];
  const freezeEnd = freezeEndTick(frames, 0);
  check("freeze time ends when somebody walks, not at the respawn teleport", freezeEnd === 1280);
  check("no frames → 20 s of freeze time", freezeEndTick([], 64) === 64 + 1280);
  const r = { bombEvents: [{ tick: 1280 + 30 * 64, type: "PLANTED" as const, x: 0, y: 0, z: 0, site: "A" }], freezeEnd };
  check("clock: 1:55 during freeze time and at its end", clockAt(r, 0) === "1:55" && clockAt(r, 1280) === "1:55");
  check("clock counts down", clockAt(r, 1280 + 10 * 64) === "1:45");
  check("clock: 0:40 from the plant", clockAt(r, 1280 + 30 * 64) === "0:40" && clockAt(r, 1280 + 71 * 64) === "0:00");
  const p = playersAt(frames, 1284)[0];
  check("players glide between samples", p.x === 10);
  check("turning takes the short way", Math.abs(Math.abs(p.yaw) - 180) < 1e-6);
  check("before the first and after the last sample", playersAt(frames, -5)[0].x === 9000 && playersAt(frames, 9999)[0].x === 40);
}

// ─── Reloads from the game's own flag ────────────────────
{
  const flag = (tick: number, is_in_reload: boolean | null, clip: number, is_alive = true) => ({
    tick, steamid: "a", is_in_reload, is_alive, active_weapon_name: "AK-47", active_weapon_ammo: clip, X: 1, Y: 2, Z: 3,
  });
  // Unsorted on purpose: one long reload, a break, a second one cut by death.
  const reloads = reloadsFromTicks(
    [flag(108, true, 12), flag(100, false, 12), flag(104, true, 12), flag(112, false, 30), flag(116, null, 0), flag(120, true, 5), flag(124, true, 5, false)],
    3
  );
  check("one row per reload, at its first sample", reloads.length === 2 && reloads[0].tick === 104 && reloads[1].tick === 120);
  check("reload keeps the clip, weapon and round", reloads[0].clip === 12 && reloads[0].weapon === "AK-47" && reloads[0].roundNumber === 3);
}

// ─── Economy after buying ────────────────────────────────
{
  const round = { number: 1, startTick: 0, freezeEndTick: 1000, endTick: 9000, winner: "CT" as const, winReason: "ELIMINATION" as const };
  const quiet = economyTicks({ ...round, firstContactTick: null }, 64);
  check("read from freeze end until buying ends", quiet[0] === 1000 && quiet[quiet.length - 1] === 1000 + 20 * 64);
  const contact = economyTicks({ ...round, firstContactTick: 1100 }, 64);
  check("never after the first contact", contact.join() === "1000,1064,1099");
  check("contact on the freeze-end tick still leaves one read", economyTicks({ ...round, firstContactTick: 1000 }, 64).join() === "1000");
  check("no freeze end, no economy", economyTicks({ ...round, freezeEndTick: null, firstContactTick: null }, 64).length === 0);

  const p = (steamid: string, team_num: number, current_equip_value: number, balance: number) => ({ steamid, team_num, current_equip_value, balance });
  const eco = readEconomy([
    [p("ct", 3, 200, 3600), p("t", 2, 3700, 100)],
    [p("ct", 3, 3750, 50), p("t", 2, 3700, 100)],
    // The CT has thrown a grenade, the T a flash: worth less, but nothing was sold.
    [p("ct", 3, 3450, 50), p("t", 2, 3500, 100)],
    undefined,
  ]);
  check("a late buy counts", eco.CT.equipValue === 3750 && eco.CT.money === 50 && eco.players.get("ct")?.equipValue === 3750);
  check("thrown grenades don't lower the buy", eco.T.equipValue === 3700 && eco.T.players === 1);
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
