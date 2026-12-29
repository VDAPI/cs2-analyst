/**
 * The rival's prep sheet: what each cell says, the habits on top and when an
 * answer is allowed, which rounds are worth watching, and the match plan two
 * people edit at once.
 */
import { createT } from "@/lib/i18n/translate";
import type { AntiStratReport, RoundBreakdown } from "@/lib/team/antistrat";
import { cellView } from "@/components/team/rival/cell-view";
import { habitView } from "@/components/team/rival/habit-view";
import { buildHabits, type Habit } from "@/lib/team/habits";
import { PLAN_ANY, PLAN_LINES_MAX, PLAN_TEXT_MAX, applyPlanOp, parsePlan, planHas, planOf, planOpSchema, planText, type PlanLine, type PlanOp } from "@/lib/team/plan";
import { approach, buildPrep, typicalRounds, type PrepCell } from "@/lib/team/prep";

const MAP = "de_mirage";
const P = ["p1", "p2", "p3", "p4", "p5"];

const round = (nr: number, side: "T" | "CT"): RoundBreakdown => ({
  matchId: "m1",
  round: nr,
  side,
  buy: "full",
  theirBuy: "full",
  won: false,
  tick: nr * 1000,
  positions: [],
  utility: [],
  thrown: [],
  paths: [],
  awp: null,
  awpKills: [],
  aim: null,
  aliveAtPlant: null,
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
  setup: null,
  aggression: [],
  retake: null,
});

type Over = Partial<RoundBreakdown>;
const reportOf = (rounds: RoundBreakdown[]): AntiStratReport => ({ version: 1, matches: [], maps: [], players: [], rounds, names: { p1: "zed" } });
const range = (from: number, n: number) => Array.from({ length: n }, (_, i) => from + i);
type Thrown = RoundBreakdown["thrown"][number];
const nade = (type: string, place: string, s: number, over: Partial<Thrown> = {}): Thrown => ({ type, place, s, by: "p1", from: null, x: 0, y: 0, fx: 100, fy: 0, ...over });
const stand = (places: string[]): RoundBreakdown["positions"] => places.map((place, i) => ({ steamId: P[i], place, x: i * 500, y: 0 }));
type Duel = RoundBreakdown["duels"][number];
/** A frag at `s`: `ours` = one of theirs fell. */
const duel = (s: number, ours: boolean, kPlace: string, vPlace: string): Duel => ({ s, ours, killer: ours ? "e1" : "p1", victim: ours ? "p2" : "e1", k: [0, 0, 0], v: [100, 0, 0], kPlace, vPlace }) as unknown as Duel;
const via = (path: string[], ids = P): RoundBreakdown["paths"] => ids.map((steamId) => ({ steamId, path, onSite: true, points: [[0, 0, 0]] }));

