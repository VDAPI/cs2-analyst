/**
 * Regression test for the utility analysis, lineup base and callouts (S11).
 * Run: npm run test:utility
 *
 * Checks, on synthetic replay frames (no demo, no DB):
 * 1. "smoke on A main at 1:45 as CT" with nobody there → smoke_early Finding with advice,
 * 2. a smoke that faded right before the enemy came → smoke_early, high, costly,
 * 3. a smoke with an enemy in it, or thrown on team info → no finding,
 * 4. a late void smoke → smoke_void,
 * 5. flashes: teammate blinded and punished → team_flash high; enemy blinded and
 *    nobody peeked → flash_no_peek; followed-up flash → counted, no finding;
 *    team_flash only when it cost the team (each case with its excused twin),
 * 6. HE / molotov damage, team damage (not once the last enemy is dead), no-effect grenades,
 * 7. death with ≥3 grenades (≥2 when none thrown), a known enemy and a calm moment to
 *    throw at him → death_with_utility; each excuse (nobody known, no time, grenades
 *    already going in, big lead, early death, exit frag) not blamed, still counted,
 * 8. throws linked to detonations, lineups clustered, a missed lineup hinted with setpos,
 * 9. callouts: aggregation, lookup, humanised names,
 * 10. utility metrics in the report.
 */
import { linkThrows } from "@/lib/parsers/grenade-throws";
import { analyzeUtility, freezeEndTick, smokeBlocksLine, type UtilityFramePlayer, type UtilityInput, type UtilityRound } from "@/lib/analysis/utility";
import { buildLineups, matchLineup, setposCommand, suggestLineup, type LineupThrow } from "@/lib/analysis/lineups";
import { aggregatePlaces, humanizePlace, placeLookup } from "@/lib/analysis/places";
import { detectFindings, fromUtility } from "@/lib/findings/detect";
import { FINDING_TYPES } from "@/lib/findings/catalog";
import { buildReport, allPlayerMetrics } from "@/lib/findings/report";

const checks: [string, boolean][] = [];
const check = (label: string, ok: boolean) => checks.push([label, ok]);

const TR = 64;
const P = "76561190000000001"; // CT, throws everything
const C2 = "76561190000000002"; // CT teammate
const E1 = "76561190000000011"; // T
const E2 = "76561190000000012"; // T
const FREEZE = 15 * TR;
const A_MAIN = { x: 2000, y: 0, z: 0 };
const FAR = { x: 5000, y: 5000, z: 0 };

type Pos = { x: number; y: number; z?: number; flash?: number; spottedBy?: string[]; alive?: boolean; yaw?: number; still?: boolean; weapon?: string };
type Layout = (live: number) => Partial<Record<string, Pos>>;

/** A round of frames every 4 ticks; nobody moves during freeze time. */
function round(number: number, layout: Layout, lengthS = 115): UtilityRound {
  const start = number * 100_000;
  const frames = [];
  for (let tick = start; tick <= start + FREEZE + lengthS * TR; tick += 4) {
    const live = (tick - start - FREEZE) / TR;
    const pos = layout(live);
    const base: Record<string, Pos> = {
      [P]: { x: 0, y: 0 },
      [C2]: { x: 200, y: 0 },
      [E1]: FAR,
      [E2]: { x: FAR.x + 100, y: FAR.y },
    };
    const players: UtilityFramePlayer[] = Object.entries({ ...base, ...pos }).map(([steamId, p]) => ({
      steamId,
      team: steamId === P || steamId.startsWith("C") || steamId === C2 ? "CT" : "T",
      x: p!.x,
      y: p!.y,
      z: p!.z ?? 0,
      velX: live > 0 && !p!.still ? 100 : 0,
      velY: 0,
      yaw: p!.yaw,
      weapon: p!.weapon,
      isAlive: p!.alive ?? true,
      flashDuration: p!.flash ?? 0,
      spottedBy: p!.spottedBy ?? [],
    }));
    frames.push({ tick, players });
  }
  return { number, startTick: start, endTick: start + FREEZE + lengthS * TR, frames };
}
const at = (n: number, liveS: number) => n * 100_000 + FREEZE + Math.round(liveS * TR);

