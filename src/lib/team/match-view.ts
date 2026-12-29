/**
 * One match of a team, ready for the screen: why rounds were lost, what the
 * team played, and every round as a small picture plus a short timeline. The
 * report stays on the server; only this goes to the browser.
 *
 * Pure module, covered by `npm run test:team` (scripts/team-tests/match.ts).
 */
import type { TFunction } from "@/lib/i18n/translate";
import type { AxisRound, BuyType, Insight, InsightTone, Side } from "@/lib/studio/rounds";
import type { AntiStratReport, BuyKind, RoundBreakdown, RoundDuel } from "./antistrat";
import { DEFAULT_PROBE_S, EARLY_UTILITY_S, EXECUTE_UTILITY_S, SETUP_PROBE_S, versusFull } from "./antistrat";
import { namesFromReport, reportLanes, roundClock, utilName } from "./breakdown-text";
import { aliveAt, aliveTimeline, bestLead, evenAtPlant, keyMoment, lossGroups, lossReason, plantAlive, untradedOpening, type LossGroup, type LossReason } from "./loss-reason";
import { ctZoneOf, laneOf, shortPlace } from "./map-lanes";
import { laneRoutes, type LaneRoute } from "./play-map";
import { ctSpotAt, nadePlace, nadeUse, playLanes, playName, playOf, setupSpots, setupZones } from "./plays";

// ─── One round ───────────────────────────────────────────

export interface RoundStep {
  /** Round clock, "0:51" or "C4 0:22". */
  clock: string;
  /** Tick the replay opens at: a little earlier, so the moment is seen happening. */
  tick: number;
  /** What happened, in two or three words; `detail` = where, who else. */
  text: string;
  detail: string;
  /** Several deaths told in one line ("1 za 2", ours first): who died, in the same order, instead of `detail`. */
  deaths?: Array<{ name: string; side: Side }>;
  /** Players alive after it, the analysed team first. */
  us: number;
  them: number;
  tone?: InsightTone;
}

export interface RoundViewData {
  matchId: string;
  round: number;
  side: Side;
  won: boolean;
  /** Score after the round, the analysed team first. */
  score: [number, number];
  buy: BuyType;
  /** "Split A" or the CT setup, "A 4 · B 1"; the buy when positions are not stored. */
  name: string;
  /** Who went or stood where: "3 Con: ropz, flameZ, mezii". */
  who: string[];
  /** Why the round was lost, "Oddana przewaga 5v4"; empty when won. */
  why: string;
  key: { clock: string; tick: number; us: number; them: number; player?: string };
  /** The death that decided it as one line, with who shot from where; null when no single one did. */
  turn: (RoundStep & { from: [number, number]; at: [number, number] }) | null;
  steps: RoundStep[];
  /** The key moment and nothing after it, ready for `PlayMap`: who was alive where, who had died, how the Ts got there. */
  map: {
    routes: Array<{ points: Array<[number, number]>; side: "T"; badge?: string; faint?: boolean }>;
    players: Array<{ x: number; y: number; side: Side; name?: string; badge?: "C4"; state?: "dead" }>;
    nades: Array<{ type: string; x: number; y: number }>;
    lines: Array<{ from: [number, number]; to: [number, number]; tone: "good" | "mistake"; cross: Side }>;
    bomb: [number, number] | null;
  };
  /** For the tactic board: where the five stood at the default / setup probe and the play's grenades. */
  spots: Array<{ name: string; x: number; y: number }>;
  nades: Array<{ type: string; x: number; y: number; from?: { x: number; y: number } | null }>;
}

/** Lines a round's timeline should have when there was enough of a fight. */
const MIN_STEPS = 6;
/** A T this close to a bomb that just went down is the one planting: one mark for both. */
const PLANTER_U = 60;
/** The replay starts this long before a moment. */
export const REPLAY_LEAD_S = 3;

export const BUY_LETTER: Record<BuyKind, BuyType> = { pistol: "P", eco: "E", force: "S", full: "F" };

const BUY_NAME = { P: "studio.buyPistol", E: "studio.buyEco", S: "studio.buyForce", F: "studio.buyFull" } as const;

