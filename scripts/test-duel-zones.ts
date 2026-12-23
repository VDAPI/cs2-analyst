/**
 * Regression test for the heatmaps' position balance. Run: npm run test:heatmaps
 *
 * Checks:
 * 1. when a position may be coloured (MIN_DUELS, 90% range against the average),
 *    and that the team's position tables use the same rule,
 * 2. kills as events: duel / grenade / other, the trade window, sides per round,
 * 3. the filters: lineup, rivals, side in the round, player, matches without us,
 * 4. balance, order of the list, one opened position,
 * 5. points view and the scale of its legend,
 * 6. whose duels: our team, two unknown lineups, the most frequent lineup,
 * 7. parts of the map: every position in exactly one, sums, colour only from
 *    MIN_REGION_DUELS duels,
 * 8. labels when the map is full: which stay (always with a name) and which go,
 * 9. Nuke's own parts of the map, the region's tag and its place,
 * 10. the camera on an opened position, regions kept open or shut.
 *
 * No demo file or database required — everything here is pure.
 */
import {
  heatEvents,
  heatPoints,
  MIN_DUELS,
  MIN_REGION_DUELS,
  outcomeOf,
  rankZones,
  regionAdds,
  regionBalance,
  onlyZone,
  regionVerdict,
  zoneBalance,
  zoneDetail,
  zoneVerdict,
  type Balance,
  type HeatFilter,
  type KillRow,
  type Side,
} from "../src/lib/analysis/duel-zones";
import { lastMatches, resolveFocus, type LineupMatch } from "../src/lib/analysis/duel-zones-focus";
import { placeRegions, type RegionPlace } from "../src/lib/analysis/duel-zones-regions";
import { regionOpen, regionToggleId, startsOpen } from "../src/components/maps/zone-open";
import { layZone } from "../src/components/maps/zone-layout";
import type { ZoneScene } from "../src/components/maps/zone-scene";
import { density } from "../src/lib/canvas/heatmap-layer";
import { balanceText, cameraOn, clearSpots, labelRank, layLabels, layZoneLabels, tagBox, WHOLE_MAP, type LabelRank, type TextStyle, type ZoneLabel } from "../src/lib/canvas/zone-balance";
import { overlaps } from "../src/lib/canvas/zone-regions";
import { spotVerdict } from "../src/lib/team/spot-stats";
import { zoneProposals } from "../src/lib/team/zone-proposals";
import { createSideResolver } from "../src/lib/utils/sideSplit";

const checks: Array<[string, boolean]> = [];
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// ─── 1. When a position gets a colour ────────────────────
checks.push(
  ["under 10 duels never a verdict, even 9–0 and 0–9", MIN_DUELS === 10 && zoneVerdict(9, 0, 0.5) === null && zoneVerdict(0, 9, 0.5) === null],
  ["10–0 against 50% is better, 0–10 is worse", zoneVerdict(10, 0, 0.5) === "good" && zoneVerdict(0, 10, 0.5) === "bad"],
  ["the average decides, not 50%: 5–22 is worse than 50%, not than 25%", zoneVerdict(5, 22, 0.5) === "bad" && zoneVerdict(5, 22, 0.25) === null],
  ["a small gap on few duels has no colour (6–7 at 50%, 5–10 at 37%)", zoneVerdict(6, 7, 0.5) === null && zoneVerdict(5, 10, 0.37) === null],
  ["the same share gets a colour once the sample is big", zoneVerdict(12, 8, 0.5) === null && zoneVerdict(120, 80, 0.5) === "good"],
  ["equal to the average is never coloured", zoneVerdict(500, 500, 0.5) === null],
  ["better for us = worse for the rival", zoneVerdict(30, 8, 0.55) === "good" && zoneVerdict(8, 30, 0.45) === "bad"],
  [
    "team position tables follow the same rule",
    [[9, 0], [10, 0], [5, 22], [6, 7]].every(([kills, deaths]) => {
      const row = { kills, deaths } as Parameters<typeof spotVerdict>[0];
      return spotVerdict(row, 0.5) === zoneVerdict(kills, deaths, 0.5);
    }),
  ],
  ["a share only from 10 duels, before that the count", balanceText(3, 6) === "3–6" && balanceText(5, 5) === "50%"]
);

