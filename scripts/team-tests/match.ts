/** The team view of one match: loss reasons and their moments, plays, the round's picture and timeline. */
import { analyzeRival, type AntiStratMatch, type RoundBreakdown, type RoundDuel } from "../../src/lib/team/antistrat";
import { createT } from "../../src/lib/i18n/translate";
import { teamMatchEn } from "../../src/lib/i18n/messages/team/match.en";
import { teamMatchPl } from "../../src/lib/i18n/messages/team/match.pl";
import { bestLead, keyMoment, lossReason, untradedOpening } from "../../src/lib/team/loss-reason";
import { lineOf, listTotals, matchLine } from "../../src/lib/team/match-list";
import { REPLAY_LEAD_S, matchNades, matchView, openingsOf, playRows, provenAdvice, roundView, sharedFacts, successRate, tickAt, usualSpot, whyGroups, whyInsights } from "../../src/lib/team/match-view";
import { peopleTable } from "../../src/lib/team/map-view";

const US = ["u1", "u2", "u3", "u4", "u5"];
const TICK = 64;

const duel = (s: number, ours: boolean, over: Partial<RoundDuel> = {}): RoundDuel => ({
  s, ours, killer: ours ? "e1" : "u1", victim: ours ? "u2" : "e1", weapon: "ak47", k: [0, 0], v: [500, 0], kPlace: "Connector", vPlace: "Top of Mid", traded: false, ...over,
});

const round = (n: number, over: Partial<RoundBreakdown> = {}): RoundBreakdown => ({
  matchId: "m1", round: n, side: "T", buy: "full", theirBuy: "full", won: false, tick: 10_000, positions: [], utility: [], thrown: [], paths: [], awp: null, awpKills: [], aim: null, aliveAtPlant: null,
  site: null, pace: null, hitS: null, planted: false, plantS: null, plantAt: null, plantSite: null, playersOnSite: 0, lurkers: [], theirsOnSite: null,
  endS: 90, endReason: "ELIMINATION", duels: [], score: [0, n], setup: null, aggression: [], retake: null, ...over,
});

const report = (rounds: RoundBreakdown[]) => ({
  ...analyzeRival({ rival: US, matches: [], maps: {} }),
  matches: [{ matchId: "m1", map: "de_mirage", date: "2026-01-01", rivalScore: 0, oppScore: 13 }],
  names: { u1: "ala", u2: "bob", u3: "cez", u4: "dan", u5: "ewa", e1: "foe" },
  rounds,
});

/** Two CT rounds on Mirage: u1 on Stairs, then on A; u2 dies to e1 at 0:30, e1 smoked at 0:20 and at 0:05. */
function stored(): AntiStratMatch {
  const ids = [...US, "e1", "e2", "e3", "e4", "e5"];
  const start = (n: number) => n * 10_000;
  const base = { attackerPosX: 700, attackerPosY: 0, attackerPosZ: 0, victimPosX: 200, victimPosY: 0, victimPosZ: 0 };
  return {
    matchId: "m1", map: "de_mirage", date: "2026-01-01", tickRate: TICK, scoreCT: 0, scoreT: 2, rivalSide: "CT", bombs: [], economy: [],
    players: ids.map((steamId) => ({ steamId, name: steamId, team: steamId.startsWith("u") ? "CT" : "T", kills: 0, deaths: 0, adr: 0, hltvRating: 1, firstKills: 0, firstDeaths: 0 })),
    kills: [1, 2].map((n) => ({ ...base, tick: start(n) + 30 * TICK, roundNumber: n, attackerSteamId: "e1", victimSteamId: "u2", weapon: "awp" })) as AntiStratMatch["kills"],
    grenades: [5, 20].map((s) => ({ roundNumber: 1, tick: start(1) + s * TICK, throwerSteamId: "e1", type: "SMOKE", landX: s, landY: 0, landZ: 0 })),
    rounds: [1, 2].map((n) => ({
      number: n, startTick: start(n), endTick: start(n) + 60 * TICK, winner: "T", winReason: "ELIMINATION", ctScore: 0, tScore: n,
      frames: Array.from({ length: 121 }, (_, i) => ({
        tick: start(n) + (i * TICK) / 2,
        players: ids.map((steamId, k) => ({ steamId, team: steamId.startsWith("u") ? ("CT" as const) : ("T" as const), x: k * 100 + i, y: n, z: 0, velX: 0, velY: 0, isAlive: steamId !== "u2" || i <= 60 })),
      })),
    })),
  };
}