const rounds: UtilityRound[] = [
  round(1, () => ({})), // smoke A main at 1:45, nobody there
  round(2, (s) => (s >= 10 + 18 + 5 ? { [E1]: { x: 2050, y: 0 } } : {})), // enemy arrives 5 s after it faded
  round(3, (s) => (s >= 9 ? { [E1]: { x: 2100, y: 0 } } : {})), // enemy in the smoke
  round(4, () => ({})), // late void smoke
  round(5, (s) => (s >= 4 && s < 9 ? { [E1]: { x: 2300, y: 0, spottedBy: [P] } } : {})), // seen, then left
  round(6, (s) => (s >= 30 ? { [C2]: { x: 200, y: 0, flash: 3.5 }, [E1]: { x: 600, y: 0, flash: 1.6 } } : {})),
  round(7, (s) => (s >= 30 ? { [E1]: { x: 600, y: 0, flash: 2 } } : {})),
  round(8, (s) => (s >= 20 && s < 24 ? { [E1]: { x: 2050, y: 0 } } : {})),
  // C2 sees E1 at 30 s; P, 800 u away, dies to him from there at 40 s.
  round(9, (s) => ({ [E1]: { x: 800, y: 0, spottedBy: s >= 30 && s < 32 ? [C2] : [] } })),
];

const det = (n: number, s: number, type: "SMOKE" | "FLASH" | "HE" | "MOLOTOV", pos = A_MAIN) => ({
  tick: at(n, s), roundNumber: n, throwerSteamId: P, type, ...pos,
});
const throwOf = (n: number, s: number, weapon: string, over: Partial<{ x: number; y: number; yaw: number; pitch: number; velZ: number }> = {}) => ({
  tick: at(n, s), roundNumber: n, steamId: P, weapon, x: 100, y: 100, z: 0, pitch: -20, yaw: 10, velX: 0, velY: 0, velZ: 0, ...over,
});

const input: UtilityInput = {
  tickRate: TR,
  rounds,
  detonations: [
    det(1, 10, "SMOKE"),
    det(2, 10, "SMOKE"),
    det(3, 10, "SMOKE"),
    det(4, 60, "SMOKE"),
    det(5, 10, "SMOKE"),
    det(6, 30, "FLASH", { x: 400, y: 0, z: 0 }),
    det(7, 30, "FLASH", { x: 400, y: 0, z: 0 }),
    det(8, 20, "MOLOTOV"),
    det(8, 40, "HE", { x: 3000, y: 3000, z: 0 }),
    det(8, 50, "HE", { x: 200, y: 0, z: 0 }),
  ],
  throws: [
    throwOf(1, 8.5, "weapon_smokegrenade"),
    throwOf(2, 8.5, "weapon_smokegrenade"),
    throwOf(3, 8.5, "weapon_smokegrenade"),
    throwOf(4, 58, "weapon_smokegrenade", { velZ: 250 }),
    throwOf(5, 8.5, "weapon_smokegrenade"),
    throwOf(6, 28.4, "weapon_flashbang"),
    throwOf(8, 18.5, "weapon_molotov"),
  ],
  damages: [
    // Round 6: blinded teammate shot by the enemy while blind.
    { tick: at(6, 31), roundNumber: 6, attackerSteamId: E2, victimSteamId: C2, weapon: "ak47", dmgHealth: 27 },
    // Round 7: the blinded enemy gets hit → flash followed.
    { tick: at(7, 31), roundNumber: 7, attackerSteamId: C2, victimSteamId: E1, weapon: "m4a1", dmgHealth: 33 },
    // Round 8: molotov burns the enemy; second HE hits the teammate.
    { tick: at(8, 21), roundNumber: 8, attackerSteamId: P, victimSteamId: E1, weapon: "inferno", dmgHealth: 18 },
    { tick: at(8, 22), roundNumber: 8, attackerSteamId: P, victimSteamId: E1, weapon: "inferno", dmgHealth: 12 },
    { tick: at(8, 50), roundNumber: 8, attackerSteamId: P, victimSteamId: C2, weapon: "hegrenade", dmgHealth: 40 },
  ],
  kills: [
    { tick: at(9, 40), roundNumber: 9, attackerSteamId: E1, victimSteamId: P, victimInventory: ["Knife", "AK-47", "Smoke Grenade", "Flashbang", "Molotov"] },
    { tick: at(9, 5), roundNumber: 9, attackerSteamId: P, victimSteamId: E2, victimInventory: ["Glock-18", "Flashbang", "High Explosive Grenade"] },
    { tick: at(9, 60), roundNumber: 9, attackerSteamId: E2, victimSteamId: C2, victimInventory: null },
  ],
  plants: [],
};

const result = analyzeUtility(input);
const me = result.find((r) => r.steamId === P)!;
const moments = (type: string) => me.moments.filter((m) => m.type === type);

// ─── 0. Geometry and freeze time ─────────────────────────

