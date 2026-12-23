/**
 * The rival's prep sheet: what each cell says, which rounds are worth
 * watching, our answers, and the match plan two people edit at once.
 */
import { createT } from "@/lib/i18n/translate";
import type { RoundBreakdown, RoundDuel } from "@/lib/team/antistrat";
import { cellView } from "@/components/team/rival/cell-view";
import { PLAN_LINES_MAX, PLAN_TEXT_MAX, applyPlanOp, parsePlan, planHas, planOpSchema, type PlanLine, type PlanOp } from "@/lib/team/plan";
import type { Play } from "@/lib/team/plays";
import { buildPrep, buildWatch, cellHead, typicalRounds, watchAnswer, type PrepCell, type Watch } from "@/lib/team/prep";

const MAP = "de_mirage";

const round = (nr: number, side: "T" | "CT"): RoundBreakdown => ({
  matchId: "m1",
  round: nr,
  side,
  buy: "full",
  won: false,
  tick: nr * 1000,
  positions: [],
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
  endS: 60,
  endReason: "ELIMINATION",
  duels: [],
  score: [0, 0],
  setup: null,
  aggression: [],
  retake: null,
});

const split: Play = { kind: "split", late: false, site: "A", lanes: [{ lane: "Con", ids: ["1", "2"] }, { lane: "Palace", ids: ["3"] }], rest: [] };

const cell = (over: Partial<PrepCell>): PrepCell => ({ moment: "full", side: "T", of: 0, wins: 0, hits: 0, site: null, play: null, setup: null, lone: [], buys: [], sample: null, nades: [], rounds: [], ...over });