const enemy = (s: Side): Side => (s === "CT" ? "T" : "CT");

/** Tick of second `s` of a round. The breakdown keeps one tick with a known time: the hit on T, the probe otherwise. */
export function tickAt(r: Pick<RoundBreakdown, "tick" | "side" | "hitS">, s: number, tickRate: number): number {
  const known = r.side === "CT" ? SETUP_PROBE_S : (r.hitS ?? DEFAULT_PROBE_S);
  return Math.max(0, Math.round(r.tick + (s - known) * tickRate));
}

/** Smokes and molotovs that belong to the play: before and at the hit, or early in the round. */
function playNades(r: RoundBreakdown) {
  const inPlay = (s: number) => (r.hitS != null ? s >= r.hitS - EXECUTE_UTILITY_S && s <= r.hitS + 3 : s <= EARLY_UTILITY_S);
  return r.thrown.filter((g) => (g.type === "SMOKE" || g.type === "MOLOTOV") && inPlay(g.s));
}

const counted = (keys: string[]): Array<[string, number]> => {
  const c = new Map<string, number>();
  for (const k of keys) c.set(k, (c.get(k) ?? 0) + 1);
  return [...c.entries()].sort((a, b) => b[1] - a[1]);
};

const versus = (a: { us: number; them: number }) => `${a.us}v${a.them}`;

/** Only where somebody stands, as the map analysis writes it: "2 A · 2 Outside · 1 Ramp". */
const setupName = (map: string, r: RoundBreakdown): string =>
  setupZones(map, r)
    .map((z) => `${z.ids.length} ${z.zone}`)
    .join(" · ");

export function roundName(t: TFunction, map: string, r: RoundBreakdown): string {
  if (r.side === "CT") return setupName(map, r);
  // Without stored positions there is no route to name the play by.
  return r.paths.length || r.site ? playName(t, playOf(map, r)) : "";
}

/** A lost round's reason with its number when there is one: "Oddana przewaga 5v4". */
function whyText(t: TFunction, r: RoundBreakdown, reason: LossReason | null): string {
  if (!reason) return "";
  const lead = reason === "advantage" ? bestLead(r) : null;
  return `${t(`teamMatch.why.${reason}`)}${lead ? ` ${versus(lead)}` : ""}`;
}