check("freeze end = first frame anyone moves", freezeEndTick(rounds[0].frames, 0) === rounds[0].startTick + FREEZE + 4);
check("smoke between two players blocks the line", smokeBlocksLine({ x: 500, y: 0, z: 60 }, { x: 0, y: 0, z: 0 }, { x: 1000, y: 0, z: 0 }));
check("smoke off to the side does not", !smokeBlocksLine({ x: 500, y: 400, z: 60 }, { x: 0, y: 0, z: 0 }, { x: 1000, y: 0, z: 0 }));

// ─── 1–4. Smokes ─────────────────────────────────────────

const early = moments("smoke_early");
const r1 = early.find((m) => m.roundNumber === 1);
check("R1: smoke on A main at ~1:45 as CT → smoke_early", r1 != null && r1.side === "CT" && r1.clock != null && r1.clock >= 104 && r1.clock <= 106);
const r2 = early.find((m) => m.roundNumber === 2);
check("R2: faded ~5 s before the enemy came → smoke_early, costly", r2 != null && r2.costly && r2.lateBy != null && Math.abs(r2.lateBy - 5) <= 0.5 && r2.enemy === E1);
check("R3: enemy in the smoke → no finding", !me.moments.some((m) => m.roundNumber === 3));
check("R5: thrown on team info → no finding", !me.moments.some((m) => m.roundNumber === 5));
check("R4: late void smoke → smoke_void", moments("smoke_void").some((m) => m.roundNumber === 4));
check("smoke counts", me.smokes === 5 && me.smokesVoid === 3 && me.smokesEarly === 2);

// ─── 5. Flashes ──────────────────────────────────────────

const tf = moments("team_flash")[0];
check("R6: teammate blinded and shot → team_flash, costly, punisher as clip target", tf != null && tf.roundNumber === 6 && tf.costly && tf.enemy === E2 && tf.value === 3.5);
check("R6: enemy blinded 1.6 s, nobody peeked → flash_no_peek", moments("flash_no_peek").some((m) => m.roundNumber === 6 && m.value === 1.6));
check("R7: blinded enemy hit by the team → followed, no finding", !me.moments.some((m) => m.roundNumber === 7));
check(
  "flash counts",
  me.flashes === 2 && me.flashesBlinding === 2 && me.flashesFollowed === 1 && me.teamFlashes === 1 &&
    me.flashEnemySec === 3.6 && me.flashTeamSec === 3.5
);

