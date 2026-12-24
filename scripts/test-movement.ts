/**
 * Regression test for the mechanics analysis (movement while shooting,
 * counter-strafe, first-bullet accuracy). Run: npm run test:mechanics
 *
 * Builds a synthetic match — replay frames, shots and damage — and checks:
 * 1. weapon names and per-weapon accuracy thresholds,
 * 2. moving / airborne shots, bursts (first shot vs spray), engagements
 *    (spam and team damage don't count), hit and headshot matching,
 * 3. sides per round (a round-1 teammate is an enemy after the half switch),
 * 4. counter-strafe time interpolated between 4-tick frames,
 * 5. stored moments: every rule with a mistake and an excused case (crosshair on
 *    a visible enemy, spread vs. distance, the enemy's answer, own jump), with
 *    and without the demo's own inaccuracy.
 *
 * No demo file or database required — everything here is pure.
 */
import {
  accurateSpeed,
  firedMoving,
  analyzeMovement,
  measureCounterStrafe,
  normalizeWeapon,
  type DamageInput,
  type FrameInput,
  type ShotInput,
  type SmokeInput,
} from "@/lib/analysis/movement";

const checks: [string, boolean][] = [];
const check = (label: string, ok: boolean) => checks.push([label, ok]);
const near = (a: number | null | undefined, b: number, eps: number) =>
  a != null && Math.abs(a - b) <= eps;

const A = "76561190000000001";
const B = "76561190000000002";
const C = "76561190000000003";
const TICK_RATE = 64;

// ─── 1. Weapons ──────────────────────────────────────────

check("weapon_ak47 → ak47", normalizeWeapon("weapon_ak47") === "ak47");
check("m4a1_silencer kept", normalizeWeapon("weapon_m4a1_silencer") === "m4a1_silencer");
check("knife is not a gun", normalizeWeapon("weapon_knife") === null);
check("grenade is not a gun", normalizeWeapon("weapon_hegrenade") === null);
check("ak47 threshold 34% of 215", accurateSpeed("ak47") === 73);
check("awp threshold 34% of 200", accurateSpeed("awp") === 68);

// ─── 2. Synthetic match ──────────────────────────────────

/** A's speed: running, a counter-strafe at 1000–1008, still, running again from 1400. */
function speedA(t: number): number {
  if (t < 1000) return 250;
  if (t < 1008) return 250 - ((t - 1000) / 8) * 250;
  if (t < 1400) return 0;
  return 200;
}

type Pos = { x: number; y: number; z: number };
/** B and C stand DISTANCE from A unless a test places them. */
const DISTANCE = 1000;
const defaultPos = (steamId: string): Pos => ({ x: steamId === A ? 0 : DISTANCE, y: 0, z: 0 });

function frames(
  start: number,
  end: number,
  teams: Record<string, "CT" | "T">,
  speedOfA: (t: number) => number,
  pos: (steamId: string, t: number) => Pos = defaultPos
) {
  const out: FrameInput[] = [];
  for (let t = start; t <= end; t += 4) {
    out.push({
      tick: t,
      players: Object.entries(teams).map(([steamId, team]) => ({
        steamId,
        team,
        velX: steamId === A ? speedOfA(t) : 0,
        velY: 0,
        isAlive: true,
        ...pos(steamId, t),
      })),
    });
  }
  return out;
}

const rounds = [
  { number: 1, startTick: 0, frames: frames(0, 2000, { [A]: "CT", [B]: "T", [C]: "CT" }, speedA) },
  // Half switch: C is now on the other side from A.
  { number: 2, startTick: 3000, frames: frames(3000, 3500, { [A]: "T", [B]: "CT", [C]: "CT" }, () => 0) },
];

const shot = (roundNumber: number, tick: number, steamId: string, weapon: string, velX = 0, velZ = 0): ShotInput => ({
  roundNumber, tick, steamId, weapon, velX, velY: 0, velZ, x: 0, y: 0, z: 0, pitch: 0, yaw: 0,
});
const dmg = (roundNumber: number, tick: number, attacker: string, victim: string, weapon: string, hitgroup = "chest", dmgHealth = 30, healthAfter = 70): DamageInput => ({
  roundNumber, tick, attackerSteamId: attacker, victimSteamId: victim, weapon, hitgroup, dmgHealth, healthAfter,
});

