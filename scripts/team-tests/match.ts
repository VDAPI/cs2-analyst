/** The team view of one match: loss reasons and their moments, plays, the round's picture and timeline. */
import { analyzeRival, type RoundBreakdown, type RoundDuel } from "../../src/lib/team/antistrat";
import { createT } from "../../src/lib/i18n/translate";
import { teamMatchEn } from "../../src/lib/i18n/messages/team/match.en";
import { teamMatchPl } from "../../src/lib/i18n/messages/team/match.pl";
import { bestLead, keyMoment, lossReason, untradedOpening } from "../../src/lib/team/loss-reason";
import { REPLAY_LEAD_S, matchView, playInsights, roundView, tickAt, whyGroups, whyInsights } from "../../src/lib/team/match-view";

const US = ["u1", "u2", "u3", "u4", "u5"];
const TICK = 64;

const duel = (s: number, ours: boolean, over: Partial<RoundDuel> = {}): RoundDuel => ({
  s, ours, killer: ours ? "e1" : "u1", victim: ours ? "u2" : "e1", weapon: "ak47", k: [0, 0], v: [500, 0], kPlace: "Connector", vPlace: "Top of Mid", traded: false, ...over,
});

const round = (n: number, over: Partial<RoundBreakdown> = {}): RoundBreakdown => ({
  matchId: "m1", round: n, side: "T", buy: "full", won: false, tick: 10_000, positions: [], utility: [], thrown: [], paths: [], awp: [],
  site: null, pace: null, hitS: null, planted: false, plantS: null, plantAt: null, plantSite: null, playersOnSite: 0, lurkers: [],
  endS: 90, endReason: "ELIMINATION", duels: [], score: [0, n], setup: null, aggression: [], retake: null, ...over,
});