// Team flash rule: a mistake case and its excused twin. `flash` is the full blind length,
// constant from the flash on (as in demos), so a late hit must not look "while blind".
{
  // The mate 200 u from the flash, looking at it, an enemy 800 u behind it.
  const ALONE = { x: 200, y: 0 };
  const NEAR = { x: 1000, y: 0 };
  const run = (n: number, layout: Layout, over: Partial<UtilityInput> = {}, flashes = [30]) =>
    analyzeUtility({
      tickRate: TR,
      rounds: [round(n, layout)],
      detonations: flashes.map((s) => det(n, s, "FLASH", { x: 400, y: 0, z: 0 })),
      throws: [],
      damages: [],
      kills: [],
      plants: [],
      ...over,
    }).find((r) => r.steamId === P)!;
  const tfs = (r: { moments: Array<{ type: string }> }) => r.moments.filter((m) => m.type === "team_flash").length;
  const blind = (mate: number, enemy = 0): Layout => (s) => (s >= 30 ? { [C2]: { ...ALONE, flash: mate }, [E1]: { ...NEAR, flash: enemy } } : { [E1]: NEAR });
  const hit = (n: number, s: number) => ({ tick: at(n, s), roundNumber: n, attackerSteamId: E2, victimSteamId: C2, weapon: "ak47", dmgHealth: 40 });
  const death = (n: number, s: number, victim = C2, attacker = E2) => ({ tick: at(n, s), roundNumber: n, attackerSteamId: attacker, victimSteamId: victim, victimInventory: null });

  const bad = run(20, blind(3), { damages: [hit(20, 31.2)], kills: [death(20, 31.2)] });
  const moment = bad.moments.find((m) => m.type === "team_flash");
  check("mate blind 3 s, no enemy blinded → team_flash", moment != null && moment.value === 3 && moment.enemySec === 0);
  check(
    "outcome: the mate died 1.2 s later, still blind",
    moment?.outcomes?.length === 1 && moment.outcomes[0].fate === "died" && moment.outcomes[0].after === 1.2 &&
      moment.outcomes[0].by === E2 && moment.outcomes[0].whileBlind === true && moment.costly
  );
  check("mate blind 1 s (turned away) → no team_flash, still counted", tfs(run(21, blind(1))) === 0 && run(21, blind(1)).teamFlashes === 1);
  check("mate 2.2 s but the enemy 4 s → worth it, no team_flash", tfs(run(22, blind(2.2, 4))) === 0);
  check("mate 3.2 s, enemy only 1 s → team_flash", tfs(run(22, blind(3.2, 1))) === 1);
  const punished = run(23, blind(1.6), { damages: [hit(23, 31)] });
  check("mate blind 1.6 s and shot while blind → team_flash, costly", punished.moments.some((m) => m.type === "team_flash" && m.costly && m.enemy === E2));
  check("the same, but the enemies lost 4 s → a fair trade", tfs(run(23, blind(1.6, 4), { damages: [hit(23, 31)] })) === 0);
  check("the same hit after the blind wore off → no team_flash", tfs(run(24, blind(1.6), { damages: [hit(24, 32)] })) === 0);
  // Cost: somebody to fight must be in reach.
  const nobody: Layout = (s) => (s >= 30 ? { [C2]: { ...ALONE, flash: 3 } } : {});
  check("mate blind 3 s with no enemy within reach → cost nothing", tfs(run(50, nobody)) === 0);
  check("shot from far while blind → cost him, team_flash", tfs(run(51, nobody, { damages: [hit(51, 31)] })) === 1);
  check("burned by a molotov while blind, no enemy near → not the flash's doing", tfs(run(52, nobody, { damages: [{ ...hit(52, 31), weapon: "inferno" }] })) === 0);
  // Fight already on before the flash: still a flash into a fight, but the death isn't its doing.
  const shotBefore = run(53, blind(3), { damages: [hit(53, 29.6), hit(53, 30.2)], kills: [death(53, 30.2)] }).moments.find((m) => m.type === "team_flash");
  check(
    "mate already under fire, dead 0.2 s after the flash → reported without blaming the death on it",
    shotBefore != null && !shotBefore.costly && shotBefore.enemy === undefined && shotBefore.outcomes?.[0].inFight === true && shotBefore.outcomes[0].fate === undefined
  );
  // Foresight: what the thrower could see when the flash left his hand (1.7 s earlier).
  const turned = (still: boolean): Layout => (s) => ({ [E1]: NEAR, [C2]: { ...ALONE, yaw: s >= 29 ? 0 : 180, still, flash: s >= 30 ? 3 : 0 } });
  check("mate stood looking away at the throw, turned into it later → not the thrower's mistake", tfs(run(54, turned(true))) === 0);
  check("mate was already running at the spot → the thrower could see it", tfs(run(55, turned(false))) === 1);
  // Own flash: a support throw from the back vs running into it.
  const selfBlind = (x: number): Layout => (s) => ({ [E1]: NEAR, [P]: { x, y: 0, flash: s >= 30 ? 3.5 : 0 }, [C2]: { x: -900, y: 0 } });
  check("thrower blind 3.5 s far from his own flash, untouched → support throw, no team_flash", tfs(run(56, selfBlind(-450))) === 0);
  check("thrower ran into his own flash with an enemy near → team_flash", tfs(run(57, selfBlind(300))) === 1);
  check("support throw, but he was shot while blind → team_flash", tfs(run(58, selfBlind(-450), { damages: [{ ...hit(58, 31), victimSteamId: P }] })) === 1);
  // The blinded enemy got killed and the mate came to no harm.
  check("blinded enemy killed while blind, mate unhurt → paid off", tfs(run(59, blind(3, 0.8), { kills: [death(59, 30.5, E1, P)] })) === 0);
  // T fakes A, then plants far away.
  const fake = (planted: { x: number; y: number }) =>
    analyzeUtility({
      tickRate: TR,
      rounds: [round(60, (s) => ({ [C2]: NEAR, [E2]: { x: 200, y: 0, flash: s >= 30 ? 3 : 0 }, [E1]: { x: 0, y: 0 } }))],
      detonations: [{ ...det(60, 30, "FLASH", { x: 400, y: 0, z: 0 }), throwerSteamId: E1 }],
      throws: [], damages: [], kills: [],
      plants: [{ roundNumber: 60, tick: at(60, 42), ...planted }],
    }).find((r) => r.steamId === E1)!;
  check("flash on A, bomb planted 3000 u away 12 s later → a fake, no team_flash", tfs(fake({ x: 3400, y: 0 })) === 0);
  check("bomb planted right there → an execute, team_flash", tfs(fake({ x: 600, y: 0 })) === 1);
  // Second flash at 31 s on a mate with 2 s of blindness left: the game stores max(left, new) = 2 s.
  const again: Layout = (s) => (s >= 31 ? { [E1]: NEAR, [C2]: { ...ALONE, flash: 2.05 } } : { [E1]: NEAR, [C2]: { ...ALONE, flash: s >= 30 ? 3 : 0 } });
  check("flash on an already blind mate that adds nothing → only the first is a mistake", tfs(run(25, again, {}, [30, 31])) === 1);
  const longer: Layout = (s) => (s >= 31 ? { [E1]: NEAR, [C2]: { ...ALONE, flash: 4 } } : { [E1]: NEAR, [C2]: { ...ALONE, flash: s >= 30 ? 3 : 0 } });
  const both = run(26, longer, {}, [30, 31]).moments.filter((m) => m.type === "team_flash");
  check("one that adds 2 s is, and only those 2 s are its doing", both.length === 2 && both[1].value === 2);
  const won: Layout = (s) => ({ ...(s >= 30 ? { [C2]: { ...ALONE, flash: 3 } } : {}), [E1]: { ...FAR, alive: s < 25 }, [E2]: { ...FAR, alive: s < 25 } });
  check("no enemy alive → no team_flash", tfs(run(27, won)) === 0);
  // Kills of a restarted attempt of the same round: the frames say who is alive now.
  check("a kill from a restarted attempt does not hide a mistake", tfs(run(28, blind(3), { kills: [death(28, 2, E1, C2), death(28, 2, E2, C2)] })) === 1);
}