// ─── A made-up match ─────────────────────────────────────
// Team A finished on CT: T in rounds 1–12, CT from 13. x < 0 = "A", 0..100 = "Mid", else unnamed.
const teamOf = new Map<string, Side>([["a1", "CT"], ["a2", "CT"], ["a3", "CT"], ["b1", "T"], ["b2", "T"]]);
// Team A wins every round: as T until half-time, then as CT. ctScore = team A's score.
const rounds = Array.from({ length: 14 }, (_, i) => ({ number: i + 1, winner: i < 12 ? "T" : "CT", ctScore: i + 1, tScore: 0 }));
const TRADE = 3 * 64;
const kill = (round: number, tick: number, by: string, victim: string, byX: number, victimX: number, more: Partial<KillRow> = {}): KillRow => ({
  round,
  tick,
  attackerSteamId: by,
  victimSteamId: victim,
  weapon: "ak47",
  headshot: false,
  attackerPosX: byX,
  attackerPosY: 0,
  attackerPosZ: 10.4,
  victimPosX: victimX,
  victimPosY: 0,
  victimPosZ: -20.6,
  ...more,
});
const kills = [
  kill(1, 1000, "b1", "a1", 50, -50), // a1 (T) dies on A, hit from Mid…
  kill(1, 1000 + TRADE, "a2", "b1", -60, 50), // …traded at the very end of the window
  kill(2, 2000, "b1", "a1", 50, -50), // not traded: a tick too late
  kill(2, 2001 + TRADE, "a2", "b1", -60, 50),
  kill(3, 3000, "b2", "a1", 500, -50, { weapon: "hegrenade" }), // a grenade, no duel
  kill(3, 3100, "a2", "a3", -50, -40), // team kill
  kill(3, 3200, "a1", "a1", -50, -50, { weapon: "world" }), // suicide
  kill(13, 9000, "a3", "b2", -70, 50, { headshot: true }), // team A is CT now
  kill(13, 9050, "b1", "ghost", 0, 0), // not on the scoreboard
  kill(14, 9500, "b2", "a3", 500, -70), // from off every named position
];
const events = heatEvents({
  match: "m1",
  kills,
  teamOf,
  sideAt: createSideResolver(rounds),
  placeOf: ({ x }) => (x < 0 ? "A" : x <= 100 ? "Mid" : null),
  tradeTicks: TRADE,
});
const at = (round: number, victim: string) => events.find((e) => e.round === round && e.victim.id === victim)!;

checks.push(
  ["somebody missing from the scoreboard is left out", events.length === kills.length - 1],
  ["a gun kill is a duel, a grenade is not", at(1, "a1").kind === "duel" && events.some((e) => e.kind === "utility" && e.weapon === "hegrenade")],
  ["team kills and suicides are neither", events.filter((e) => e.kind === "other").length === 2],
  ["traded exactly at the end of the window, not a tick later", at(1, "a1").traded && !at(2, "a1").traded],
  ["a team kill never counts as traded", events.filter((e) => e.kind === "other").every((e) => !e.traded)],
  ["sides swap at half-time", at(1, "a1").side === "T" && at(1, "b1").side === "CT" && at(13, "b2").side === "T" && at(14, "a3").side === "CT"],
  ["both ends keep their height and position", at(1, "a1").by.z === 10 && at(1, "a1").victim.z === -21 && at(1, "a1").by.place === "Mid" && at(1, "a1").victim.place === "A"]
);

// ─── 3. Filters ──────────────────────────────────────────
const ours: HeatFilter = { focus: new Map([["m1", "CT"]]), side: null, player: null };
const theirs: HeatFilter = { ...ours, focus: new Map([["m1", "T"]]) };
const total = (f: HeatFilter) => {
  const b = zoneBalance(events, f);
  return [b.wins, b.losses];
};
checks.push(
  ["our duels 3–3, grenades and team kills left out", same(total(ours), [3, 3])],
  ["the rivals see the mirror", same(total(theirs), [3, 3]) && outcomeOf(at(1, "a1"), ours) === "loss" && outcomeOf(at(1, "a1"), theirs) === "win"],
  ["our T half: rounds 1–2, our CT half: 13–14", same(total({ ...ours, side: "T" }), [2, 2]) && same(total({ ...ours, side: "CT" }), [1, 1])],
  ["halves add up to both sides", total({ ...ours, side: "T" })[0] + total({ ...ours, side: "CT" })[0] === total(ours)[0]],
  ["one player: his wins and his deaths only", same(total({ ...ours, player: "a1" }), [0, 2]) && same(total({ ...ours, player: "a2" }), [2, 0])],
  ["a match we did not play in is skipped", same(total({ ...ours, focus: new Map() }), [0, 0])]
);

