/**
 * Regression test for role detection and "play like a pro" (S24).
 * Run: npm run test:roles
 *
 * 1. a synthetic 16-round match: entry, lurk, AWP and support on T, anchors,
 *    AWP and support on CT, both teams, sides swapped at halftime,
 * 2. the match role from the side roles,
 * 3. role thresholds inside one team (assignTeamRoles),
 * 4. norm samples carry the roles and profiles; pro samples feed "pro/<role>",
 * 5. role norms, role comparisons and advice, profile medians, callouts,
 * 6. every role has PL/EN name, description, tips and advice per key metric,
 * 7. S31: bombsite zones, positions per round (callout, path, isolation,
 *    rotation), activity, the CT roles rotator and mid, and roles corrected
 *    by hand (per match, usual role, detected),
 * 8. "Ty vs pro": which pool names the comparison, tolerance and order of the
 *    differences, bars, positions per callout, no reference estimates.
 *
 * No demo file or database required — everything here is pure.
 */
import type { TacticsFrame, TacticsInput, TacticsKill, TacticsRound } from "@/lib/analysis/tactics";
import { buildNormSamples } from "@/lib/norms/build";
import { aggregateNorms, isRolePool, METRIC_DIRECTION, MIN_NORM_N, MIN_ROLE_VERDICT_N, MIN_VERDICT_N, NormTable, rolePool, roleNorm, type NormRow, type NormSampleInput } from "@/lib/norms/norms";
import { anchorSite, assignTeamRoles, detectRoles, matchRole, ROLES, SIDE_ROLES, type Role, type SideProfile } from "@/lib/roles/roles";
import { mergeSites, siteCentresFromCells, siteCentresFromPlants, siteOfPlace, zoneOf } from "@/lib/analysis/sites";
import {
  asRoleDefaults,
  effectiveRoles,
  isSideRole,
  MAX_ROLE_DEFAULTS,
  resolve,
  roleOfRound,
  updateRoleDefaults,
} from "@/lib/roles/effective";
import {
  asProfile,
  compareRoleMetrics,
  profileValues,
  PROFILE_FIELDS,
  ROLE_METRICS,
  ROLE_TIP_COUNT,
  ROLE_TONE,
  roleAdvice,
  roleCounts,
  spotPlaces,
  activityNoteKey,
  activityOf,
  sidePositions,
} from "@/lib/roles/view";
import {
  diffBars,
  levelScore,
  withoutVerdicts,
  listedMetrics,
  mainPool,
  medianProfile,
  MIN_JUDGED_MATCHES,
  MIN_VS_MATCHES,
  normsPanels,
  poolOnMap,
  poolSample,
  profileNorms,
  roundAxis,
  spotAreas,
  spotSet,
  spreadOf,
  topDifferences,
  vsNorm,
  vsRow,
  type Medians,
  type Spot,
} from "@/lib/roles/vs-pro";
import { formatProfileValue } from "@/lib/roles/view";
import { isPanelId } from "@/lib/studio/panels";
import { pl } from "@/lib/i18n/messages/pl";
import { en } from "@/lib/i18n/messages/en";

const checks: [string, boolean][] = [];
const check = (label: string, ok: boolean) => checks.push([label, ok]);

// ─── 1. Synthetic match ──────────────────────────────────

const TICK = 64;
type Side = "CT" | "T";
const A = ["a1", "a2", "a3", "a4", "a5"]; // finishes on CT → T in rounds 1–12
const B = ["b1", "b2", "b3", "b4", "b5"];
const ROUNDS = 16;
const sideOfTeam = (team: "A" | "B", round: number): Side => (round <= 12 ? (team === "A" ? "T" : "CT") : team === "A" ? "CT" : "T");

// Positions by index in the team, per side.
const T_POS = [
  [500, 500],
  [-2600, 2600],
  [450, 450],
  [400, 500],
  [500, 400],
];
const CT_POS = [
  [1000, 1000], // site A
  [-1000, -1000], // site B
  [0, 0],
  [60, 0],
  [0, 60],
];

const rounds: TacticsRound[] = [];
const kills: TacticsKill[] = [];
const damages: TacticsInput["damages"] = [];
const bombs: TacticsInput["bombs"] = [];
for (let n = 1; n <= ROUNDS; n++) {
  const start = n * 10000;
  const freezeEnd = start + 15 * TICK;
  const end = start + 70 * TICK;
  const tTeam = sideOfTeam("A", n) === "T" ? A : B;
  const ctTeam = tTeam === A ? B : A;
  const k = (s: number) => freezeEnd + s * TICK;
  const kill = (attacker: string, victim: string, tick: number, weapon: string) =>
    kills.push({
      tick, roundNumber: n, attackerSteamId: attacker, victimSteamId: victim, weapon,
      attackerPosX: 0, attackerPosY: 0, attackerPosZ: 0, victimPosX: 0, victimPosY: 0, victimPosZ: 0,
    });
  damages.push({ tick: k(10), roundNumber: n, attackerSteamId: tTeam[0], victimSteamId: ctTeam[2] });
  kill(tTeam[4], ctTeam[3], k(12), "awp");
  kill(ctTeam[2], tTeam[2], k(13), "awp");
  kill(tTeam[0], ctTeam[4], k(14), "ak47");
  if (n % 4 === 0) bombs.push({ tick: k(30), roundNumber: n, type: "PLANTED", playerSteamId: tTeam[0], posX: 1000, posY: 1000, posZ: 0, site: "A" });
  if (n % 4 === 2) bombs.push({ tick: k(30), roundNumber: n, type: "PLANTED", playerSteamId: tTeam[0], posX: -1000, posY: -1000, posZ: 0, site: "B" });

  const deathAt = new Map(kills.filter((x) => x.roundNumber === n).map((x) => [x.victimSteamId, x.tick]));
  const frames: TacticsFrame[] = [];
  for (let tick = start; tick <= end; tick += 32) {
    const moving = tick >= freezeEnd;
    frames.push({
      tick,
      players: [
        ...tTeam.map((id, i) => ({ id, side: "T" as Side, pos: T_POS[i] })),
        ...ctTeam.map((id, i) => ({ id, side: "CT" as Side, pos: CT_POS[i] })),
      ].map(({ id, side, pos }) => ({
        steamId: id, team: side, x: pos[0], y: pos[1], z: 0,
        velX: moving ? 100 : 0, velY: 0, isAlive: (deathAt.get(id) ?? Infinity) > tick,
      })),
    });
  }
  rounds.push({ number: n, startTick: start, endTick: end, winner: "T", winReason: "ELIMINATION", ctScore: 0, tScore: n, frames });
}