// ─── 6. HE and molotov ───────────────────────────────────

check("molotov damage counted, no finding", me.molotovs === 1 && me.molotovDamage === 30 && moments("molotov_no_effect").length === 0);
check("two HEs, both 0 enemy damage → he_no_effect ×2", me.hes === 2 && me.heDamage === 0 && moments("he_no_effect").length === 2);
check("HE into the teammate → nade_team_damage 40", moments("nade_team_damage").some((m) => m.value === 40) && me.nadeTeamDamage === 40);
{
  // Two molotovs of one thrower with overlapping burn windows: each damage row counts for one grenade only.
  const two = analyzeUtility({
    tickRate: TR,
    rounds: [round(10, () => ({}))],
    detonations: [det(10, 20, "MOLOTOV"), det(10, 23, "MOLOTOV")],
    throws: [],
    damages: [
      { tick: at(10, 21), roundNumber: 10, attackerSteamId: P, victimSteamId: E1, weapon: "inferno", dmgHealth: 18 },
      { tick: at(10, 25), roundNumber: 10, attackerSteamId: P, victimSteamId: E1, weapon: "inferno", dmgHealth: 12 },
    ],
    kills: [],
    plants: [],
  }).find((r) => r.steamId === P)!;
  check(
    "overlapping molotovs: damage counted once (30), both had an effect",
    two.molotovs === 2 && two.molotovDamage === 30 && !two.moments.some((m) => m.type === "molotov_no_effect")
  );
}

{
  // 40 HP into a mate: a mistake while an enemy lives, not when the same HE ended the round.
  const he = (n: number, killsLast: boolean) =>
    analyzeUtility({
      tickRate: TR,
      rounds: [round(n, () => ({ [E2]: { ...FAR, alive: false } }))],
      detonations: [det(n, 30, "HE", { x: 200, y: 0, z: 0 })],
      throws: [],
      damages: [
        { tick: at(n, 30), roundNumber: n, attackerSteamId: P, victimSteamId: C2, weapon: "hegrenade", dmgHealth: 40 },
        ...(killsLast ? [{ tick: at(n, 30), roundNumber: n, attackerSteamId: P, victimSteamId: E1, weapon: "hegrenade", dmgHealth: 80 }] : []),
      ],
      kills: killsLast
        ? [{ tick: at(n, 30), roundNumber: n, attackerSteamId: P, victimSteamId: E1, victimInventory: null }]
        : [{ tick: at(n, 31), roundNumber: n, attackerSteamId: E1, victimSteamId: C2, victimInventory: null }],
      plants: [],
    }).find((r) => r.steamId === P)!;
  const bad = he(30, false).moments.find((m) => m.type === "nade_team_damage");
  check("HE into a mate, enemy alive → nade_team_damage, mate died 1 s later", bad?.value === 40 && bad.outcomes?.[0].fate === "died" && bad.outcomes[0].after === 1);
  const won = he(31, true);
  check("the same HE killed the last enemy → no moment, HP still counted", !won.moments.some((m) => m.type === "nade_team_damage") && won.nadeTeamDamage === 40);
}

