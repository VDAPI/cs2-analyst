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
import { DEFAULT_PROBE_S, EARLY_UTILITY_S, EXECUTE_UTILITY_S, PATH_NO_HIT_S, SETUP_PROBE_S } from "./antistrat";
import { namesFromReport, reportLanes, roundClock } from "./breakdown-text";
import { aliveAt, bestLead, keyMoment, lossGroups, lossReason, untradedOpening, type LossGroup, type LossReason } from "./loss-reason";
import { shortPlace } from "./map-lanes";
import { laneRoutes } from "./play-map";
import { SAME_NADE_U, playLanes, playName, playOf, setupSpots } from "./plays";

// ─── One round ───────────────────────────────────────────

export interface RoundStep {
  /** Round clock, "0:51" or "C4 0:22". */
  clock: string;
  /** Tick the replay opens at: a little earlier, so the moment is seen happening. */
  tick: number;
  /** What happened, in two or three words; `detail` = where, who else. */
  text: string;
  detail: string;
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
  /** "Split A" or the CT setup, "A 2 · mid 1 · B 2"; the buy when positions are not stored. */
  name: string;
  /** Who went or stood where: "3 Con: ropz, flameZ, mezii". */
  who: string[];
  /** Why the round was lost, "Oddana przewaga 5v4"; empty when won. */
  why: string;
  key: { clock: string; tick: number; us: number; them: number; player?: string };
  steps: RoundStep[];
  /** World units, ready for `PlayMap`. */
  map: {
    routes: Array<{ points: Array<[number, number]>; side: "T"; badge?: string; faint?: boolean }>;
    players: Array<{ x: number; y: number; side: Side; name?: string; state?: "dead" }>;
    nades: Array<{ type: string; x: number; y: number; from?: { x: number; y: number } | null }>;
    lines: Array<{ from: [number, number]; to: [number, number]; tone: "good" | "mistake"; cross: Side }>;
    bomb: [number, number] | null;
  };
  /** Where the five stood at the default / setup probe, for the tactic board. */
  spots: Array<{ name: string; x: number; y: number }>;
}

/** Lines a round's timeline should have when there was enough of a fight. */
const MIN_STEPS = 5;
/** Marks of one player closer than this share one name on the map. */
const SAME_LABEL_U = 1000;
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

function setupName(t: TFunction, map: string, r: RoundBreakdown): string {
  if (r.setup) return t("teamMatch.setup", { a: r.setup.A, mid: r.setup.mid, b: r.setup.B });
  return setupSpots(map, r)
    .map((s) => `${s.spot} ${s.ids.length}`)
    .join(" · ");
}