const report = (rounds: RoundBreakdown[]) => ({
  ...analyzeRival({ rival: US, matches: [], maps: {} }),
  matches: [{ matchId: "m1", map: "de_mirage", date: "2026-01-01", rivalScore: 0, oppScore: 13 }],
  names: { u1: "ala", u2: "bob", u3: "cez", u4: "dan", u5: "ewa", e1: "foe" },
  rounds,
});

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
  check("why: at most four rows, pistol together with the rounds after it", top.length === 3 && rest.length > 0 && top[0].reason === "pistol" && top[0].rounds.length === 3);
  const rows = whyInsights(t, report(lost), "ours");
  const all = rows.flatMap((r) => r.rounds).sort((a, b) => a - b);
  check("why: every lost round in exactly one row", all.join() === lost.filter((r) => !r.won).map((r) => r.round).join());
  check("why: numbers from 1, values are round counts", rows.every((r, i) => r.nr === i + 1 && r.value === String(r.rounds.length) && r.compare === "z 9"));
  const deaths = rows.find((r) => r.title === teamMatchPl.why.opening)!;
  check("why: where and who died first", deaths.who === "Top Mid 2 · bob 2" && deaths.side === "T" && !!deaths.advice);
  const against = whyInsights(t, report(lost), "rival");
  check("why: against a rival the advice is how to use it, from two rounds", against.every((r) => !r.advice || r.rounds.length > 1) && against.some((r) => r.advice === teamMatchPl.exploit.opening));
  check("why: no advice about strangers", whyInsights(t, report(lost), "other").every((r) => !r.advice));
  check("why: nothing lost, no rows", whyInsights(t, report([round(1, { won: true })]), "ours").length === 0);

  // ── Plays.
  const path = (steamId: string, places: string[], onSite: boolean) => ({ steamId, path: places, onSite, points: [[0, 0, 0], [300, 0, 10], [600, 0, 20]] as Array<[number, number, number]> });
  const split = (n: number, won: boolean) =>
    round(n, { won, site: "A", hitS: 60, paths: [path("u1", ["T Ramp", "Bombsite A"], true), path("u2", ["T Ramp", "Bombsite A"], true), path("u3", ["Connector", "Bombsite A"], true)] });
  const ct = (n: number, won: boolean, a: number) => round(n, { side: "CT", won, setup: { A: a, mid: 1, B: 4 - a }, positions: [{ steamId: "u1", place: "Connector", x: 0, y: 0 }] });
  const played = playInsights(t, report([split(1, true), split(2, false), ct(13, true, 2), ct(14, true, 1), ct(15, false, 3), ct(16, false, 2)]));
  check("plays: name, won of played, usual lanes", played[0].title === "Split A" && played[0].value === "1/2" && played[0].who === "Con + Rampa 2");
  check("plays: CT setups after, one-offs in one row", played[1].side === "CT" && played[1].value === "1/2" && played[2].title === teamMatchPl.once && played[2].rounds.join() === "14,15");

  // ── One round.
  const noHit = roundView(t, report([]), round(4, { duels: [duel(12, true)], paths: [path("u2", ["Top of Mid"], false), path("u3", ["Top of Mid"], false)] }), { tickRate: TICK, reason: "opening" });
  check("round: without a hit the map shows who was where at the key moment", noHit.map.players.some((p) => p.name === "cez" && p.x === 300) && noHit.map.players.filter((p) => p.name === "bob").length === 1 && noHit.map.routes.every((r) => r.faint && r.points.length === 2));
  check("round: key moment opens the replay a little earlier, on the player", noHit.key.clock === "1:43" && noHit.key.tick === 10_000 - (3 + REPLAY_LEAD_S) * TICK && noHit.key.player === "u2" && noHit.key.us === 4 && noHit.key.them === 5);
  const hit = roundView(t, report([]), { ...split(5, false), plantS: 70, plantSite: "A", plantAt: [1, 2], endS: 100, endReason: "BOMB_DEFUSED", duels: [duel(20, false), duel(80, true), duel(100, true, { victim: "u3" })] }, { tickRate: TICK, reason: "postPlant" });
  check("round: lanes with how many, none for one", hit.map.routes.map((r) => r.badge ?? "-").sort().join() === "-,×2");
  check("round: contact, hit, plant, deaths, end last", hit.steps.map((s) => s.clock).join() === "1:35,0:55,C4 0:40,C4 0:30,C4 0:10" && hit.steps.at(-1)!.text === teamMatchPl.endDefused);
  check("round: the shown state follows the kills", hit.steps[0].them === 4 && hit.steps.at(-1)!.us === 3);
  const twice = roundView(t, report([]), round(6, { duels: [duel(12, true), duel(14, false), duel(30, true, { victim: "u3", k: [300, 0] })] }), { tickRate: TICK, reason: "other" });
  check("round: one enemy with both duels is named once", twice.map.players.filter((p) => p.side === "CT").map((p) => p.name ?? "-").sort().join() === "-,foe");
  const old = roundView(t, report([]), round(6, { duels: [duel(12, true)] }), { tickRate: TICK, reason: "opening" });
  check("round without stored positions: the buy as its name, the duel on the map", old.name === "full" && old.who.length === 0 && old.map.lines.length === 1 && old.spots.length === 0);

  // ── The screen.
  const view = matchView(t, report(lost), { tickRate: TICK, whose: "ours" });
  check("screen: lost rounds in order for the playlist, at their moments", view.lost.map((r) => r.round).join() === "1,2,3,4,5,6,7,8,9" && view.lost.every((r) => r.tick === view.rounds.find((x) => x.round === r.round)!.key.tick));
  check("screen: axis has buys", view.axis[0].buy === "P" && view.axis[1].buy === "E" && view.axis[8].buy === "S");
  const words = (s: string) => s.split(/\s+/).length;
  check("copy: titles up to 5 words, advice up to 12", [teamMatchPl, teamMatchEn].every((m) => Object.values(m.why).every((s) => words(s) <= 5) && [...Object.values(m.advice), ...Object.values(m.exploit)].every((s) => words(s) <= 12)));
}