const tactics: TacticsInput = {
  tickRate: TICK,
  rounds,
  kills,
  damages,
  bombs,
  economy: [],
  players: [...A.map((id) => ({ steamId: id, name: id, team: "CT" as Side })), ...B.map((id) => ({ steamId: id, name: id, team: "T" as Side }))],
};

const roles = new Map(detectRoles(tactics).map((r) => [r.steamId, r]));
const sideRole = (id: string, side: Side) => roles.get(id)?.sides[side]?.role ?? null;

check("entry on T: first of the team into contact", sideRole("a1", "T") === "entry" && sideRole("b1", "T") === "entry");
check("lurk on T: far from the team", sideRole("a2", "T") === "lurk" && sideRole("b2", "T") === "lurk");
check("AWP on T: most kills with the AWP", sideRole("a5", "T") === "awp" && sideRole("b5", "T") === "awp");
check("the rest of T is support", sideRole("a3", "T") === "support" && sideRole("a4", "T") === "support");
check("anchors on CT: set up on the bombsites", sideRole("b1", "CT") === "anchor" && sideRole("b2", "CT") === "anchor");
check("AWP on CT", sideRole("b3", "CT") === "awp" && sideRole("a3", "CT") === "awp");
check("mid CTs are support", sideRole("b4", "CT") === "support" && sideRole("b5", "CT") === "support");
check("sides swap at halftime (A was T in 12 rounds)", roles.get("a1")?.sides.T?.profile.rounds === 12 && roles.get("a1")?.sides.CT?.profile.rounds === 4);

const a1T = roles.get("a1")!.sides.T!.profile;
check("entry's first contact 10 s after freeze end", a1T.contactTimeS === 10 && a1T.firstContacts === 12);
check("setup spots: one per round, on the grid", a1T.spotRounds === 12 && a1T.spots.length === 12 && a1T.spots[0][0] === 496);
check("lurk spacing is measured", (roles.get("a2")!.sides.T!.profile.teamDistance ?? 0) > 3000);
check("victim's death time", roles.get("a3")!.sides.T!.profile.deathTimeS === 13);
check("AWP kills counted", roles.get("a5")!.sides.T!.profile.awpKills === 12 && roles.get("a5")!.sides.T!.profile.kills === 12);
check("anchors' site rounds from the plants", roles.get("b1")!.sides.CT!.profile.siteRounds === 12);

// Exit frags after the round end (savers hunted) count for neither AWP kills nor first contact.
{
  const exit: TacticsKill[] = rounds.map((r) => ({
    tick: r.endTick + 2 * TICK, roundNumber: r.number, attackerSteamId: "a3", victimSteamId: r.number <= 12 ? "b1" : "a1", weapon: "awp",
    attackerPosX: 0, attackerPosY: 0, attackerPosZ: 0, victimPosX: 0, victimPosY: 0, victimPosZ: 0,
  }));
  const withExit = new Map(detectRoles({ ...tactics, kills: [...kills, ...exit] }).map((r) => [r.steamId, r]));
  const a3T = withExit.get("a3")!.sides.T!.profile;
  const baseA3T = roles.get("a3")!.sides.T!.profile;
  check("kills after the round end are ignored (AWP kills, kills, contact)",
    a3T.awpKills === 0 && a3T.kills === baseA3T.kills && a3T.contactRounds === baseA3T.contactRounds &&
    withExit.get("a3")!.sides.T!.role === "support");
}

// Callouts take priority over plant centres for "on a site".
const named = detectRoles(
  { ...tactics, bombs: [] },
  { placeOf: (p) => (p.x === 0 && p.y === 0 ? "BombsiteA" : "Mid") }
);
const namedRole = (id: string) => named.find((r) => r.steamId === id)?.sides.CT?.role;
check("callout 'Bombsite' marks the anchor without plants", namedRole("b3") === "awp" && namedRole("b4") === "support");
check("a mid callout makes the CT a mid player (S31)", namedRole("b1") === "mid");

// ─── 2. Match role ───────────────────────────────────────

check("match role: entry", roles.get("a1")?.role === "entry");
check("match role: lurk beats CT anchor", roles.get("a2")?.role === "lurk");
check("match role: AWP on either side wins", roles.get("a3")?.role === "awp" && roles.get("a5")?.role === "awp");
check("match role: anchor when T is support", matchRole({ T: { role: "support", profile: a1T }, CT: { role: "anchor", profile: a1T } }) === "anchor");
check("match role: support", roles.get("a4")?.role === "support");
check("match role: null without sides", matchRole({}) === null);

// ─── 3. Thresholds inside one team ───────────────────────