const shots: ShotInput[] = [
  shot(1, 1020, A, "weapon_ak47"), // stopped after a counter-strafe, headshot
  shot(1, 1026, A, "weapon_ak47"), // spray, hits
  shot(1, 1032, A, "weapon_ak47", 150), // spray, moving
  shot(1, 1500, A, "weapon_ak47", 200), // first shot while running (B hit A at 1450, and again at 1515)
  shot(1, 1700, A, "weapon_ak47"), // spam: no engagement
  shot(1, 1800, A, "weapon_ak47"), // hits teammate C only: no engagement
  shot(1, 1850, A, "weapon_knife"), // ignored
  shot(1, 1860, A, "weapon_hegrenade"), // ignored
  shot(2, 3100, A, "weapon_ak47"), // hits C, an enemy after the switch
  shot(1, 1100, B, "weapon_deagle", 200), // running, but hits A
  shot(1, 1300, B, "weapon_awp", 60), // under the AWP threshold
  shot(1, 1340, B, "weapon_awp", 80), // over it
];

const damages: DamageInput[] = [
  dmg(1, 1020, A, B, "ak47", "head"),
  dmg(1, 1027, A, B, "ak47"), // +1 tick after the shot (sub-tick)
  dmg(1, 1100, B, A, "deagle"),
  dmg(1, 1290, A, B, "ak47"), // no matching shot; makes B's AWP shots engagements
  dmg(1, 1450, B, A, "deagle"),
  dmg(1, 1515, B, A, "deagle"),
  dmg(1, 1800, A, C, "ak47"), // team damage
  dmg(2, 3100, A, C, "ak47"),
];

const results = analyzeMovement({ tickRate: TICK_RATE, rounds, shots, damages });
const a = results.find((r) => r.steamId === A);
const b = results.find((r) => r.steamId === B);

check("A analysed", !!a);
check("B analysed", !!b);
if (a && b) {
  check("A: 7 gun shots (knife, HE ignored)", a.shots === 7);
  check("A: 2 moving shots", a.movingShots === 2);
  check("A: 3 engagement first shots (spam and team-damage bursts excluded)", a.firstShots === 3);
  check("A: 1 first shot moving", a.firstShotsMoving === 1);
  check("A: 2 first-shot hits (incl. round-2 hit on former teammate)", a.firstShotHits === 2);
  check("A: 2 spray shots, 1 moving, 1 hit", a.sprayShots === 2 && a.sprayShotsMoving === 1 && a.sprayHits === 1);
  check("A: 3 hits, 1 headshot (team damage not a hit)", a.hits === 3 && a.headHits === 1);
  check("A: one counter-strafe measured", a.counterStrafes === 1);
  // speed 250→125→0 on frames 1000/1004/1008: crosses 129 at ~1003.87 and 73 at ~1005.66.
  check("A: counter-strafe ≈ 28 ms", near(a.counterStrafeAvgMs, 28, 2));
  check("A: one shot before the stop finished", a.shotBeforeStop === 1);
  check("A: one moment, the running shot at 1500", a.moments.length === 1 && a.moments[0].tick === 1500);
  check("A: moment details", near(a.moments[0]?.roundTime, 23.4, 0.05) && a.moments[0]?.threshold === 73 && a.moments[0]?.speed === 200 && !a.moments[0]?.hit);
  const ak = a.weapons.find((w) => w.weapon === "ak47");
  check("A: per-weapon ak47 row", ak?.shots === 7 && ak.firstShots === 3 && ak.headHits === 1);

  check("B: 3 shots, all engagement first shots", b.shots === 3 && b.firstShots === 3);
  check("B: running deagle + fast AWP are moving, slow AWP isn't", b.firstShotsMoving === 2);
  check("A: moment's enemy is who hit A (B)", a.moments[0]?.enemy === B);
  check("A: moment carries the distance to that enemy", a.moments[0]?.distance === DISTANCE);
  // These two used to be moments: the deagle hit anyway, and 80 u/s with an AWP is barely over the line.
  check("B: no moment for a first bullet that hit or was only just too fast", b.moments.length === 0);
  check("B: AWP and deagle split per weapon", b.weapons.length === 2);
}

// ─── 3. Counter-strafe edge cases ────────────────────────

const still = frames(0, 200, { [A]: "CT" }, () => 0);
check(
  "no running before the shot → no counter-strafe",
  measureCounterStrafe({ tick: 100, steamId: A, velX: 0, velY: 0, gun: "ak47" }, still, TICK_RATE) === null
);
const slowStop = frames(0, 200, { [A]: "CT" }, (t) => (t < 100 ? 250 : 250 - (t - 100) * 5));
const late = measureCounterStrafe({ tick: 130, steamId: A, velX: 100, velY: 0, gun: "ak47" }, slowStop, TICK_RATE);
// Crosses 129 at ~124.2, fires at 130 still above 73: ~90 ms into the stop.
check("shot mid-stop → late, ~90 ms", late?.kind === "late" && near(late.ms, 90, 3));
const running = measureCounterStrafe({ tick: 50, steamId: A, velX: 250, velY: 0, gun: "ak47" }, slowStop, TICK_RATE);
check("shot at full speed → late, 0 ms", running?.kind === "late" && running.ms === 0);