// ─── 4. Balance and one position ─────────────────────────
const balance = zoneBalance(events, ours);
const zoneA = balance.zones.find((z) => z.place === "A")!;
checks.push(
  ["a win counts where our player stood, a loss where he died", zoneA.wins === 3 && zoneA.losses === 3 && balance.zones.length === 1],
  ["the rival's balance stands elsewhere: Mid and unnamed", same(zoneBalance(events, theirs).zones.map((z) => [z.place, z.wins, z.losses]), [["Mid", 2, 3], [null, 1, 0]])],
  ["positions add up to the total", zoneBalance(events, theirs).zones.reduce((n, z) => n + z.wins + z.losses, 0) === 6]
);
const z = (place: string | null, wins: number, losses: number) => ({ place, wins, losses, verdict: null });
const ranked = rankZones([z("Dobra", 12, 3), z(null, 50, 50), z("Mała", 1, 2), z("Zła", 3, 12), z("Większa", 4, 5), z("Stratna", 0, 3)]);
checks.push(
  ["the list starts with the worst position", same(ranked.enough.map((r) => r.place), ["Zła", "Dobra"])],
  ["positions with few duels go apart, biggest net loss first; unnamed is not a position", same(ranked.few.map((r) => r.place), ["Stratna", "Większa", "Mała"])]
);
const detail = zoneDetail(events, ours, "A");
checks.push(
  ["three deaths on A, one traded", detail.losses === 3 && detail.traded === 1 && detail.wins === 3],
  ["where they hit from: Mid twice, unnamed once", same(detail.from, [{ place: "Mid", here: 2, everywhere: 2 }, { place: null, here: 1, everywhere: 1 }])],
  ["who dies there most comes first", detail.players[0].id === "a1" && same(detail.players[0], { id: "a1", wins: 0, losses: 2, traded: 1 })],
  ["players add up to the position", detail.players.reduce((n, p) => n + p.losses, 0) === 3 && detail.players.reduce((n, p) => n + p.wins, 0) === 3],
  ["deaths in round order", same(detail.deaths.map((d) => d.round), [1, 2, 14])],
  ["a position nobody died on is empty, not broken", same(zoneDetail(events, ours, "Mid"), { wins: 0, losses: 0, deaths: [], traded: 0, players: [], from: [] })]
);
checks.push([
  "trades: the positions add up to the lineup's total, counted straight from the kills",
  [ours, theirs].every((f) => {
    const team = f.focus.get("m1")!;
    const byHand = kills.filter(
      (k) =>
        teamOf.get(k.victimSteamId) === team && teamOf.has(k.attackerSteamId) && teamOf.get(k.attackerSteamId) !== team && k.weapon === "ak47" &&
        kills.some((o) => o.round === k.round && o.victimSteamId === k.attackerSteamId && teamOf.get(o.attackerSteamId) === team && o.tick >= k.tick && o.tick <= k.tick + TRADE)
    ).length;
    const b = zoneBalance(events, f);
    const named = b.zones.flatMap((x) => (x.place === null ? [] : [zoneDetail(events, f, x.place).traded]));
    return byHand === (team === "CT" ? 1 : 0) && b.traded === byHand && named.reduce((a, n) => a + n, 0) === byHand;
  }),
]);
const second = events.map((e) => ({ ...e, match: "m2" }));
const both = zoneDetail([...events, ...second], { ...ours, focus: new Map([["m2", "CT"], ["m1", "CT"]]) }, "A");
checks.push(["several matches: in the order of the match list", same(both.deaths.map((d) => d.match), ["m2", "m2", "m2", "m1", "m1", "m1"])]);