// ─── 7. Death with utility ───────────────────────────────

const dwu = moments("death_with_utility");
check("death with smoke+flash+molotov → death_with_utility $900", dwu.length === 1 && dwu[0].value === 900 && dwu[0].enemy === E1);
const e2 = result.find((r) => r.steamId === E2)!;
check("early death counted, not blamed", e2.deaths === 1 && e2.deathsWithUtility === 1 && e2.unusedUtilityValue === 500 && e2.moments.length === 0);
check("unknown inventory not counted", (result.find((r) => r.steamId === C2)?.deaths ?? 0) === 0);

{
  const THREE = ["Smoke Grenade", "Flashbang", "Molotov"];
  const KILLER = { x: 1000, y: 0 };
  // C2 sees E1 at 30–32 s; P sees him from 39 s and dies to him at 40 s.
  const seen = (s: number) => (s >= 30 && s < 32 ? [C2] : s >= 39 ? [P] : []);
  const known: Layout = (s) => ({ [E1]: { ...KILLER, spottedBy: seen(s) }, [C2]: { x: 200, y: 2000 } });
  type Over = { s?: number; endS?: number; spotting?: boolean; layout?: Layout; dets?: UtilityInput["detonations"]; throwS?: number; damages?: UtilityInput["damages"] };
  const die = (n: number, items: string[], thrown: boolean, over: Over = {}) => {
    const r = round(n, over.layout ?? known);
    if (over.endS != null) r.endTick = at(n, over.endS);
    if (over.spotting === false) for (const f of r.frames) for (const p of f.players) p.spottedBy = undefined;
    return analyzeUtility({
      tickRate: TR,
      rounds: [r],
      detonations: over.dets ?? [],
      throws: thrown ? [throwOf(n, over.throwS ?? 10, "weapon_hegrenade")] : [],
      damages: over.damages ?? [],
      kills: [{ tick: at(n, over.s ?? 40), roundNumber: n, attackerSteamId: E1, victimSteamId: P, victimInventory: items }],
      plants: [],
    }).find((x) => x.steamId === P)!;
  };
  const moment = (p: ReturnType<typeof die>) => p.moments.find((m) => m.type === "death_with_utility");
  const counted = (p: ReturnType<typeof die>) => !moment(p) && p.deathsWithUtility === 1 && p.unusedUtilityValue === 900;
  const bad = moment(die(40, THREE, true));
  check("3 grenades left, 1 thrown, enemy known and time to throw → mistake", bad?.thrown === 1);
  check("the chance is named: 9 s to throw, enemy last known 8 s before, where he was", bad?.chanceSec === 9 && bad.knownBefore === 8 && bad.knownAt?.x === KILLER.x);
  check("last calm stretch: 39 s long, ended 1 s before the death", bad?.calmBefore === 1 && bad.calmLasted === 39);
  check("2 left, none thrown all round → mistake", moment(die(41, THREE.slice(0, 2), false))?.thrown === 0);
  const used = die(42, THREE.slice(0, 2), true);
  check("2 left after using one → normal, still counted", !moment(used) && used.deathsWithUtility === 1 && used.unusedUtilityValue === 500);
  check("exit frag after the round is decided → no moment, still counted", counted(die(43, THREE, false, { endS: 39 })));
  check("no spotting data → can't tell, no moment", counted(die(45, THREE, false, { spotting: false })));
  // Nobody knew.
  check("nobody saw the killer before → no moment", counted(die(44, THREE, false, { layout: (s) => ({ [E1]: { ...KILLER, spottedBy: s >= 39 ? [P] : [] }, [C2]: { x: 200, y: 2000 } }) })));
  check("the enemy was known somewhere else → no moment", counted(die(46, THREE, false, { layout: (s) => ({ [E1]: { x: s < 33 ? 2200 : 1000, y: 0, spottedBy: seen(s) } }) })));
  const hitMate = [{ tick: at(47, 31), roundNumber: 47, attackerSteamId: E1, victimSteamId: C2, weapon: "ak47", dmgHealth: 40 }];
  const unseen: Layout = () => ({ [E1]: KILLER, [C2]: { x: 200, y: 2000 } });
  check("he had shot a mate from there → known, mistake", moment(die(47, THREE, false, { layout: unseen, damages: hitMate }))?.knownBefore === 9);
  // No time.
  check("contact from 34 s on, seen first at 32 s → no 3 s to throw", counted(die(48, THREE, false, { layout: (s) => ({ [E1]: { ...KILLER, spottedBy: s >= 34 ? [P] : s >= 32 ? [C2] : [] } }) })));
  check("enemy known only at arm's length → nothing to throw at", counted(die(49, THREE, false, { layout: (s) => ({ [E1]: { x: 150, y: 0, spottedBy: seen(s) }, [C2]: { x: 200, y: 2000 } }) })));
  // Grenades were already going in.
  const mateFlash = (n: number, pos: { x: number; y: number; z: number }) => ({ dets: [{ ...det(n, 38, "FLASH", pos), throwerSteamId: C2 }] });
  check("a mate's flash on that spot 2 s before → common entry, no moment", counted(die(61, THREE, false, mateFlash(61, { x: 900, y: 0, z: 0 }))));
  check("a mate's flash on the other side of the map → still a mistake", moment(die(62, THREE, false, mateFlash(62, { x: 900, y: 4000, z: 0 }))) != null);
  check("he threw one himself 4 s before → no moment", counted(die(63, THREE, true, { throwS: 36 })));
  check("died with a grenade in hand → was about to throw, no moment", counted(die(64, THREE, false, { layout: (s) => ({ ...known(s), [P]: { x: 0, y: 0, weapon: s >= 38 ? "Flashbang" : "AK-47" } }) })));
  // Big lead: P, C2 and two more against E1.
  const lead = (extra: number): Layout => (s) => ({ ...known(s), [E2]: { ...FAR, alive: false }, ...Object.fromEntries(["C3", "C4"].slice(0, extra).map((id) => [id, { x: 0, y: 3000 }])) });
  check("4 v 1 → keeping the grenades is fine", counted(die(65, THREE, false, { layout: lead(2) })));
  check("3 v 1 → a mistake", moment(die(66, THREE, false, { layout: lead(1) })) != null);
}