const prof = (p: Partial<SideProfile>): SideProfile => ({
  side: "T", rounds: 12, kills: 10, awpKills: 0, firstContacts: 0, contactTimeS: 20, deathTimeS: 30,
  teamDistance: 500, spotRounds: 10, siteRounds: 0, spots: [], ...p,
});
const team = assignTeamRoles("T", [
  { id: "x1", prof: prof({ awpKills: 2, kills: 3 }) },
  { id: "x2", prof: prof({ firstContacts: 2 }) },
  { id: "x3", prof: prof({ teamDistance: 1100 }) },
]);
check("no AWPer below the kill minimum", team.get("x1") === "support");
check("no entry below the contact share", team.get("x2") === "support");
check("no lurk below the distance", team.get("x3") === "support");
const ct = assignTeamRoles("CT", [
  { id: "y1", prof: prof({ side: "CT", siteRounds: 5, spotRounds: 10 }) },
  { id: "y2", prof: prof({ side: "CT", siteRounds: 4, spotRounds: 10 }) },
  { id: "y3", prof: prof({ side: "CT", awpKills: 6, kills: 8, siteRounds: 10 }) },
]);
check("anchor at half of the rounds on site", ct.get("y1") === "anchor" && ct.get("y2") === "support");
check("AWP before anchor", ct.get("y3") === "awp");
const twoAwps = assignTeamRoles("T", [
  { id: "z1", prof: prof({ awpKills: 4, kills: 10 }) },
  { id: "z2", prof: prof({ awpKills: 6, kills: 8 }) },
]);
check("one AWPer per team: the higher share", twoAwps.get("z2") === "awp" && twoAwps.get("z1") === "support");

// ─── 4. Norm samples ─────────────────────────────────────

const built = buildNormSamples({
  map: "de_mirage",
  pro: true,
  players: tactics.players.map((p) => ({ steamId: p.steamId, team: p.team, rank: null })),
  mechanics: null,
  aim: null,
  tactics,
  utility: null,
});
const sample = (id: string, side: string) => built.find((s) => s.steamId === id && s.side === side);
check("'all' sample carries the match role, no profile", sample("a1", "all")?.role === "entry" && sample("a1", "all")?.profile === null);
check("side samples carry the side role and profile", sample("a1", "T")?.role === "entry" && sample("a1", "CT")?.role === "anchor" && sample("a1", "T")?.profile?.rounds === 12);
check("stored profile reads back", asProfile(JSON.parse(JSON.stringify(sample("a1", "T")!.profile))) !== null && asProfile({ side: "X" }) === null);

const pool: NormSampleInput[] = [];
for (let i = 0; i < 80; i++) {
  const n = i % 10;
  pool.push({ map: "de_mirage", side: "all", pro: true, rank: null, role: "entry", metrics: { "opening@all": [60 + n, 20] } });
  pool.push({ map: "de_mirage", side: "all", pro: true, rank: null, role: "support", metrics: { "opening@all": [30 + n, 20] } });
  pool.push({ map: "de_mirage", side: "all", pro: false, rank: null, role: "entry", metrics: { "opening@all": [40, 20] } });
}
const rows = aggregateNorms(pool);
const cell = (p: string) => rows.find((r) => r.pool === p && r.map === "de_mirage" && r.metric === "opening");
check("pro samples feed the role pool", cell(rolePool("entry"))?.n === 80 && cell(rolePool("entry"))?.p50 === 64.5);
check("…and still the whole pro pool", cell("pro")?.n === 160);
check("players' roles make no role pool", !rows.some((r) => r.pool === "all/entry") && cell("all")?.n === 80);
check("role pools are recognisable", isRolePool(rolePool("awp")) && !isRolePool("pro") && !isRolePool("faceit:7"));

// ─── 5. Role norms and comparisons ───────────────────────

const table = new NormTable(rows);
check("roleNorm reads the role pool", roleNorm(table, "entry", "opening", { map: "de_mirage" })?.p50 === 64.5);
check("roleNorm is null without samples", roleNorm(table, "lurk", "opening", { map: "de_mirage" }) === null);
const cmps = compareRoleMetrics("entry", { "opening@all": [40, 20], "traded_deaths@all": [10, 20] }, table, { map: "de_mirage" });
const opening = cmps.find((c) => c.metric === "opening")!;
check("comparison uses the role norm and its verdict", opening.roleSpecific && opening.verdict === "worse" && opening.value === 40);
const traded = cmps.find((c) => c.metric === "traded_deaths")!;
check("no role samples and no pro samples → no norm, no verdict", !traded.roleSpecific && traded.norm === null && traded.verdict === null);
check("advice lists the worse metrics, role order kept", roleAdvice(cmps).map((c) => c.metric)[0] === "opening");
const median = compareRoleMetrics("entry", { "opening@all": { value: 70 } }, table, { map: "de_mirage" }).find((c) => c.metric === "opening")!;
check("medians compare too", median.value === 70 && median.verdict === "better");

const values = profileValues(a1T);
check("profile values: first contact share and AWP share", values.firstContact === 100 && values.awpShare === 0);
const perMatch = (...profiles: SideProfile[]) => profiles.map((profile, i) => ({ match: `m${i}`, profile }));
const med = medianProfile(perMatch(...[10, 20, 60, null].map((contactTimeS) => prof({ contactTimeS }))));
check("profile median skips missing values", med.contactTime === 20 && med.teamDistance === 500);
check("profile median needs three matches, per value", medianProfile(perMatch(prof({ contactTimeS: 10 }), prof({ contactTimeS: 20 }), prof({ contactTimeS: null }))).contactTime === null);
check("bombsite share is a CT number", profileValues(prof({ side: "T", siteRounds: 0, spotRounds: 10 })).siteShare === null &&
  profileValues(prof({ side: "CT", siteRounds: 5, spotRounds: 10 })).siteShare === 50);
const bothSides = [0, 1, 2].flatMap((i) => [
  { match: `m${i}`, profile: prof({ side: "T", rounds: 10, firstContacts: 0, contactTimeS: 10, spotRounds: 10, siteRounds: 0 }) },
  { match: `m${i}`, profile: prof({ side: "CT", rounds: 30, firstContacts: 20, contactTimeS: 30, spotRounds: 10, siteRounds: 6 }) },
]);
const merged = medianProfile(bothSides);
check("T and CT of a match are one result: shares summed, times weighted by rounds", merged.firstContact === 50 && merged.contactTime === 25 && merged.siteShare === 60);
check("two matches stay two, however many sides", medianProfile(bothSides.slice(0, 4)).contactTime === null);
check("profile median of nothing is empty", medianProfile([]).deathTime === null);
const spots = spotPlaces(
  [[0, 0, 0], [0, 0, 0], [10, 10, 0], [5000, 0, 0]],
  (p) => (p.x > 1000 ? null : p.x === 0 ? "Jungle" : "Connector")
);
check("callouts by share", spots[0].place === "Jungle" && spots[0].share === 50 && spots.length === 2);
check("no callouts without a lookup", spotPlaces([[0, 0, 0]], null).length === 0);
check("role counts, most common first", roleCounts(["entry", null, "awp", "entry"])[0].role === "entry" && roleCounts([]).length === 0);