// ─── 5. Points ───────────────────────────────────────────
const everyone = { focus: null, side: null, player: null };
checks.push(
  ["deaths: every one, team kill and suicide too", heatPoints(events, "deaths", everyone).length === events.length],
  ["kills: grenades yes, team kills and suicides no", heatPoints(events, "kills", everyone).length === events.length - 2],
  ["a kill stands at the killer with his side", heatPoints(events, "kills", { ...ours, side: "CT" }).every((p) => p.at.id === "a3" && p.side === "CT" && p.at.x === -70)],
  ["our deaths and theirs add up to everyone's", heatPoints(events, "deaths", ours).length + heatPoints(events, "deaths", theirs).length === events.length],
  ["two kills don't reach the top of the scale", density([{ x: 100, y: 100 }, { x: 100, y: 100 }], 1024).top === 4],
  ["the top of the scale is the busiest spot", density(Array.from({ length: 30 }, () => ({ x: 500, y: 500 })), 1024).top === 30],
  ["events far apart don't add up", density(Array.from({ length: 9 }, (_, i) => ({ x: 60 + i * 110, y: 500 })), 1024).top === 4]
);

// ─── 6. Whose duels ──────────────────────────────────────
const line = (id: string, ct: string[], t: string[]): LineupMatch => ({
  id,
  scoreCT: 8,
  scoreT: 13,
  players: [...ct.map((s, i) => ({ steamId: s, name: s.toUpperCase(), team: "CT" as const, kills: i })), ...t.map((s, i) => ({ steamId: s, name: s.toUpperCase(), team: "T" as const, kills: i }))],
});
const m1 = line("m1", ["a", "b"], ["x", "y"]);
const m2 = line("m2", ["p", "q"], ["r", "s"]);
const mine = resolveFocus([m1, m2], (m) => m.players.find((p) => p.steamId === "y")?.team ?? null, () => {
  throw new Error("not asked when we played");
});
const stranger = resolveFocus([m1], () => null, () => null);
const strangers = resolveFocus([m1, m2], () => null, () => ({ side: (m) => (m.id === "m2" ? "T" : null), name: "S +1" }));
checks.push(
  ["ours where we played, nothing where we did not", mine.mode === "ours" && mine.names === null && same(mine.side, { m1: "T", m2: null })],
  ["a match without us: two lineups under their names, the winners first", stranger.mode === "lineups" && same(stranger.names, ["Y +1", "B +1"]) && stranger.side.m1 === "T"],
  ["several matches without us: the most frequent lineup", strangers.mode === "lineups" && same(strangers.names, ["S +1", null]) && same(strangers.side, { m1: null, m2: "T" })],
  [
    "Last n: matches with a followed side, at most 10, nothing when only this match is left",
    (() => {
      const list = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `m${i}`, players: i }));
      const odd = (i: number): Side | null => (i % 2 ? "CT" : null);
      return lastMatches(list(6), odd, "m0") === 3 && lastMatches(list(40), odd, "m1") === 10 && lastMatches(list(2), odd, "m1") === 0 && lastMatches(list(2), odd, "m0") === 1 && lastMatches([], odd, "m0") === 0;
    })(),
  ],
  ["no common lineup: nobody is followed", same(resolveFocus([m1, m2], () => null, () => null).side, { m1: null, m2: null })]
);

// ─── 7. Parts of the map ─────────────────────────────────
const sites = { A: { x: 0, y: 0, z: 0 }, B: { x: 4000, y: 0, z: 0 } };
const place = (name: string, more: Partial<RegionPlace> = {}): RegionPlace => ({ name, ctSpot: null, laneA: null, laneB: null, at: { x: 2000, y: 3000, z: 0 }, ...more });
const parts = placeRegions(
  [
    place("Site", { callout: "Bombsite A" }),
    place("Kitchen", { ctSpot: "B" }),
    place("Con", { ctSpot: "Con", laneA: "Con" }),
    place("Chair", { ctSpot: "Con" }),
    place("Window", { ctSpot: "Window", laneA: "Mid" }),
    place("Top Mid"),
    place("Rampa A"),
    place("Pit", { at: { x: 500, y: 500, z: 0 } }),
    place("CT Spawn", { at: { x: 500, y: 500, z: 0 } }),
    place("Street"),
    place("Vents", { ctSpot: "A" }),
    place("Vents", { ctSpot: "B" }),
  ],
  sites
)!;
checks.push(
  ["CT position and lanes decide first", parts.Site === "A" && parts.Kitchen === "B" && parts.Con === "A" && parts.Window === "mid"],
  ["a position without lanes goes with its CT position", parts.Chair === "A"],
  ["then its own name, then the distance to a bombsite", parts["Top Mid"] === "mid" && parts["Rampa A"] === "A" && parts.Pit === "A"],
  ["a spawn, a far street and a name on both sites are the rest", parts["CT Spawn"] === "rest" && parts.Street === "rest" && parts.Vents === "rest"],
  ["no split when a bombsite is unknown", placeRegions([place("Site", { callout: "Bombsite A" }), place("Mid")], {}) === null],
  ["bombsites one above the other: no guess from the distance", placeRegions([place("A"), place("B"), place("Hut", { at: { x: 0, y: 0, z: 0 } })], { A: { x: 0, y: 0, z: 0 }, B: { x: 100, y: 200, z: -400 } })?.Hut === "rest"]
);
// The ready-made zones of every map, with nothing else known about it.
const readyMade = ["de_ancient", "de_anubis", "de_cache", "de_dust2", "de_inferno", "de_mirage", "de_nuke"].map((map) => ({
  map,
  parts: placeRegions(zoneProposals(map).map((p) => place(p.name, { ctSpot: p.ctSpot, laneA: p.laneA, laneB: p.laneB })), {}),
}));
if (process.argv.includes("--regions"))
  for (const { map, parts: of } of readyMade)
    console.log(map, ["A", "B", "mid", "rest"].map((r) => `\n  ${r}: ${Object.keys(of ?? {}).filter((n) => of?.[n] === r).join(", ")}`).join(""));
