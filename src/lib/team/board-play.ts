/**
 * A played round as a tactic that moves: the ways the five really took and the
 * grenades with who threw them, from where and when. Steps are phases of the
 * round: running out, the default, a fake, the execute with all its utility, the
 * plant; on CT the run to the setup and the seconds after it.
 *
 * Pure module, covered by `npm run test:team`; board-tracks.ts reads the round.
 */
import type { RadarConfig } from "@/lib/canvas/radar";
import type { RoundBreakdown } from "./antistrat";
import {
  BOARD_VERSION, ROUND_CLOCK_S, UTILITY_TYPES, lasting, thinLine, worldToBoard,
  type BoardData, type BoardItem, type BoardStep, type BoardUtility, type XY,
} from "./board";
import { nadeLeft } from "./board-time";

/** What the replay data knows of one round, seconds after freeze end, on flat points (`flatPoint`). */
export interface PlayedRound {
  /** Where each player was while alive: x, y, seconds. */
  tracks: Map<string, Array<[number, number, number]>>;
  throws: Array<{ type: string; by: string; /** The throw. */ s: number; /** From it to the bang. */ air?: number; x: number; y: number; from?: [number, number] }>;
}

type Breakdown = Pick<RoundBreakdown, "matchId" | "round" | "side" | "tick" | "positions" | "paths" | "thrown" | "duels" | "hitS" | "plantS" | "plantAt">;

/** The default is where they stand then. */
const T_DEFAULT_S = 15;
const CT_SETUP_S = 20;
/** The execute starts with its first grenade: at most this long before the first two are on the site … */
const EXEC_MAX_S = 16;
/** … and at least this long. */
const EXEC_MIN_S = 10;
/** A phase shorter than this is not worth a step. */
const LEAST_PHASE_S = 8;
/** A plant this long after the hit is not part of the execute any more. */
const LATE_PLANT_S = 20;
/** Grenades landing further than this from the plant are not for this site, world units: another bombsite or its side of mid. */
const ELSEWHERE_U = 1900;
/** Less than two of them is a stray grenade, not a fake. */
const FAKE_NADES = 2;
/** How long the last step goes on. */
const AFTER_S = 12;

/** Still in one place: about the width of a doorway. */
const HOLD = 0.015;
/** A step back and forth from a spot this wide is a peek, not a way. */
const PEEK = 0.07;
const HOLD_S = 1.5;
/** Shorter ways than this (share of the radar) are not worth an arrow. */
const MIN_WAY = 0.025;

type Point = [number, number, number];
const far = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/**
 * A recorded run as a way somebody can repeat: standing still is one point with
 * two times, peeks from a spot are part of standing there, and of the rest only
 * the points its shape needs are kept.
 */
export function cleanRun(run: Point[]): Point[] {
  const out: Point[] = [];
  let moving: Point[] = [];
  for (let i = 0; i < run.length; i++) {
    let back = i;
    for (let k = i + 1; k < run.length && far(run[i], run[k]) < PEEK; k++) if (far(run[i], run[k]) < HOLD) back = k;
    moving.push(run[i]);
    if (run[back][2] - run[i][2] < HOLD_S) continue;
    out.push(...thinLine(moving, 0.004));
    // From here he goes on, at the time he really left.
    moving = [[run[i][0], run[i][1], run[back][2]]];
    i = back;
  }
  out.push(...(moving.length > 1 ? thinLine(moving, 0.004) : moving));
  return out;
}

/**
 * An execute that opens with grenades for the other half of the map: when that
 * is over and the grenades for the site begin; null when it goes straight there.
 */
export function fakeEnd(r: Pick<Breakdown, "plantAt" | "plantS">, throws: PlayedRound["throws"], from: number): number | null {
  const { plantAt, plantS } = r;
  if (!plantAt || plantS == null) return null;
  const own = throws.filter((g) => g.s >= from && g.s < plantS).sort((a, b) => a.s - b.s);
  const away = own.map((g) => Math.hypot(g.x - plantAt[0], g.y - plantAt[1]) > ELSEWHERE_U);
  const first = away.indexOf(false);
  if (first < FAKE_NADES || away.slice(first).includes(true)) return null;
  const end = Math.ceil(Math.min(own[first - 1].s + 1, own[first].s));
  return end - from >= LEAST_PHASE_S && plantS - end >= LEAST_PHASE_S ? end : null;
}

type PhaseName = "start" | "setup" | "default" | "fake" | "hit" | "site" | "plant";

/** When the phases of a round start, seconds after freeze end. `played` finds a fake before the hit. */
export function phases(r: Pick<Breakdown, "side" | "hitS" | "plantS"> & Partial<Pick<Breakdown, "plantAt">>, throws: number[], played: PlayedRound["throws"] = []): Array<{ s: number; name: PhaseName }> {
  if (r.side === "CT") return [{ s: 0, name: "start" }, { s: CT_SETUP_S, name: "setup" }];
  const hit = r.hitS;
  if (hit == null) return [{ s: 0, name: "start" }, { s: T_DEFAULT_S, name: "default" }];
  const first = Math.min(...throws.filter((s) => s >= hit - EXEC_MAX_S), hit - EXEC_MIN_S);
  const exec = Math.floor(first);
  const out: ReturnType<typeof phases> = [];
  if (exec >= LEAST_PHASE_S) {
    out.push({ s: 0, name: "start" });
    if (exec >= T_DEFAULT_S + LEAST_PHASE_S) out.push({ s: T_DEFAULT_S, name: "default" });
  }
  const from = out.length ? exec : 0;
  const fake = fakeEnd({ plantAt: r.plantAt ?? null, plantS: r.plantS }, played, from);
  if (fake != null) out.push({ s: from, name: "fake" });
  out.push({ s: fake ?? from, name: "hit" });
  const plant = r.plantS == null ? null : Math.ceil(r.plantS);
  if (plant != null && plant > hit + LATE_PLANT_S) out.push({ s: Math.ceil(hit) + LEAST_PHASE_S, name: "site" });
  if (plant != null && plant >= hit + 2) out.push({ s: plant, name: "plant" });
  return out;
}