export function run(check: (label: string, ok: boolean) => void): void {
  // ── What a cell says.
  const head = (over: Partial<PrepCell>) => cellHead(cell(over));
  check("cell: no round", head({}).kind === "empty");
  check("cell: one round is an example", head({ of: 1, hits: 1, site: { site: "A", n: 1, won: 0 } }).kind === "example");
  const play = { play: split, n: 3, won: 1, hitS: 45 };
  const often = head({ of: 9, hits: 9, site: { site: "A", n: 6, won: 4 }, play });
  check("cell: a play they repeat, out of every round", often.kind === "play" && often.n === 3 && often.of === 9);
  const rare = head({ of: 30, hits: 15, site: { site: "B", n: 9, won: 5 }, play });
  check("cell: a rare play gives way to the site, out of the hits", rare.kind === "site" && rare.n === 9 && rare.of === 15);
  check("cell: never reached a site", head({ of: 3 }).kind === "noHit");
  check("cell: nothing repeats", head({ of: 3, hits: 2 }).kind === "mixed" && head({ side: "CT", of: 3 }).kind === "mixed");
  const setup = head({ side: "CT", of: 4, setup: { A: 2, mid: 1, B: 2, n: 3, won: 2 } });
  check("cell: a CT setup", setup.kind === "setup" && setup.n === 3 && setup.of === 4);

  const t = createT("pl");
  const small = cellView(t, "pl", MAP, cell({ of: 4, wins: 2, hits: 4, site: { site: "A", n: 4, won: 1 }, play }));
  check("cell text: play, lanes, clock, wins of that play", small.title === "Split A: Con + Palace" && small.value === "3/4" && small.facts.includes("wejście 1:10") && small.facts[0] === "wygrane 1/3");
  check("cell text: percent only from 8 rounds", cellView(t, "pl", MAP, cell({ of: 9, hits: 9, play })).value === "33%");
  check("cell text: what they buy after a pistol", cellView(t, "pl", MAP, cell({ moment: "afterLoss", of: 3, buys: [{ buy: "eco", n: 3 }] })).facts.includes("eco 3/3"));

  check("cell text: one round has no shares", JSON.stringify(cellView(t, "pl", MAP, cell({ moment: "afterWin", of: 1, wins: 1, buys: [{ buy: "full", n: 1 }] })).facts) === '["wygrana","full"]');

  const wins = (over: Partial<PrepCell>) => cellView(t, "pl", MAP, cell({ of: 30, wins: 20, ...over })).facts[0];
  check("cell text: wins of the site they go to", wins({ hits: 15, site: { site: "B", n: 9, won: 5 }, play }) === "wygrane 5/9");
  check("cell text: wins of a setup, of every round without one", wins({ side: "CT", setup: { A: 2, mid: 1, B: 2, n: 12, won: 9 } }) === "wygrane 9/12" && wins({ side: "CT" }) === "wygrane 20/30");

  const unit = (over: Partial<PrepCell>) => cellView(t, "pl", MAP, cell(over)).unit;
  check("cell text: a bare share names what was counted, a percent keeps its share", unit({ of: 3, hits: 3, play }) === "tak zagrali" && unit({ of: 30, hits: 9, play }) === "3/30 rund" && unit({ side: "CT", of: 3 }) === "rundy");

  // ── "At most one on B": entries count, planted or not; fulls right after a pistol are another cell.
  const duel = (vPlace: string): RoundDuel => ({ s: 40, killer: "r1", victim: "x", ours: false, weapon: "ak47", k: [0, 0], v: [0, 0], kPlace: "Bombsite B", vPlace, traded: false });
  const ct = (nr: number, over: Partial<RoundBreakdown>): RoundBreakdown => ({ ...round(nr, "CT"), won: true, setup: { A: 2, mid: 2, B: 1 }, ...over });
  const stats = [
    ct(1, { buy: "pistol" }),
    ct(2, {}),
    ct(3, { won: false, plantS: 40, plantSite: "B" }),
    ct(4, { duels: [duel("Bombsite B")] }),
    ct(5, { duels: [duel("Apartments")] }),
    ct(6, { duels: [duel("Bombsite B")], plantS: 50, plantSite: "A" }),
    ct(7, { setup: { A: 3, mid: 2, B: 0 } }),
    ct(8, {}),
    ct(9, {}),
  ];
  const alone1 = buildWatch({ version: 1, matches: [], maps: [], players: [], rounds: stats, names: {} }, MAP).find((w) => w.kind === "alone");
  check("watch: full rounds are the sheet's full rounds", alone1?.of === 7 && alone1.n === 7);
  check("watch: an entry beaten before the plant counts, a fight outside or a plant elsewhere doesn't", alone1?.effect?.n === 1 && alone1.effect.of === 2);

  check("watch: an answer needs six tries and more than half of them", alone1 != null && !alone1.proven && watchAnswer(MAP, alone1) === null);

  const many = (lost: number) => [1, 2, 3, 4, 5, 6, 7, 8].map((nr) => ct(nr, { plantS: 40, plantSite: "B", won: nr > lost }));
  const watchIn = (rounds: RoundBreakdown[]) => buildWatch({ version: 1, matches: [], maps: [], players: [], rounds, names: {} }, MAP);
  check("watch: half is not a proof, more than half is", watchIn(many(4)).find((w) => w.kind === "alone")?.proven === false && watchIn(many(5)).find((w) => w.kind === "alone")?.proven === true);

  // The AWPer: his opening kills are counted in the very rounds his spot is.
  const at = { steamId: "awp", x: 0, y: 0, place: "Bombsite A" };
  const pick: RoundDuel = { ...duel("Palace"), killer: "awp", weapon: "awp", kPlace: "Bombsite A" };
  const awpRounds = (lost: number) => [
    ct(1, { buy: "pistol" }),
    ...[2, 3].map((nr) => ct(nr, { buy: "force", duels: [pick], positions: [at] })),
    ...[4, 5, 6, 7, 8, 9, 10].map((nr) => ct(nr, { setup: { A: 2, mid: 1, B: 2 }, positions: [at], duels: nr < 7 ? [pick, duel("Bombsite B")] : [duel("Bombsite B")], won: nr - 3 > lost })),
  ];
  const awpWatch = (lost: number) => watchIn(awpRounds(lost)).find((w) => w.kind === "awp");
  const idle = awpWatch(2);
  check("watch: AWP opening kills out of the full rounds, no answer without proof", idle?.of === 7 && idle.effect?.kind === "opening" && idle.effect.n === 3 && idle.effect.of === 7 && !idle.proven);
  const other = awpWatch(4);
  check("watch: the other site is the answer once they lose the entries there", other?.proven === true && other.effect?.kind === "entries" && other.effect.site === "B" && other.effect.n === 4 && JSON.stringify(watchAnswer(MAP, other)) === '{"key":"goSite","site":"B"}');

  // ── The cell and the "watch" next to it tell one story.
  const fulls = [ct(1, { buy: "pistol" }), ct(2, { buy: "eco" }), ...[3, 4, 5].map((nr) => ct(nr, { setup: { A: 2, mid: 1, B: 2 } })), ct(6, {}), ct(7, { setup: { A: 1, mid: 3, B: 1 } }), ct(8, { setup: { A: 0, mid: 4, B: 1 } }), ct(9, {})];
  const fullCt = buildPrep({ version: 1, matches: [], maps: [], players: [], rounds: fulls, names: {} }, MAP).find((c) => c.moment === "full" && c.side === "CT")!;
  check("cell: one man on B in more rounds than their usual two", fullCt.setup?.B === 2 && fullCt.setup.n === 3 && JSON.stringify(fullCt.lone) === '[{"site":"B","n":4,"of":7}]' && cellView(t, "pl", MAP, fullCt).facts.includes("na B najwyżej jeden 4/7"));

  // ── Rounds to watch: typical ones once each, no eco without a hit.
  const a = round(1, "T");
  const b = round(2, "CT");
  const eco = round(3, "T");
  const watchOf = (w: Partial<Watch>): Watch => ({ kind: "retake", side: "CT", params: {}, n: 3, of: 6, effect: null, proven: true, rounds: [], ...w });
  const rounds = typicalRounds(
    [cell({ of: 2, hits: 2, site: { site: "A", n: 2, won: 0 }, sample: a }), cell({ side: "CT", of: 1, sample: b }), cell({ moment: "afterLoss", of: 2, sample: eco })],
    [watchOf({ rounds: [b, a] })]
  );
  check("rounds to watch: in order, once each, no empty eco", rounds.length === 2 && rounds[0] === a && rounds[1] === b);

  // ── Answers follow from the statement.
  const answer = (w: Partial<Watch>) => watchAnswer(MAP, watchOf(w));
  check("answer: smoke the AWP's mid spot", JSON.stringify(answer({ kind: "awp", params: { place: "Window" } })) === '{"key":"smoke","place":"Window"}');
  check("answer: AWP on a site, go to the other", JSON.stringify(answer({ kind: "awp", params: { place: "A" } })) === '{"key":"goSite","site":"B"}' && JSON.stringify(watchAnswer("de_x", watchOf({ kind: "awp", params: { place: "Bombsite B" } }))) === '{"key":"goSite","site":"A"}');
  const alone = answer({ kind: "alone", params: { site: "B" } });
  check("answer: lone defender, fast hit through the map's lanes", alone?.key === "fastSite" && alone.site === "B" && alone.via === "B Apps + Short");
  const plain = watchAnswer("de_x", watchOf({ kind: "alone", params: { site: "A" } }));
  check("answer: no lane names invented for a map without a table", plain?.key === "fastSite" && plain.via === null);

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
  check("plan: bad changes refused", !op({ op: "add", map: MAP, side: "CT", text: "  " }) && !op({ op: "add", map: MAP, side: "CT", text: "x".repeat(PLAN_TEXT_MAX + 1) }) && !op({ op: "add", map: "../x", side: "CT", text: "x" }) && !op({ op: "set", lines: [] }));
  check("plan: stored junk is dropped line by line", parsePlan(null).length === 0 && parsePlan("x").length === 0 && parsePlan({ lines: [plan[0], { id: 1 }, plan[1]] }).length === 2);
}