// ─── 6. Copy and catalog ─────────────────────────────────

check("every role metric has a direction", ROLES.every((r) => ROLE_METRICS[r].every((m) => m.metric in METRIC_DIRECTION)));
const has = (dict: typeof pl | typeof en, role: Role) => {
  const r = dict.roles as unknown as {
    name: Record<string, string>;
    desc: Record<string, string>;
    tip: Record<string, Record<string, string>>;
    advice: Record<string, Record<string, string>>;
  };
  return (
    !!r.name[role] &&
    !!r.desc[role] &&
    Array.from({ length: ROLE_TIP_COUNT }, (_, i) => r.tip[role]?.[String(i + 1)]).every(Boolean) &&
    ROLE_METRICS[role].every((m) => !!r.advice[role]?.[m.metric])
  );
};
check("PL: name, description, tips and advice per role metric", ROLES.every((r) => has(pl, r)));
check("EN: name, description, tips and advice per role metric", ROLES.every((r) => has(en, r)));
{
  const words = (s: string) => s.trim().split(/\s+/).filter((w) => /[\p{L}\d]/u.test(w)).length;
  const short = (dict: typeof pl | typeof en) => ROLES.every((r) => words(dict.roles.desc[r]) <= 10 && Object.values(dict.roles.tip[r]).every((x) => words(x) <= 10));
  check("role descriptions and tips: at most 10 words, PL and EN", short(pl) && short(en));
}
check("role colours name the side only: T gold, CT blue, both sides neutral",
  SIDE_ROLES.T.filter((r) => !SIDE_ROLES.CT.includes(r)).every((r) => ROLE_TONE[r] === "var(--t-gold)") &&
  SIDE_ROLES.CT.filter((r) => !SIDE_ROLES.T.includes(r)).every((r) => ROLE_TONE[r] === "var(--ct-blue)") &&
  SIDE_ROLES.T.filter((r) => SIDE_ROLES.CT.includes(r)).every((r) => ROLE_TONE[r] === "var(--text-secondary)"));
check("PL/EN label per profile value", PROFILE_FIELDS.every((f) => f.key in pl.roles.profile && f.key in en.roles.profile));

// ─── 7. Positions, activity, rotator / mid, corrections (S31) ──

check("site letter from a callout", siteOfPlace("BombsiteB") === "B" && siteOfPlace("Bombsite A") === "A" && siteOfPlace("Mid") === null);
const cellSites = siteCentresFromCells([
  { cx: 10, cy: 10, cz: 0, place: "BombsiteA", count: 3 },
  { cx: 12, cy: 10, cz: 0, place: "BombsiteA", count: 1 },
  { cx: -10, cy: -10, cz: 0, place: "BombsiteB", count: 2 },
  { cx: 0, cy: 0, cz: 0, place: "TopofMid", count: 9 },
]);
check("site centres from callout cells (sample-weighted)", Math.round(cellSites.A!.x) === 1408 && Math.round(cellSites.B!.x) === -1216);
const plantSites = siteCentresFromPlants(tactics.bombs);
check("site centres from plants", plantSites.A?.x === 1000 && plantSites.B?.y === -1000);
check("callouts win over plants", mergeSites(cellSites, plantSites).A === cellSites.A && mergeSites({}, plantSites).B === plantSites.B);
const S = { A: { x: 1000, y: 1000, z: 0 }, B: { x: -1000, y: -1000, z: 0 } };
check("zone: on a site", zoneOf({ x: 900, y: 1100, z: 0 }, null, S) === "A" && zoneOf({ x: -1100, y: -900, z: 0 }, null, S) === "B");
check("zone: between the sites is mid", zoneOf({ x: 60, y: 0, z: 0 }, null, S) === "mid");
check("zone: a bombsite callout decides", zoneOf({ x: 0, y: 0, z: 0 }, "BombsiteB", S) === "B");
check("zone: unknown without sites", zoneOf({ x: 0, y: 0, z: 0 }, null, {}) === null);
check("zone: one known site tells only that site", zoneOf({ x: 900, y: 900, z: 0 }, null, { A: S.A }) === "A" && zoneOf({ x: -900, y: -900, z: 0 }, null, { A: S.A }) === null);

const posRoles = new Map(detectRoles(tactics, { sites: S, placeOf: (p) => (p.x > 500 ? "BombsiteA" : p.x < -500 ? "BombsiteB" : "TopofMid") }).map((r) => [r.steamId, r]));
const b1CT = posRoles.get("b1")!.sides.CT!.profile;
check("one round spot per round with a spot", b1CT.roundSpots?.length === 12 && b1CT.roundSpots[0].round === 1);
check("round spot: callout and zone", b1CT.roundSpots?.every((r) => r.place === "BombsiteA" && r.zone === "A") === true);
check("round spot: the path keeps the callout once", b1CT.roundSpots?.[0].path.join() === "BombsiteA");
check("A anchor is isolated (nearest alive CT 1400+ away)", b1CT.isolatedRounds === 12 && b1CT.roundSpots?.[0].isolated === true);
check("zones counted", b1CT.zones?.A === 12 && b1CT.zones?.B === 0 && anchorSite(b1CT) === "A" && anchorSite(posRoles.get("b2")!.sides.CT!.profile) === "B");
check("no rotations when standing still", b1CT.rotations === 0);
const a1Tp = posRoles.get("a1")!.sides.T!.profile;
check("activity: contact rounds", a1Tp.contactRounds === 12);
const act = activityOf(a1Tp)!;
check("activity: tempo, first contacts, involvement, quiet rounds", act.tempoS === 10 && act.firstContactShare === 100 && act.contactShare === 100 && act.quietShare === 0);
check("no activity for profiles stored before S31", activityOf({ ...a1Tp, contactRounds: undefined }) === null);
const pos = sidePositions(b1CT)!;
check("positions: top callouts, zone shares, isolation", pos.top[0].place === "BombsiteA" && pos.top[0].share === 100 && pos.zones?.A === 100 && pos.isolatedShare === 100 && pos.site === "A");
check("no positions for profiles stored before S31", sidePositions({ ...b1CT, roundSpots: undefined }) === null);
check("lone anchor: quiet rounds are the job", activityNoteKey("anchor", pos) === "roles.activity.note.anchorIsolated" &&
  activityNoteKey("anchor", { ...pos, isolatedShare: 20 }) === "roles.activity.note.anchor" && activityNoteKey("entry", null) === "roles.activity.note.entry");