export function run(check: (label: string, ok: boolean) => void): void {
  const t = createT("pl");
  const none = () => undefined;

  // ── Reasons that sounded wrong on real rounds.
  const levelled = round(5, { duels: [duel(10, true), duel(14, false), duel(30, true), duel(40, true)] });
  check("first death levelled later is not why the round was lost", untradedOpening(levelled) === null && lossReason(levelled, none) === "other");
  check("first death never levelled is", lossReason(round(5, { duels: [duel(10, true), duel(20, true), duel(30, false)] }), none) === "opening");
  const thrown = round(6, { duels: [duel(10, false), duel(20, false), duel(21, true), duel(40, true), duel(50, true)] });
  check("a lead counts when held for 5 s, at the size it was held", bestLead(thrown)?.them === 4 && bestLead(thrown)?.us === 5 && lossReason(thrown, none) === "advantage");
  const comeback = round(7, { duels: [duel(10, true), duel(20, false), duel(25, false), duel(40, true), duel(50, true)] });
  check("a lead won back and lost beats the first death", lossReason(comeback, none) === "advantage");
  const hopeless = [duel(10, true), duel(12, true), duel(14, true)];
  check("a plant at 2v5 does not make it a lost post-plant", lossReason(round(8, { duels: hopeless, plantS: 30, planted: true }), none) === "opening");
  check("a retake at 2v5 is not the reason either", lossReason(round(8, { side: "CT", duels: hopeless, plantS: 30, retake: { alive: 2, result: "lost" } }), none) === "opening");

  // ── The moment to open the replay at.
  check("moment: the death that started losing the lead", keyMoment(comeback, "advantage").s === 40);
  check("moment: the last time the numbers tipped", keyMoment(levelled, "other").s === 30);
  check("moment: the plant for a post-plant, with the first death after it", keyMoment(round(9, { plantS: 50, duels: [duel(20, true), duel(60, true)] }), "postPlant").s === 50 && keyMoment(round(9, { plantS: 50, duels: [duel(20, true), duel(60, true)] }), "postPlant").duel?.s === 60);
  check("moment: the last seconds when time ran out", keyMoment(round(9, { endS: 115 }), "time").s === 100);
  check("moment: a won round turns on the kill that put us ahead", keyMoment(round(9, { won: true, duels: [duel(10, true), duel(20, false), duel(30, false)] }), null).s === 30);
  check("moment: no duels, no plant: the start", keyMoment(round(9), "other").s === 0);
  check("ticks count from the one known second", tickAt(round(1), 15, TICK) === 10_000 && tickAt(round(1, { hitS: 40 }), 30, TICK) === 10_000 - 640 && tickAt(round(1, { side: "CT" }), 21, TICK) === 10_064 && tickAt(round(1, { tick: 10 }), 0, TICK) === 0);

  // ── Rows of "why".
  const lost = [
    round(1, { buy: "pistol" }), round(2, { buy: "eco" }), round(3, { buy: "eco" }),
    round(4, { duels: [duel(10, true)] }), round(5, { duels: [duel(12, true)] }),
    thrown, comeback, round(8, { plantS: 50, planted: true }), round(9, { buy: "force" }), round(10, { won: true }),
  ];
  const { top, rest } = whyGroups(lost);
  check("why: at most three rows, pistol together with the rounds after it", top.length === 3 && rest.length > 0 && top[0].reason === "pistol" && top[0].rounds.length === 3);
  const { rows, rest: others } = whyInsights(t, report(lost), "ours");
  const all = [...rows.flatMap((r) => r.rounds), ...others.map((r) => r.round)].sort((a, b) => a - b);
  check("why: every lost round in one row or named among the rest", all.join() === lost.filter((r) => !r.won).map((r) => r.round).join());
  check("why: numbers from 1, values are round counts", rows.every((r, i) => r.nr === i + 1 && r.value === String(r.rounds.length) && r.compare === "z 9"));
  const deaths = rows.find((r) => r.title === teamMatchPl.why.opening)!;
  check("why: where and who died first", deaths.who === "Top Mid\u00a0×2 · bob ginie\u00a0×2" && deaths.side === "T");
  const facts = (...rounds: RoundBreakdown[]) => sharedFacts(t, { reason: "opening", rounds }, (id) => id, (p) => p).join(" · ").replaceAll("\u00a0", " ");
  const died = (n: number, victim: string, killer: string, vPlace: string) => round(n, { duels: [duel(10, true, { victim, killer, vPlace })] });
  check("why: only what came back twice, most repeated first", facts(died(1, "u1", "e1", "Long"), died(2, "u1", "e2", "Short"), died(3, "u1", "e2", "Con")) === "u1 ginie ×3 · e2 zabija ×2");
  check("why: nothing came back, so the victims, never a picked one", facts(died(1, "u1", "e1", "Long"), died(2, "u2", "e2", "Short")) === "u1, u2");
  check("why: one round tells what happened", facts(died(1, "u1", "e1", "Long")) === "Long · e1 zabija u1");
  check("why: no advice about strangers", whyInsights(t, report(lost), "other").rows.every((r) => !r.advice));
  const none2 = whyInsights(t, report([round(1, { won: true })]), "ours");
  check("why: nothing lost, no rows", none2.rows.length + none2.rest.length === 0);

  // ── Advice only from what came back, and only when it is true.
  const peek = (n: number, smokeS: number | null, over: Partial<RoundDuel> = {}) =>
    round(n, {
      duels: [duel(9, true, { victim: `u${n}`, weapon: "awp", kPlace: "Snipers Nest", vPlace: "Top of Mid", v: [1700, 0], ...over })],
      thrown: smokeS === null ? [] : [{ type: "SMOKE", place: "Snipers Nest", s: smokeS, by: "u1", from: null, x: 0, y: 0 }],
    });
  const advise = (rounds: RoundBreakdown[], whose: "ours" | "rival" = "ours", all: RoundBreakdown[] = rounds) =>
    provenAdvice(t, { reason: "opening", rounds }, all, whose, "de_mirage", (id) => id);
  check("advice: died twice to the same angle before our smoke was up: wait for it", advise([peek(1, 9), peek(2, 8.5)]) === "Na Top Mid dopiero, gdy stoi smoke Window.");
  check("advice: the smoke stood there, so it was not that", advise([peek(1, 4), peek(2, 4)]) === null);
  check("advice: a spot the team never smokes in the match is not called smokeable", advise([peek(1, null), peek(2, null)]) === null);
  check("advice: a smoke thrown there in another round proves they can", advise([peek(1, null), peek(2, null)], "ours", [peek(1, null), peek(2, null), peek(3, 7)]) !== null);
  check("advice: once is no habit", advise([peek(1, 9), peek(2, 9, { kPlace: "Connector", vPlace: "Bombsite A" })]) === null);
  const lone = [1, 2].map((n) => round(n, { duels: [duel(30, true, { victim: "u4", killer: `e${n}`, kPlace: `P${n}`, v: [100, 0] })] }));
  check("advice: the same player alone in the same place: a mate for ours, a wait for a rival's", advise(lone) === "u4 na Top Mid tylko z kimś do wymiany." && advise(lone, "rival") === "Trzymajcie Top Mid: u4 ginie tam pierwszy, bez wymiany.");
  const led = [round(1, { won: true, duels: [duel(10, false)] }), thrown, comeback];
  check("why: leads won of leads had, not only the lost ones", successRate(led, "advantage")?.won === 1 && successRate(led, "advantage")?.of === 3 && successRate(led, "opening") === null);

  // A lead given away is the death that evened it out, not the first one of a lead that still held.
  const given = round(1, { side: "CT", duels: [duel(10, false), duel(12, false), duel(30, true), duel(40, true), duel(50, true)] });
  check("why: the moment a lead was gone", bestLead(given)?.us === 5 && keyMoment(given, "advantage").s === 40);

  // ── Plays.
  const path = (steamId: string, places: string[], onSite: boolean) => ({ steamId, path: places, onSite, points: [[0, 0, 0], [300, 0, 10], [600, 0, 20]] as Array<[number, number, number]> });
  const split = (n: number, won: boolean) =>
    round(n, { won, site: "A", hitS: 60, paths: [path("u1", ["T Ramp", "Bombsite A"], true), path("u2", ["T Ramp", "Bombsite A"], true), path("u3", ["Connector", "Bombsite A"], true)] });
  const stand = (a: number, mid: number, b: number) =>
    [...Array(a).fill("Bombsite A"), ...Array(mid).fill("Connector"), ...Array(b).fill("Bombsite B")].map((place: string, i) => ({ steamId: `u${i}`, place, x: 0, y: 0 }));
  const ct = (n: number, won: boolean, a: number) => round(n, { side: "CT", won, setup: { A: a, mid: 1, B: 4 - a }, positions: stand(a, 1, 4 - a) });
  const played = playRows(t, report([split(1, true), split(2, false), ct(13, true, 2), ct(14, true, 1), ct(15, false, 3), ct(16, false, 2)]));
  check("plays: name, won of played, usual lanes", played.rows[0].title === "Split A" && played.rows[0].rounds.map((r) => r.won).join() === "true,false" && played.rows[0].who === "Con + Rampa 2");
  check("plays: CT setups after, one-offs named on their own", played.rows.length === 2 && played.rows[1].side === "CT" && played.rest.map((r) => r.round).join() === "14,15" && played.rest.every((r) => r.label !== ""));

  check("plays: a setup names only where somebody stands", played.rows[1].title === "2 A · 1 Mid · 2 B" && playRows(t, report([1, 2].map((n) => round(n, { side: "CT", setup: { A: 4, mid: 0, B: 1 }, positions: stand(4, 0, 1) })))).rows[0].title === "4 A · 1 B");

  const versus = playRows(t, report([{ ...split(1, true), theirBuy: "eco" }, split(2, false), split(3, true)])).rows[0].full;
  check("plays: both on a full buy counted apart", versus?.won === 1 && versus.of === 2 && played.rows[0].full === null);

  // ── Grenades: rounds, not throws.
  const nade = (s: number, x: number, by = "u1") => ({ type: "SMOKE", place: "Top of Mid", s, by, from: null, x, y: 0 });
  const nades = matchNades(t, report([round(1, { side: "CT" }), round(13, { thrown: [nade(10, 0), nade(30, 40)] }), round(14, { thrown: [nade(12, 20)] }), round(15, { thrown: [{ ...nade(5, 2000, "u2"), place: "Bombsite A" }] })]), { tickRate: TICK, rows: 5 });
  check("nades: two in one round count once, out of the side's rounds; thrown in one round only is left out", nades.length === 1 && nades[0].side === "T" && nades[0].of === 3 && nades[0].top.map((g) => `${g.name} ${g.place} ${g.by} ${g.n}`).join() === "Smoke Top Mid ala 2");
  check("nades: opens its first round before that throw", nades[0].top[0].first.round === 13 && nades[0].top[0].first.player === "u1" && nades[0].top[0].first.tick === tickAt(round(13), 4, TICK));

  // ── One round.
  const where = (steamId: string, x: number) => ({ steamId, x, y: 0, ours: steamId.startsWith("u") });
  const noHit = roundView(t, report([]), round(4, { moment: { s: 12, alive: [where("u3", 300), where("e1", 10)], nades: [{ type: "SMOKE", x: 5, y: 5 }] }, duels: [duel(12, true), duel(20, true, { victim: "u3" })], paths: [path("u2", ["Top of Mid"], false), path("u3", ["Top of Mid"], false)] }), { tickRate: TICK, reason: "opening" });
  check("round: the map is the key moment: the living where they were, the dead crossed, nobody twice", noHit.map.players.map((p) => `${p.name} ${p.x}${p.state ? " x" : ""}`).join() === "cez 300,foe 10,bob 500 x" && noHit.map.lines.length === 1 && noHit.map.nades.length === 1 && noHit.map.routes.every((r) => r.faint && r.points.length === 2));
  check("round: key moment opens the replay a little earlier, on the player", noHit.key.clock === "1:43" && noHit.key.tick === 10_000 - (3 + REPLAY_LEAD_S) * TICK && noHit.key.player === "u2" && noHit.key.us === 4 && noHit.key.them === 5);
  check("round: the death that decided it, from where and at how many", noHit.turn?.us === 4 && noHit.turn.at.join() === "500,0" && noHit.turn.from.join() === "0,0" && noHit.turn.tick === noHit.key.tick);
  check("round: a round nobody's death decided has none", roundView(t, report([]), round(9, { endS: 115 }), { tickRate: TICK, reason: "time" }).turn === null);
  const hit = roundView(t, report([]), { ...split(5, false), plantS: 70, plantSite: "A", plantAt: [1, 2], endS: 100, endReason: "BOMB_DEFUSED", duels: [duel(20, false), duel(80, true), duel(100, true, { victim: "u3" })] }, { tickRate: TICK, reason: "postPlant" });
  check("round: lanes with how many, none for one", hit.map.routes.map((r) => r.badge ?? "-").sort().join() === "-,×2");
  check("round: deaths after the plant are not on the picture of the plant", hit.key.clock === "C4 0:40" && hit.map.lines.length === 0 && hit.map.players.map((p) => `${p.side}${p.state ?? ""}`).join() === "CTdead" && hit.map.bomb?.join() === "1,2");
  const early = roundView(t, report([]), { ...split(5, true), plantS: 70, plantSite: "A", plantAt: [1, 2], duels: [duel(15, false)] }, { tickRate: TICK });
  check("round: a moment before the hit shows no lanes into the site and no bomb yet", early.map.bomb === null && early.map.routes.length === 3 && early.map.routes.every((r) => r.faint && !r.badge && r.points.length === 2));
  const planting = roundView(t, report([]), round(8, { plantS: 50, plantAt: [100, 0], moment: { s: 50, alive: [where("u1", 110), where("u3", 900)], nades: [] } }), { tickRate: TICK, reason: "postPlant" });
  check("round: the planter carries the bomb's mark", planting.map.bomb === null && planting.map.players.map((p) => p.badge ?? "-").join() === "C4,-");
  check("round: contact, hit, plant, deaths, end last", hit.steps.map((s) => s.clock).join() === "1:35,0:55,C4 0:40,C4 0:30,C4 0:10,C4 0:10" && hit.steps.at(-1)!.text === teamMatchPl.endDefused);
  check("round: the shown state follows the kills", hit.steps[0].them === 4 && hit.steps.at(-1)!.us === 3);
  const wiped = [duel(12, true), duel(14, false), duel(15, true, { victim: "u3" }), duel(16, false), duel(17, false), duel(18, false), duel(30, true, { victim: "u4" }), duel(40, true, { victim: "u5" }), duel(90, true, { victim: "u1" })];
  const long = roundView(t, report([]), round(6, { duels: wiped }), { tickRate: TICK, reason: "other" });
  check("round: deaths left out of the story share a line, so the count never jumps silently", long.steps.map((s) => `${s.text} ${s.us}v${s.them}`).join("|") === "bob ginie 4v5|1 za 3 3v2|ala zabija foe 3v1|dan ginie 2v1|ewa ginie 1v1|ala ginie 0v1|Drużyna wybita 0v1" && long.steps[1].deaths!.map((d) => `${d.side} ${d.name}`).join() === "T cez,CT foe,CT foe,CT foe");
  const drops = (steps: typeof long.steps) => steps.map((s, i) => (i ? steps[i - 1].us + steps[i - 1].them : 10) - s.us - s.them);
  check("round: one left out is told like any other", drops(roundView(t, report([]), round(6, { duels: wiped.filter((d) => d.s !== 14 && d.s !== 15 && d.s !== 16) }), { tickRate: TICK, reason: "other" }).steps).every((n) => n <= 1));
  const old = roundView(t, report([]), round(6, { duels: [duel(12, true)] }), { tickRate: TICK, reason: "opening" });
  check("round without stored positions: the buy as its name, the duel on the map", old.name === "full" && old.who.length === 0 && old.map.lines.length === 1 && old.spots.length === 0);

  // ── The report keeps that moment.
  const lanes = { A: "A", Stairs: "A" } as Record<string, string>;
  const kept = analyzeRival({ rival: US, matches: [stored()], maps: { de_mirage: { sites: {}, place: (p) => (p.x >= 100 ? null : p.y === 1 ? "Stairs" : "A"), ctSpot: (p) => lanes[p] ?? null } } });
  const key = kept.rounds[0].moment!;
  const freeze = 60 - kept.rounds[0].endS;
  check("report: everyone alive at the key moment, where they stood in that second", Math.round(key.s + freeze) === 30 && key.alive.length === 9 && !key.alive.some((p) => p.steamId === "u2") && key.alive.filter((p) => p.ours).length === 4 && key.alive.find((p) => p.steamId === "e1")!.x === 560);
  check("report: only the smoke still up, whoever threw it", key.nades.length === 1 && key.nades[0].x === 20);
  check("report: Stairs and A are one CT position", kept.players.find((p) => p.steamId === "u1")!.ctSpot?.place === "A" && kept.players.find((p) => p.steamId === "u1")!.ctSpot?.rounds === 2);
  check("report: without frames there is no moment", !analyzeRival({ rival: US, matches: [{ ...stored(), rounds: stored().rounds.map((r) => ({ ...r, frames: [] })) }], maps: {} }).rounds[0].moment);

  // ── Who plays where: the same names and numbers as the map analysis.
  const stood = (n: number, place: string, side: "CT" | "T") => round(n, { side, positions: [{ steamId: "u1", place, x: 0, y: 0 }] });
  const spots = report([stood(1, "Stairs", "CT"), stood(2, "Bombsite A", "CT"), stood(3, "Connector", "CT")]);
  const at = (r: typeof spots, side: "CT" | "T") => { const s = usualSpot(r, "u1", side); return s && `${s.place} ${s.n}/${s.of}`; };
  const table = peopleTable(spots, spots.rounds, "CT", "-");
  check("spots: callouts of one position count together, as in the map analysis", at(spots, "CT") === "A 2/3" && table.rows[0].counts[table.cols.indexOf("A")] === 2 && usualSpot(spots, "u9", "CT") === null);
  const went = (...ways: Array<[string[], Partial<RoundBreakdown>]>) => report(ways.map(([places, over], i) => round(i + 1, { paths: [path("u1", places, false)], ...over })));
  check("spots: a T by the way in, also when the hit never came", at(went([["T Ramp", "Bombsite A"], { site: "A" }], [["T Ramp"], { aim: "A" }], [["Connector", "Bombsite A"], { site: "A" }]), "T") === "Rampa 2/3");
  check("spots: below half of the rounds there is no usual one", at(went([["T Ramp"], { aim: "A" }], [["Connector"], { aim: "A" }], [["Palace"], { aim: "A" }]), "T") === "null 1/3");
  check("openings: first duels of the round, won and lost", openingsOf([round(1, { duels: [duel(5, false), duel(9, true, { victim: "u1" })] }), round(2, { duels: [duel(5, true, { victim: "u1" })] })], "u1").join() === "1,1");

  // ── The match list.
  const line = matchLine(t, lost, { u2: "bob" }, TICK);
  check("list: every round won or lost, the reason that cost most of them", line.rounds.length === 10 && line.lost === 9 && line.why?.reason === "pistol" && line.why.rounds.length === 3);
  check("list: a moment to open for every round, the reason's own among them", line.at.map((x) => x.round).join() === line.rounds.map((r) => r.nr).join() && line.why!.rounds.every((x) => line.at.includes(x)) && line.at.every((x) => x.tick >= 0));
  const totals = listTotals([line, line], [[4, 13], [13, 4]]);
  check("list: a page's reason has every match's rounds, newest first", totals.why?.reason === "pistol" && totals.why.rounds.length === 6 && totals.why.lost === 18 && totals.record.won === 1);
  check("list: one round is no pattern", matchLine(t, [round(1, { duels: [duel(5, true)] }), round(2, { won: true })], {}, TICK).why === null);
  const full = stored();
  const light = lineOf(t, { ...full, rounds: full.rounds.map((r) => ({ ...r, frames: [] })) });
  const same = matchLine(t, analyzeRival({ rival: US, matches: [stored()], maps: {} }).rounds, { u2: "u2" }, TICK);
  check("list: without replay data the reasons are those of the match screen", light.why?.reason === same.why?.reason && light.why?.rounds.length === same.why?.rounds.length && light.lost === 2);

  // ── The screen.
  const view = matchView(t, report(lost), { tickRate: TICK, whose: "ours" });
  check("screen: lost rounds in order for the playlist, at their moments", view.lost.map((r) => r.round).join() === "1,2,3,4,5,6,7,8,9" && view.lost.every((r) => r.tick === view.rounds.find((x) => x.round === r.round)!.key.tick));
  check("screen: axis has buys", view.axis[0].buy === "P" && view.axis[1].buy === "E" && view.axis[8].buy === "S");
  const words = (s: string) => s.split(/\s+/).length;
  check("copy: titles up to 5 words, advice up to 12", [teamMatchPl, teamMatchEn].every((m) => Object.values(m.why).every((s) => words(s) <= 5) && [...Object.values(m.advice), ...Object.values(m.exploit)].every((s) => words(s) <= 12)));
}
