/**
 * Regression test for the aim and duels analysis (S9). Run: npm run test:aim
 *
 * Builds a synthetic match — replay frames with and without spotting data,
 * shots, damage, kills, flashes and reloads — and checks:
 * 1. geometry helpers (yaw wrap, angles to a target), weapon display names,
 * 2. crosshair placement at first sight, reaction time, time to damage,
 * 3. flick / tracking classification and overflick,
 * 4. peek type (wide),
 * 5. a duel opened by an enemy the player could not see,
 * 6. FOV fallback without spotting data (no reaction time there),
 * 7. spray control (bullets 4+),
 * 8. running / jumping within earshot of a known enemy,
 * 9. grenade throws stored as reloads are not reloads,
 * 10. metric verdicts carry a value, a threshold and a status,
 * 11. the mistake rules (v6, v7), each with a real mistake and its excuses: dry
 *     peek, crosshair, reload, spray, shot in the air (free fall vs stairs).
 *
 * No demo file or database required — everything here is pure.
 */
import {
  aimMetrics,
  analyzeAim,
  anglesTo,
  wrapDeg,
  type AimFrame,
  type AimFramePlayer,
  type AimInput,
  type AimMomentType,
} from "@/lib/analysis/aim";
import { normalizeWeapon } from "@/lib/analysis/movement";

const checks: [string, boolean][] = [];
const check = (label: string, ok: boolean) => checks.push([label, ok]);
const near = (a: number | null | undefined, b: number, eps: number) => a != null && Math.abs(a - b) <= eps;

const A = "76561190000000001"; // CT
const B = "76561190000000002"; // T, round 1 duel
const C = "76561190000000003"; // T, round 2 (no spotting data)
const D = "76561190000000004"; // T, round 1 noise / reload target
const TICK_RATE = 64;

// ─── 1. Geometry ─────────────────────────────────────────

check("wrapDeg(190) = -170", wrapDeg(190) === -170);
check("wrapDeg(-180) = 180", wrapDeg(-180) === 180);
check("anglesTo east = yaw 0", near(anglesTo({ x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 0 }).yaw, 0, 1e-9));
check("anglesTo north = yaw 90", near(anglesTo({ x: 0, y: 0, z: 0 }, { x: 0, y: 10, z: 0 }).yaw, 90, 1e-9));
check("display names normalise (frames carry 'AK-47', 'M4A1-S', 'Desert Eagle')",
  normalizeWeapon("AK-47") === "ak47" && normalizeWeapon("M4A1-S") === "m4a1_silencer" &&
  normalizeWeapon("Desert Eagle") === "deagle" && normalizeWeapon("SG 553") === "sg556" &&
  normalizeWeapon("knife") === null);
check("target below = positive pitch", anglesTo({ x: 0, y: 0, z: 100 }, { x: 100, y: 0, z: 0 }).pitch > 0);

// ─── 2. Round 1: spotting data ───────────────────────────

const B_POS = { x: 1200, y: 0, z: 0 };
/** A strafes north 300→410 (a wide peek), then stands. */
const aY = (t: number) => Math.min(430, Math.max(0, (t - 300) * (250 / 64)));
const aVelY = (t: number) => (t >= 300 && t < 410 ? 250 : 0);
/** Crosshair offset from B: 30° off, flick through B to −5° (overflick), settle on 0. */
const aOffset = (t: number) => (t < 424 ? 30 : t < 428 ? 15 : t < 432 ? -5 : 0);

function player(steamId: string, team: "CT" | "T", fields: Partial<AimFramePlayer>): AimFramePlayer {
  return {
    steamId, team, x: 0, y: 0, z: 0, velX: 0, velY: 0, velZ: 0, pitch: 0, yaw: 0,
    isAlive: true, weapon: "AK-47", ...fields,
  };
}

const round1: AimFrame[] = [];
for (let t = 0; t <= 2000; t += 4) {
  const aPos = { x: 0, y: aY(t), z: 0 };
  const toB = anglesTo(aPos, B_POS).yaw;
  const aYaw = t <= 444 ? toB + aOffset(t) : anglesTo({ x: 0, y: 430, z: 0 }, B_POS).yaw;
  const dPos = t < 950 ? { x: 5000, y: 5000, z: 0 } : { x: 600, y: 600, z: 0 };
  round1.push({
    tick: t,
    players: [
      player(A, "CT", {
        ...aPos,
        velY: aVelY(t),
        // Running 1000–1100 near D (known enemy); jump at 1200.
        velX: t >= 1000 && t <= 1100 ? 250 : 0,
        velZ: t === 1200 ? 290 : t === 1204 ? 250 : 0,
        yaw: aYaw,
        spottedBy: t >= 400 && t <= 445 ? [B] : [],
      }),
      player(B, "T", {
        ...B_POS,
        yaw: anglesTo(B_POS, aPos).yaw,
        isAlive: t < 445,
        spottedBy: t >= 400 ? [A] : [],
      }),
      player(D, "T", { ...dPos, spottedBy: t >= 950 ? [A] : [] }),
    ],
  });
}