// A CT who walks from A to B every round: rotation and the path.
{
  const ids = ["c1", "c2", "c3", "c4", "c5", "t1", "t2", "t3", "t4", "t5"];
  const rr: typeof rounds = [];
  for (let n = 1; n <= 4; n++) {
    const fr: TacticsFrame[] = [];
    for (let tick = 0; tick <= 60 * TICK; tick += 32) {
      const s = tick / TICK;
      fr.push({
        tick,
        players: ids.map((id, i) => {
          const ct = id.startsWith("c");
          // c1: A until 40 s (setup spot at 35 s), mid until 44 s, then B.
          const x = id === "c1" ? (s < 40 ? 1000 : s < 44 ? 0 : -1000) : ct ? 200 * i : 3000;
          const y = id === "c1" ? (s < 40 ? 1000 : s < 44 ? 0 : -1000) : ct ? 0 : 3000;
          return { steamId: id, team: ct ? ("CT" as Side) : ("T" as Side), x, y, z: 0, velX: s >= 15 ? 100 : 0, velY: 0, isAlive: true };
        }),
      });
    }
    rr.push({ number: n, startTick: 0, endTick: 60 * TICK, winner: "CT", winReason: "TIME_RAN_OUT", ctScore: n, tScore: 0, frames: fr });
  }
  const rot = detectRoles(
    { tickRate: TICK, rounds: rr, kills: [], damages: [], bombs: [], economy: [], players: ids.map((id) => ({ steamId: id, name: id, team: id.startsWith("c") ? ("CT" as Side) : ("T" as Side) })) },
    { sites: S, placeOf: (p) => (p.x > 500 ? "BombsiteA" : p.x < -500 ? "BombsiteB" : "Connector") }
  );
  const c1 = rot.find((r) => r.steamId === "c1")!.sides.CT!.profile;
  check("rotation: from A to B while alive", c1.rotations === 4 && c1.roundSpots?.every((r) => r.rotated) === true);
  check("rotation: the path of callouts", c1.roundSpots?.[0].path.join(" → ") === "BombsiteA → Connector → BombsiteB");
  check("quiet rounds: no fight", c1.contactRounds === 0 && c1.roundSpots?.[0].contact === false && c1.roundSpots?.[0].diedS === null);
}

const ctProf = (p: Partial<SideProfile>) => prof({ side: "CT", spotRounds: 10, siteRounds: 0, zones: { A: 0, B: 0, mid: 0 }, midRounds: 0, rotations: 0, ...p });
const ctRoles = assignTeamRoles("CT", [
  { id: "m1", prof: ctProf({ midRounds: 6, zones: { A: 0, B: 0, mid: 6 } }) },
  { id: "r1", prof: ctProf({ zones: { A: 2, B: 2, mid: 6 } }) },
  { id: "r2", prof: ctProf({ siteRounds: 4, rotations: 3, zones: { A: 4, B: 3, mid: 3 } }) },
  { id: "s1", prof: ctProf({ siteRounds: 4, rotations: 1, zones: { A: 4, B: 0, mid: 0 } }) },
  { id: "k1", prof: ctProf({ siteRounds: 6, midRounds: 6 }) },
]);
check("CT mid: set up on a mid callout", ctRoles.get("m1") === "mid");
check("CT rotator: set up between the sites", ctRoles.get("r1") === "rotator");
check("CT rotator: moved to the other site often", ctRoles.get("r2") === "rotator");
check("CT support otherwise, anchor first", ctRoles.get("s1") === "support" && ctRoles.get("k1") === "anchor");
check("match role: rotator / mid from the CT side", matchRole({ T: { role: "support" }, CT: { role: "rotator" } }) === "rotator" &&
  matchRole({ T: { role: "entry" }, CT: { role: "mid" } }) === "entry");
check("side roles: entry/lurk only T, anchor/rotator/mid only CT, AWP both",
  SIDE_ROLES.T.includes("entry") && !SIDE_ROLES.CT.includes("entry") && SIDE_ROLES.CT.includes("mid") && SIDE_ROLES.T.includes("awp") && SIDE_ROLES.CT.includes("awp"));
check("isSideRole", isSideRole("CT", "anchor") && !isSideRole("T", "anchor") && !isSideRole("T", "ninja"));

