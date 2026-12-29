/** Map analysis views (src/lib/team/map-view.ts); run by `npm run test:team`. */
import { createT } from "../../src/lib/i18n/translate";
import { analyzeRival, type AntiStratMatch, type AntiStratReport, type RoundBreakdown, type RoundDuel } from "../../src/lib/team/antistrat";
import { counted } from "../../src/lib/team/counted";
import { afterOpening, aimsOf, buildView, duelPlayers, filterRounds, MAX_MOMENTS, mapHref, opponentNames, parseMapQuery, peopleTable, signOf, thinRoute, tickAt, timeToHit, usualRound, weaponName, worthRows } from "../../src/lib/team/map-view";
import { layoutLabels, leaderOf } from "../../src/lib/team/play-map";
import { nadeUse } from "../../src/lib/team/plays";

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
    theirBuy: "full",
    won: nr % 2 === 0,
    tick: 10_000,
    positions: SPOTS.map(([place, x, y], i) => ({ steamId: ids[i], place, x, y })),
    utility: [],
    thrown: [],
    paths: [],
    awp: null, awpKills: [], aim: null, aliveAtPlant: null,
    site: null,
    pace: null,
    hitS: null,
    planted: false,
    plantS: null,
    plantAt: null,
    plantSite: null,
    playersOnSite: 0,
    lurkers: [],
    theirsOnSite: null,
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
  check("map view: setups say where the players are, one-offs folded into one line", main.title === "1 A · 2 Mid · 2 B" && main.cells.join() === "11/12,5/11" && main.aside === "1 Window · 1 Con" && main.sub === undefined && main.facts?.[0].rows.map((x) => x.join(" ")).join() === "full vs full 5/9,pistolet 0/2" && setups.data.groups[1].title === "Zagrane raz" && setups.data.groups[1].fold === 0 && stack.title === "5 A" && stack.cells.join() === "1/12,1/1");
  check("map view: the lead opens the main setup and names who never moves", setups.data.lead?.map((f) => `${f.value} ${f.text}`).join("|") === "11/12 1 A · 2 Mid · 2 B|11/12 B: 2 graczy|12/12 p5 stoi A" && setups.data.lead[0].item === main.id);
  check("map view: a setup seen once has no typical picture, only its round", !stack.typical && stack.moments.length === 1 && !!main.typical);
  check("map view: early pushes apart, with who fought", push.title === "Top Mid" && push.cells.join() === "1/12,1:0" && push.sub === "p1 1");
  check("map view: every round points at its demo", setups.data.matches.length === 2 && setups.data.rounds.every(([m]) => m < 2) && setups.data.matches.some((m) => m.label === "13:5 · 11 gru"));
  const late = report([round("a", 2, "CT")]);
  late.matches[0].date = "2026-12-23T23:44:00.000Z";
  check("map view: a demo has the day of the player's clock, not of UTC", items(late, { view: "setups" }).data.matches[0].label === "13:5 · 24 gru");
  const few = items(report([round("a", 2, "CT", { positions: [], setup: null })]), { view: "setups" });
  check("map view: rounds without positions make no setup", few.data.groups.length === 0);
  const plain = items(report(ct, "de_nuke"), { view: "setups" });
  check("map view: a map without CT positions uses its callouts", plain.data.groups[0].items[0].title.startsWith("1 A · 2 B · "));

  const r = report(ct);
  check("map view: the last N demos are the newest", filterRounds({ ...r, matches: [...r.matches] }, { side: null, buy: null, last: 1 }).rounds.every((x) => x.matchId === "new"));
  const f = filterRounds(r, { side: "CT", buy: "afterLoss", last: null });
  check("map view: rounds after a lost pistol, counts ignore the open filter", f.rounds.length === 2 && f.rounds.every((x) => x.round === 2) && f.buys.pistol === 2 && f.all === 12);

  const people = peopleTable(r, filterRounds(r, { side: "CT", buy: null, last: null }).rounds, "CT", "inne");
  check("map view: players × positions add up to their rounds", people.rows.length === 5 && people.rows.every((p) => p.of === 12 && p.counts.reduce((a, b) => a + b, 0) === 12) && people.cols.join() === "B,Window,Con,A");

  const tr = report([rushB("a", 13), rushB("a", 14), rushB("b", 13), round("a", 15, "T"), round("b", 16, "T", { site: "A", hitS: 40, paths: [{ steamId: "1", onSite: true, path: ["Palace", "Bombsite A"], points: [[0, 0, 0], [900, 0, 9]] }] })]);
  const plays = items(tr, { view: "plays" }).data.groups;
  check("map view: plays that came back, defaults without a hit and one-offs apart", plays.length === 3 && plays[0].items[0].title === "Rush B przez B Apps" && plays[0].items[0].cells.join() === "3/5,1:37,1/3" && plays[1].items[0].id === "none" && plays[2].items.length === 1);
  const rush = plays[0].items[0];
  check("map view: a play shows its lane once and its grenades of the whole round with a share", rush.typical?.marks.w?.length === 1 && rush.typical.marks.w[0].n === 5 && rush.typical.marks.g?.map((g) => g.share).join() === "3/3,3/3");

  const util = items(tr, { view: "utility" }).data.groups[0].items;
  check("map view: a grenade is its place, then who and from where", util[0].title === "Smoke Market" && util[0].cells.join() === "3/5,1:40,1/3" && util[0].sub === "p1 · z B Apps" && util[0].nr === 1 && util.length === 2);
  const smoke = (by: string, from: string, x: number, at = 0) => ({ type: "SMOKE", place: "Shop", s: 10, by, from, x: at, y: 0, fx: x, fy: 0 });
  const mixed = report([13, 14, 15].map((n) => round("a", n, "T", { thrown: [smoke("1", n === 15 ? "Side Alley" : "B Apartments", n * 10), ...(n === 13 ? [smoke("2", "B Apartments", 5)] : []), smoke("3", "Back Alley", 7, 3000)] })));
  const mixedItems = items(mixed, { view: "utility" }).data.groups[0].items;
  check("map view: a long list of names keeps the first ones and counts the rest", counted([["a", 9], ["b", 3], ["c", 1]], 9, 2) === "a 9, b 3 +1" && counted([["a", 9]], 9) === "a" && counted([["a", 2]], 9) === "a 2");
  check("map view: two landings of one place are one row and one count", mixedItems.length === 1 && mixedItems[0].title === "Smoke Market" && mixedItems[0].cells[0] === "3/3" && mixedItems[0].sub?.startsWith("zwykle 2 naraz · ") === true && mixedItems[0].typical?.marks.g?.length === 2);
  check("map view: one grenade type", items(tr, { view: "utility", type: "HE" }).data.groups[0].items.every((i) => i.nades?.join() === "HE"));

  // Four hits on B with a smoke and a molotov together, five rounds elsewhere without them.
  const nade = (type: string, place: string, x: number, s: number) => ({ type, place, s, by: "1", from: "Top of Mid", x, y: 0, fx: 0, fy: 0 });
  const signed = report([
    ...[13, 14, 15, 16].map((n) => round("a", n, "T", { aim: "B", hitS: 40, thrown: [nade("SMOKE", "Shop", 0, 20), nade("MOLOTOV", "Middle", 3000, 22)] })),
    ...[17, 18, 19].map((n) => round("a", n, "T", { aim: "A", hitS: 40 })),
  ]);
  const set = items(signed, { view: "utility" });
  check("map view: the grenade that says which site follows is on top and in the lead", set.data.groups[0].items[0].why === "potem B 4/4" && set.data.lead?.[0].value === "4/4" && set.data.lead[0].item === set.data.groups[0].items[0].id);
  const [together] = nadeUse("de_mirage", signed.rounds);
  const only = (n: number) => ({ ...together, rounds: together.rounds.slice(0, n), first: together.first.slice(0, n) });
  check("map view: a sign needs four rounds, and rounds without it that went elsewhere", signOf(together, signed.rounds)?.site === "B" && signOf(together, signed.rounds.slice(0, 4)) === null && signOf(only(3), signed.rounds) === null && signOf(together, signed.rounds.map((r) => (r.aim === "A" ? { ...r, aim: "B" as const } : r))) === null);
  const twice = report([...signed.rounds.slice(0, 4), round("a", 20, "T", { aim: "A", hitS: 10, thrown: [nade("SMOKE", "Shop", 0, 20)] }), ...signed.rounds.slice(4)]);
  check("map view: a throw after they were in still counts against the sign", signOf(nadeUse("de_mirage", twice.rounds)[0], twice.rounds)?.n === 4 && signOf(nadeUse("de_mirage", twice.rounds)[0], twice.rounds)?.of === 5);
  const lateSign = signed.rounds.map((r) => (r.aim === "B" ? { ...r, hitS: 10 } : r));
  check("map view: a grenade thrown after they got there announces nothing", signOf(nadeUse("de_mirage", lateSign)[0], lateSign) === null);
  const aims = aimsOf(signed.rounds);
  check("map view: where they were going adds up to all rounds", aims.A.n === 3 && aims.B.n === 4 && aims.none.n === 0 && aims.B.won === 2 && items(signed, { view: "plays", bomb: "A" }).data.groups.flatMap((g) => g.items).reduce((n, i) => n + i.total, 0) === 3);

  const story = report([
    round("a", 14, "T", {
      hitS: 30, plantS: 40, plantSite: "B", aim: "B", endS: 85,
      thrown: [nade("SMOKE", "Shop", 0, 28)],
      duels: [duel({ s: 35 }), duel({ s: 85, killer: null, k: null, kPlace: null, weapon: "world", ours: true, victim: "2" }), duel({ s: 20, killer: null, k: null, kPlace: null, weapon: "world", ours: true, victim: "3" })],
    }),
  ]);
  const told = items(story, { view: "rounds" }).data.groups[0].items[0].moments[0].marks.e ?? [];
  check("map view: a round is one list in the order it happened", told.map((e) => e[0]).join() === "kill,nade,kill,plant,kill");
  check("map view: a death without a killer is a fall before the bomb goes off and the bomb after", told[0][5] === "upadek" && told[4][5] === "bomba");
  const ends = report([round("a", 1, "CT"), round("a", 3, "CT", { duels: [duel({ s: 10, ours: true, killer: "e1", victim: "2" })] }), round("a", 4, "CT")]);
  const results = items(ends, { view: "rounds" }).results!;
  check("map view: lost rounds by reason add up, and a reason filters the list", results.won === 1 && results.lost === 2 && results.whys.reduce((n, w) => n + w.n, 0) === 2 && results.whys.every((w) => items(ends, { view: "rounds", why: w.value }).total === w.n) && items(ends, { view: "rounds", why: "x" }).total === 3);

  const twoFlashes = report([13, 14].map((n) => round("a", n, "T", { thrown: ["1", "1", "2"].map((by, i) => ({ type: "FLASH", place: "Middle", s: 10 + i, by, from: "Top of Mid", x: 0, y: 0, fx: 0, fy: 0 })) })));
  check("map view: who throws a grenade is the first throw of each round", items(twoFlashes, { view: "utility" }).data.groups[0].items[0].sub?.includes("p1 · z Top Mid") === true);
  const spread = report([13, 14].map((n) => round("a", n, "T", { thrown: Array.from({ length: 12 }, (_, i) => ({ type: "SMOKE", place: `Spot ${i}`, s: i * 25, by: "1", from: null, x: i * 1000, y: 0 })) })));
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
  check("map view: duels per position, no grenades or falls, colour only from 10", duels[0].items[0].title === "Con" && duels[0].items[0].cells[0] === "12:2" && duels[0].items[1].title === "A" && duels[0].items[1].tone === "even");
  check("map view: a position is judged against the team's average, not against 50%", duels[0].items[0].tone === "even");
  const lostB = fights.map((r) => ({ ...r, duels: [...r.duels, duel({ ours: true, killer: "e1", victim: "3", vPlace: "Bombsite B" })] }));
  const tones = items(report(lostB), { view: "duels" }).data.groups.flatMap((g) => g.items.map((i) => `${i.title} ${i.tone}`));
  check("map view: a clear gap to the average gets a colour and says so, the worst on top", tones.join("|") === "B worse|Con good|A even");
  const rows = (title: number) => duels[0].items[0].facts?.[title].rows.map((x) => x.join(" ")).join("|");
  check("map view: deaths say what they are part of, and the enemy's spots add up", rows(0) === "Top Mid 12:2" && rows(1) === "od AWP 2/2");
  check("map view: how the first duel went and what it decided, then the best balance", items(dr, { view: "duels" }).data.lead?.map((f) => `${f.value} ${f.sub ?? ""}`).join("|") === "12/12 |12:0 najlepszy bilans");
  check("map view: rounds with and without the first kill, only when there were both", afterOpening(t, dr.rounds) === null && afterOpening(t, fights.map((r, i) => (i < 6 ? { ...r, duels: [duel({ ours: true, killer: "e1", victim: "2" })] } : r))) === "Rundy z wygranym pierwszym kontaktem 3/6, z przegranym 3/6");
  const split = report([round("a", 2, "CT", { theirBuy: "full" }), round("a", 3, "CT", { theirBuy: "eco", won: true }), round("a", 4, "CT", { theirBuy: "full" }), round("a", 1, "CT", { won: false })]);
  check("map view: wins by what the round was worth add up", worthRows(t, split.rounds).map((x) => x.join(" ")).join(" · ") === "full vs full 2/2 · vs eco 1/1 · pistolet 0/1");
  const held = report(Array.from({ length: 8 }, (_, i) => round("a", i + 2, "CT", { won: i < 6, duels: i < 7 ? [duel()] : [] })));
  check("map view: rounds they led in players, and the ones they did not", items(held, { view: "rounds" }).data.lead?.map((f) => `${f.value} ${f.sub}`).join() === "6/7 bez przewagi 0/1");
  const stray = report([round("a", 15, "T", { won: false, aim: "B", plantS: 60, plantSite: "A", plantAt: [0, 0] })]);
  check("map view: the last man's plant does not hide where they were going", items(stray, { view: "rounds" }).data.groups[0].items[0].sub?.toLowerCase().includes("szli b, ostatni podłożył a") === true);
  const eight = report([round("a", 1, "CT", { duels: Array.from({ length: 8 }, (_, i) => duel({ vPlace: `Spot ${i}` })) })]);
  const enemyRows = items(eight, { view: "duels" }).data.groups[0].items[0].facts?.[0].rows ?? [];
  check("map view: enemy spots that don't fit share one row", enemyRows.length === 6 && enemyRows[5].join() === "inne,3:0" && enemyRows.reduce((n, [, v]) => n + Number(v.split(":")[0]), 0) === 8);
  const busy = report([round("a", 1, "CT", { duels: Array.from({ length: 12 }, (_, i) => duel({ kPlace: `Spot ${i}` })) })]);
  check("map view: a long list of spots is folded, a short one whole", items(busy, { view: "duels" }).data.groups[0].fold === 7 && duels[0].fold === undefined);
  const crowd = report([round("a", 1, "CT", { duels: ids.flatMap((id, i) => Array.from({ length: 5 - i }, () => duel({ killer: id }))) })]);
  check("map view: named players and the others add up to the spot's balance", items(crowd, { view: "duels" }).data.groups[0].items[0].sub === "p1 5:0 · p2 4:0 · inni 6:0");
  check("map view: AWP and opening duels on their own", items(dr, { view: "duels", awp: "1" }).data.groups[0].items[0].cells[0] === "0:2" && items(dr, { view: "duels", first: "1" }).data.groups.flatMap((g) => g.items).length === 1);
  check("map view: one player's duels", items(dr, { view: "duels", player: "3" }).data.groups[0].items[0].cells[0] === "0:1" && duelPlayers(dr, dr.rounds)[0].kills === 12);

  const many = report(Array.from({ length: 6 }, (_, m) => Array.from({ length: 20 }, (_, n) => round(`m${m}`, n + 1, "CT"))).flat());
  const page = items(many, { view: "rounds", page: "2" });
  check("map view: a page of rounds holds whole matches, the playlist goes on from it", page.total === 120 && page.pages === 2 && page.data.groups.map((g) => g.items.length).join() === "20,20,20" && page.watch === 60 && !!page.playlist);
  check("map view: only the newest match of a page is open, a short list is", page.data.groups.map((g) => g.fold).join() === ",0,0" && items(tr, { view: "rounds" }).data.groups.every((g) => g.fold === undefined));
  check("map view: no more pictures per entry than MAX_MOMENTS, and the count says so", items(many, { view: "setups" }).data.groups[0].items[0].moments.length === MAX_MOMENTS && items(many, { view: "setups" }).data.groups[0].items[0].total === 120);
  check("map view: rounds by result, plant and play", items(tr, { view: "rounds", result: "won" }).total === 2 && items(tr, { view: "rounds", bomb: "none" }).total === 5 && items(tr, { view: "rounds", play: "rush-B" }).total === 3);
  const lost = items(report([round("a", 3, "CT", { plantS: 40, plantSite: "B", endS: 60, retake: { alive: 3, result: "lost" }, duels: [duel({ s: 45, ours: true, killer: "e1", victim: "2" })] }), round("a", 4, "CT", { duels: [duel()] })]), { view: "rounds" }).data.groups[0].items;
  check("map view: a lost round says why and opens where it slipped, a won one does not", lost[0].why === "Przegrany retake w 3" && lost[0].moments[0].clock !== "1:35" && lost[0].sub === undefined && lost[1].why === undefined && !lost[0].moments[0].note);
  const alley = report([round("a", 14, "T", { positions: ["Side Alley", "Back Alley"].map((place, i) => ({ steamId: ids[i], place, x: 0, y: 0 })) })]);
  check("map view: the two alleys of Mirage keep their own names", peopleTable(alley, alley.rounds, "T", "inne").cols.join() === "Side Alley,Back Alley");
  const roams = report([1, 2, 3, 4].map((n) => round("a", n, "T", { positions: [...["Market", "Shop", "Palace", "Middle"].map((place, i) => ({ steamId: ids[i], place, x: 0, y: 0 })), { steamId: "5", place: ["TSpawn", "Side Alley", "Jungle", "Jungle"][n - 1], x: 0, y: 0 }] })));
  const roamed = peopleTable(roams, roams.rounds, "T", "inne");
  check("map view: every player's most usual spot has a column", roamed.rows.find((x) => x.name === "p5")!.counts[roamed.cols.indexOf("Jungle")] === 2 && roamed.rows.every((x) => x.counts.reduce((a, b) => a + b, 0) === 4));
  const splitA = (nr: number, lanes: string[]) => round("a", nr, "T", { site: "A", hitS: 30, paths: ids.map((steamId, i) => ({ steamId, onSite: true, path: [lanes[i % 2], "Bombsite A"], points: [[0, 0, 0], [900, 0, 9]] })) });
  const twins = items(report([splitA(13, ["Palace", "Connector"]), splitA(14, ["Palace", "Connector"]), splitA(15, ["Palace", "Ramp"]), splitA(16, ["Palace", "Ramp"])]), { view: "plays" }).data.groups[0].items;
  check("map view: plays to one site are told apart by their ways in", twins.map((i) => i.title).join() === "A przez Con + Palace,A przez A + Palace");
  // T round: player 2 dies in the first seconds, before the picture at 1:40.
  const TICK = 64;
  const all = [...ids, "e1", "e2", "e3", "e4", "e5"];
  const isT = (id: string) => ids.includes(id);
  const early: AntiStratMatch = {
    matchId: "m1", map: "de_mirage", date: "2026-01-01", tickRate: TICK, scoreCT: 1, scoreT: 0, rivalSide: "T", bombs: [], economy: [], kills: [], grenades: [],
    players: all.map((steamId) => ({ steamId, name: steamId, team: isT(steamId) ? "T" : "CT", kills: 0, deaths: 0, adr: 0, hltvRating: 1, firstKills: 0, firstDeaths: 0 })),
    rounds: [
      {
        number: 1, startTick: 0, endTick: 60 * TICK, winner: "CT", winReason: "ELIMINATION", ctScore: 1, tScore: 0,
        frames: Array.from({ length: 121 }, (_, i) => ({ tick: (i * TICK) / 2, players: all.map((steamId, k) => ({ steamId, team: isT(steamId) ? ("T" as const) : ("CT" as const), x: k * 100, y: 0, z: 0, velX: 0, velY: 0, isAlive: steamId !== "2" || i <= 40 })) })),
      },
    ],
  };
  const stood = analyzeRival({ rival: ids, matches: [early], maps: { de_mirage: { sites: {}, place: (p) => `${p.x}` } } });
  check("map view: a T who died before 1:40 counts where he last stood, as on CT", stood.rounds[0].positions.length === 5 && stood.rounds[0].positions.filter((p) => p.dead).map((p) => p.place).join() === "100" && peopleTable(stood, stood.rounds, "T", "inne").rows.every((x) => x.of === 1));

  // What the critic asked for in the third round.
  const at = (spots: string[], over: Partial<RoundBreakdown> = {}, nr = 2) => round("u", nr, "CT", { positions: spots.map((place, i) => ({ steamId: ids[i], place, x: i, y: 0 })), ...over });
  const usualOnes = [at(["Bombsite B", "Jungle"], {}, 2), at(["Bombsite B", "Jungle"], {}, 3), at(["Bombsite B", "Jungle"], {}, 4), at(["Bombsite B", "Bombsite A"], {}, 5)];
  check("map view: the typical round has everybody at his usual spot, alive", usualRound("de_mirage", [usualOnes[3], usualOnes[0]], usualOnes) === usualOnes[0] && usualRound("de_mirage", [at(["Bombsite B", "Jungle"], { positions: usualOnes[0].positions.map((p) => ({ ...p, dead: true })) }), usualOnes[1]], usualOnes) === usualOnes[1] && usualRound("de_mirage", [], usualOnes) === null);
  const planted = items(report([at(["Bombsite B"], { plantS: 40, plantSite: "B" }, 2), at(["Bombsite B"], { plantS: 40, plantSite: "B" }, 3), at(["Bombsite B"], {}, 4)]), { view: "setups" }).data.groups[0].items[0];
  check("map view: a setup says where the bomb goes down against it", planted.sub === "plant B 2");
  const noFull = items(report([at(["Bombsite B"], { theirBuy: "eco" }, 2), at(["Bombsite B"], { theirBuy: "eco" }, 3)]), { view: "setups" }).data.groups[0].items[0];
  check("map view: a setup never seen against a full buy says so", noFull.sub === "bez rund vs full");
  const gap = (nr: number, hitS: number | null, s: number) => ({ r: round("a", nr, "T", { hitS }), g: { type: "SMOKE", place: "Shop", s, by: "1", from: null } });
  const time = timeToHit([gap(13, 40, 30), gap(14, 40, 20), gap(15, 40, 28), gap(16, 40, 45), gap(17, null, 10)]);
  check("map view: the time after a grenade is the median of three entries, one after them does not count", time.s === 12 && time.late === null && timeToHit([gap(13, 40, 30), gap(14, 40, 20)]).s === null);
  const lateTime = timeToHit([gap(13, 40, 41), gap(14, 40, 45), gap(15, 40, 50), gap(16, 40, 10)]);
  check("map view: a grenade that lands when they are in already says so", lateTime.s === null && lateTime.late?.n === 3 && lateTime.late.of === 4);
  const wall = report([13, 14].map((n) => round("a", n, "T", { thrown: [smoke("1", "Side Alley", 0), smoke("2", "Side Alley", 0, 2000), smoke("3", "Side Alley", 0, 4000)].slice(0, n === 13 ? 3 : 2) })));
  const [wallItem] = items(wall, { view: "utility" }).data.groups[0].items;
  check("map view: landings of one grenade have letters, the same ones in a round", wallItem.typical?.marks.g?.map((g) => g.key).join() === "a,b" && wallItem.moments[0].marks.g?.map((g) => g.key ?? "-").join() === "a,b,-");
  const same = report([13, 14].map((n) => round("a", n, "T", { thrown: [{ ...smoke("1", "Shop", 0) }] })));
  check("map view: a grenade thrown from where it lands does not say from where", items(same, { view: "utility" }).data.groups[0].items[0].sub === "p1");
  // Seven grenades more often than the smokes, a flash and a smoke with the same count.
  const top = report([13, 14, 15, 16, 17, 18, 19].map((n) => round("a", n, "T", { thrown: [nade("HE", "Middle", 0, 5), ...(n < 19 ? [nade("SMOKE", "Shop", 3000, 5), nade("FLASH", "Shop", 6000, 5), nade("MOLOTOV", "Shop", 9000, 5)] : [])] })));
  check("map view: the most thrown grenade is always on top, then what closes a view", items(top, { view: "utility" }).data.lead?.map((f) => `${f.text} ${f.value}`).join() === "HE Mid 7/7,Smoke Market 6/7,Molotov Market 6/7");
  check("map view: what announces a site has its own group", set.data.groups[0].title === "Zapowiadają stronę" && set.data.groups[0].items.length === 2);
  const once = items(report([splitA(13, ["Palace", "Connector"]), { ...splitA(14, ["Palace", "Connector"]), site: null, hitS: null, aim: "A" }]), { view: "plays" }).data.groups[0].items[0];
  check("map view: one entry in two rounds shows its time and that it was one", once.cells[1] === "1:25" && once.notes?.[1] === "1/2");
  const names = report([...[2, 3].map((n) => round("a", n, "CT", { thrown: [nade("MOLOTOV", "Shop", 0, 10)] })), ...[4, 5, 6].map((n) => round("a", n, "CT", { positions: SPOTS.map(([, x, y], i) => ({ steamId: ids[i], place: "Bombsite A", x, y })), thrown: [nade("MOLOTOV", "Middle", 40, 10)] }))]);
  const setupNades = items(names, { view: "setups" }).data;
  check("map view: a grenade has one name on every view, also in a setup where most of its throws had another", items(names, { view: "utility", side: "CT" }).data.groups[0].items[0].title === "Molotov Mid" && setupNades.groups[0].items.every((i) => i.typical?.marks.g?.every((g) => setupNades.places[g.place] === "Mid")));
  const lostOnes = items(ends, { view: "rounds" }).lost;
  check("map view: with nothing filtered there is a playlist of the lost rounds", lostOnes?.n === 2 && lostOnes.playlist.includes("round=1"));
  const box = { w: 40, h: 14, r: 8 };
  const right = leaderOf({ at: [0, 0], dx: 48, dy: 0 }, box);
  check("play map: a name away from its dot gets a line back, one right at it does not", right?.from[0] === 8 && right.length === 20 && right.angle === 0 && leaderOf({ at: [0, 0], dx: 32, dy: 0 }, box) === null);
  // Two dots side by side, the left one's name asked first: to the right its line would run over the other dot.
  const [left] = layoutLabels([{ at: [500, 500], far: true, ...box }, { at: [518, 500], far: true, ...box }], { x: 0, y: 0, w: 1024, h: 1024 }, 1024);
  check("play map: the line to a name does not cross somebody else's dot", !!left && !(left.dx > 0 && left.dy === 0));
  check("map view: an empty report has empty views", ["setups", "plays", "utility", "duels", "rounds"].every((view) => items(report([]), { view }).data.groups.length === 0));

  const known = [{ name: "Wilki", steamIds: ["7", "8", "9"] }, { name: "Kruki", steamIds: ["1", "2"] }];
  check("map view: an opponent needs 3 of a known roster", [...opponentNames([{ matchId: "a", players: ["7", "8", "9", "1"] }, { matchId: "b", players: ["1", "2", "7"] }], known)].join() === "a,Wilki");
}