// ─── Round 2: no spotting data (format v1) ───────────────

const round2: AimFrame[] = [];
for (let t = 3000; t <= 4000; t += 4) {
  round2.push({
    tick: t,
    players: [
      // A looks east, C is behind (west) → A can't see C.
      { ...player(A, "CT", { x: 0, y: 0, yaw: 0 }), spottedBy: undefined },
      { ...player(C, "T", { x: -800, y: 0, yaw: 0 }), spottedBy: undefined },
    ],
  });
}

const shot = (roundNumber: number, tick: number, steamId: string, weapon = "weapon_ak47", velZ = 0) => ({
  roundNumber, tick, steamId, weapon, velX: 0, velY: 0, velZ,
});
const dmg = (roundNumber: number, tick: number, attackerSteamId: string, victimSteamId: string, weapon = "ak47") => ({
  roundNumber, tick, attackerSteamId, victimSteamId, weapon,
});

const sprayTicks = [3600, 3608, 3616, 3624, 3632, 3640, 3648, 3656];
const results = analyzeAim({
  tickRate: TICK_RATE,
  rounds: [
    { number: 1, startTick: 0, frames: round1 },
    { number: 2, startTick: 3000, frames: round2 },
  ],
  shots: [
    shot(1, 380, B, "weapon_deagle", 200), // vertical speed, but the frames show him on the ground
    shot(1, 440, A),
    shot(1, 1649, A),
    ...sprayTicks.map((t) => shot(2, t, A)),
  ],
  damages: [
    dmg(1, 441, A, B),
    dmg(1, 1650, A, D),
    dmg(2, 3550, C, A),
    dmg(2, 3601, A, C),
    dmg(2, 3609, A, C),
  ],
  kills: [{ roundNumber: 1, tick: 445, attackerSteamId: A, victimSteamId: B }],
  flashes: [],
  reloads: [
    { roundNumber: 1, tick: 1500, steamId: A, weapon: "AK-47", clip: 20 }, // near a known enemy, but nothing happened
    { roundNumber: 1, tick: 1520, steamId: A, weapon: "Smoke Grenade", clip: 0 }, // the parser stores throws too
    { roundNumber: 1, tick: 1600, steamId: D, weapon: "AK-47", clip: 2 }, // hit at 1650, but 2 bullets left: had to
    { roundNumber: 1, tick: 1800, steamId: B, weapon: "AK-47", clip: 3 }, // dead player, nothing near: fine
  ],
});

const a = results.find((r) => r.steamId === A);
const b = results.find((r) => r.steamId === B);
const c = results.find((r) => r.steamId === C);
const d = results.find((r) => r.steamId === D);
check("A, B, C, D analysed", !!a && !!b && !!c && !!d);