checks.push(["ready-made zones: A and B are told on every map", readyMade.every((m) => m.parts?.A === "A" && m.parts?.B === "B")]);

const wide: Pick<Balance, "zones" | "mean"> = { zones: [z("Site", 6, 4), z("Con", 0, 2), z("Kitchen", 2, 9), z("Street", 1, 1), z("Nowa", 1, 0), z(null, 0, 4)], mean: 1 / 3 };
const summed = regionBalance(wide, parts);
checks.push(
  ["regions add up to the total, duels off every position included", summed.reduce((n, r) => n + r.wins, 0) === 10 && summed.reduce((n, r) => n + r.losses, 0) === 20],
  ["every position is in exactly one region", summed.flatMap((r) => r.zones).length === wide.zones.length],
  ["an unknown name is the rest; a region without duels is not shown", same(summed.map((r) => [r.region, r.wins, r.losses]), [["A", 6, 6], ["B", 2, 9], ["rest", 2, 5]])],
  ["a region has no colour under 20 duels, whatever the result", MIN_REGION_DUELS === 20 && regionVerdict(19, 0, 0.5) === null && regionVerdict(0, 19, 0.5) === null && regionVerdict(12, 3, 0.5) === null],
  ["from 20 it is judged like a position", regionVerdict(17, 3, 0.5) === "good" && regionVerdict(3, 17, 0.5) === "bad" && regionVerdict(11, 9, 0.5) === null],
  ["the sums use the region's rule, a position keeps its colour from 10", (() => {
    const mirror = { zones: [z("Site", 14, 0), z("Con", 1, 0), z("Window", 0, 20), z("Top Mid", 0, 5)], mean: 15 / 40 };
    return zoneVerdict(14, 0, mirror.mean) === "good" && same(regionBalance(mirror, parts).map((r) => [r.region, r.verdict]), [["mid", "bad"], ["A", null]]);
  })()],
  ["a region of one position is that position: one row, one verdict", (() => {
    const site = { ...z("Kitchen", 12, 1), verdict: "good" as const };
    const all = regionBalance({ zones: [z("Site", 5, 6), z("Con", 0, 1), site, z(null, 1, 2)], mean: 18 / 28 }, parts);
    const [a, b, rest] = ["A", "B", "rest"].map((r) => all.find((x) => x.region === r)!);
    return b.verdict === "good" && onlyZone(b)?.place === "Kitchen" && onlyZone(a) === null && onlyZone(rest) === null;
  })()],
  ["regions: the worst first, the small ones after them in a fixed order, the rest last", same(
    regionBalance({ zones: [z("Site", 15, 10), z("Window", 5, 20), z("Kitchen", 1, 9), z("Nowa", 0, 40)], mean: 0.21 }, parts).map((r) => r.region),
    ["mid", "A", "B", "rest"]
  )],
  ["a region's share still shows from 10 duels", balanceText(12, 3) === "80%"],
  ["a region is outlined only when its busiest position hasn't got that colour yet", (() => {
    const of = (region: "outside" | "A" | "rest", verdict: "good" | "bad" | null, ...zones: Balance["zones"]) => regionAdds({ region, verdict, zones, wins: 0, losses: 0 });
    const red = { ...z("Outside", 8, 18), verdict: "bad" as const };
    return !of("outside", "bad", z("Roof", 0, 1), red) && of("A", "bad", z("A", 4, 5), z("Palace", 5, 3)) && of("A", "good", red) && !of("A", null, red) && !of("rest", "bad", z("Street", 0, 20));
  })()]
);