// Corrections: the match's own > the usual role > detected.
const det = { T: "support" as Role, CT: "anchor" as Role };
const none = resolve("p1", det, [], null);
check("no correction → detected", none.sides.T === "support" && none.source.T === null && none.role === "anchor");
const usual = resolve("p1", det, [], { p1: { T: "entry" } });
check("usual role applies to that SteamID", usual.sides.T === "entry" && usual.source.T === "default" && usual.role === "entry" && usual.sides.CT === "anchor");
check("usual role of another SteamID is ignored", resolve("p2", det, [], { p1: { T: "entry" } }).sides.T === "support");
const own = resolve("p1", det, [{ steamId: "p1", side: "T", role: "lurk" }], { p1: { T: "entry" } });
check("the match's own correction wins", own.sides.T === "lurk" && own.source.T === "match" && own.detected.T === "support");
check("a correction invalid for the side is ignored", resolve("p1", det, [{ steamId: "p1", side: "CT", role: "entry" }], null).sides.CT === "anchor");
check("usual roles: parse drops junk", asRoleDefaults({ "761": { T: "anchor", CT: "mid" } })?.["761"]?.CT === "mid" &&
  asRoleDefaults({ "761": { T: "anchor" } }) === null && asRoleDefaults({ x: { T: "entry" } }) === null && asRoleDefaults("x") === null &&
  asRoleDefaults([]) === null);
const two = updateRoleDefaults(updateRoleDefaults(null, "761", "T", "entry"), "762", "CT", "awp");
check("usual roles: several players, set and clear", two?.["761"]?.T === "entry" && two?.["762"]?.CT === "awp" &&
  updateRoleDefaults({ "761": { T: "entry" } }, "761", "T", null) === null);
let many: ReturnType<typeof updateRoleDefaults> = null;
for (let i = 0; i < MAX_ROLE_DEFAULTS + 5; i++) many = updateRoleDefaults(many, String(1000 + i), "T", "entry");
check("usual roles: capped, oldest dropped", Object.keys(many ?? {}).length === MAX_ROLE_DEFAULTS && !("1000" in (many ?? {})) && String(1000 + MAX_ROLE_DEFAULTS + 4) in (many ?? {}));
const eff = effectiveRoles(detectRoles(tactics), [{ steamId: "a4", side: "T", role: "lurk" }], null);
const roleOf = roleOfRound(tactics, eff);
check("round role follows the side of the round", roleOf("a1", 1) === "entry" && roleOf("a1", 14) === "anchor");
check("round role uses the correction", roleOf("a4", 2) === "lurk" && roleOf("a4", 14) === eff.get("a4")!.detected.CT);

const r = pl.roles as unknown as { activity: { note: Record<string, string> }; correct: Record<string, string> };
const e = en.roles as unknown as typeof r;
check("PL/EN activity note for every role and the lone anchor",
  [...ROLES, "anchorIsolated"].every((k) => !!r.activity.note[k] && !!e.activity.note[k]));
check("PL/EN correction copy in step", Object.keys(r.correct).every((k) => !!e.correct[k]));