// ─── Findings from the moments ───────────────────────────

const findings = detectFindings({ includeHidden: true, mechanics: [], aim: [], utility: [{ steamId: P, moments: me.moments, throws: me.throws }], utilityContext: { placeOf: (p) => (Math.hypot(p.x - A_MAIN.x, p.y - A_MAIN.y) < 400 ? "A Main" : null) } });
const f1 = findings.find((f) => f.type === "smoke_early" && f.roundNumber === 1);
check(
  "Finding: „smoke na A Main o 1:45 jako CT” with advice",
  f1 != null && f1.category === "utility" && f1.detail.includes("A Main") && f1.detail.includes("1:45") &&
    f1.detail.includes("CT") && f1.advice.length > 30 && f1.severity === "medium"
);
check("Finding: faded-before-enemy smoke is high", findings.some((f) => f.type === "smoke_early" && f.roundNumber === 2 && f.severity === "high" && f.targetSteamId === E1));
check("Finding: team flash punished is high", findings.some((f) => f.type === "team_flash" && f.severity === "high"));
check("every utility finding has a catalog type, round, tick, advice", findings.every((f) => f.type in FINDING_TYPES && f.roundNumber > 0 && f.tick > 0 && f.advice.length > 20));

// ─── 8. Throws and lineups ───────────────────────────────