// ─── 4. Silenced guns: player_hurt names the base item ───

{
  const teams = { [A]: "CT", [B]: "T" } as const;
  const shot = (tick: number, weapon: string): ShotInput => ({ tick, roundNumber: 1, steamId: A, weapon, velX: 0, velY: 0, velZ: 0 });
  const hit = (tick: number, weapon: string): DamageInput => ({
    tick, roundNumber: 1, attackerSteamId: A, victimSteamId: B, weapon, hitgroup: "chest",
  });
  const silenced = analyzeMovement({
    tickRate: TICK_RATE,
    rounds: [{ number: 1, startTick: 0, frames: frames(0, 600, teams, () => 0) }],
    shots: [shot(100, "weapon_m4a1_silencer"), shot(300, "weapon_usp_silencer"), shot(500, "weapon_ak47")],
    damages: [hit(101, "m4a1"), hit(301, "hkp2000"), hit(501, "m4a1")],
  }).find((p) => p.steamId === A);
  const hitsOf = (gun: string) => silenced?.weapons.find((w) => w.weapon === gun)?.hits;
  check("M4A1-S hit reported as m4a1 counts for the M4A1-S", hitsOf("m4a1_silencer") === 1);
  check("USP-S hit reported as hkp2000 counts for the USP-S", hitsOf("usp_silencer") === 1);
  check("a hit with another gun is not joined", hitsOf("ak47") === 0);
}

// ─── 5. Moments: the movement has to be what missed ──────