// ─── 8. Labels on a full map ─────────────────────────────
const label = (name: string, x: number, y: number, rank: LabelRank) => ({ name, x, y, rank });
const lay = (items: Array<ReturnType<typeof label>>) => layLabels(items, ({ x, y }) => [{ x, y, w: 120, h: 32 }], { width: 1024, height: 1024 });
const crowd = (rank: LabelRank, n = 30) => Array.from({ length: n }, (_, i) => label(`${rank}${i}`, 400 + (i % 6) * 45, 400 + Math.floor(i / 6) * 22, rank));
const text: TextStyle = { px: 2, names: "n", numbers: "m", measure: (s) => s.length * 14 };
const zoneLabel = (key: string, rank: LabelRank, value = "4–1"): ZoneLabel => ({ key, value, strong: false, rank });
// Nuke on a phone: Rafters is a sliver on the edge of A, narrower than its name.
const inA = (x: number, y: number) => (y > 395 && y < 412 && x > 480 && x < 520 ? "Rafters" : x > 300 && x < 700 && y > 300 && y < 700 ? "A" : null);
const phone = layZoneLabels(new Map([["A", { x: 500, y: 440 }], ["Rafters", { x: 500, y: 405 }]]), [zoneLabel("Rafters", "may"), zoneLabel("A", "must", "39%")], 1024, text, inA, 1);
// Rafters inside a red A, narrower than its label or about as wide as it.
const strip = (wide: number) => (x: number, y: number) => (y < 300 || y > 500 ? null : x >= 500 && x < 500 + wide ? "Rafters" : "A");
const beside = (wide: number, coloured: string[]) =>
  layZoneLabels(new Map([["Rafters", { x: 500 + wide / 2, y: 400 }]]), [zoneLabel("Rafters", "may")], 1024, text, strip(wide), 1, { coloured: (k) => coloured.includes(k) });