export function roundView(
  t: TFunction,
  report: AntiStratReport,
  r: RoundBreakdown,
  opts: { tickRate: number; reason?: LossReason | null }
): RoundViewData {
  const map = reportLanes(report);
  const nameOf = namesFromReport(report);
  const place = (p: string | null) => (p ? shortPlace(map, p) : "");
  const reason = opts.reason ?? null;
  const key = keyMoment(r, reason);
  const first = r.duels.find((d) => d.killer != null) ?? null;
  const play = r.side === "T" ? playOf(map, r) : null;
  const at = (s: number) => ({ clock: roundClock(s, r.plantS), tick: tickAt(r, Math.max(0, s - REPLAY_LEAD_S), opts.tickRate), ...aliveAt(r, s) });

  // By the kill itself: a trade in the same tenth of a second doesn't count yet.
  const after = new Map(aliveTimeline(r).map(({ us, them }, i) => [r.duels[i], { us, them }]));
  const duelStep = (d: RoundDuel): RoundStep & { s: number } => {
    const from = [place(d.kPlace), /awp/i.test(d.weapon) ? "AWP" : ""].filter(Boolean).join(", ");
    return {
      s: d.s,
      ...at(d.s),
      ...after.get(d),
      text: d.ours || !d.killer ? t("teamMatch.dies", { name: nameOf(d.victim) }) : t("teamMatch.kills", { name: nameOf(d.killer), victim: nameOf(d.victim) }),
      detail: d.ours && d.killer ? `${place(d.vPlace)} · ${nameOf(d.killer)}${from ? ` (${from})` : ""}` : place(d.vPlace),
      tone: d.ours ? "mistake" : "good",
    };
  };

  const steps: Array<RoundStep & { s: number }> = [];
  if (play?.site && r.hitS != null && !(r.plantS != null && r.plantS - r.hitS < 1)) {
    const lanes = play.lanes.map((l) => `${l.ids.length} ${l.lane}`).join(" + ");
    steps.push({ s: r.hitS, ...at(r.hitS), text: t("teamMatch.hit", { site: play.site }), detail: lanes });
  }
  if (r.plantS != null && r.plantS <= r.endS) {
    const alive = plantAlive(r) ?? aliveAt(r, r.plantS);
    steps.push({
      s: r.plantS,
      ...at(r.plantS),
      text: t("teamMatch.plant", { site: r.plantSite ?? "" }).trim(),
      detail: r.retake && r.retake.alive > 0 ? t("teamMatch.retakeOf", { n: versus(alive) }) : "",
    });
  }
  const ends: Record<string, string> = {
    ELIMINATION: t(r.won ? "teamMatch.endWiped" : "teamMatch.endWipedUs"),
    BOMB_DEFUSED: t("teamMatch.endDefused"),
    BOMB_EXPLODED: t("teamMatch.endExploded"),
  };
  const end: RoundStep & { s: number } = {
    s: r.endS,
    ...at(r.endS),
    text: r.retake ? t(`teamMatch.retake.${r.retake.result}`) : (ends[r.endReason] ?? t("teamMatch.endTime")),
    detail: r.retake ? (ends[r.endReason] ?? "") : "",
    tone: r.won ? "good" : undefined,
  };
  steps.push(end);
  // The first contact and the decisive duel, then what followed it and what led to it until the story has enough lines.
  const told = new Set([first, key.duel].filter((d) => d != null));
  const near = [...r.duels.filter((d) => d.s >= key.s), ...r.duels.filter((d) => d.s < key.s).reverse()];
  for (const d of near) if (told.size + steps.length < MIN_STEPS) told.add(d);
  for (const d of told) steps.push(duelStep(d));
  // Deaths nobody tells: one gets its own line, more share one, so the count never jumps by itself.
  const stops = steps.map((x) => x.s).sort((a, b) => a - b);
  const between = new Map<number, RoundDuel[]>();
  for (const d of r.duels) {
    if (told.has(d) || d.s > r.endS) continue;
    const gap = stops.findIndex((s) => d.s <= s);
    between.set(gap, [...(between.get(gap) ?? []), d]);
  }
  for (const ds of between.values()) {
    const last = ds[ds.length - 1];
    if (ds.length === 1) steps.push(duelStep(last));
    else {
      const ours = ds.filter((d) => d.ours);
      const theirs = ds.filter((d) => !d.ours);
      steps.push({
        s: last.s,
        ...at(last.s),
        tick: at(ds[0].s).tick,
        text: t("teamMatch.deaths", { us: ours.length, them: theirs.length }),
        detail: "",
        deaths: [...ours, ...theirs].map((d) => ({ name: nameOf(d.victim), side: d.ours ? r.side : enemy(r.side) })),
      });
    }
  }
  // A kill in the last tenth of a second still comes before the end it caused.
  const order = (x: RoundStep & { s: number }) => (x === end ? Infinity : x.s);
  steps.sort((a, b) => order(a) - order(b));

  const moment = r.moment?.s === key.s ? r.moment : null;
  const dead = r.duels.filter((d) => d.s <= key.s);
  const now = key.duel?.s === key.s && key.duel.k && key.duel.killer ? { ...key.duel, k: key.duel.k, killer: key.duel.killer } : null;
  const players: RoundViewData["map"]["players"] = [
    ...(moment?.alive ?? []).map((p) => ({ x: p.x, y: p.y, side: p.ours ? r.side : enemy(r.side), name: nameOf(p.steamId) })),
    // Without stored positions the duel is all there is to draw.
    ...(!moment && now ? [{ x: now.k[0], y: now.k[1], side: now.ours ? enemy(r.side) : r.side, name: nameOf(now.killer) }] : []),
    ...dead.map((d) => ({ x: d.v[0], y: d.v[1], side: d.ours ? r.side : enemy(r.side), state: "dead" as const, ...(d === key.duel ? { name: nameOf(d.victim) } : {}) })),
  ];
  const bomb = r.plantS != null && r.plantS <= key.s ? r.plantAt : null;
  const planter = bomb && players.find((p) => p.side === "T" && !p.state && Math.hypot(p.x - bomb[0], p.y - bomb[1]) < PLANTER_U);
  if (planter) planter.badge = "C4";
  const lines: RoundViewData["map"]["lines"] = now ? [{ from: now.k, to: now.v, tone: now.ours ? "mistake" : "good", cross: now.ours ? r.side : enemy(r.side) }] : [];
  // Lanes once they went in; before that everyone's own way, up to this second.
  const went = play && r.hitS != null && key.s >= r.hitS ? laneRoutes(play, r) : r.paths.map((p): LaneRoute => ({ points: p.points, side: "T", faint: true }));
  const routes: RoundViewData["map"]["routes"] = went.flatMap(({ badge, points, ...w }) => {
    const walked = points.flatMap(([x, y, s]): Array<[number, number]> => (s <= key.s ? [[x, y]] : []));
    return walked.length > 1 ? [{ ...w, points: walked, ...(badge && badge !== "×1" ? { badge } : {}) }] : [];
  });

  const plain = ({ clock, tick, text, detail, deaths, us, them, tone }: RoundStep): RoundStep => ({ clock, tick, text, detail, us, them, ...(deaths ? { deaths } : {}), ...(tone ? { tone } : {}) });

  return {
    matchId: r.matchId,
    round: r.round,
    side: r.side,
    won: r.won,
    score: r.score,
    buy: BUY_LETTER[r.buy],
    name: roundName(t, map, r) || t(BUY_NAME[BUY_LETTER[r.buy]]),
    who: play
      ? [
          ...play.lanes.map((l) => `${l.ids.length} ${l.lane}: ${l.ids.map(nameOf).join(", ")}`),
          ...play.rest.map((g) => `${g.lurk ? "lurk " : ""}${g.place}: ${g.ids.map(nameOf).join(", ")}`),
        ]
      : setupSpots(map, r).map((s) => `${s.spot}: ${s.ids.map(nameOf).join(", ")}`),
    why: whyText(t, r, reason),
    key: { ...at(key.s), ...(key.duel?.ours ? { player: key.duel.victim } : {}) },
    turn: key.duel?.ours && key.duel.k ? { ...plain(duelStep(key.duel)), from: key.duel.k, at: key.duel.v } : null,
    steps: steps.map(plain),
    map: {
      routes,
      players,
      nades: moment?.nades ?? [],
      lines,
      bomb: planter ? null : bomb,
    },
    spots: r.positions.flatMap((p) => (p.x != null && p.y != null ? [{ name: nameOf(p.steamId), x: p.x, y: p.y }] : [])),
    nades: playNades(r).flatMap((g) => (g.x != null && g.y != null ? [{ type: g.type, x: g.x, y: g.y, from: g.fx != null && g.fy != null ? { x: g.fx, y: g.fy } : null }] : [])),
  };
}