{
  const teams = { [A]: "CT", [B]: "T" } as const;
  interface Case {
    weapon?: string;
    speed?: number;
    speedOf?: (t: number) => number;
    distance?: number;
    /** A's height over time (stairs, a jump). */
    z?: (t: number) => number;
    shot?: Partial<ShotInput>;
    damages?: DamageInput[];
    smokes?: SmokeInput[];
    /** B's sideways position, A's stored flash length and whether A has B spotted, over time. */
    bY?: (t: number) => number;
    flash?: (t: number) => number;
    spotted?: (t: number) => boolean;
    /** A's speed at a bullet of the burst (ticks after the first one). */
    speedAt?: (d: number) => number;
    /** Ticks after the first bullet of the rest of the burst. */
    rest?: number[];
    bDeadFrom?: number;
  }
  const T0 = 400;
  /** B's bullet that hits A `after` ticks later. */
  const answer = (after: number, hp = 30, left = 70) => dmg(1, T0 + after, B, A, "ak47", "chest", hp, left);
  /** A's stats for one burst starting at T0, aimed at B and answered by B's hit 0.2 s later. */
  const run = (c: Case) => {
    const speed = c.speed ?? 0;
    const weapon = c.weapon ?? "weapon_ak47";
    const fs = frames(0, 800, teams, c.speedOf ?? (() => speed), (id, t) =>
      id === A ? { x: 0, y: 0, z: c.z?.(t) ?? 0 } : { x: c.distance ?? DISTANCE, y: c.bY?.(t) ?? 0, z: 0 }
    );
    for (const f of fs) {
      for (const p of f.players) {
        if (p.steamId === B && f.tick >= (c.bDeadFrom ?? Infinity)) p.isAlive = false;
        if (p.steamId === B && c.spotted) p.spottedBy = c.spotted(f.tick) ? [A] : [];
        if (p.steamId === A && c.flash) p.flashDuration = c.flash(f.tick);
      }
    }
    return analyzeMovement({
      tickRate: TICK_RATE,
      rounds: [{ number: 1, startTick: 0, frames: fs }],
      shots: [0, ...(c.rest ?? [])].map((d) => ({ ...shot(1, T0 + d, A, weapon, c.speedAt?.(d) ?? speed), ...c.shot })),
      damages: c.damages ?? [answer(13)],
      smokes: c.smokes,
    }).find((p) => p.steamId === A)!;
  };
  const moments = (c: Case) => run(c).moments;

  // Old matches: only speed, distance and the frames.
  check("AK running at 1000 u, missed, enemy answered → moment", moments({ speed: 200 }).length === 1);
  check("one moment per burst, on its first bullet", moments({ speed: 200, rest: [6, 12, 18, 24] }).map((m) => m.tick).join() === `${T0}`);
  check("moment names the enemy under the crosshair and the distance", moments({ speed: 200 })[0]?.enemy === B && moments({ speed: 200 })[0]?.distance === DISTANCE);
  check("AK running at 200 u: too close to matter", moments({ speed: 200, distance: 200 }).length === 0);
  check("AK at 100 u/s: over the line, not a gamble", moments({ speed: 100 }).length === 0);
  check("the first bullet hit → no moment", moments({ speed: 200, damages: [dmg(1, T0, A, B, "ak47"), answer(12)] }).length === 0);
  check("Glock running at 700 u is fine", moments({ weapon: "weapon_glock", speed: 220, distance: 700 }).length === 0);
  check("Glock running at 1000 u → moment", moments({ weapon: "weapon_glock", speed: 220 }).length === 1);
  check("shotgun on the run is how it is played", moments({ weapon: "weapon_xm1014", speed: 200 }).length === 0);

  // 1. The crosshair was on him: only then the movement is what missed.
  check("aim: crosshair 6° beside him → not the movement's fault", moments({ speed: 200, shot: { yaw: 6 } }).length === 0);
  check("aim: crosshair on his body edge → moment", moments({ speed: 200, shot: { yaw: 1 } }).length === 1);
  check("aim: over his head → no moment", moments({ speed: 200, shot: { pitch: -3 } }).length === 0);
  check("aim: where he was 100 ms ago is where the screen showed him", moments({ speed: 200, bY: (t) => (t < T0 ? 0 : 40) }).length === 1);
  check("aim unknown → no moment, still counted", moments({ speed: 200, shot: { yaw: undefined } }).length === 0 && run({ speed: 200, shot: { yaw: undefined }, damages: [answer(-10), answer(13)] }).firstShotsMoving === 1);

  // 2. He could be seen.
  const smoke = (o: Partial<SmokeInput> = {}): SmokeInput => ({ roundNumber: 1, tick: T0 - 100, x: 500, y: 0, z: 0, duration: 22, ...o });
  check("smoke on the line → no moment", moments({ speed: 200, smokes: [smoke()] }).length === 0);
  check("enemy inside a smoke → no moment", moments({ speed: 200, smokes: [smoke({ x: DISTANCE })] }).length === 0);
  check("smoke beside the line, already gone or in another round → moment",
    moments({ speed: 200, smokes: [smoke({ y: 300 }), smoke({ duration: 1 }), smoke({ roundNumber: 2 })] }).length === 1);
  check("blinded at the shot → no moment", moments({ speed: 200, flash: (t) => (t < T0 - 32 ? 0 : 2) }).length === 0);
  check("a flash that wore off (the value stays) → moment", moments({ speed: 200, flash: (t) => (t < T0 - 200 ? 0 : 2) }).length === 1);
  check("never spotted around the shot → no moment", moments({ speed: 200, spotted: () => false }).length === 0);
  check("spotted 0.2 s late (the game refreshes slowly) → moment", moments({ speed: 200, spotted: (t) => t >= T0 + 12 }).length === 1);

  // 4. It cost something.
  check("no answer from him → no moment", moments({ speed: 200, damages: [dmg(1, T0 - 10, B, A, "ak47")] }).length === 0);
  check("only a grenade hurt him → no moment", moments({ speed: 200, damages: [dmg(1, T0 + 12, B, A, "hegrenade")] }).length === 0);
  check("someone else hit him → no moment", moments({ speed: 200, damages: [dmg(1, T0 + 12, C, A, "ak47")] }).length === 0);
  check("a scratch (8 HP) → no moment", moments({ speed: 200, damages: [answer(12, 8)] }).length === 0);
  check("dead 80 ms after the shot: stopping would not have helped", moments({ speed: 200, damages: [answer(5, 100, 0)] }).length === 0);
  check("dead 200 ms after the shot → moment", moments({ speed: 200, damages: [answer(13, 100, 0)] }).length === 1);
  check("the second bullet landed first → no moment", moments({ speed: 200, rest: [6], damages: [dmg(1, T0 + 6, A, B, "ak47"), answer(12)] }).length === 0);
  check("he hit first, then the player hit → moment", moments({ speed: 200, rest: [20], damages: [answer(12), dmg(1, T0 + 20, A, B, "ak47")] }).length === 1);
  const kill = dmg(1, T0 + 20, A, B, "ak47", "head", 100, 0);
  check("won for 30 HP → no moment", moments({ speed: 200, rest: [20], damages: [answer(12), kill] }).length === 0);
  check("won for 60 HP → moment", moments({ speed: 200, rest: [20], damages: [answer(12), answer(18), kill] }).length === 1);
  check("answer 0.8 s later: one bullet didn't cost it", moments({ speed: 200, damages: [answer(51)] }).length === 0);
  check("three wide bullets on the run: 0.8 s later still counts, also after a late hit",
    moments({ speed: 200, rest: [6, 12, 18], damages: [dmg(1, T0 + 18, A, B, "ak47"), answer(51)] }).length === 1);
  check("the same with the third bullet from a standstill → no moment",
    moments({ speed: 200, rest: [6, 12, 18], speedAt: (d) => (d >= 12 ? 0 : 200), damages: [dmg(1, T0 + 18, A, B, "ak47"), answer(51)] }).length === 0);
  check("the enemy was already dead → no moment", moments({ speed: 200, bDeadFrom: T0 - 4 }).length === 0);

  // In the air: free fall, not every change of height.
  const jump = (t: number) => {
    const s = (t - (T0 - 16)) / TICK_RATE;
    return s < 0 ? 0 : Math.max(0, Math.round(300 * s - 400 * s * s));
  };
  const jumped = run({ z: jump, shot: { velZ: 100 } });
  check("AK in his own jump → airborne moment, no braking advice", jumped.moments.length === 1 && jumped.moments[0].airborne && jumped.moments[0].strafeMs === null);
  const drop = (t: number) => {
    const s = (t - (T0 - 16)) / TICK_RATE;
    return s < 0 ? 0 : Math.round(-400 * s * s);
  };
  const dropped = run({ z: drop, shot: { velZ: -200 }, damages: [answer(-10), answer(13)] });
  check("dropping off a ledge is not a jump: counted, no moment", dropped.firstShotsMoving === 1 && dropped.moments.length === 0);
  const stairs = run({ z: (t) => t * 2, shot: { velZ: 128 } });
  check("stairs are not a jump", stairs.movingShots === 0 && stairs.moments.length === 0);
  check("SSG 08 in a jump is a technique", moments({ weapon: "weapon_ssg08", z: jump, shot: { velZ: 100 } }).length === 0);
  check("the demo's own ground flag wins over the frames", moments({ z: jump, shot: { velZ: 100, airborne: false } }).length === 0);

  // 3. New matches: the game's own inaccuracy decides.
  const bullet = (inaccuracy: number) => ({ inaccuracy, spread: 0.001, airborne: false });
  check("demo: 60 mrad at 1000 u → moment, even at 100 u/s", moments({ speed: 100, shot: bullet(0.06) }).length === 1);
  check("demo: standing-quality shot at full speed → no moment", moments({ speed: 200, distance: 3000, shot: bullet(0.007) }).length === 0);
  check("demo: 60 mrad at 500 u mostly stays on the body", moments({ speed: 200, distance: 500, shot: bullet(0.06) }).length === 0);
  check("demo: the same with a Deagle, where every bullet counts → moment", moments({ weapon: "weapon_deagle", speed: 200, distance: 500, shot: bullet(0.06) }).length === 1);
  check("counter: the game's full accuracy beats a late speed reading", !firedMoving({ gun: "ak47", speed: 100, airborne: false, inaccuracy: 0.0064 }) && firedMoving({ gun: "ak47", speed: 100, airborne: false, inaccuracy: 0.05 }));
  check("counter: without the game's accuracy the speed decides", firedMoving({ gun: "ak47", speed: 100, airborne: false, inaccuracy: null }) && !firedMoving({ gun: "ak47", speed: 60, airborne: false }));
  check("counter: recoil alone is not movement", !firedMoving({ gun: "ak47", speed: 10, airborne: false, inaccuracy: 0.05 }));
  check("demo: missing values fall back to speed and distance", moments({ speed: 200, shot: { inaccuracy: null, spread: null, airborne: null } }).length === 1);

  // Braking advice only for who was braking.
  const strafeMs = (speedOf: (t: number) => number, speed: number) => moments({ speedOf, speed })[0]?.strafeMs;
  const braking = strafeMs((t) => (t < T0 - 4 ? 215 : 160), 115);
  // Full speed until T0 - 8, so 8 ticks of slowing down.
  check("fired while still slowing down → braking time from full speed", braking === 125);
  check("steady walk after a run is not braking", strafeMs((t) => (t < T0 - 40 ? 215 : 115), 115) === null);
  check("speeding up is not braking", strafeMs((t) => (t < T0 - 12 ? 215 : t < T0 - 4 ? 40 : 90), 115) === null);
}

// ─── Report ──────────────────────────────────────────────

let failed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  if (!ok) failed++;
}
console.log(`\n${checks.length - failed}/${checks.length} passed`);
if (failed > 0) process.exit(1);