/** What an old match without replay data still knows: route points and the times of the bangs. */
const fromBreakdown = (r: Breakdown): PlayedRound => ({
  tracks: new Map(
    r.side === "T"
      ? r.paths.map((p) => [p.steamId, p.points])
      : r.positions.flatMap((p): Array<[string, Point[]]> => (p.x != null && p.y != null && !p.dead ? [[p.steamId, [[p.x, p.y, CT_SETUP_S]]]] : []))
  ),
  throws: r.thrown.flatMap((g) => (g.x != null && g.y != null ? [{ type: g.type, by: g.by, s: Math.max(0, g.s - 1.7), x: g.x, y: g.y, ...(g.fx != null && g.fy != null ? { from: [g.fx, g.fy] as [number, number] } : {}) }] : [])),
});

const clockOf = (s: number) => Math.round(Math.min(ROUND_CLOCK_S, Math.max(0, ROUND_CLOCK_S - s)) * 10) / 10;

/** Null when the round has no positions. */
export function boardFromPlay(
  config: RadarConfig | null,
  r: Breakdown,
  detail: PlayedRound | null,
  nameOf: (steamId: string) => string,
  stepNames: Record<PhaseName, string>
): BoardData | null {
  const { tracks, throws } = detail && detail.tracks.size > 0 ? detail : fromBreakdown(r);
  const at = (x: number, y: number): XY => {
    const p = worldToBoard(config, x, y);
    return [p.x, p.y];
  };
  const runs = new Map([...tracks].filter(([, t]) => t.length > 0).slice(0, 5).map(([id, t]) => [id, t.map(([x, y, s]): Point => [...at(x, y), s])]));
  if (runs.size === 0) return null;
  const tokenId = new Map([...runs.keys()].map((id, i) => [id, `p${i + 1}`]));
  const diedAt = new Map(r.duels.filter((d) => d.ours).map((d) => [d.victim, d.s]));

  const cuts = phases(r, throws.map((g) => g.s), throws);
  const steps = cuts.map(({ s, name }, i): BoardStep => {
    const until = cuts[i + 1]?.s ?? Math.max(s, name === "hit" ? (r.hitS ?? s) : s) + AFTER_S;
    const items: BoardItem[] = [];
    for (const [steamId, id] of tokenId) {
      if ((diedAt.get(steamId) ?? Infinity) <= s) continue;
      const run = runs.get(steamId)!;
      const here = run.filter((p) => p[2] <= s).pop() ?? run[0];
      items.push({ id, kind: "player", side: r.side, label: (nameOf(steamId) || id.slice(1)).slice(0, 16), x: here[0], y: here[1] });
      const way = cleanRun([[here[0], here[1], s], ...run.filter((p) => p[2] > s && p[2] <= until)]);
      const length = way.slice(1).reduce((sum, p, k) => sum + far(p, way[k]), 0);
      if (way.length < 2 || length < MIN_WAY) continue;
      items.push({ id: `${id}w${i + 1}`, kind: "arrow", by: id, color: r.side === "CT" ? "ct" : "t", points: way.map((p): XY => [p[0], p[1]]), clocks: way.map((p) => clockOf(p[2])) });
    }
    throws
      .filter((g) => g.s >= (i === 0 ? -5 : s) && g.s < until)
      .sort((a, b) => a.s - b.s)
      .slice(0, 24)
      .forEach((g, k) => {
        const type = g.type === "INCENDIARY" ? "MOLOTOV" : g.type;
        if (!(UTILITY_TYPES as readonly string[]).includes(type)) return;
        const [x, y] = at(g.x, g.y);
        const by = tokenId.get(g.by);
        items.push({
          id: `n${i + 1}_${k + 1}`,
          kind: "util",
          type: type as BoardUtility,
          x,
          y,
          clock: clockOf(g.s),
          ...(g.air != null ? { air: Math.round(g.air * 10) / 10 } : {}),
          ...(by ? { by } : {}),
          ...(g.from ? { from: at(...g.from) } : {}),
        });
      });
    if (name === "plant" && r.plantAt) {
      const [x, y] = at(...r.plantAt);
      items.push({ id: "c4", kind: "text", color: "white", text: "C4", x, y });
    }
    return { name: stepNames[name], clock: Math.round(ROUND_CLOCK_S - Math.min(s, ROUND_CLOCK_S)), items };
  });
  // Smokes and fires still burning when the next step starts are there too.
  for (let i = 1; i < steps.length; i++) {
    const old = lasting(steps[i - 1].items);
    steps[i].items.push(...old);
    steps[i].items = steps[i].items.filter((n) => n.kind !== "util" || nadeLeft(steps, i, n) !== 0);
  }
  return { v: BOARD_VERSION, steps, source: { matchId: r.matchId, round: r.round, tick: Math.max(0, Math.round(r.tick)) } };
}
