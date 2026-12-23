/** Map analysis views (src/lib/team/map-view.ts); run by `npm run test:team`. */
import { createT } from "../../src/lib/i18n/translate";
import type { AntiStratReport, RoundBreakdown, RoundDuel } from "../../src/lib/team/antistrat";
import { buildView, duelPlayers, filterRounds, MAX_MOMENTS, mapHref, opponentNames, parseMapQuery, peopleTable, thinRoute, tickAt, weaponName } from "../../src/lib/team/map-view";

const ids = ["1", "2", "3", "4", "5"];
const SPOTS: Array<[string, number, number]> = [
  ["Bombsite B", -2000, 300],
  ["Bombsite B", -1900, 200],
  ["Snipers Nest", -1200, -600],
  ["Connector", -700, -1100],
  ["Bombsite A", -500, -2000],
];

const duel = (over: Partial<RoundDuel> = {}): RoundDuel => ({ s: 20, killer: "1", victim: "e1", ours: false, weapon: "ak47", k: [0, 0], v: [500, 0], kPlace: "Connector", vPlace: "Top of Mid", traded: false, ...over });

function round(matchId: string, nr: number, side: "CT" | "T", over: Partial<RoundBreakdown> = {}): RoundBreakdown {
  return {
    matchId,
    round: nr,
    side,
    buy: nr === 1 || nr === 13 ? "pistol" : "full",
    won: nr % 2 === 0,
    tick: 10_000,
    positions: SPOTS.map(([place, x, y], i) => ({ steamId: ids[i], place, x, y })),
    utility: [],
    thrown: [],
    paths: [],
    awp: [],
    site: null,
    pace: null,
    hitS: null,
    planted: false,
    plantS: null,
    plantAt: null,
    plantSite: null,
    playersOnSite: 0,
    lurkers: [],
    endS: 60,
    endReason: "ELIMINATION",
    duels: [],
    score: [0, 0],
    setup: side === "CT" ? { A: 1, mid: 2, B: 2 } : null,
    aggression: [],
    retake: null,
    ...over,
  };
}

const rushB = (matchId: string, nr: number) =>
  round(matchId, nr, "T", {
    site: "B",
    hitS: 18,
    paths: ids.map((steamId) => ({ steamId, onSite: true, path: ["T Spawn", "B Apartments", "Bombsite B"], points: [[0, 0, 0], [400, 10, 4], [800, 0, 8], [800, 900, 16]] })),
    thrown: [
      { type: "SMOKE", place: "Shop", s: 15, by: "1", from: "B Apartments", x: -1600 + nr, y: 900, fx: 0, fy: 0 },
      { type: "HE", place: "Middle", s: 70, by: "2", from: null, x: 0, y: 0 },
    ],
  });

function report(rounds: RoundBreakdown[], map = "de_mirage"): AntiStratReport {
  const matches = [...new Set(rounds.map((r) => r.matchId))];
  return {
    version: 0,
    // Older demos first: the views must sort by date themselves.
    matches: matches.map((matchId, i) => ({ matchId, map, date: `2026-12-${String(10 + i)}T12:00:00.000Z`, rivalScore: 13, oppScore: 5 })),
    maps: [],
    players: [],
    insights: [],
    names: { ...Object.fromEntries(ids.map((id) => [id, `p${id}`])), e1: "enemy" },
    rounds,
  };
}