if (a && b && c && d) {
  // Duels: A–B (r1), A–D (r1), C–A (r2).
  check("A: 3 duels, 1 opened by an unseen enemy", a.duels === 3 && a.duelsUnseen === 1);
  check("A: visibility mixed (spotting in r1, FOV in r2)", a.visibility === "mixed");
  check("A: crosshair sampled in both r1 duels", a.crosshairSamples === 2);
  // The metric still counts it; the moment needs a lost duel (won ones were false alarms in the audit).
  check("A: 30° off B at first sight but won → counted, no crosshair moment", a.crosshairBad >= 1 && !a.moments.some((m) => m.type === "crosshair"));
  check("A: reaction only where the first sight is known (B duel)", a.reactionSamples === 1);
  // Swing first observed on the 424 frame: 24 ticks after first sight.
  check("A: reaction ≈ 375 ms", near(a.reactionMedianMs, 375, 2));
  check("A: time to damage ≈ 641 ms (400 → 441)", a.ttdSamples === 1 && near(a.ttdMedianMs, 641, 2));
  check("A: one flick (B), one tracking (D)", a.flicks === 1 && a.trackings === 1 && a.preaims === 0);
  check("A: overflick through B's head", a.overflicks === 1 && a.moments.some((m) => m.type === "overflick" && m.tick === 428));
  check("A: one wide peek, won", a.peeks === 1 && a.peekTypes.wide.count === 1 && a.peekTypes.wide.won === 1 && a.peeksWon === 1);
  check("A: last player alive → nobody could flash, not a dry peek", a.dryPeeks === 0 && a.dryPeeksLost === 0 && !a.moments.some((m) => m.type === "dry_peek"));
  check("A: spray 8 bullets → 5 from the 4th, 0 hits", a.sprays === 1 && a.sprayBullets === 5 && a.sprayHits === 0);
  // Was a moment until v6. C stands behind A and the round has no spotting data: nobody knows what A shot at.
  check("A: no spray moment at an enemy he couldn't see", !a.moments.some((m) => m.type === "spray"));
  check("A: running near known D = 1 noise episode, not costly", a.noiseEpisodes === 1 && a.noiseCostly === 0);
  check("A: no noise for the peek run (B not within earshot)", !a.moments.some((m) => m.type === "noise" && m.tick < 500));
  check("A: 1 jump, near a known enemy", a.jumps === 1 && a.jumpsNearEnemy === 1);
  check("A: reload that cost nothing is fine, grenade throw not counted", a.reloads === 1 && a.badReloads === 0 && a.reloadData);

  check("B: crosshair on A at first sight (≈0°)", b.crosshairSamples === 1 && near(b.crosshairMedianDeg, 0, 0.5) && b.crosshairBad === 0);
  check("B: never reacted, no reaction sample", b.reactionSamples === 0);
  check("B: on the ground in the frames → not a shot in the air", b.airShots === 0 && !b.moments.some((m) => m.type === "air_shot"));
  check("B: reload with nothing around is fine", b.reloads === 1 && b.badReloads === 0);

  check("C: FOV visibility, crosshair sampled, no reaction (onset unknown)", c.visibility === "fov" && c.crosshairSamples === 1 && c.reactionSamples === 0);

  check("D: hit while reloading with 2 bullets left → had to", d.reloads === 1 && d.badReloads === 0);
  check("D: couldn't see A when hit", d.duelsUnseen === 1);
  // Same round, but D is the one who opens fire at A, still without seeing him.
  const opened = analyzeAim({
    tickRate: TICK_RATE, rounds: [{ number: 1, startTick: 0, frames: round1 }], shots: [shot(1, 1649, D)],
    damages: [dmg(1, 1650, D, A)], kills: [], flashes: [], reloads: [],
  }).find((r) => r.steamId === D);
  check("D: opened the fight himself → not surprised by an unseen enemy", opened?.duels === 1 && opened.duelsUnseen === 0);

  // ─── Metrics ───
  const metrics = aimMetrics(a);
  check("10 metrics", metrics.length === 10);
  check("every metric has a threshold and a status", metrics.every((m) => m.threshold.length > 0 && !!m.status));
  const cross = metrics.find((m) => m.key === "crosshair")!;
  check("crosshair metric is the median, judged bad/warn", cross.value === a.crosshairMedianDeg && cross.status !== "good" && cross.status !== "none");
  const spray = metrics.find((m) => m.key === "spray")!;
  check("spray 0% is bad", spray.value === 0 && spray.status === "bad");
  const noReload = aimMetrics({ ...a, reloadData: false }).find((m) => m.key === "reload")!;
  check("no reload data → no value, status none", noReload.value === null && noReload.status === "none");
}

// ─── Utility damage is not a duel ────────────────────────

{
  const nade = analyzeAim({
    tickRate: TICK_RATE,
    rounds: [{ number: 1, startTick: 0, frames: round1 }],
    shots: [],
    damages: [dmg(1, 441, A, B, "inferno"), dmg(1, 445, A, B, "hegrenade"), dmg(1, 1650, D, A, "knife")],
    kills: [],
    flashes: [],
    reloads: [],
  });
  const na = nade.find((r) => r.steamId === A);
  check("molotov / HE / knife damage opens no duel", !!na && na.duels === 0 && na.crosshairSamples === 0 && na.reactionSamples === 0);
}

// ─── Reaction edge cases, hits bounded to their duel ─────