// ─── Who plays where ─────────────────────────────────────

export interface UsualSpot {
  /** Null: nothing in half of the rounds, the player goes everywhere. */
  place: string | null;
  /** The most frequent place, however rare. */
  top: string;
  n: number;
  of: number;
}

/** The way a T took: the lane into the site the team was going for, else where the route ended. */
function wayOf(map: string, r: RoundBreakdown, p: RoundBreakdown["paths"][number]): string | null {
  const target = r.aim ?? r.site;
  const lane = target && laneOf(map, target, p.path);
  if (lane) return lane;
  const end = p.path.filter((x) => !/spawn/i.test(x)).at(-1);
  return end ? shortPlace(map, end) : null;
}

/**
 * Where a player usually is on one side, by the names the team uses: the way in
 * on T, the position on CT. `zone` keeps to the part of the map he anchors
 * ("A"), so the spot never contradicts the role.
 */
export function usualSpot(report: AntiStratReport, steamId: string, side: Side, zone: string | null = null): UsualSpot | null {
  const map = reportLanes(report);
  let of = 0;
  const seen = report.rounds.flatMap((r) => {
    if (r.side !== side) return [];
    const spots = side === "T" ? r.paths.filter((p) => p.steamId === steamId).flatMap((p) => wayOf(map, r, p) ?? []) : r.positions.filter((p) => p.steamId === steamId && (!zone || ctZoneOf(map, p.place)?.name === zone)).map((p) => ctSpotAt(map, p) ?? shortPlace(map, p.place));
    of += side === "T" ? spots.length : Number(r.positions.some((p) => p.steamId === steamId));
    return spots;
  });
  const [top] = counted(seen);
  return top ? { place: top[1] * 2 >= of ? top[0] : null, top: top[0], n: top[1], of } : null;
}