// ─── 8. "Ty vs pro" ──────────────────────────────────────
{
  const cellOf = (pool: string, metric: string, p: [number, number, number], over: Partial<NormRow> = {}): NormRow => ({
    pool, map: "de_mirage", side: "T", situation: "all", metric, n: 80, p10: p[0], p25: p[0], p50: p[1], p75: p[2], p90: p[2], mean: p[1], ...over,
  });
  const ctx = { map: "de_mirage", side: "T" as const };
  const table = new NormTable([
    cellOf("pro", "first_bullet", [42, 48, 54]),
    cellOf("pro", "crosshair", [5, 7, 9]),
    cellOf("pro", "dry_peek", [30, 42, 54]),
    cellOf("pro", "moving_first", [0, 0, 0]),
    cellOf("pro", "hs", [20, 24, 28], { map: "all" }),
    cellOf("pro/entry", "first_bullet", [40, 46, 52]),
    cellOf("pro/entry", "crosshair", [5, 6, 7], { n: 3 }),
    ...["first_bullet", "crosshair", "dry_peek", "moving_first"].map((m) => cellOf("all", m, [10, 20, 30])),
    cellOf("all", "hs", [10, 20, 30], { map: "all" }),
  ]);
  const you: Medians = Object.fromEntries(
    Object.entries({ first_bullet: 36, crosshair: 15, dry_peek: 50, moving_first: 3, hs: 40 }).map(([k, value]) => [`${k}@all`, { value, matches: 10 }])
  );
  const row = (metric: string, pools = ["pro"], player: Medians | null = null, mine = you) =>
    vsRow({ metric, situation: "all" }, mine, vsNorm(table, pools, metric, ctx), player);

  check("vs pro: a thin role pool doesn't name the comparison", mainPool(table, ["pro/entry", "pro"], ctx) === "pro");
  check("vs pro: a role pool with enough metrics does", mainPool(new NormTable([
    cellOf("pro", "hs", [20, 24, 28]), cellOf("pro", "spray", [20, 24, 28]), cellOf("pro/entry", "hs", [20, 24, 28]),
  ]), ["pro/entry", "pro"], ctx) === "pro/entry");
  check("vs pro: no pro data → no pool, no estimate", mainPool(new NormTable([]), ["pro"], ctx) === null &&
    vsNorm(new NormTable([]), ["pro"], "crosshair", ctx) === null);
  check("vs pro: a wider pool or map is told apart", vsNorm(table, ["pro/entry", "pro"], "crosshair", ctx)?.pool === "pro" &&
    vsNorm(table, ["pro"], "hs", ctx)?.map === "all");
  check("vs pro: says when the map has no norms", poolOnMap(table, "pro", ctx) &&
    !poolOnMap(new NormTable([cellOf("pro", "hs", [20, 24, 28], { map: "all" })]), "pro", { map: "de_nuke", side: "T" }));

  const diffs = topDifferences(["first_bullet", "crosshair", "dry_peek", "moving_first", "hs"].map((m) => row(m)));
  check("vs pro: order by the size in spreads, not in units", diffs.map((d) => d.metric).join() === "crosshair,first_bullet");
  check("vs pro: a value inside the norm never fills the list", row("dry_peek")?.verdict === "within" && diffs.every((d) => d.verdict === "worse"));
  const thinDiffs = topDifferences(["first_bullet", "crosshair", "dry_peek", "moving_first", "hs"].map((m) => row(m)), { thin: true });
  check("vs pro, small pool: biggest deviations either way, still none from inside the norm", thinDiffs.map((d) => d.metric).join() === "crosshair,hs,first_bullet");
  check("vs pro: better than pros is never a difference to fix", row("hs")?.verdict === "better" && !diffs.some((d) => d.metric === "hs"));
  check("vs pro: a norm with no spread still has a tolerance", spreadOf({ p25: 0, p75: 0 }, "%") > 0 && row("moving_first")?.verdict === "within");
  check("vs pro: at most five", topDifferences(Array.from({ length: 9 }, (_, i) => ({ ...row("crosshair")!, metric: `m${i}`, key: `m${i}@all` }))).length === 5);
  check("vs pro: one row per metric", topDifferences([row("crosshair"), { ...row("crosshair")!, key: "crosshair@awp", situation: "awp" }]).length === 1);
  const thin: Medians = { "crosshair@all": { value: 40, matches: MIN_VS_MATCHES - 1 } };
  check("vs pro: too few matches → no verdict", row("crosshair", ["pro"], null, thin)?.verdict === null && topDifferences([row("crosshair", ["pro"], null, thin)]).length === 0);
  const player = (value: number, matches = MIN_JUDGED_MATCHES): Medians => ({ "first_bullet@all": { value, matches } });
  check("vs one pro: a point below them is within, not a mistake", row("first_bullet", ["pro"], player(37))?.verdict === "within");
  check("vs one pro: a real gap counts", row("first_bullet", ["pro"], player(60))?.verdict === "worse" && row("first_bullet", ["pro"], player(60))?.them === 60);
  const fewMine = row("first_bullet", ["pro"], null, player(36, MIN_JUDGED_MATCHES - 1));
  check("vs pro: 3–4 of your matches → the value and where it stands, no verdict", fewMine?.you === 36 && fewMine.stands === "worse" && fewMine.verdict === null);
  check("vs one pro: 3–4 of their matches → their value, no verdict", row("first_bullet", ["pro"], player(60, MIN_JUDGED_MATCHES - 1))?.them === 60 && row("first_bullet", ["pro"], player(60, MIN_JUDGED_MATCHES - 1))?.verdict === null);
  const edge = (value: number) => row("first_bullet", ["pro"], null, { "first_bullet@all": { value, matches: 10 } })?.verdict;
  check("vs pro: red only from MIN_SPREAD (4 pp) outside the middle half", edge(48) === "within" && edge(39) === "within" && edge(38) === "worse" && edge(57) === "within" && edge(58) === "better");
  check("vs pro: the header's sample is the biggest one of the norms, on the map they come from",
    poolSample(new NormTable([cellOf("all", "hs", [1, 2, 3], { n: 90 }), cellOf("all", "crosshair", [1, 2, 3], { n: 74 }), cellOf("all", "hs", [1, 2, 3], { n: 300, map: "all" })]), "all", ctx) === 90 &&
      poolSample(new NormTable([cellOf("all", "hs", [1, 2, 3], { n: 300, map: "all" })]), "all", ctx) === 300 && poolSample(new NormTable([]), "all", ctx) === 0);
  const single = row("first_bullet", ["pro"], player(60, MIN_VS_MATCHES - 1));
  check("vs one pro: under three of their matches → no value, no verdict, no row", single?.them === null && single.verdict === null && topDifferences([single], { thin: true }).length === 0);
  check("vs one pro: no value of theirs → nothing to judge", row("crosshair", ["pro"], player(60))?.gap === null);
  check("vs pro: unknown metrics are skipped", row("gone_metric") === null);

  // Every metric is judged by its own sample.
  const judge = (n: { pro?: number; role?: number; all?: number; rank?: number }, pools: string[], value = 36) => {
    const t2 = new NormTable([
      ...(n.pro ? [cellOf("pro", "first_bullet", [42, 48, 54], { n: n.pro })] : []),
      ...(n.role ? [cellOf("pro/entry", "first_bullet", [42, 48, 54], { n: n.role })] : []),
      ...(n.all ? [cellOf("all", "first_bullet", [42, 48, 54], { n: n.all })] : []),
      ...(n.rank ? [cellOf("faceit:7", "first_bullet", [42, 48, 54], { n: n.rank })] : []),
    ]);
    return vsRow({ metric: "first_bullet", situation: "all" }, { "first_bullet@all": { value, matches: 10 } }, vsNorm(t2, pools, "first_bullet", ctx));
  };
  const [V, R] = [MIN_VERDICT_N, MIN_ROLE_VERDICT_N];
  check("verdict: from MIN_VERDICT_N pro samples, not one fewer", judge({ pro: V, all: V }, ["pro"])?.verdict === "worse" && judge({ pro: V - 1, all: V }, ["pro"])?.verdict === null);
  check("verdict: a small sample still shows the median and where you stand", judge({ pro: V - 1, all: V }, ["pro"])?.them === 48 && judge({ pro: V - 1, all: V }, ["pro"])?.stands === "worse");
  check("verdict: the same rule for a rank", judge({ rank: V }, ["faceit:7"])?.verdict === "worse" && judge({ rank: V - 1 }, ["faceit:7"])?.verdict === null &&
    judge({ all: V }, ["all"], 60)?.verdict === "better" && judge({ all: V - 1 }, ["all"], 60)?.verdict === null);
  check("verdict: a role pool needs its own smaller sample and a judged pro pool, as on the report",
    judge({ role: R, pro: V, all: V }, ["pro/entry", "pro"])?.verdict === "worse" && judge({ role: R - 1, pro: V, all: V }, ["pro/entry", "pro"])?.verdict === null &&
    judge({ role: R, pro: V - 1, all: V }, ["pro/entry", "pro"])?.verdict === null);
  check("verdict: pros need ordinary players' samples too, as on the report", judge({ pro: V, all: V - 1 }, ["pro"])?.verdict === null);
  const unjudged = judge({ pro: 20, all: V }, ["pro"]);
  check("vs pro: an unjudged metric is a difference only on a small sample, and has no verdict there",
    topDifferences([unjudged]).length === 0 && topDifferences([unjudged], { thin: true })[0]?.verdict === null);

  const scored = [row("first_bullet"), row("crosshair")];
  check("vs pro headline: none under three judged metrics", levelScore(scored) === null && levelScore([...scored, null, unjudged, row("moving_first")]) === null);
  const pair = [row("first_bullet"), row("crosshair")];
  check("vs pro: with no headline number no row says better or worse", pair.some((r) => r?.verdict === "worse") && levelScore(pair) === null &&
    withoutVerdicts(pair, true).every((r) => r?.verdict === null) && withoutVerdicts(pair, true)[0]?.stands === pair[0]?.stands && withoutVerdicts(pair, false) === pair);
  const counted = levelScore([...scored, row("dry_peek"), row("hs"), unjudged, row("moving_first"), row("crosshair", ["pro"], null, thin)]);
  check("vs pro headline: within or better counts; one-value norms and small samples don't", counted?.ok === 2 && counted.of === 4);

  const sections = ["vspro.norms-a", "vspro.norms-b", "vspro.norms-c"];
  const first = normsPanels(["report.rounds", "vspro.norms-a"], sections);
  check("norms: the first two sections open, other screens' panels kept", first.includes("report.rounds") && sections.filter((id) => !first.includes(id)).join() === "vspro.norms-a,vspro.norms-b");
  const opened = first.filter((id) => id !== "vspro.norms-c");
  check("norms: after that the viewer's choice stays", !normsPanels(opened, sections).includes("vspro.norms-c") && first.every(isPanelId));

  const bars = diffBars(diffs);
  check("vs pro bars: worse is left of the norm, whichever way is better", bars.every((b) => b.you < b.them && b.bandFrom <= b.them && b.bandTo >= b.them));
  check("vs pro bars: one scale, the bigger difference is farther", bars[0].you < bars[1].you && bars[0].you >= 0);
  const both = diffBars(thinDiffs);
  check("vs pro bars: a better value stands right of the norm, inside the track", both[1].you > both[1].them && both[1].you <= 98 && both[0].you < both[0].them && both[0].them === 50);

  const callout = (p: { x: number }) => (p.x < 0 ? "Palace" : "Ramp");
  const at = (x: number, y = 0): Spot => [x, y, 0];
  const from = (...spots: Spot[]) => ({ matches: MIN_VS_MATCHES, spots });
  const areas = spotAreas(from(at(-100), at(-120), at(-110), at(500)), from(at(500), at(520)), callout);
  check("positions: one circle per callout with both shares", areas.length === 2 && areas[0].place === "Ramp" && areas[0].mine === 25 && areas[0].them === 100 &&
    areas[1].mine === 75 && areas[1].them === 0);
  check("positions: the circle sits on a real spot", [-100, -110, -120].includes(areas[1].x));
  check("positions: maps without callouts group by distance", spotAreas(from(at(0), at(100), at(3000)), null, null).length === 2 && spotAreas(null, null, null).length === 0);
  const stood = (matches: number) => Array.from({ length: matches }, (_, i) => ({ match: `m${i}`, profile: prof({ spots: [at(-100), at(500)] }) }));
  check("positions: under three matches a side draws nothing", spotSet(stood(MIN_VS_MATCHES - 1)) === null && spotSet(stood(MIN_VS_MATCHES))?.spots.length === 6);
  check("positions: T and CT rows of one match are one match", spotSet([...stood(2), ...stood(2)]) === null);
  check("positions: without yours the others keep their circles", spotAreas(null, from(at(500)), callout)[0].them === 100);

  const profile = asProfile({ side: "T", rounds: 10, firstContacts: 4, kills: 5, awpKills: 0, contactTimeS: 20, deathTimeS: 40, teamDistance: 400, siteRounds: 0, spotRounds: 10, spots: [] })!;
  const poolOf = (n: number, side: "CT" | "T" = "T") => Array.from({ length: n }, (_, i) => ({ match: `m${i}:p`, profile: { ...profile, side } }));
  check("timing: no norm under MIN_NORM_N player-matches", profileNorms(poolOf(MIN_NORM_N - 1)).contactTime === null &&
    profileNorms(poolOf(MIN_NORM_N)).contactTime?.p50 === 20);
  const two = [...poolOf(MIN_NORM_N), ...poolOf(MIN_NORM_N, "CT")];
  check("timing: the sample counts player-matches, not sides", profileNorms(two).contactTime?.n === MIN_NORM_N &&
    profileNorms([...poolOf(MIN_NORM_N - 1), ...poolOf(MIN_NORM_N - 1, "CT")]).contactTime === null);
  check("timing: bombsite share is measured on CT only", profileNorms(poolOf(MIN_NORM_N)).siteShare === null && profileNorms(two).siteShare?.n === MIN_NORM_N);
  const times = (contactTime: number | null, deathTime: number | null) => ({ firstContact: 0, contactTime, deathTime, teamDistance: 0, awpShare: 0, siteShare: 0 });
  const axis = roundAxis([times(16, 30), times(null, 20)]);
  check("round axis: one scale for both, room after the last mark", axis?.end === 40 && axis.lanes[0].map((m) => m.at).join() === "40,75" && axis.lanes[1][0].at === 50);
  check("round axis: nothing known → no axis", roundAxis([times(null, null), null]) === null);
  check("distances read in metres", formatProfileValue(400, "u") === "10.2 m");

  const words = (s: string) => s.trim().split(/\s+/).length;
  for (const [name, m] of [["PL", pl], ["EN", en]] as const) {
    const advice = m.vsPro.advice as Record<string, string>;
    check(`${name}: advice for every listed metric, at most 10 words`, listedMetrics().every((k) => advice[k]) && Object.values(advice).every((a) => words(a) <= 10));
  }
}

// ─── Report ──────────────────────────────────────────────

let failed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  if (!ok) failed++;
}
console.log(`\n${checks.length - failed}/${checks.length} passed`);
if (failed > 0) process.exit(1);