export function run(check: (label: string, ok: boolean) => void): void {
  const t = createT("pl");
  const names = { p1: "zed" };

  // ── Cells: the statement is the site or the setup, its count and its wins apart.
  {
    const hit = (nr: number, site: "A" | "B", over: Over = {}) => ({ ...round(nr, "T"), aim: site, site, hitS: 80, playersOnSite: 4, ...over });
    const setupA = stand(["Bombsite A", "Bombsite A", "Connector", "Bombsite B", "Bombsite B"]);
    const rounds = [
      hit(1, "B", { buy: "pistol", hitS: 30, thrown: [nade("FLASH", "Bombsite B", 25), nade("SMOKE", "Bombsite B", 27)] }),
      { ...round(2, "T"), buy: "eco" as const },
      ...range(3, 6).map((nr) => hit(nr, "A", { won: nr < 7, thrown: [nade("HE", "Bombsite A", 78), nade("FLASH", "Bombsite A", 78, { x: 900 }), nade("MOLOTOV", "Bombsite A", 77), nade("FLASH", "Connector", 79, { y: 2000 }), nade("SMOKE", "Connector", 79, { x: 3000 })] })),
      hit(9, "B", { site: null, hitS: null }),
      hit(10, "B"),
      { ...round(13, "CT"), buy: "pistol" as const, positions: setupA, won: true },
      { ...round(14, "CT"), positions: setupA, won: true },
      ...range(15, 4).map((nr) => ({ ...round(nr, "CT"), positions: setupA, won: nr === 15, thrown: [nade("SMOKE", "Connector", 10)] })),
      { ...round(19, "CT"), positions: stand(["Bombsite A", "Bombsite A", "Bombsite A", "Bombsite B", "Bombsite B"]) },
    ];
    const cells = buildPrep(reportOf(rounds), MAP);
    const cell = (m: string, side: string) => cells.find((c) => c.moment === m && c.side === side)!;
    const text = (c: PrepCell) => cellView(t, names, c);
    const full = text(cell("full", "T"));
    check("cell: the site they go for, planted or not, count and wins apart", full.title === "Na A" && full.figures.map((f) => `${f.label} ${f.value}`).join() === "grają 6/8,wygrane 4/6" && full.second === "Na B 2/8, wygrane 0/2");
    check("cell: the usual entry, only from real entries", full.facts[0] === "wejście zwykle 0:35");
    check("cell: in the order they fly, a smoke never cut", full.nades.length === 4 && full.nades.map((n) => n.type).join() === "MOLOTOV,HE,SMOKE,FLASH" && full.nades.every((n) => n.share === "6/6" && n.who === "zed"));
    const pistol = text(cell("pistol", "T"));
    check("cell: one round has a result, not shares", pistol.figures.length === 0 && pistol.result === "przegrali" && pistol.title === "Na B" && pistol.nades[1].type === "SMOKE" && pistol.nades[1].share === null && pistol.nades[1].clock === "1:28");
    check("cell: the round after a pistol says the buy, no hit is said", text(cell("afterLoss", "T")).facts.includes("eco") && text(cell("afterLoss", "T")).title === "Bez wejścia");
    const ct = cell("full", "CT");
    check("cell: a setup from real positions, the full after a pistol is another moment", ct.of === 5 && text(ct).figures[0].value === "4/5" && text(ct).title === "2 A · 1 Mid · 2 B" && ct.sample?.positions.length === 5);
    check("cell: what happened once is not a second habit", text(ct).second === null);
    check("cell: a moment without rounds says so", text(cell("afterLoss", "CT")).title === "brak rund");
    check("empty report: empty cells", buildPrep(reportOf([]), MAP).every((c) => c.of === 0 && !c.sample));
    // The rounds to watch: typical ones once each, no eco without a hit.
    const watch = typicalRounds(cells, [{ rounds: [rounds[0], rounds[1]] }, { rounds: [rounds[8]] }]);
    check("rounds to watch: once each, no empty eco, habits after the cells", new Set(watch).size === watch.length && !watch.includes(rounds[1]) && watch[watch.length - 1] === rounds[8]);
  }
  {
    const p = via(["T Spawn"], ["p1"]).map((x) => ({ ...x, points: range(0, 11).map((i): [number, number, number] => [i * 1000, 0, i]) }));
    check("route: only the last stretch before the entry", approach({ paths: p }).paths[0].points.map((x) => x[0]).join() === "7000,8000,9000,10000");
  }

  // ── Habits: one map.
  const on = (rounds: RoundBreakdown[], map = MAP, more: AntiStratReport[] = []) => {
    const report = reportOf(rounds);
    return buildHabits({ all: [report, ...more], open: { map, lanes: map, report } });
  };
  const pick = <K extends Habit["kind"]>(top: Habit[], kind: K) => top.find((h): h is Extract<Habit, { kind: K }> => h.kind === kind);
  const say = (h: Habit, maps = 1) => habitView(t, names, h, maps);
  const goes = (nr: number, aim: "A" | "B" | null, won: boolean) => ({ ...round(nr, "T"), aim, won });
  {
    // Rounds 3+: a pistol one round before would make the first another moment.
    const mix = (b: number, bWon: number, a: number, aWon: number) => [...range(3, b).map((nr, i) => goes(nr, "B", i < bWon)), ...range(3 + b, a).map((nr, i) => goes(nr, "A", i < aWon))];
    const good = pick(on(mix(7, 6, 2, 0)).top, "aim")!;
    check("aim: they win there, three on that site", good.n === 7 && good.of === 9 && good.won.n === 6 && good.answer?.key === "stack" && good.answer.site === "B" && say(good).answer === "Trzech na B" && say(good).facts.join(" | ") === "wygrane 6/7 | na A 2/9, wygrane 0/2" && say(good).ours === "CT");
    const bad = pick(on([...mix(4, 0, 3, 3), goes(20, "B", false), goes(21, "B", false)]).top, "aim")!;
    check("aim: they lose there and win on the other site; no place they die at, no advice", bad.site === "B" && bad.answer === null && say(bad).title === "Fulle na B, a wygrywają na A" && say(bad).facts.join() === "bez pistoletów wygrane: na B 0/6, na A 3/3");
    const falls = (at: number) => pick(on([...range(3, 6).map((nr, i) => ({ ...goes(nr, "B", false), duels: i < at ? [duel(40, true, "Market", "Market")] : [] })), ...range(9, 3).map((nr) => goes(nr, "A", true))]).top, "aim")!;
    check("aim: the place they fall at in half of those rounds is the one to hold", say(falls(3)).answer?.startsWith("Trzymajcie ") === true && say(falls(3)).facts[1]?.endsWith("×3 w 3 rundach") && falls(2).answer === null);
    check("aim: a few losses there prove nothing", pick(on(mix(4, 0, 3, 3)).top, "aim")!.answer === null);
    const against = (theirBuy: "full" | "eco", won: boolean, nr: number) => ({ ...goes(nr, "B", won), theirBuy });
    const easy = pick(on([...range(3, 4).map((nr) => against("eco", true, nr)), ...range(7, 4).map((nr) => against("full", nr === 7, nr))]).top, "aim")!;
    check("aim: wins over ecos are not wins against a full", easy.wonFull && easy.won.n === 1 && easy.won.of === 4 && easy.answer === null && say(easy).facts[0] === "wygrane vs full 1/4");
    const men = (nr: number, b: number, won: boolean) => ({ ...goes(nr, "B", won), theirsOnSite: { A: 5 - b, B: b } });
    const held = pick(on([men(3, 3, false), men(4, 3, false), ...range(5, 5).map((nr) => men(nr, 2, true))]).top, "aim")!;
    check("aim: three on the site stopped them, two did not", held.answer?.key === "stack" && say(held).facts[1] === "o 1:15 trzech na B broni 2/2, mniej 0/5");
    const worse = pick(on([men(3, 3, true), men(4, 3, true), ...range(5, 3).map((nr) => men(nr, 2, true)), men(8, 2, false), men(9, 2, false)]).top, "aim")!;
    check("aim: three did no better, so nobody is told to stack", worse.answer === null && worse.held === null);
    check("aim: under six fulls a fraction without an answer", ((h) => h.answer === null && !h.solid && say(h).value === "3/3")(pick(on(mix(3, 3, 0, 0)).top, "aim")!));
    check("aim: half won proves nothing", pick(on(mix(6, 3, 2, 1)).top, "aim")!.answer === null);
    check("aim: as often A as B is no favourite", pick(on(mix(4, 4, 4, 0)).top, "aim") === undefined);
  }
  {
    // A CT smoke that is always there and gone at the same time.
    const smokes = (n: number, second: number) => range(3, n).map((nr, i) => ({ ...round(nr, "CT"), positions: stand(["Bombsite A", "Bombsite A", "Connector", "Bombsite B", "Bombsite B"]), thrown: [nade("SMOKE", "Connector", 10 + (i % 3)), ...(i < second ? [nade("SMOKE", "Connector", 30)] : [])] }));
    const open = pick(on(smokes(8, 0)).top, "window")!;
    check("window: gone 18 s after it lands, go then", open.n === 8 && open.clearS === 29 && say(open).title === "Smoke Con znika o 1:26" && say(open).answer === "Wchodźcie na Con po 1:26" && say(open).ours === "T");
    check("window: one man behind it", open.alone?.n === 8 && say(open).facts.includes("Con: 1 gracz 8/8"));
    // One man behind it who shoots whoever comes in: the rounds never showed that two at once beat him.
    const trap = smokes(8, 4).map((r, i) => (i < 3 ? { ...r, duels: [duel(r.thrown[0].s + 19, false, "Connector", "Connector")] } : r));
    check("window: a gap where people die is no advice", pick(on(trap).top, "window") === undefined);
    check("window: closed again and nobody died there says nothing", pick(on(smokes(8, 4)).top, "window") === undefined);
    check("window: few rounds, no answer", pick(on(smokes(4, 0)).top, "window") === undefined);
  }
  {
    // Signs are looked for by hand, one map each.
    const banana = nade("SMOKE", "Ruins", 60, { from: "Banana" });
    const b = (nr: number, aim: "A" | "B", thrown: Thrown[]) => ({ ...round(nr, "T"), aim, thrown, paths: via(["Banana", "BombsiteB"]) });
    const shown = [...range(3, 6).map((nr) => b(nr, "B", [banana])), ...range(9, 4).map((nr) => b(nr, "A", []))];
    const sign = pick(on(shown, "de_inferno").top, "sign")!;
    check("sign: the CT smoke from Banana means B", sign.n === 6 && sign.of === 6 && sign.without.n === 0 && say(sign).answer === "A rotuje, jeden zostaje na Arch");
    const late = pick(on(shown.map((r) => ({ ...r, hitS: 62 })), "de_inferno").top, "sign")!;
    check("sign: thrown as they come in, A has to go at once", say(late).answer === "A rusza od razu, jeden zostaje na Arch" && say(late).facts[0] === "przed wejściem 0/6, reszta już w trakcie");
    check("sign: thrown from the site it guards a plant", pick(on(shown.map((r) => ({ ...r, thrown: r.thrown.map((g) => ({ ...g, from: "Bombsite B" })) })), "de_inferno").top, "sign") === undefined);
    check("sign: they go there anyway, so it says nothing", pick(on(shown.map((r) => ({ ...r, aim: "B" as const })), "de_inferno").top, "sign") === undefined);
    const out = (nr: number, n: number, aim: "A" | "B" | null) => ({ ...round(nr, "T"), aim, thrown: range(0, n).map((i) => nade("SMOKE", "Outside", 5 + i)), paths: via(n >= 2 ? ["Outside", "Secret"] : ["Lobby"]) });
    const secret = pick(on([out(3, 2, "B"), out(4, 3, "A"), out(5, 2, "B"), out(6, 2, "A"), out(7, 1, null), out(8, 1, "A"), out(9, 0, "B")], "de_nuke").top, "sign")!;
    check("sign: two smokes Outside, as many on the picture, both sites after it", say(secret).title === "2 smoki Outside → Secret" && secret.points.length === 2 && say(secret).facts.join(" | ") === "do 1:40 | bez tego 0/3 | dalej B 2 · A 2" && say(secret).answer === null);
    check("sign: never on a map without one", pick(on(shown).top, "sign") === undefined);
  }

  {
    // Frags Outside at the start, deaths there later.
    const fight = (nr: number, s: number, got: boolean) => ({ ...round(nr, "T"), duels: [got ? duel(s, false, "Silo", "Outside") : duel(s, true, "Outside", "Outside")] });
    const mix = (got: number, lost: number, laterLost: number, laterGot = 0) => on([...range(3, got).map((nr) => fight(nr, 20, true)), ...range(3 + got, lost).map((nr) => fight(nr, 15, false)), ...range(3 + got + lost, laterLost).map((nr) => fight(nr, 70, false)), ...range(3 + got + lost + laterLost, laterGot).map((nr) => fight(nr, 70, true))], "de_nuke");
    const h = pick(mix(4, 2, 4).top, "opening")!;
    check("opening: where they win the first duels and lose the later ones", h.n === 4 && h.of === 6 && h.place === "Outside" && h.later.n === 0 && h.later.of === 4 && say(h).title === "Do 1:35 wygrywają pojedynki: Outside" && say(h).answer === "Outside: bez wychylania do 1:35, uwaga na Silo" && say(h).ours === "CT");
    check("opening: even at the start is no reason to hide", pick(mix(3, 3, 4).top, "opening") === undefined);
    check("opening: they win there all round long, waiting changes nothing", pick(mix(4, 2, 2, 3).top, "opening") === undefined);
    // Two on B and the AWP on the other side.
    const ct = (nr: number, b: number, won: boolean, awpAt = 0) => ({ ...round(nr, "CT"), won, awp: P[awpAt], plantSite: "B" as const, positions: stand(["Bombsite A", "Bombsite A", ...(b === 3 ? ["Bombsite B"] : ["Bombsite A"]), "Bombsite B", "Bombsite B"]) });
    const thin = (bWon: number, awpAt = 0) => pick(on([...range(3, 5).map((nr, i) => ct(nr, 2, i < bWon, awpAt)), ...range(8, 3).map((nr) => ct(nr, 3, true, awpAt))]).top, "thin");
    const two = thin(2)!;
    check("thin: two on B, the AWP on A, and it does not hold", two.site === "B" && two.n === 5 && two.of === 8 && say(two).facts.join(" | ") === "z dwoma wygrane 2/5, z trzema 3/3 | zed z AWP poza B 8/8" && two.answer === null && say(two).ours === "T" && !two.rounds[0].won);
    const helped = pick(on([...range(3, 5).map((nr, i) => ({ ...ct(nr, 2, i < 2), shifted: i < 3 ? [{ steamId: P[2], place: "CTSpawn" }] : [] })), ...range(8, 3).map((nr) => ct(nr, 3, true))], "de_inferno").top, "thin");
    check("thin: the third man comes through CT, so that is where the smoke goes", helped?.helper?.n === 3 && say(helped).answer === "Full na B ze smokiem na CT");
    check("thin: two are enough for them", thin(4) === undefined);
    check("thin: the AWP stands there", thin(2, 4) === undefined);
  }
  {
    // Smokes on the A half, five men on B.
    const loud = (nr: number, aim: "A" | "B", ids = 1) => ({ ...round(nr, "T"), aim, site: aim, hitS: 70, thrown: [nade("SMOKE", "TopofMid", 30), nade("MOLOTOV", "TopofMid", 40)], paths: [...via(["TopofMid", "Arch", "CTSpawn", "BombsiteB"], P.slice(0, ids)), ...via(["Banana", "BombsiteB"], P.slice(ids))] });
    const f = pick(on([...range(3, 4).map((nr) => loud(nr, "B")), ...range(7, 2).map((nr) => loud(nr, "A"))], "de_inferno").top, "fake")!;
    check("fake: grenades mid, all the same B", f.site === "B" && f.n === 4 && f.of === 6 && say(f).answer === "B nie rotuje po samych granatach");
    check("fake: two of them coming that way is a split", pick(on([...range(3, 4).map((nr) => loud(nr, "B", 2)), ...range(7, 2).map((nr) => loud(nr, "A"))], "de_inferno").top, "fake") === undefined);
  }
  {
    const early = (nr: number, got: boolean) => ({ ...round(nr, "CT"), duels: [duel(12, !got, "BombsiteA", "TopofMid")] });
    const quiet = (nr: number) => round(nr, "CT");
    const h = pick(on([...range(3, 6).map((nr) => early(nr, true)), ...range(9, 6).map(quiet)]).top, "pick")!;
    check("pick: frags at one place at the start", h.n === 6 && h.of === 12 && h.duels.of === 6 && h.answer?.key === "smokeFirst");
    check("pick: even fights are no pick", pick(on([...range(3, 6).map((nr) => early(nr, nr % 2 === 0)), ...range(9, 6).map(quiet)]).top, "pick") === undefined);
  }

  // ── Habits: every map.
  const entry = (matchId: string, nr: number, hitS: number) => ({ ...round(nr, "T"), matchId, site: "A" as const, hitS });
  const tempo = (early: number, late: number, demos = 2) => {
    const all = [...range(3, early).map((nr) => entry("m1", nr, 25)), ...range(3 + early, late).map((nr, i) => entry(i % demos ? "m2" : "m1", nr, 70))];
    return pick(buildHabits({ all: [reportOf(all)], open: null }).top, "tempo")!;
  };
  const slow = tempo(0, 12);
  check("tempo: never before 1:15, rotate only on three", slow.pace === "slow" && slow.n === 12 && say(slow, 2).title === "Wchodzą późno: zwykle 0:45" && say(slow, 2).facts[0] === "przed 1:15 ani razu" && say(slow, 2).answer === "Przed 1:15 rotujcie tylko, gdy widać trzech" && say(slow, 2).scope === "z 2 map" && say(slow, 1).scope === null);
  check("tempo: one early entry is said", ((h) => h.n === 19 && say(h).facts[0] === "po 1:15 19/20")(tempo(1, 19)));
  check("tempo: one demo or few entries is only a fraction", tempo(0, 12, 1).pace === null && tempo(0, 8).answer === null && say(tempo(0, 8)).title === "Wejścia przed 1:15");
  check("tempo: rushing in half of them", tempo(6, 6).pace === "fast" && tempo(6, 6).answer === null);
  {
    const fulls = (side: "T" | "CT", n: number, awp: number, from = 3) => range(from, n).map((nr, i) => ({ ...round(nr, side), awp: i < awp ? "p1" : null }));
    const awp = (rounds: RoundBreakdown[]) => pick(buildHabits({ all: [reportOf(rounds)], open: null }).top, "awp")!;
    const def = awp([...fulls("CT", 12, 5), ...fulls("T", 12, 1, 30)]);
    check("awp: none when they attack and nobody's on defence", def.mode === "attack" && def.n === 11 && def.of === 12 && say(def).title === "Gdy atakują, prawie bez AWP" && say(def).ours === "CT" && def.answer === null);
    const both = awp([...fulls("CT", 12, 9), ...fulls("T", 12, 6, 30)]);
    check("awp: on both sides only who has it", both.mode === "who" && both.answer === null && say(both).title === "Ich AWP w obronie: zed" && say(both).facts[0] === "w ataku 6/12");
    check("awp: too few attacks seen, no answer", awp([...fulls("CT", 12, 9), ...fulls("T", 5, 0, 30)]).answer === null);
    const none = awp([...fulls("CT", 12, 1), ...fulls("T", 12, 0, 30)]);
    check("awp: hardly ever one", none.mode === "none" && say(none).title === "Prawie nie grają AWP" && say(none).value === "23/24");
  }
  {
    const lost = (matchId: string): RoundBreakdown[] => [{ ...round(1, "T"), matchId, buy: "pistol" }, { ...round(2, "T"), matchId, buy: "force", won: matchId === "m1" }];
    const { top, buy } = buildHabits({ all: [reportOf(lost("m1")), reportOf(lost("m2"))], open: null });
    check("buy: after lost pistols over every map, wins apart", buy?.n === 2 && buy.of === 2 && buy.won === 1 && top.includes(buy) && say(buy).title === "Po przegranym pistolecie: force");
    check("buy: with a map open it stands under the pistols, not twice", !on(lost("m1")).top.some((h) => h.kind === "buy") && on(lost("m1")).buy != null);
    check("one demo with nothing in it still says something, without an answer", ((top) => top.length === 1 && top[0].kind === "pistols" && say(top[0]).value === "0/1" && top[0].answer === null)(on([{ ...round(1, "T"), buy: "pistol" }]).top));
  }
  {
    const many = [...range(3, 9).map((nr) => ({ ...goes(nr, "B", true), site: "B" as const, hitS: 70 })), ...range(15, 9).map((nr) => ({ ...round(nr, "CT"), awp: "p1", thrown: [nade("SMOKE", "Connector", 10)] }))];
    const top = on(many).top;
    check("top: at most five, one of a kind, an answer goes before a bare fact", top.length <= 5 && new Set(top.map((h) => h.kind)).size === top.length && top[0].kind === "aim" && top.findIndex((h) => !h.answer) >= top.filter((h) => h.answer).length);
    check("top: an answer only with six tries and more than half", top.every((h) => !h.answer || (h.of >= 6 && (h.kind === "opening" || h.kind === "pick" || h.kind === "push" || h.n * 2 > h.of))));
  }

  // ── The plan: one change at a time.
  const op = (raw: unknown): PlanOp | null => planOpSchema.safeParse(raw).data ?? null;
  const add = (text: string, side: "CT" | "T" = "CT") => op({ op: "add", map: MAP, side, text })!;
  const apply = (lines: PlanLine[], o: PlanOp, id = "x") => {
    const r = applyPlanOp(lines, o, id);
    return r.ok ? r.lines : lines;
  };
  let plan = apply([], add("  Trzech na B,\n Con pusty "), "1");
  check("plan: a line is folded to one line", plan[0].text === "Trzech na B, Con pusty");
  // Two people: both changes are applied to the current plan, whoever comes second.
  plan = apply(apply(plan, add("Smoke Window", "T"), "2"), op({ op: "edit", id: "1", text: "Czterech na B" })!);
  check("plan: an edit keeps a teammate's line", plan.length === 2 && plan[0].text === "Czterech na B" && plan[1].id === "2");
  check("plan: the same line twice is one line", apply(plan, add("smoke window", "T"), "3").length === 2 && planHas(plan, { map: MAP, side: "T", text: "SMOKE Window" }) && !planHas(plan, { map: MAP, side: "CT", text: "Smoke Window" }));
  const gone = applyPlanOp(plan, op({ op: "edit", id: "9", text: "x" })!, "4");
  check("plan: editing a removed line says so", !gone.ok && gone.error === "gone");
  check("plan: removing twice is fine", apply(apply(plan, { op: "remove", id: "1" }), { op: "remove", id: "1" }).length === 1);
  let full: PlanLine[] = [];
  for (let i = 0; i < PLAN_LINES_MAX; i++) full = apply(full, add(`l${i}`), `f${i}`);
  const over = applyPlanOp(full, add("one more"), "z");
  check("plan: a side is capped, the other is not", full.length === PLAN_LINES_MAX && !over.ok && over.error === "limit" && applyPlanOp(full, add("ok", "T"), "z").ok);
  check("plan: as a message, a half without lines left out", planText({ title: "Orka", sides: { CT: "Bronimy", T: "Atakujemy" }, lines: [plan[0]], map: MAP, url: "https://x/y" }) === "**Orka**\n**Bronimy**\n- Czterech na B\n<https://x/y>");
  check("plan: bad changes refused", !op({ op: "add", map: MAP, side: "CT", text: "  " }) && !op({ op: "add", map: MAP, side: "CT", text: "x".repeat(PLAN_TEXT_MAX + 1) }) && !op({ op: "add", map: "../x", side: "CT", text: "x" }) && !op({ op: "set", lines: [] }));
  const wide = [{ id: "a", map: PLAN_ANY, side: "CT" as const, text: "Bez rotacji" }, { id: "b", map: MAP, side: "CT" as const, text: "Trzech na B" }];
  check("plan: a line for every map stands in the plan of each", planOf(wide, MAP, "CT").length === 2 && planOf(wide, "de_nuke", "CT").map((l) => l.id).join() === "a" && planOf(wide, PLAN_ANY, "CT").length === 1 && planOf(wide, MAP, "T").length === 0);
  check("plan: stored junk is dropped line by line", parsePlan(null).length === 0 && parsePlan("x").length === 0 && parsePlan({ lines: [plan[0], { id: 1 }, plan[1]] }).length === 2);
}