export function roundName(t: TFunction, map: string, r: RoundBreakdown): string {
  if (r.side === "CT") return setupName(t, map, r);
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
  const nades = playNades(r);
  const at = (s: number) => ({ clock: roundClock(s, r.plantS), tick: tickAt(r, Math.max(0, s - REPLAY_LEAD_S), opts.tickRate), ...aliveAt(r, s) });

  const duelStep = (d: RoundDuel): RoundStep & { s: number } => {
    const from = [place(d.kPlace), /awp/i.test(d.weapon) ? "AWP" : ""].filter(Boolean).join(", ");
    return {
      s: d.s,
      ...at(d.s),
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
    const alive = aliveAt(r, r.plantS);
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
  // The first contact and the decisive duel, then what followed until the story has enough lines.
  const told = new Set([first, key.duel]);
  for (const d of r.duels) if (told.size + steps.length < MIN_STEPS && d.s >= key.s) told.add(d);
  for (const d of told) if (d) steps.push(duelStep(d));
  // A kill in the last tenth of a second still comes before the end it caused.
  const order = (x: RoundStep & { s: number }) => (x === end ? Infinity : x.s);
  steps.sort((a, b) => order(a) - order(b));

  const lines: RoundViewData["map"]["lines"] = [];
  const players: RoundViewData["map"]["players"] = [];
  for (const d of new Set([key.duel, first])) {
    if (!d) continue;
    const side = d.ours ? r.side : enemy(r.side);
    if (d.k) lines.push({ from: d.k, to: d.v, tone: d.ours ? "mistake" : "good", cross: side });
    if (d.k && d.killer) {
      const [x, y] = d.k;
      const name = nameOf(d.killer);
      // The same man again a few steps away: his name once, or the two labels cover each other.
      const near = players.some((m) => m.name === name && Math.hypot(m.x - x, m.y - y) < SAME_LABEL_U);
      players.push({ x, y, side: enemy(side), ...(near ? {} : { name }) });
    }
    players.push({ x: d.v[0], y: d.v[1], side, name: nameOf(d.victim), state: "dead" });
  }
  let routes: RoundViewData["map"]["routes"] = [];
  const flat = (points: Array<[number, number, number]>) => points.map(([x, y]): [number, number] => [x, y]);
  if (play && !play.site && key.s <= PATH_NO_HIT_S) {
    // Nobody went in: the picture is where the others were when it happened.
    const dead = new Set(r.duels.filter((d) => d.s <= key.s).map((d) => d.victim));
    for (const p of r.paths) {
      const walked = flat(p.points.filter((x) => x[2] <= key.s));
      const end = walked[walked.length - 1];
      if (!end) continue;
      if (!dead.has(p.steamId)) players.push({ x: end[0], y: end[1], side: "T", name: nameOf(p.steamId) });
      if (walked.length > 1) routes.push({ points: walked, side: "T", faint: true });
    }
  } else if (play) routes = laneRoutes(play, r).map(({ badge, ...w }) => ({ ...w, points: flat(w.points), ...(badge && badge !== "×1" ? { badge } : {}) }));
  if (r.side === "CT") {
    for (const p of r.positions) {
      const { x, y } = p;
      // Fought where he stood: one mark is enough.
      if (x == null || y == null || players.some((m) => m.name === nameOf(p.steamId) && Math.hypot(m.x - x, m.y - y) < SAME_NADE_U)) continue;
      players.push({ x, y, side: "CT", name: nameOf(p.steamId) });
    }
  }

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
    steps: steps.map(({ clock, tick, text, detail, us, them, tone }) => ({ clock, tick, text, detail, us, them, ...(tone ? { tone } : {}) })),
    map: {
      routes,
      players,
      nades: nades.flatMap((g) => (g.x != null && g.y != null ? [{ type: g.type, x: g.x, y: g.y, from: g.fx != null && g.fy != null ? { x: g.fx, y: g.fy } : null }] : [])),
      lines,
      bomb: r.plantAt,
    },
    spots: r.positions.flatMap((p) => (p.x != null && p.y != null ? [{ name: nameOf(p.steamId), x: p.x, y: p.y }] : [])),
  };
}

// ─── Why the lost rounds were lost ───────────────────────

/** Reasons a team can work on, the most costly first when they tie. */
const PLAYED: LossReason[] = ["advantage", "postPlant", "retake", "opening", "time", "pistol"];
/** Rows of "why" at most, the last one shared by the rest when they don't all fit. */
const MAX_WHY = 4;

/** Rows of "why": a pistol and the rounds it decides are one story, money rounds and one-offs share the last row. */
export function whyGroups(rounds: RoundBreakdown[]): { top: LossGroup[]; rest: LossGroup[] } {
  const groups = lossGroups(rounds);
  const of = (reason: LossReason) => groups.find((g) => g.reason === reason)?.rounds ?? [];
  const played = PLAYED.flatMap((reason): LossGroup[] => {
    const rs = reason === "pistol" ? [...of("pistol"), ...of("afterPistol")] : of(reason);
    return rs.length ? [{ reason, rounds: rs.sort((a, b) => a.round - b.round) }] : [];
  }).sort((a, b) => b.rounds.length - a.rounds.length);
  const minor = groups.filter((g) => g.reason === "eco" || g.reason === "force" || g.reason === "other");
  const own = played.length > MAX_WHY || minor.length ? MAX_WHY - 1 : MAX_WHY;
  return { top: played.slice(0, own), rest: [...played.slice(own), ...minor].sort((a, b) => b.rounds.length - a.rounds.length) };
}

const sideOf = (rounds: RoundBreakdown[]): Pick<Insight, "side"> =>
  rounds.every((r) => r.side === rounds[0].side) ? { side: rounds[0].side } : {};

/** `whose`: the team is ours (what to do about it), a rival's (how to use it), or a stranger's (no advice). */
export function whyInsights(t: TFunction, report: AntiStratReport, whose: "ours" | "rival" | "other"): Insight[] {
  const nameOf = namesFromReport(report);
  const place = (p: string) => shortPlace(reportLanes(report), p);
  const lost = report.rounds.filter((r) => !r.won).length;
  const { top, rest } = whyGroups(report.rounds);
  const who = ({ reason, rounds }: LossGroup): string => {
    if (reason === "advantage") return countStates(rounds.flatMap((r) => bestLead(r) ?? []));
    if (reason === "postPlant" || reason === "retake") return countStates(rounds.map((r) => aliveAt(r, r.plantS!)));
    if (reason === "opening") {
      const deaths = rounds.flatMap((r) => untradedOpening(r) ?? []);
      const often = [...counted(deaths.map((d) => place(d.vPlace))).slice(0, 1), ...counted(deaths.map((d) => nameOf(d.victim))).slice(0, 1)];
      return often.map(([k, n]) => (n > 1 ? `${k} ${n}` : k)).join(" · ");
    }
    if (reason === "pistol") return rounds.map((r) => t(BUY_NAME[BUY_LETTER[r.buy]])).join(" · ");
    return "";
  };
  const title = ({ reason, rounds }: LossGroup) => t(`teamMatch.why.${reason === "pistol" && rounds.length > 1 ? "pistolAfter" : reason}`);
  const rows = top.map(
    (g, i): Insight => ({
      nr: i + 1,
      tone: g.reason === "pistol" ? "warning" : "mistake",
      title: title(g),
      value: String(g.rounds.length),
      compare: t("teamMatch.ofLost", { n: lost }),
      ...sideOf(g.rounds),
      who: who(g),
      rounds: g.rounds.map((r) => r.round),
      // One round is no habit to play against.
      ...(whose === "other" || (whose === "rival" && g.rounds.length < 2) ? {} : { advice: t(`teamMatch.${whose === "ours" ? "advice" : "exploit"}.${g.reason as "advantage"}`) }),
    })
  );
  const restRounds = rest.flatMap((g) => g.rounds).sort((a, b) => a.round - b.round);
  if (restRounds.length)
    rows.push({
      nr: rows.length + 1,
      tone: "warning",
      title: rest.length === 1 ? title(rest[0]) : t("teamMatch.why.rest"),
      value: String(restRounds.length),
      compare: t("teamMatch.ofLost", { n: lost }),
      ...sideOf(restRounds),
      who: rest.length === 1 ? "" : rest.map((g) => `${t(`teamMatch.short.${g.reason}`)} ${g.rounds.length}`).join(" · "),
      rounds: restRounds.map((r) => r.round),
    });
  return rows;
}

const countStates = (states: Array<{ us: number; them: number }>) =>
  counted(states.map(versus))
    .map(([k, n]) => (n > 1 ? `${k} ×${n}` : k))
    .join(" · ");

// ─── What the team played ────────────────────────────────

/** T plays, then CT setups, most played first: rounds won of played, through which lanes or spots. What was played once shares a row. */
export function playInsights(t: TFunction, report: AntiStratReport): Insight[] {
  const map = reportLanes(report);
  const rows: Array<Omit<Insight, "nr">> = [];
  for (const side of ["T", "CT"] as const) {
    const groups = new Map<string, RoundBreakdown[]>();
    for (const r of report.rounds) {
      const name = r.side === side ? roundName(t, map, r) : "";
      if (name) groups.set(name, [...(groups.get(name) ?? []), r]);
    }
    const row = (title: string, rounds: RoundBreakdown[], who: string) => {
      const won = rounds.filter((r) => r.won).length;
      rows.push({
        tone: won === 0 ? "mistake" : won * 2 >= rounds.length ? "good" : "warning",
        title,
        value: `${won}/${rounds.length}`,
        compare: t("teamMatch.wins"),
        side,
        who,
        rounds: rounds.map((r) => r.round),
      });
    };
    const byCount = [...groups.entries()].sort((a, b) => b[1].length - a[1].length);
    const once = byCount.filter(([, rs]) => rs.length === 1);
    for (const [name, rounds] of byCount) if (rounds.length > 1 || once.length === 1) row(name, rounds, habit(t, map, side, rounds));
    if (once.length > 1) row(t("teamMatch.once"), once.map(([, [r]]) => r).sort((a, b) => a.round - b.round), once.map(([name]) => name).join(", "));
  }
  return rows.map((r, i) => ({ nr: i + 1, ...r }));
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

// ─── The whole screen ────────────────────────────────────

export interface MatchViewData {
  axis: AxisRound[];
  why: Insight[];
  plays: Insight[];
  rounds: RoundViewData[];
  /** Lost rounds in order, each at the moment it slipped. */
  lost: Array<{ matchId: string; round: number; tick: number }>;
}

export function matchView(t: TFunction, report: AntiStratReport, opts: { tickRate: number; whose: "ours" | "rival" | "other" }): MatchViewData {
  const byRound = new Map(report.rounds.map((r) => [r.round, r]));
  const rounds = report.rounds.map((r) => roundView(t, report, r, { tickRate: opts.tickRate, reason: lossReason(r, (n) => byRound.get(n)) }));
  return {
    axis: rounds.map((r) => ({ nr: r.round, side: r.side, won: r.won, buy: r.buy })),
    why: whyInsights(t, report, opts.whose),
    plays: playInsights(t, report),
    rounds,
    lost: rounds.filter((r) => !r.won).map((r) => ({ matchId: r.matchId, round: r.round, tick: r.key.tick })),
  };
}