/** Opening duels of the round the player was in: won and lost. */
export function openingsOf(rounds: RoundBreakdown[], steamId: string): [won: number, lost: number] {
  const first = rounds.flatMap((r) => r.duels.find((d) => d.killer != null) ?? []);
  return [first.filter((d) => d.killer === steamId).length, first.filter((d) => d.victim === steamId).length];
}

// ─── Why the lost rounds were lost ───────────────────────

/** Reasons a team can work on, the most costly first when they tie. */
export const PLAYED: LossReason[] = ["advantage", "postPlant", "retake", "opening", "time", "pistol"];
/** Reasons with a row of their own; what is left shares one line. */
const MAX_WHY = 3;

/** Reasons worth a row: a pistol and the rounds it decides are one story, money rounds and one-offs are the rest. */
export function whyGroups(rounds: RoundBreakdown[]): { top: LossGroup[]; rest: LossGroup[] } {
  const groups = lossGroups(rounds);
  const of = (reason: LossReason) => groups.find((g) => g.reason === reason)?.rounds ?? [];
  const played = PLAYED.flatMap((reason): LossGroup[] => {
    const rs = reason === "pistol" ? [...of("pistol"), ...of("afterPistol")] : of(reason);
    return rs.length ? [{ reason, rounds: rs.sort((a, b) => a.round - b.round) }] : [];
  }).sort((a, b) => b.rounds.length - a.rounds.length);
  const minor = groups.filter((g) => g.reason === "eco" || g.reason === "force" || g.reason === "other");
  return { top: played.slice(0, MAX_WHY), rest: [...played.slice(MAX_WHY), ...minor].sort((a, b) => b.rounds.length - a.rounds.length) };
}

const sideOf = (rounds: RoundBreakdown[]): Pick<Insight, "side"> =>
  rounds.every((r) => r.side === rounds[0].side) ? { side: rounds[0].side } : {};

/** Facts of one row at most: the line has to fit next to the rounds. */
const MAX_FACTS = 2;

const isAfterPlant = (reason: LossReason) => reason === "postPlant" || reason === "retake";
const isAwp = (d: RoundDuel) => /awp/i.test(d.weapon);

/** Our death that decided each of the rounds. */
const decidingDeaths = ({ reason, rounds }: LossGroup): Array<{ r: RoundBreakdown; d: RoundDuel }> =>
  rounds.flatMap((r) => {
    const d = reason === "opening" ? untradedOpening(r) : keyMoment(r, reason).duel;
    return d?.ours ? [{ r, d }] : [];
  });

/** How often the same thing worked in this match: leads won, rounds won after an even plant. Lost rounds alone say nothing about it. */
export function successRate(all: RoundBreakdown[], reason: LossReason): { won: number; of: number } | null {
  const had = reason === "advantage" ? all.filter((r) => bestLead(r)) : isAfterPlant(reason) ? all.filter((r) => r.side === (reason === "retake" ? "CT" : "T") && evenAtPlant(r)) : [];
  return had.length ? { won: had.filter((r) => r.won).length, of: had.length } : null;
}

/** A smoke blooms in about a second and is gone after 18. */
const SMOKE_UP_S: [number, number] = [1, 18];
/** Closer than this nobody smokes the angle, they shoot back. */
const LONG_ANGLE_U = 800;