export function run(check: (label: string, ok: boolean) => void) {
  const t = createT("pl");
  const q = (raw: Record<string, string> = {}) => parseMapQuery(raw);
  const items = (r: AntiStratReport, raw: Record<string, string>) => {
    const query = q(raw);
    return buildView({ report: r, t }, filterRounds(r, query).rounds, query);
  };

  check("map view: the address is checked, unknown values are dropped", q({ view: "x", side: "T", buy: "lots", last: "4", page: "-3" }).view === "setups" && q({ buy: "lots" }).buy === null && q({ last: "4" }).last === null && q({ page: "-3" }).page === 1);
  check("map view: setups are CT, plays T, utility and duels always one side", q({ view: "setups", side: "T" }).side === "CT" && q({ view: "plays", side: "CT" }).side === "T" && q({ view: "utility" }).side === "T" && q({ view: "duels" }).side === "CT" && q({ view: "rounds" }).side === null);
  check("map view: another map keeps the view and drops the filters", mapHref("/x", "de_nuke", { view: "duels", buy: "eco" }) === "/x?map=de_nuke&view=duels");

  const straight = thinRoute([[0, 0, 0], [100, 5, 1], [200, 0, 2], [200, 300, 3]]);
  check("map view: a route keeps its corners and loses the points between them", straight.join("|") === "0,0|200,0|200,300");
  check("map view: a loop back to the start is not cut to a point", thinRoute([[0, 0, 0], [500, 0, 1], [0, 0, 2]]).length === 3);
  check("map view: replay ticks count from the second the report keeps", tickAt(round("a", 2, "CT"), 10) === 10_000 - 640 && tickAt(rushB("a", 14), 3) === 10_000 - 960 && tickAt(round("a", 2, "CT", { tick: 100 }), 0) === 0);
  check("map view: weapon names a player knows", weaponName("m4a1_silencer") === "M4A1-S" && weaponName("weapon_knife_t") === "knife" && weaponName("p250") === "P250");

  // Two demos: 11 CT rounds with one setup, one round with another.
  const ct = [
    ...[1, 2, 3, 4, 5, 6].map((n) => round("old", n, "CT")),
    ...[1, 2, 3, 4, 5].map((n) => round("new", n, "CT")),
    round("new", 6, "CT", { setup: { A: 5, mid: 0, B: 0 }, positions: SPOTS.map(([, x, y], i) => ({ steamId: ids[i], place: "Bombsite A", x, y })), aggression: [{ place: "Top of Mid", kill: true }], duels: [duel({ kPlace: "Top of Mid" })] }),
  ];
  const setups = items(report(ct), { view: "setups" });
  const [[main], [stack], [push]] = setups.data.groups.map((g) => g.items);
  check("map view: setups by A / mid / B with who is between, one-offs apart", main.title === "A 1 · mid 2 · B 2" && main.cells.join() === "11/12,5/11" && main.sub === "Window 11 · Con 11" && setups.data.groups[1].title === "Zagrane raz" && stack.title === "A 5 · mid 0 · B 0" && stack.cells.join() === "1/12,1/1");
  check("map view: a setup seen once has no typical picture, only its round", !stack.typical && stack.moments.length === 1 && !!main.typical);
  check("map view: early pushes apart, with who fought", push.title === "Top Mid" && push.cells.join() === "1/12,1:0" && push.sub === "p1 1");
  check("map view: every round points at its demo", setups.data.matches.length === 2 && setups.data.rounds.every(([m]) => m < 2) && setups.data.matches.some((m) => m.label === "13:5 · 11.12"));
  const few = items(report([round("a", 2, "CT", { positions: [], setup: null })]), { view: "setups" });
  check("map view: rounds without positions make no setup", few.data.groups.length === 0);
  const plain = items(report(ct, "de_nuke"), { view: "setups" });
  check("map view: a map without named positions falls back to A / mid / B", plain.data.groups[0].items[0].title === "A 1 · mid 2 · B 2");

  const r = report(ct);
  check("map view: the last N demos are the newest", filterRounds({ ...r, matches: [...r.matches] }, { side: null, buy: null, last: 1 }).rounds.every((x) => x.matchId === "new"));
  const f = filterRounds(r, { side: "CT", buy: "afterLoss", last: null });
  check("map view: rounds after a lost pistol, counts ignore the open filter", f.rounds.length === 2 && f.rounds.every((x) => x.round === 2) && f.buys.pistol === 2 && f.all === 12);

  const people = peopleTable(r, filterRounds(r, { side: "CT", buy: null, last: null }).rounds, "CT", "inne");
  check("map view: players × positions add up to their rounds", people.rows.length === 5 && people.rows.every((p) => p.of === 12 && p.counts.reduce((a, b) => a + b, 0) === 12) && people.cols.join() === "B,Window,Con,A");

  const tr = report([rushB("a", 13), rushB("a", 14), rushB("b", 13), round("a", 15, "T"), round("b", 16, "T", { site: "A", hitS: 40, paths: [{ steamId: "1", onSite: true, path: ["Palace", "Bombsite A"], points: [[0, 0, 0], [900, 0, 9]] }] })]);
  const plays = items(tr, { view: "plays" }).data.groups;
  check("map view: plays that came back, defaults without a hit and one-offs apart", plays.length === 3 && plays[0].items[0].title === "Rush B" && plays[0].items[0].cells.join() === "3/5,1:37,1/3" && plays[1].items[0].id === "none" && plays[2].items.length === 1);
  const rush = plays[0].items[0];
  check("map view: a play shows its lane once, its grenades with a share, and not the late HE", rush.typical?.marks.w?.length === 1 && rush.typical.marks.w[0].n === 5 && rush.typical.marks.g?.map((g) => g.share).join() === "3/3");

  const util = items(tr, { view: "utility" }).data.groups[0].items;
  check("map view: grenades that repeat, with the throw spot", util[0].title === "Smoke Market z B Apps" && util[0].cells.join() === "3/5,1:40" && util[0].sub === "p1" && util.length === 2);
  check("map view: one grenade type", items(tr, { view: "utility", type: "HE" }).data.groups[0].items.every((i) => i.nade === "HE"));

  const twoFlashes = report([13, 14].map((n) => round("a", n, "T", { thrown: ["1", "1", "2"].map((by, i) => ({ type: "FLASH", place: "Middle", s: 10 + i, by, from: "Top of Mid", x: 0, y: 0, fx: 0, fy: 0 })) })));
  check("map view: who throws a grenade is counted in rounds, like the row", items(twoFlashes, { view: "utility" }).data.groups[0].items[0].facts?.[0].rows.join("|") === "p1,2/2|p2,2/2");
  const spread = report([13, 14].map((n) => round("a", n, "T", { thrown: Array.from({ length: 12 }, (_, i) => ({ type: "SMOKE", place: "Middle", s: i, by: "1", from: null, x: i * 1000, y: 0 })) })));
  const spreadGroup = items(spread, { view: "utility" }).data.groups[0];
  check("map view: the first 8 grenades, the rest on demand; a short list whole", spreadGroup.fold === 8 && spreadGroup.items.length === 12 && items(tr, { view: "utility" }).data.groups[0].fold === undefined);

  const fights = Array.from({ length: 12 }, (_, i) =>
    round("a", i + 1, "CT", {
      duels: [
        duel(),
        duel({ weapon: "hegrenade" }),
        duel({ killer: null, k: null, kPlace: null, weapon: "world" }),
        ...(i < 2 ? [duel({ ours: true, killer: "e1", victim: "2", vPlace: "Connector", kPlace: "Top of Mid", weapon: "awp" })] : []),
        ...(i === 0 ? [duel({ ours: true, killer: "e1", victim: "3", vPlace: "Bombsite A" })] : []),
      ],
    })
  );
  const dr = report(fights);
  const duels = items(dr, { view: "duels" }).data.groups;
  check("map view: duels per position, no grenades or falls, colour only from 10", duels[0].items[0].title === "Con" && duels[0].items[0].cells[0] === "12:2" && duels[1].items[0].title === "A" && duels[1].items[0].tone === "few");
  check("map view: a position is judged against the team's average, not against 50%", duels[0].items[0].tone === "even");
  const lostB = fights.map((r) => ({ ...r, duels: [...r.duels, duel({ ours: true, killer: "e1", victim: "3", vPlace: "Bombsite B" })] }));
  const tones = items(report(lostB), { view: "duels" }).data.groups.flatMap((g) => g.items.map((i) => `${i.title} ${i.tone}`));
  check("map view: a clear gap to the average gets a colour", tones.includes("Con good") && tones.includes("B mistake"));
  const rows = (title: number) => duels[0].items[0].facts?.[title].rows.map((x) => x.join(" ")).join("|");
  check("map view: deaths say what they are part of, and the enemy's spots add up", rows(0) === "Top Mid 12:2" && rows(1) === "pierwsza w rundzie 0/2|od AWP 2/2|bez wymiany 2/2");
  const eight = report([round("a", 1, "CT", { duels: Array.from({ length: 8 }, (_, i) => duel({ vPlace: `Spot ${i}` })) })]);
  const enemyRows = items(eight, { view: "duels" }).data.groups[0].items[0].facts?.[0].rows ?? [];
  check("map view: enemy spots that don't fit share one row", enemyRows.length === 6 && enemyRows[5].join() === "inne,3:0" && enemyRows.reduce((n, [, v]) => n + Number(v.split(":")[0]), 0) === 8);
  check("map view: spots with few duels are folded, unless there is nothing else", duels.at(-1)?.fold === 0 && items(eight, { view: "duels" }).data.groups[0].fold === undefined);
  check("map view: AWP and opening duels on their own", items(dr, { view: "duels", awp: "1" }).data.groups[0].items[0].cells[0] === "0:2" && items(dr, { view: "duels", first: "1" }).data.groups.flatMap((g) => g.items).length === 1);
  check("map view: one player's duels", items(dr, { view: "duels", player: "3" }).data.groups[0].items[0].cells[0] === "0:1" && duelPlayers(dr, dr.rounds, { first: false, awp: false })[0].kills === 12);

  const many = report(Array.from({ length: 6 }, (_, m) => Array.from({ length: 20 }, (_, n) => round(`m${m}`, n + 1, "CT"))).flat());
  const page = items(many, { view: "rounds", page: "2" });
  check("map view: rounds come in pages, the playlist goes on from the page", page.total === 120 && page.pages === 3 && page.data.groups.flatMap((g) => g.items).length === 50 && page.watch === 70 && !!page.playlist);
  check("map view: no more pictures per entry than MAX_MOMENTS, and the count says so", items(many, { view: "setups" }).data.groups[0].items[0].moments.length === MAX_MOMENTS && items(many, { view: "setups" }).data.groups[0].items[0].total === 120);
  check("map view: rounds by result, plant and play", items(tr, { view: "rounds", result: "won" }).total === 2 && items(tr, { view: "rounds", bomb: "none" }).total === 5 && items(tr, { view: "rounds", play: "rush-B" }).total === 3);
  const lost = items(report([round("a", 3, "CT", { plantS: 40, plantSite: "B", endS: 60, retake: { alive: 3, result: "lost" }, duels: [duel({ s: 45, ours: true, killer: "e1", victim: "2" })] }), round("a", 4, "CT", { duels: [duel()] })]), { view: "rounds" }).data.groups[0].items;
  check("map view: a lost round says why and opens where it slipped, a won one does not", lost[0].why === "Przegrany retake w 3" && lost[0].moments[0].clock !== "1:35" && lost[0].sub === "Full" && lost[1].why === undefined);
  const alley = report([round("a", 14, "T", { positions: ["Side Alley", "Back Alley"].map((place, i) => ({ steamId: ids[i], place, x: 0, y: 0 })) })]);
  check("map view: the two alleys of Mirage keep their own names", peopleTable(alley, alley.rounds, "T", "inne").cols.join() === "Side Alley,Back Alley");
  check("map view: an empty report has empty views", ["setups", "plays", "utility", "duels", "rounds"].every((view) => items(report([]), { view }).data.groups.length === 0));

  const known = [{ name: "Wilki", steamIds: ["7", "8", "9"] }, { name: "Kruki", steamIds: ["1", "2"] }];
  check("map view: an opponent needs 3 of a known roster", [...opponentNames([{ matchId: "a", players: ["7", "8", "9", "1"] }, { matchId: "b", players: ["1", "2", "7"] }], known)].join() === "a,Wilki");
}