{
  const P2 = "p2";
  const t = (tick: number, weapon: string, steamId = P) => ({ tick, weapon, steamId });
  const d = (tick: number, type: "FLASH" | "MOLOTOV" | "SMOKE", throwerSteamId = P) => ({ tick, type, throwerSteamId });
  const [f1, f2, f3, m1] = [t(100, "weapon_flashbang"), t(150, "weapon_flashbang"), t(100, "weapon_flashbang", P2), t(1000, "weapon_incgrenade")];
  const [d1, d2, d3, dm, lone] = [d(205, "FLASH"), d(255, "FLASH"), d(206, "FLASH", P2), d(3000, "MOLOTOV"), d(500, "SMOKE")];
  const m2 = t(2900, "molotov");
  const links = linkThrows([m2, m1, f3, f2, f1], [d2, dm, d1, d3, lone], 64);
  check("two flashes in the air: first thrown goes off first", links.get(d1) === f1 && links.get(d2) === f2 && links.get(d3) === f3);
  check("a molotov that never burned isn't linked to the next fire", links.get(dm) === m2);
  check("a detonation without a throw stays unlinked", !links.has(lone) && links.size === 4);
}
check("throws linked to detonations", me.throws.length === 7 && me.throws.every((t) => t.detTick >= t.throwTick));
check("jump throw recognised", me.throws.find((t) => t.roundNumber === 4)?.technique === "jump");
const smokeThrow = me.throws.find((t) => t.roundNumber === 1)!;
const base: LineupThrow[] = ["m1", "m2", "m3"].flatMap((matchId, i) => [
  { ...smokeThrow, matchId, steamId: `p${i}`, x: smokeThrow.x + i * 3, yaw: smokeThrow.yaw + i * 0.2, speed: 0 },
]);
const lineups = buildLineups(base, (p) => (Math.hypot(p.x - A_MAIN.x, p.y - A_MAIN.y) < 400 ? "A Main" : "CT Spawn"));
check("3 throws from 3 matches → one lineup", lineups.length === 1 && lineups[0].samples === 3 && lineups[0].matches === 3);
check("lineup named from callouts", lineups[0].landPlace === "A Main" && lineups[0].throwPlace === "CT Spawn");
check("too few matches → no lineup", buildLineups(base.map((t) => ({ ...t, matchId: "m1" }))).length === 0);
check("the same throw is recognised as the lineup", matchLineup(smokeThrow, lineups) != null && suggestLineup(smokeThrow, lineups) == null);
const missed = { ...smokeThrow, x: 900, y: -700, yaw: 60, land: { x: A_MAIN.x + 180, y: 60, z: 0 } };
const hint = suggestLineup(missed, lineups);
check("eyeballed smoke 190 u off → lineup hint", hint != null && hint.offBy >= 180 && hint.offBy <= 200);
check("setpos command", /^setpos -?\d+\.\d{2} -?\d+\.\d{2} -?\d+\.\d{2};setang -?\d+\.\d{2} -?\d+\.\d{2} 0$/.test(setposCommand(lineups[0])));
const hintFindings = fromUtility([{ steamId: P, moments: [], throws: [missed] }], { lineups });
check("lineup_miss Finding carries setpos in the advice", hintFindings.length === 1 && hintFindings[0].type === "lineup_miss" && hintFindings[0].advice.includes("setpos"));

// ─── 9. Callouts ─────────────────────────────────────────

const cells = aggregatePlaces([
  { x: 2000, y: 10, z: 0, place: "LongA" },
  { x: 2010, y: 20, z: 0, place: "LongA" },
  { x: 2020, y: 30, z: 0, place: "BombsiteA" },
  { x: 0, y: 0, z: 0, place: "" },
]);
check("aggregation per cell and name, empty names dropped", cells.length === 2 && cells.find((c) => c.place === "LongA")?.count === 2);
const lookup = placeLookup(cells);
check("lookup picks the most common name", lookup({ x: 2005, y: 5, z: 10 }) === "Long A");
check("lookup falls back to neighbouring cells", lookup({ x: 2130, y: 5, z: 0 }) === "Long A");
check("lookup far away → null", lookup({ x: -3000, y: -3000, z: 0 }) === null);
check(
  "callouts humanised",
  humanizePlace("TopofMid") === "Top of Mid" && humanizePlace("CTSpawn") === "CT Spawn" &&
    humanizePlace("BombsiteA") === "Bombsite A" && humanizePlace("TSpawn") === "T Spawn"
);

// ─── 10. Report metrics ──────────────────────────────────

const metrics = allPlayerMetrics(null, null, null, { ...me, smokes: 10, smokesVoid: 5, flashes: 6, flashEnemySec: 3, flashTeamSec: 6 });
const m = (k: string) => metrics.find((x) => x.key === k);
check("smoke metric: 50% wasted → bad", m("smoke_wasted")?.value === 50 && m("smoke_wasted")?.status === "bad");
check("flash blind metric: 0.5 s per flash → bad", m("flash_blind")?.value === 0.5 && m("flash_blind")?.status === "bad");
check("team flash metric: 1 s per flash is a fact, the verdict belongs to the moments", m("team_flash")?.value === 1 && m("team_flash")?.status === "none");
check("HE metric with 2 HEs → not judged (too few)", m("he_damage")?.status === "none");
const report = buildReport(findings, metrics);
check("report has a utility category with issues", (report.byCategory.find((c) => c.category.key === "utility")?.issues.length ?? 0) > 0);
check("unused-utility metric only with inventory data", allPlayerMetrics(null, null, null, { ...me, inventoryData: false }).every((x) => x.key !== "unused_utility"));

// ─────────────────────────────────────────────────────────

let failed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? "✓" : "✗"} ${label}`);
  if (!ok) failed++;
}
console.log(`\n${checks.length - failed}/${checks.length} checks passed`);
if (failed > 0) process.exit(1);