/**
 * One piece of advice, only when the rounds of a reason prove it: the same
 * angle or the same player in the same place, at least twice.
 * - Killed on T from a position the team does smoke in this match, and the
 *   smoke was not up yet: wait for it.
 * - The same player opened the round by dying in the same place with nobody to
 *   trade him: ours needs a second one there, a rival's can be waited for.
 */
export function provenAdvice(t: TFunction, group: LossGroup, all: RoundBreakdown[], whose: "ours" | "rival", map: string, nameOf: (id: string) => string): string | null {
  const deaths = decidingDeaths(group).filter(({ d }) => d.killer && d.vPlace);
  const twice = (key: (x: (typeof deaths)[number]) => string | null) => counted(deaths.flatMap((x) => key(x) ?? [])).find(([, n]) => n > 1)?.[0].split("|");
  const at = (p: string) => shortPlace(map, p);

  if (whose === "ours") {
    const smokeAt = (r: RoundBreakdown, place: string) => r.thrown.filter((g) => g.type === "SMOKE" && nadePlace(map, r.side, g) === place);
    const angle = twice(({ r, d }) => {
      if (r.side !== "T" || !d.k || !d.kPlace || Math.hypot(d.k[0] - d.v[0], d.k[1] - d.v[1]) < LONG_ANGLE_U) return null;
      const from = at(d.kPlace);
      const up = smokeAt(r, from).some((g) => d.s >= g.s + SMOKE_UP_S[0] && d.s <= g.s + SMOKE_UP_S[1]);
      return up || from === at(d.vPlace) ? null : `${from}|${at(d.vPlace)}`;
    });
    if (angle && all.some((r) => r.side === "T" && smokeAt(r, angle[0]).length)) return t("teamMatch.advice.smokeFirst", { from: angle[0], to: angle[1] });
  }
  if (group.reason !== "opening") return null;
  const alone = twice(({ d }) => `${d.victim}|${at(d.vPlace)}`);
  return alone ? t(whose === "ours" ? "teamMatch.advice.withMate" : "teamMatch.exploit.waitFor", { name: nameOf(alone[0]), place: alone[1] }) : null;
}

/**
 * What the lost rounds of one reason have in common, most repeated first:
 * the place, who died, who killed, the numbers. With several rounds only what
 * came back at least twice; a single round just says what happened.
 */
export function sharedFacts(t: TFunction, { reason, rounds }: LossGroup, nameOf: (id: string) => string, place: (p: string) => string): string[] {
  const after = isAfterPlant(reason);
  const states = rounds.flatMap((r) => (reason === "advantage" ? (bestLead(r) ?? []) : after ? (plantAlive(r) ?? []) : [])).map(versus);
  const deaths = decidingDeaths({ reason, rounds }).map((x) => x.d);
  const sites = rounds.flatMap((r) => (after && r.plantSite ? [r.plantSite] : []));
  if (rounds.length === 1) {
    const [d] = deaths;
    const story = d?.killer ? t("teamMatch.kills", { name: nameOf(d.killer), victim: nameOf(d.victim) }) : d ? t("teamMatch.dies", { name: nameOf(d.victim) }) : "";
    return [...states, ...(after ? sites : d ? [place(d.vPlace)] : []), story].filter(Boolean).slice(0, MAX_FACTS + 1);
  }
  const times = (keys: string[], text = (k: string) => k) => counted(keys).slice(0, 1).flatMap(([k, n]) => (n > 1 ? [{ n, text: `${text(k)}\u00a0×${n}` }] : []));
  // On a tie the angle first, then who and where before the numbers.
  const facts = [
    ...times(deaths.flatMap((d) => (d.kPlace && isAwp(d) ? [place(d.kPlace)] : [])), (p) => t("teamMatch.awpFrom", { place: p })),
    ...times(after ? sites : deaths.map((d) => place(d.vPlace)).filter(Boolean)),
    ...times(deaths.map((d) => nameOf(d.victim)), (name) => t("teamMatch.dies", { name })),
    ...times(deaths.flatMap((d) => (d.killer ? [nameOf(d.killer)] : [])), (name) => t("teamMatch.killsMost", { name })),
    ...times(states),
  ].sort((a, b) => b.n - a.n);
  if (facts.length) return facts.slice(0, MAX_FACTS).map((f) => f.text);
  // Nothing came back: say the different numbers or victims rather than pick one of them.
  return [(states.length ? states : [...new Set(deaths.map((d) => nameOf(d.victim)))]).slice(0, 3).join(", ")].filter(Boolean);
}