{
  // A stands at the origin, B east of it; both spotted from 400. `offset(t)`
  // is A's yaw away from B.
  const duelRound = (offset: (t: number) => number): AimFrame[] => {
    const frames: AimFrame[] = [];
    for (let t = 0; t <= 1200; t += 4) {
      frames.push({
        tick: t,
        players: [
          player(A, "CT", { yaw: offset(t), spottedBy: t >= 400 ? [B] : [] }),
          player(B, "T", { ...B_POS, yaw: 180, spottedBy: t >= 400 ? [A] : [] }),
        ],
      });
    }
    return frames;
  };
  const run = (frames: AimFrame[], shots: ReturnType<typeof shot>[], damages: ReturnType<typeof dmg>[]) =>
    analyzeAim({
      tickRate: TICK_RATE,
      rounds: [{ number: 1, startTick: 0, frames }],
      shots,
      damages,
      kills: [],
      flashes: [],
      reloads: [],
    }).find((r) => r.steamId === A);

  // Already on B, shoots 4 ticks (62 ms) after first sight: anticipation, no sample.
  const fast = run(duelRound(() => 0), [shot(1, 404, A)], [dmg(1, 405, A, B)]);
  check("reaction under 100 ms is dropped", !!fast && fast.duels === 1 && fast.reactionSamples === 0 && fast.ttdSamples === 1);

  // Turning toward B on the frame before first sight, then a swing seen at 424:
  // the onset of the reaction is unknown, no sample.
  const turning = run(
    duelRound((t) => (t <= 392 ? 40 : t <= 396 ? 38 : t < 424 ? 36 : 0)),
    [shot(1, 440, A)],
    [dmg(1, 441, A, B)]
  );
  check("already turning toward the enemy at first sight → no reaction sample", !!turning && turning.duels === 1 && turning.reactionSamples === 0);
  // The same swing from a still crosshair is a reaction (control).
  const still = run(duelRound((t) => (t < 424 ? 36 : 0)), [shot(1, 440, A)], [dmg(1, 441, A, B)]);
  check("still crosshair, swing seen at 424 → reaction ≈ 375 ms", !!still && still.reactionSamples === 1 && near(still.reactionMedianMs, 375, 2));

  // Two A–B duels in one round more than DUEL_GAP_S apart; A only hits in the
  // second. The first duel must not borrow that hit (no flick/tracking for it).
  const two = run(duelRound(() => 0), [shot(1, 900, A)], [dmg(1, 405, B, A), dmg(1, 901, A, B)]);
  check("two duels, the later hit is classified once", !!two && two.duels === 2 && two.flicks + two.trackings + two.preaims === 1);
}

// ─── Noise: judged by what was known during the run, not at its end ───
{
  const run = (spottedFrom: number) => {
    const frames: AimFrame[] = [];
    for (let t = 0; t <= 1000; t += 4) {
      frames.push({
        tick: t,
        players: [
          player(A, "CT", { x: 0, y: 0, velX: t <= 400 ? 250 : 0 }),
          player(D, "T", { x: 600, y: 0, spottedBy: t >= spottedFrom ? [A] : [] }),
        ],
      });
    }
    return analyzeAim({
      tickRate: TICK_RATE, rounds: [{ number: 1, startTick: 0, frames }],
      shots: [], damages: [], kills: [], flashes: [], reloads: [],
    }).find((r) => r.steamId === A);
  };
  const late = run(392);
  check("noise: enemy spotted only at the very end of a run → no known-enemy noise", (late?.noiseEpisodes ?? 0) === 0);
  const mid = run(200);
  const m = mid?.moments.find((x) => x.type === "noise");
  check("noise: enemy spotted mid-run → noise counted from the spotting tick", mid?.noiseEpisodes === 1 && m?.tick === 200 && near(m.value, 3.1, 0.05));
}

// ─── 11. Mistake rules (v6, v7): a real mistake and its excuses ─────