// Kills into A: 11 from A, 3 + 2 from Hut Roof and Crane right over it, 2 from Mini; `busy` = shot ends all over A.
const overA = {
  areas: ["A", "Mini"].map((key) => ({ key, path: null as unknown as Path2D, anchors: [] })),
  spots: new Map([["A", { x: 400, y: 400 }], ["Hut Roof", { x: 420, y: 420 }], ["Crane", { x: 440, y: 380 }], ["Mini", { x: 800, y: 800 }]]),
  placeAt: (x: number, y: number) => (x > 300 && x < 500 && y > 300 && y < 500 ? "A" : x > 700 && y > 700 ? "Mini" : null),
} as unknown as ZoneScene;
const opened = (busy: boolean, from: Array<[string, number]>) => {
  const shotEnds = busy ? Array.from({ length: 256 }, (_, i) => ({ x: 270 + (i % 16) * 17, y: 270 + Math.floor(i / 16) * 17 })) : [];
  const { labels, over } = layZone({ scene: overA, camera: WHOLE_MAP, size: 1024, text: { ...text, px: 1.6 }, covered: [] }, { place: "A", from: from.map(([place, here]) => ({ place, here, everywhere: here })), shotEnds, reach: 8 });
  return { said: labels.map((l) => `${l.item.key} ${l.item.value}`).sort(), over };
};
const INTO_A: Array<[string, number]> = [["A", 11], ["Hut Roof", 3], ["Crane", 2], ["Mini", 2]];
checks.push(
  ["a label mostly on a neighbour's colour is left out, on a quiet neighbour it stays", beside(20, ["A"]).length === 0 && beside(20, []).length === 1],
  ["with an area of its own wide enough it moves there", (() => {
    const [l] = beside(70, ["A"]);
    return l !== undefined && (l.box[0] + l.box[2]) / 2 > 500;
  })()],
  ["no room for Hut Roof and Crane: A says the five kills from over it, none is lost", same(opened(true, INTO_A), { said: ["A 11+5", "Mini 2"], over: true })],
  ["also when A itself has none", same(opened(true, INTO_A.slice(1)).said, ["A +5", "Mini 2"])],
  ["with room they have their own", same(opened(false, INTO_A), { said: ["A 11", "Crane 2", "Hut Roof 3", "Mini 2"], over: false })]
);
checks.push(
  ["from 10 duels: first; 4–9: then; 1–3: last", same([10, 35, 9, 4, 3, 1].map(labelRank), ["must", "must", "may", "may", "last", "last"])],
  ["with room for all, everybody has a label", lay([label("a", 100, 100, "must"), label("b", 400, 100, "may"), label("c", 700, 100, "last")]).length === 3],
  ["a label has its name or isn't there: every one is as wide as the name and two lines high", phone.length > 0 && phone.every((l) => l.box[2] - l.box[0] >= l.item.key.length * 14 && l.box[3] - l.box[1] > (12 + 13) * 2)],
  ["a full map: the judged position stays, its small neighbour goes whole", same(phone.map((l) => l.item.key), ["A"])],
  ["the rank decides, not the order of the list", (() => {
    const [first] = lay([...crowd("last", 6), ...crowd("may", 6), label("Outside", 470, 420, "must")]);
    return first.item.name === "Outside" && first.x === 470;
  })()],
  ["positions with 1–3 duels never push the others off", (() => {
    const rest = [...crowd("must", 12), ...crowd("may")];
    const names = (list: ReturnType<typeof lay>) => list.map((l) => l.item.name);
    const full = lay([...crowd("last"), ...rest]);
    return same(names(full.filter((l) => l.item.rank !== "last")), names(lay(rest))) && full.length < rest.length + 30;
  })()],
  ["labels never cover each other", (() => {
    const crowded = lay([label("Outside", 500, 440, "must"), ...crowd("may", 12), ...crowd("last", 12)]);
    return crowded.every((a, i) => crowded.every((b, j) => i >= j || !overlaps(a.box, b.box)));
  })()]
);

// ─── 9. Nuke ─────────────────────────────────────────────
// The names on the screen may change; the split asks the game's own ones.
const nuke = placeRegions(
  [
    ...["Bombsite A", "Hut", "Hut Roof", "Squeaky", "Mini", "Rafters", "Heaven", "Hell", "Crane"].map((c) => place(`${c}!`, { callout: c })),
    ...["Bombsite B", "Tunnels", "Decon", "Vents", "Observation"].map((c) => place(`${c}!`, { callout: c })),
    ...["Ramp", "Control", "Admin", "Outside", "Garage", "Silo", "Secret", "Catwalk", "Locker Room", "Roof", "Lobby", "Trophy", "Vending", "CT Spawn", "T Spawn"].map((c) => place(c, { callout: c })),
    place("Moja", { over: "Garage", laneA: "Con" }),
    place("Lobby", { over: "Squeaky" }),
    place("Nad niczym", { ctSpot: "B" }),
  ],
  { A: { x: 0, y: 0, z: 0 }, B: { x: 0, y: 100, z: -400 } },
  "de_nuke"
)!;
const inRegion = (region: string) => Object.keys(nuke).filter((n) => nuke[n] === region).length;
checks.push(
  ["Nuke: every callout has its part, only the spawns are the rest", same(["A", "B", "ramp", "outside", "lobby", "mid", "rest"].map(inRegion), [9, 6, 3, 8, 3, 0, 2])],
  ["a drawn zone goes with the callout under it, without one by the old rule", nuke.Moja === "outside" && nuke["Nad niczym"] === "B"],
  ["a zone under a callout's name doesn't take the callout away", nuke.Lobby === "lobby"],
  ["other maps have no table", placeRegions([place("A", { callout: "Bombsite A" }), place("B", { callout: "Bombsite B" }), place("Silo", { callout: "Silo" })], {}, "de_mirage")?.Silo === "rest"]
);
const big = [{ key: "Outside", path: null as unknown as Path2D, anchors: [{ x: 500, y: 500, area: 9000 }] }, { key: "Mini", path: null as unknown as Path2D, anchors: [{ x: 480, y: 520, area: 200 }] }];
const spotsNow = new Map([["Outside", { x: 500, y: 500 }], ["Mini", { x: 480, y: 520 }]]);
const moved = clearSpots(big, spotsNow, new Map([["Outside", 26], ["Mini", 7]]), (x, y) => (Math.abs(x - 480) < 25 && Math.abs(y - 520) < 25 ? "Mini" : x > 100 && x < 900 && y > 100 && y < 900 ? "Outside" : null));
checks.push([
  "a big position's label makes room for its neighbour's number, the small one stays",
  Math.max(Math.abs(moved.get("Outside")!.x - 480) / 120, Math.abs(moved.get("Outside")!.y - 520) / 80) >= 1 && same(moved.get("Mini"), { x: 480, y: 520 }),
]);
const ends = [{ x: 500, y: 200 }, { x: 500, y: 800 }, { x: 200, y: 500 }, { x: 800, y: 500 }];
checks.push(
  ["a region's tag stands above it, below it when numbers are in the way", tagBox(ends, 100, 20, 1024, [], [])[3] < 200 && tagBox(ends, 100, 20, 1024, [], [{ x: 520, y: 185 }])[1] > 800],
  ["it keeps off a position of another region: Rejon A over Market is Market's", tagBox(ends, 100, 20, 1024, [], [], (_, y) => y < 200)[1] > 800],
  ["and never leaves the picture or covers another tag", (() => {
    const edge = tagBox([{ x: 5, y: 3 }, { x: 5, y: 1020 }, { x: 0, y: 500 }, { x: 10, y: 500 }], 100, 20, 1024, [[0, 0, 200, 40]], []);
    return edge[0] >= 0 && edge[3] <= 1024 && edge[1] > 40;
  })()]
);