/** A round that shares no row: its number and what it was. */
export interface RestRound {
  round: number;
  side: Side;
  won: boolean;
  label: string;
}

/** `whose`: the team is ours (what to do about it), a rival's (how to use it), or a stranger's (no advice). */
export function whyInsights(t: TFunction, report: AntiStratReport, whose: "ours" | "rival" | "other"): { rows: Insight[]; rest: RestRound[] } {
  const nameOf = namesFromReport(report);
  const map = reportLanes(report);
  const lost = report.rounds.filter((r) => !r.won).length;
  const { top, rest } = whyGroups(report.rounds);
  const who = (g: LossGroup): string => {
    if (g.reason === "pistol") return g.rounds.map((r) => t(BUY_NAME[BUY_LETTER[r.buy]])).join(" · ");
    const rate = successRate(report.rounds, g.reason);
    // Word joiners: a nickname like "oh-_-" must not break in the middle.
    const facts = sharedFacts(t, g, (id) => nameOf(id).replaceAll("-", "\u2060-\u2060"), (p) => shortPlace(map, p));
    return [// Said only when every lost one of them is in this group: "10 of 15" next to four rounds would not add up.
      ...(rate && rate.of > g.rounds.length && rate.of - rate.won === g.rounds.length ? [t(`teamMatch.rate.${g.reason as "advantage" | "postPlant" | "retake"}`, { n: `${rate.won}/${rate.of}` })] : []), ...facts].slice(0, MAX_FACTS + 1).join(" · ");
  };
  return {
    rows: top.map((g, i): Insight => {
      const advice = whose === "other" ? null : provenAdvice(t, g, report.rounds, whose, map, nameOf);
      return {
        nr: i + 1,
        tone: g.reason === "pistol" ? "warning" : "mistake",
        title: t(`teamMatch.why.${g.reason === "pistol" && g.rounds.length > 1 ? "pistolAfter" : g.reason}`),
        value: String(g.rounds.length),
        compare: t("teamMatch.ofLost", { n: lost }),
        ...sideOf(g.rounds),
        who: who(g),
        rounds: g.rounds.map((r) => r.round),
        ...(advice ? { advice } : {}),
      };
    }),
    rest: rest
      .flatMap((g) => g.rounds.map((r) => ({ round: r.round, side: r.side, won: false, label: t(`teamMatch.short.${g.reason}`) })))
      .sort((a, b) => a.round - b.round),
  };
}

// ─── What the team played ────────────────────────────────

/** One play or setup and how it went: a round won or lost is neither good nor bad by itself. */
export interface PlayRow {
  side: Side;
  title: string;
  /** The usual lanes, or who stands off the sites. */
  who: string;
  rounds: Array<{ round: number; won: boolean }>;
  /** Won of played with both teams on a full buy; null when that is every round of the row or none. */
  full: { won: number; of: number } | null;
}

/** T plays, then CT setups, most played first. What was played once waits in `rest`, by name. */
export function playRows(t: TFunction, report: AntiStratReport): { rows: PlayRow[]; rest: RestRound[] } {
  const map = reportLanes(report);
  const rows: PlayRow[] = [];
  const rest: RestRound[] = [];
  for (const side of ["T", "CT"] as const) {
    const groups = new Map<string, RoundBreakdown[]>();
    for (const r of report.rounds) {
      const name = r.side === side ? roundName(t, map, r) : "";
      if (name) groups.set(name, [...(groups.get(name) ?? []), r]);
    }
    for (const [title, rounds] of [...groups].sort((a, b) => b[1].length - a[1].length)) {
      if (rounds.length === 1) {
        rest.push({ round: rounds[0].round, side, won: rounds[0].won, label: title });
        continue;
      }
      const full = rounds.filter((r) => r.buy === "full" && versusFull(r));
      rows.push({
        side,
        title,
        who: habit(t, map, side, rounds),
        rounds: rounds.map((r) => ({ round: r.round, won: r.won })),
        full: full.length && full.length < rounds.length ? { won: full.filter((r) => r.won).length, of: full.length } : null,
      });
    }
  }
  return { rows, rest: rest.sort((a, b) => a.round - b.round) };
}