{
  const P = "76561190000000011"; // CT, the player judged
  const M = "76561190000000012"; // CT, teammate
  const M2 = "76561190000000013"; // CT, only in the trade-attempt case
  const E = "76561190000000021"; // T, the opponent
  const E2 = "76561190000000022"; // T
  const E3 = "76561190000000023"; // T, only in the outnumbered case

  /** P walks (120 u/s) out on E; they see each other from 400, E kills P at 440. */
  interface Scene {
    pSpeed?: number;
    /** Speed of E toward the same corner. */
    eSpeed?: number;
    /** P's yaw away from E's head. */
    offset?: number;
    fields?: Record<string, (t: number) => Partial<AimFramePlayer>>;
    spotting?: boolean;
    /** Both stop here (default: at first sight). */
    stopAt?: number;
    withE3?: boolean;
    withM2?: boolean;
    noMate?: boolean;
    input?: Partial<AimInput>;
    endTick?: number;
    /** M saw E at 100–300, before the fight. */
    known?: boolean;
  }
  const SEEN = 400;
  const death = { roundNumber: 1, tick: 440, attackerSteamId: E, victimSteamId: P, victimInventory: ["AK-47", "Flashbang"] };
  const scene = (o: Scene) => {
    const frames: AimFrame[] = [];
    const at = (t: number, speed: number) => (Math.min(t, o.stopAt ?? SEEN) - SEEN) * (speed / TICK_RATE);
    for (let t = 0; t <= 900; t += 4) {
      const p = { x: 0, y: at(t, o.pSpeed ?? 120), z: 0 };
      const e = { x: 800, y: -at(t, o.eSpeed ?? 0), z: 0 };
      const row = (id: string, team: "CT" | "T", f: Partial<AimFramePlayer>) =>
        player(id, team, { ...f, ...(o.fields?.[id]?.(t) ?? {}), ...(o.spotting === false ? { spottedBy: undefined } : {}) });
      const dead = (id: string) => (o.input?.kills ?? [death]).some((k) => k.victimSteamId === id && k.tick <= t);
      frames.push({
        tick: t,
        players: [
          row(P, "CT", { ...p, yaw: anglesTo(p, e).yaw + (o.offset ?? 0), isAlive: !dead(P), spottedBy: t >= SEEN ? [E] : [] }),
          ...(o.noMate ? [] : [row(M, "CT", { x: -2000, y: 3000, spottedBy: [], isAlive: !dead(M) })]),
          ...(o.withM2 ? [row(M2, "CT", { x: -2000, y: 3200, spottedBy: [], isAlive: !dead(M2) })] : []),
          row(E, "T", { ...e, yaw: 180, isAlive: !dead(E), spottedBy: t >= SEEN ? [P] : o.known && t >= 100 && t <= 300 ? [M] : [] }),
          row(E2, "T", { x: 4000, y: 4000, spottedBy: [], isAlive: !dead(E2) }),
          ...(o.withE3 ? [row(E3, "T", { x: 4500, y: 4000, spottedBy: [] })] : []),
        ],
      });
    }
    const res = analyzeAim({
      tickRate: TICK_RATE,
      rounds: [{ number: 1, startTick: 0, endTick: o.endTick, frames }],
      shots: [shot(1, 438, E)],
      damages: [dmg(1, 440, E, P)],
      kills: [death],
      flashes: [],
      reloads: [],
      ...o.input,
    }).find((x) => x.steamId === P)!;
    return { p: res, of: (type: AimMomentType) => res.moments.filter((m) => m.type === type) };
  };

  // Dry peek: a known enemy, and a flash still in P's pocket.
  const peek = (o: Scene) => scene({ known: true, ...o });
  const dry = peek({});
  check("dry peek: walks out on a holding enemy, untraded → mistake", dry.of("dry_peek").length === 1 && dry.p.dryPeeks === 1 && dry.p.dryPeeksLost === 1);
  check("dry peek: value = walking speed before contact", near(dry.of("dry_peek")[0]?.value, 120, 2));
  check("dry peek: 2v2 → no advantage", dry.of("dry_peek")[0]?.advantage === false);
  const up = peek({ input: { kills: [{ ...death, tick: 100, attackerSteamId: M, victimSteamId: E2 }, death] } });
  check("dry peek: 2v1 → team had the advantage", up.of("dry_peek")[0]?.advantage === true);
  const down = peek({ withE3: true });
  check("dry peek: 2v3 → still a mistake, without the advantage", down.of("dry_peek").length === 1 && down.of("dry_peek")[0].advantage === false);
  const none = (s: ReturnType<typeof scene>) => s.of("dry_peek").length === 0 && s.p.dryPeeksLost === 0;
  const held = peek({ pSpeed: 0, eSpeed: 200 });
  check("dry peek: P held, the enemy ran in → not even a peek", none(held) && held.p.peeks === 0);
  const both = peek({ pSpeed: 200, eSpeed: 200 });
  check("dry peek: both ran into each other → a peek, not a dry one", none(both) && both.p.peeks === 1 && both.p.dryPeeks === 0);
  check("dry peek: the enemy was flashed → fine", none(peek({ fields: { [E]: (t) => ({ flashDuration: t >= 380 ? 2.5 : 0 }) } })));
  check("dry peek: the enemy's flash was wearing off → still a mistake",
    peek({ fields: { [E]: (t) => ({ flashDuration: t >= 240 ? 2.6 : 0 }) } }).of("dry_peek").length === 1);
  const traded = peek({ input: { kills: [death, { ...death, tick: 520, attackerSteamId: M, victimSteamId: E }] } });
  check("dry peek: traded within 3 s → counted as a dry peek, not as lost", none(traded) && traded.p.dryPeeks === 1);
  check("dry peek: a trade attempt on the killer of a teammate → fine",
    none(peek({ withM2: true, input: { kills: [{ ...death, tick: 340, victimSteamId: M2 }, death] } })));
  check("dry peek: that kill 3 s before the peek → no longer a trade attempt",
    peek({ withM2: true, input: { kills: [{ ...death, tick: 200, victimSteamId: M2 }, death] } }).of("dry_peek").length === 1);
  check("dry peek: last player alive → fine", none(peek({ noMate: true })));
  check("dry peek: teammate's flash 1 s before → not dry",
    none(peek({ input: { flashes: [{ tick: 340, roundNumber: 1, throwerSteamId: M }] } })));
  // Counted, but no moment since v7: without spotting nobody knows whether P could expect the enemy.
  const blind = peek({ spotting: false, stopAt: 440 });
  check("dry peek: without spotting data movement is read up to the first damage",
    blind.p.dryPeeksLost === 1 && blind.of("dry_peek").length === 0 && none(peek({ spotting: false, stopAt: 440, pSpeed: 0, eSpeed: 200 })));

  // v7: the counter stays, the moment needs unused help and no excuse.
  check("dry peek: own flash unused → cause own_flash", dry.of("dry_peek")[0]?.cause === "own_flash");
  const excused = (s: ReturnType<typeof scene>) => s.p.dryPeeksLost === 1 && s.of("dry_peek").length === 0;
  const noFlash = { ...death, victimInventory: ["AK-47", "Smoke Grenade"] };
  check("dry peek: no flash left and none on the way → counted, not a moment", excused(peek({ input: { kills: [noFlash] } })));
  check("dry peek: inventory unknown (older match) → not a moment", excused(peek({ input: { kills: [{ ...death, victimInventory: null }] } })));
  const nade = (over: object) => peek({ input: { kills: [noFlash], nades: [{ roundNumber: 1, throwerSteamId: M, throwTick: 340, tick: 460, x: 900, y: 0, ...over }] } });
  check("dry peek: teammate's flash for this enemy still flying → mistake", nade({}).of("dry_peek")[0]?.cause === "mate_nade");
  check("dry peek: that grenade flies somewhere else → fine", excused(nade({ y: 2000 })));
  check("dry peek: thrown only after P went out → fine", excused(nade({ throwTick: 404 })));
  check("dry peek: nobody knew about the enemy → fine", excused(peek({ known: false })));
  check("dry peek: a retake, so somebody guards the bomb → mistake",
    peek({ known: false, input: { plants: [{ roundNumber: 1, tick: SEEN - 5 * TICK_RATE }] } }).of("dry_peek").length === 1);
  const other = (x: number) => peek({ known: false, fields: { [E2]: (t) => ({ x, y: 300, spottedBy: t >= 100 && t <= 200 ? [M] : [] }) } });
  check("dry peek: another enemy was seen in the same place → mistake", other(1000).of("dry_peek").length === 1);
  check("dry peek: another enemy was seen across the map → fine", excused(other(4000)));
  check("dry peek: the enemy was still walking → fine", excused(peek({ pSpeed: 200, eSpeed: 90 })));
  check("dry peek: P was already under fire → fine",
    excused(peek({ input: { damages: [dmg(1, 330, E2, P), dmg(1, 440, E, P)] } })));
  check("dry peek: P dealt 60 and lost on aim → fine",
    excused(peek({ input: { shots: [shot(1, 420, P), shot(1, 438, E)], damages: [{ ...dmg(1, 421, P, E), dmgHealth: 60 }, dmg(1, 440, E, P)] } })));
  check("dry peek: P dealt 20 → still a mistake",
    peek({ input: { shots: [shot(1, 420, P), shot(1, 438, E)], damages: [{ ...dmg(1, 421, P, E), dmgHealth: 20 }, dmg(1, 440, E, P)] } }).of("dry_peek").length === 1);
  check("dry peek: a teammate fought the same enemy → went together",
    excused(peek({ input: { damages: [dmg(1, 440, E, P), dmg(1, 500, M, E)] } })));
  check("dry peek: the last seconds after a plant → CT had to go", excused(peek({ input: { plants: [{ roundNumber: 1, tick: SEEN - 25 * TICK_RATE }] } })));
  check("dry peek: just after the plant → could wait", peek({ input: { plants: [{ roundNumber: 1, tick: SEEN - 5 * TICK_RATE }] } }).of("dry_peek").length === 1);
  check("dry peek: AWP looking for a pick → fine", excused(peek({ fields: { [P]: () => ({ weapon: "AWP" }) } })));
  // P backs away from E while staying in his sight.
  check("dry peek: running away from the enemy → fine",
    excused(peek({ pSpeed: 0, fields: { [P]: (t) => ({ x: -Math.max(0, Math.min(t, SEEN) - 300) * 3 }) } })));
  const outnumbered = peek({ withE3: true, withM2: true, input: { kills: [{ ...death, tick: 60, victimSteamId: M2, attackerSteamId: E3 }, { ...death, tick: 60, victimSteamId: M, attackerSteamId: E3 }, death] } });
  check("dry peek: alone against three → fine", outnumbered.of("dry_peek").length === 0);

  // Crosshair.
  const known = { [E]: (t: number) => ({ spottedBy: t >= SEEN ? [P] : t >= 200 && t <= 300 ? [M] : [] }) };
  const cross = scene({ offset: 40, pSpeed: 0, eSpeed: 200, fields: known });
  check("crosshair: 40° off a known enemy, lost → mistake", cross.of("crosshair").length === 1 && cross.of("crosshair")[0].costly && near(cross.of("crosshair")[0].value, 40, 1));
  const crossOk = (s: ReturnType<typeof scene>) => s.of("crosshair").length === 0 && s.p.crosshairBad === 1;
  // Was a mistake until v7: P couldn't know where an unknown enemy stood.
  check("crosshair: P walked out on an unknown enemy → fine", crossOk(scene({ offset: 40 })));
  check("crosshair: the same enemy known → mistake", scene({ offset: 40, known: true }).of("crosshair").length === 1);
  const yawAt = (yaw: (t: number) => number) => crossOk(scene({ known: true, offset: 40, fields: { [P]: (t) => (yaw(t) < 40 ? { yaw: yaw(t) } : {}) } }));
  check("crosshair: on the enemy 0.2 s before → a flick of the mouse, fine", yawAt((t) => (t >= 380 && t < 392 ? 5 : 40)));
  check("crosshair: back on the enemy 0.1 s after → fine", yawAt((t) => (t >= 404 ? 5 : 40)));
  check("crosshair: the enemy shot first → fine",
    crossOk(scene({ known: true, offset: 40, input: { shots: [shot(1, 390, E)] } })));
  check("crosshair: aiming where the enemy was last seen → fine",
    crossOk(scene({ offset: 40, pSpeed: 0, fields: { [E]: (t) => (t >= 200 && t <= 300 ? { x: 613, y: 514, spottedBy: [M] } : {}) } })));
  check("crosshair: enemy on a box above → fine", crossOk(scene({ known: true, offset: 40, fields: { [E]: () => ({ z: 140 }) } })));
  check("crosshair: point blank → fine", crossOk(scene({ known: true, offset: 40, pSpeed: 0, fields: { [E]: () => ({ x: 150, y: 0 }) } })));
  check("crosshair: unknown enemy ran in → fine", crossOk(scene({ offset: 40, pSpeed: 0, eSpeed: 200 })));
  check("crosshair: P was blind → fine",
    crossOk(scene({ offset: 40, fields: { [P]: (t) => ({ flashDuration: t >= 380 ? 2 : 0 }) } })));
  check("crosshair: in another fight 1 s before → fine",
    crossOk(scene({ offset: 40, input: { damages: [dmg(1, 340, E2, P), dmg(1, 440, E, P)] } })));
  check("crosshair: aiming at another visible enemy → fine",
    crossOk(scene({ offset: 40, fields: { [E2]: () => ({ x: 800 * Math.cos((40 * Math.PI) / 180), y: 800 * Math.sin((40 * Math.PI) / 180), spottedBy: [P] }) } })));

  // Reload.
  const reload = (clip: number, over: Partial<AimInput> = {}, endTick?: number) =>
    scene({ endTick, input: { reloads: [{ roundNumber: 1, tick: 380, steamId: P, weapon: "M4A1-S", clip }], ...over } });
  const bad = reload(12);
  check("reload: 12/20 and shot within 2.5 s → mistake with the shooter", bad.p.badReloads === 1 && bad.of("reload")[0]?.enemy === E && bad.of("reload")[0].costly && bad.of("reload")[0].value === 12);
  check("reload: 5/20 left → had to", reload(5).p.badReloads === 0);
  check("reload: hit by a grenade, not by a gun → fine", reload(12, { damages: [dmg(1, 440, E, P, "hegrenade")], kills: [] }).p.badReloads === 0);
  check("reload: nobody used it → fine", reload(12, { damages: [], kills: [], shots: [] }).p.badReloads === 0);
  check("reload: round already decided → fine", reload(12, {}, 370).p.badReloads === 0);

  // Spray: 10 bullets, the first two hit E.
  const spray = (kills: AimInput["kills"], extra: ReturnType<typeof dmg>[] = []) =>
    scene({
      input: {
        shots: Array.from({ length: 10 }, (_, i) => shot(1, 500 + i * 6, P)),
        damages: [dmg(1, 501, P, E), dmg(1, 507, P, E), ...extra],
        kills,
      },
    });
  const missed = spray([]);
  check("spray: 7 misses while the victim lives → one moment", missed.of("spray").length === 1 && missed.of("spray")[0].value === 10 && missed.p.sprayBullets === 7);
  const killedEarly = spray([{ roundNumber: 1, tick: 507, attackerSteamId: P, victimSteamId: E }]);
  check("spray: the victim died from bullet 2 → no spray to judge", killedEarly.of("spray").length === 0 && killedEarly.p.sprayBullets === 0 && killedEarly.p.sprays === 0);
  const late = spray([{ roundNumber: 1, tick: 532, attackerSteamId: M, victimSteamId: E }]);
  check("spray: only bullets before the victim's death count", late.p.sprayBullets === 3 && late.of("spray").length === 0);
  check("spray: at 800 u a long burst is too far", missed.of("spray")[0].cause === "range" && missed.of("spray")[0].enemy === E);
  const sprayAt = (fields: Scene["fields"], inaccuracy?: number, velX = 0, hits = [501]) =>
    scene({
      fields,
      input: {
        shots: Array.from({ length: 10 }, (_, i) => ({ ...shot(1, 500 + i * 6, P), inaccuracy, velX })),
        damages: hits.map((t) => dmg(1, t, P, E)),
        kills: [],
      },
    });
  check("spray: 300 u away the cone is small → crosshair control", sprayAt({ [E]: () => ({ x: 300, y: 0 }) }, 0.014).of("spray")[0]?.cause === "control");
  check("spray: on the run → moving", sprayAt({}, 0.05, 200).of("spray")[0]?.cause === "moving");
  check("spray: no hit at all at a visible enemy → mistake too", sprayAt({}, 0.014, 0, []).of("spray").length === 1);
  const noSpray = (s: ReturnType<typeof scene>) => s.of("spray").length === 0;
  check("spray: through smoke or a wall, the enemy isn't visible → fine", noSpray(sprayAt({ [E]: (t) => ({ spottedBy: t >= 500 ? [] : [P] }) })));
  check("spray: the enemy hid after the 6th bullet → fine", noSpray(sprayAt({ [E]: (t) => ({ spottedBy: t > 532 ? [] : [P] }) })));
  check("spray: P was blind → fine", noSpray(sprayAt({ [P]: (t) => ({ flashDuration: t >= 480 ? 3 : 0 }) })));
  check("spray: nobody near the crosshair (suppressing) → fine", noSpray(sprayAt({ [P]: () => ({ yaw: 60 }) })));
  check("spray: two of the later bullets hit → fine", noSpray(sprayAt({}, 0.014, 0, [501, 531, 543])));
  const transfer = spray([{ roundNumber: 1, tick: 507, attackerSteamId: P, victimSteamId: E }], [dmg(1, 543, P, E2)]);
  check("spray: transfer to a second living enemy still counts", transfer.p.sprayBullets === 7 && transfer.p.sprayHits === 1);

  // Shots in the air: P jumps at 500 while spraying (300 u/s up, gravity 800).
  const jumpZ = (t: number) => {
    const s = Math.max(0, (t - 500) / TICK_RATE);
    return Math.max(0, Math.round(300 * s - 400 * s * s));
  };
  const stairsZ = (t: number) => Math.max(0, Math.round((t - 500) * 1.4));
  const air = (z: (t: number) => number, over: { hits?: ReturnType<typeof dmg>[]; from?: number; weapon?: string; velX?: number } = {}) =>
    scene({
      fields: { [P]: (t) => ({ z: z(t) }) },
      input: {
        shots: Array.from({ length: 6 }, (_, i) => ({
          ...shot(1, (over.from ?? 494) + i * 6, P, over.weapon, z((over.from ?? 494) + i * 6) > 0 ? 200 : 0),
          velX: over.velX ?? 0,
        })),
        damages: over.hits ?? [dmg(1, 480, E, P)],
        kills: [],
      },
    });
  const jumped = air(jumpZ);
  check("air shot: jumped mid-burst in a duel and missed → one moment per burst", jumped.p.airShots >= 2 && jumped.of("air_shot").length === 1);
  check("air shot: running up stairs is not a jump", air(stairsZ).p.airShots === 0);
  check("air shot: a bullet in the air hit → fine", air(jumpZ, { hits: [dmg(1, 480, E, P), dmg(1, 519, P, E)] }).of("air_shot").length === 0);
  check("air shot: no fight → fine", air(jumpZ, { hits: [] }).of("air_shot").length === 0);
  check("air shot: burst opened in the air → left to moving_shot", air(jumpZ, { from: 512 }).of("air_shot").length === 0);
  check("air shot: burst opened on the run → left to moving_shot", air(jumpZ, { velX: 200 }).of("air_shot").length === 0);
  check("air shot: jump-scouting is a technique", air(jumpZ, { weapon: "weapon_ssg08" }).of("air_shot").length === 0);
}

// ─── Jumps: take-off between two frames, stairs ──────────

{
  const run = (velZ: (t: number) => number) =>
    analyzeAim({
      tickRate: TICK_RATE,
      rounds: [{ number: 1, startTick: 0, frames: Array.from({ length: 50 }, (_, i) => ({ tick: i * 4, players: [player(A, "CT", { velZ: velZ(i * 4) })] })) }],
      shots: [], damages: [], kills: [], flashes: [], reloads: [],
    }).find((r) => r.steamId === A)?.jumps ?? 0;
  check("jump: the frame of the take-off shows only part of the speed", run((t) => (t < 100 ? 0 : t === 100 ? 90 : Math.max(0, 260 - (t - 104) * 12.5))) === 1);
  check("jump: stairs (150 u/s up) are not a jump", run((t) => (t >= 100 && t < 140 ? 150 : 0)) === 0);
}

// ─── Report ──────────────────────────────────────────────

let failed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  if (!ok) failed++;
}
console.log(`\n${checks.length - failed}/${checks.length} passed`);
if (failed > 0) process.exit(1);