// ─── 10. Camera, open regions ────────────────────────────
const inView = (c: typeof WHOLE_MAP, p: { x: number; y: number }) => p.x >= c.x && p.y >= c.y && p.x <= c.x + 1024 / c.k && p.y <= c.y + 1024 / c.k;
const hut = [{ x: 520, y: 260 }, { x: 540, y: 300 }];
const far = [{ x: 20, y: 40 }, { x: 1000, y: 900 }];
const corner = [{ x: 5, y: 1020 }];
checks.push(
  ["an opened position comes about twice as close, with its shots in view", cameraOn(hut, 1024).k === 2.2 && hut.every((p) => inView(cameraOn(hut, 1024), p))],
  ["shots across the whole map: the whole map", same(cameraOn(far, 1024), WHOLE_MAP) && same(cameraOn([], 1024), WHOLE_MAP)],
  ["never past the edge of the map", (() => {
    const c = cameraOn(corner, 1024);
    return c.x === 0 && Math.abs(c.y + 1024 / c.k - 1024) < 0.01 && inView(c, corner[0]);
  })()]
);
/** Clicks through the starts the region has at that moment; answers what is open after each click. */
const clicks = (starts: boolean[]) => {
  let kept: string[] = [];
  return starts.map((start) => {
    const id = regionToggleId(kept, "A", start);
    kept = kept.includes(id) ? kept.filter((x) => x !== id) : [...kept, id];
    return regionOpen(kept, "A", start);
  });
};
const plain = { ...z("Site", 5, 5) };
checks.push(
  ["a region starts open only with a colour in it", startsOpen({ verdict: "bad", zones: [plain] }) && startsOpen({ verdict: null, zones: [plain, { ...plain, verdict: "good" }] }) && !startsOpen({ verdict: null, zones: [plain] })],
  ["without a choice the start decides", regionOpen([], "A", true) && !regionOpen([], "A", false)],
  ["every click opens or shuts, whatever the region started with", same(clicks([true, true, true]), [false, true, false]) && same(clicks([false, false, false]), [true, false, true]) && same(clicks([true, false, true, true]), [false, true, false, true])],
  ["a choice holds when the start changes", (() => {
    const shutNow = [regionToggleId([], "A", true)];
    const openNow = [regionToggleId([], "A", false)];
    return !regionOpen(shutNow, "A", true) && !regionOpen(shutNow, "A", false) && regionOpen(openNow, "A", true) && regionOpen(openNow, "A", false) && regionOpen(shutNow, "B", true);
  })()]
);

let failed = 0;
for (const [label, ok] of checks) {
  if (!ok) failed++;
  console.log(`${ok ? "✓" : "✗"} ${label}`);
}
console.log(`\n${checks.length - failed}/${checks.length} checks passed`);
if (failed) process.exit(1);