/** What the rounds of one play share: the usual lanes, the buys when nobody went in, or who stands off the sites on CT. */
function habit(t: TFunction, map: string, side: Side, rounds: RoundBreakdown[]): string {
  const plain = (keys: string[], max: number) =>
    counted(keys)
      .slice(0, max)
      .map(([k, n]) => (n > 1 ? `${k} ${n}` : k))
      .join(" · ");
  if (side === "CT") return plain(rounds.flatMap((r) => setupSpots(map, r).filter((s) => s.spot !== "A" && s.spot !== "B").flatMap((s) => s.ids.map(() => s.spot))), 3);
  const lanes = rounds.map((r) => playLanes(playOf(map, r))).filter(Boolean);
  return lanes.length ? plain(lanes, 2) : plain(rounds.map((r) => t(BUY_NAME[BUY_LETTER[r.buy]])), 3);
}

// ─── Grenades that repeat ────────────────────────────────

export interface SideNades {
  side: Side;
  /** Rounds played on this side; every row counts out of them. */
  of: number;
  top: Array<{ type: string; name: string; place: string; /** Thrown at once, usually. */ times: number; /** Who throws the first one, and when. */ by: string; clock: string; n: number; first: { matchId: string; round: number; tick: number; player: string } }>;
}

/** Shown before the throw: a smoke takes about this long to land. */
const NADE_LEAD_S = 6;

/** Grenades thrown to the same place in more than one round: the count every team screen shows. */
export function matchNades(t: TFunction, report: AntiStratReport, opts: { tickRate: number; rows: number }): SideNades[] {
  const map = reportLanes(report);
  const nameOf = namesFromReport(report);
  return (["T", "CT"] as const).flatMap((side) => {
    const rounds = report.rounds.filter((r) => r.side === side);
    const top = nadeUse(map, rounds)
      .filter((n) => n.n > 1)
      .slice(0, opts.rows)
      .map((n) => {
        const { r, g } = n.first[0];
        return {
          type: n.type,
          name: utilName(t, n.type),
          place: n.place,
          times: n.perRound,
          by: nameOf(n.by.steamId),
          clock: roundClock(n.s),
          n: n.n,
          first: { matchId: r.matchId, round: r.round, tick: tickAt(r, Math.max(0, g.s - NADE_LEAD_S), opts.tickRate), player: g.by },
        };
      });
    return top.length ? [{ side, of: rounds.length, top }] : [];
  });
}

// ─── The whole screen ────────────────────────────────────

export interface MatchViewData {
  axis: AxisRound[];
  why: Insight[];
  /** Lost rounds no row above covers. */
  whyRest: RestRound[];
  plays: PlayRow[];
  playsRest: RestRound[];
  rounds: RoundViewData[];
  /** Lost rounds in order, each at the moment it slipped. */
  lost: Array<{ matchId: string; round: number; tick: number }>;
}

export function matchView(t: TFunction, report: AntiStratReport, opts: { tickRate: number; whose: "ours" | "rival" | "other" }): MatchViewData {
  const byRound = new Map(report.rounds.map((r) => [r.round, r]));
  const rounds = report.rounds.map((r) => roundView(t, report, r, { tickRate: opts.tickRate, reason: lossReason(r, (n) => byRound.get(n)) }));
  const why = whyInsights(t, report, opts.whose);
  const plays = playRows(t, report);
  return {
    axis: rounds.map((r) => ({ nr: r.round, side: r.side, won: r.won, buy: r.buy })),
    why: why.rows,
    whyRest: why.rest,
    plays: plays.rows,
    playsRest: plays.rest,
    rounds,
    lost: rounds.filter((r) => !r.won).map((r) => ({ matchId: r.matchId, round: r.round, tick: r.key.tick })),
  };
}
