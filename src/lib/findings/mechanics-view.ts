/**
 * The mechanics screen: one player's shooting and aim metrics next to the
 * other nine players of the match. Values, samples and units come from
 * `playerMetrics`, the comparison from `numbers.ts`; this decides which rows
 * there are, which one leads the screen and how each weapon did. A metric the
 * analysis stops reporting just drops out.
 *
 * Pure (no DB), covered by `npm run test:findings`.
 */
import type { WeaponMechanics } from "@/lib/analysis/movement";
import { METRIC_DIRECTION, verdictVs, weaponClass, type ProNorm } from "@/lib/norms/norms";
import { isCrowdTie } from "./axis-lanes";
import { causeOf, type Cause } from "./causes";
import {
  BULLET_SPREAD,
  MIN_NUMBER_SAMPLES,
  MIN_PEERS,
  Z_STANDS_OUT,
  buildAxis,
  endRow,
  measuredNorm,
  numberRow,
  peersOf,
  shareGap,
  situationsOf,
  type Axis,
  type NumberRow,
  type PlayerNumbers,
  type Standing,
} from "./numbers";
import { playerMetrics, type AimSummary, type MechanicsSummary, type ReportMetric } from "./report";
import type { Situation } from "./situations";
import type { FindingView } from "./view";

/** Below this many tries a number is shown grey and never singled out; the report draws the line at the same place. */
export const SMALL_SAMPLE = MIN_NUMBER_SAMPLES;

/** The main rows, in reading order; every other metric goes under "other metrics". */
const MAIN = ["moving_first", "first_bullet", "spray", "hs", "crosshair", "strafe"];

/** Finding categories this screen is about. */
const CATEGORIES = new Set(["shooting", "aim", "duels", "sound"]);

/** Tries behind a rate that ended in a hit (or a miss for "lower is better"): the 5 in "5/14". */
const PART: Record<string, (m: MechanicsSummary | null, a: AimSummary | null) => number | undefined> = {
  moving_first: (m) => m?.firstShotsMoving,
  first_bullet: (m) => m?.firstShotHits,
  hs: (m) => m?.headHits,
  spray: (_, a) => a?.sprayHits,
  preaim: (_, a) => a?.preaims,
  overflick: (_, a) => a?.overflicks,
  dry_peek: (_, a) => a?.dryPeeksLost,
};

export interface MechanicsPlayer {
  steamId: string;
  name: string;
  /** On the team of the player the screen is about. */
  mate: boolean;
  mech: MechanicsSummary | null;
  aim: AimSummary | null;
}

export interface MechanicsCell {
  steamId: string;
  value: number | null;
  samples: number;
  /** Numerator of a rate, null for medians and counts. */
  part: number | null;
  /** Too few tries to compare. */
  small: boolean;
  /** The best of the team, when at least three of them can be compared and not everyone is equal. */
  best: boolean;
}

export interface MechanicsRow {
  metric: Pick<ReportMetric, "key" | "unit" | "label" | "hint">;
  me: MechanicsCell;
  mates: MechanicsCell[];
  /** The players of the match on one line; null when too few of them had enough tries. */
  axis: Axis | null;
  /** Null for the same reason, or when the player had too few tries. */
  standing: Standing | null;
  /** Clearly the best or the worst side of the match, beyond chance. */
  out: "best" | "worst" | null;
  /** Only against pro norms from enough matches (`canJudge`) and with enough tries. */
  verdict: "better" | "within" | "worse" | null;
  cause: Cause | null;
  situations: string[];
  /** Those situations cost something. */
  costly: boolean;
  /** The same moments, also for a number that usually leaves the link to a neighbour: what the top of the screen plays. */
  moments: Pick<NumberRow, "situations" | "costly">;
}

export interface MechanicsView {
  main: MechanicsRow[];
  other: MechanicsRow[];
  /** Rows with nothing to compare (few tries, or everyone level): one line at the end. */
  bare: MechanicsRow[];
  /** What the screen opens with: the weakest number that stands out, else the best one that does. */
  spotlight: MechanicsRow | null;
  /** With nothing standing out: the ends of the match the player is at, unmarked. */
  highest: MechanicsRow | null;
  lowest: MechanicsRow | null;
}

/** Fewer comparable teammates than this have no "best of the team". */
const MIN_TEAM = 3;

export function buildMechanicsView(
  players: MechanicsPlayer[],
  steamId: string,
  {
    normOf,
    judged,
    situations,
  }: {
    normOf: (key: string) => ProNorm | null;
    /** `canJudge`: enough matches in the pools to say "better / worse than pros". */
    judged: (key: string) => boolean;
    situations: Situation[];
  }
): MechanicsView {
  const order = [...players].sort((a, b) => Number(b.steamId === steamId) - Number(a.steamId === steamId));
  const metricsOf = new Map(order.map((p) => [p.steamId, playerMetrics(p.mech, p.aim)] as const));
  const numbers = order.map((p): PlayerNumbers => ({ steamId: p.steamId, name: p.name, mate: p.mate, metrics: metricsOf.get(p.steamId) ?? [] }));
  const others = numbers.slice(1);
  const team = order.filter((p, i) => i === 0 || p.mate);
  const keys = [...new Map(order.flatMap((p) => (metricsOf.get(p.steamId) ?? []).map((m) => [m.key, m] as const))).values()];

  const rows = keys.map((metric): MechanicsRow & { score: number } => {
    const { key, unit } = metric;
    const dir = METRIC_DIRECTION[key];
    const mine = metricsOf.get(steamId)?.find((m) => m.key === key);
    const cells = team.map((p): MechanicsCell => {
      const m = metricsOf.get(p.steamId)?.find((x) => x.key === key);
      return {
        steamId: p.steamId,
        value: m?.value ?? null,
        samples: m?.samples ?? 0,
        part: unit === "%" ? PART[key]?.(p.mech, p.aim) ?? null : null,
        small: unit !== "" && (m?.samples ?? 0) < SMALL_SAMPLE,
        best: false,
      };
    });
    const known = cells.filter((c): c is MechanicsCell & { value: number } => c.value != null && !c.small);
    const values = known.map((c) => c.value);
    const top = dir === "lower" ? Math.min(...values) : Math.max(...values);
    if (dir && known.length >= MIN_TEAM && new Set(values).size > 1) for (const c of known) c.best = c.value === top;

    const row = mine ? numberRow(mine, others, { proOf: normOf }) : null;
    const peers = peersOf(key, others);
    const pro = unit === "" ? null : measuredNorm(normOf(key));
    const [me, ...mates] = cells;
    return {
      metric: { key, unit, label: metric.label, hint: metric.hint },
      me,
      mates,
      axis: row?.axis ?? (dir && peers.length >= MIN_PEERS ? buildAxis(null, peers, dir, pro?.p50 ?? null) : null),
      standing: row?.standing ?? null,
      out: row?.out ?? null,
      verdict: pro && judged(key) && !me.small ? verdictVs(me.value, pro, dir) : null,
      // Missed first bullets have no moments of their own: a standing miss is not a "shot while moving".
      cause: key === "first_bullet" ? null : causeOf(metric.type),
      ...situationsOf(metric, situations),
      moments: situationsOf(metric, situations, true),
      score: row?.score ?? 0,
    };
  });
  const shown = rows.filter((r) => [r.me, ...r.mates].some((c) => c.value != null));
  const isBare = (r: MechanicsRow) => r.out == null && (r.standing == null || isCrowdTie(r.standing));
  const compared = shown.filter((r) => !isBare(r));
  const outside = (side: "best" | "worst") => compared.filter((r) => r.out === side).sort((a, b) => Math.abs(b.score) - Math.abs(a.score))[0];
  const spotlight = outside("worst") ?? outside("best") ?? null;
  const end = (side: "best" | "worst") => (spotlight ? null : endRow(compared, side)[0] ?? null);
  return {
    main: MAIN.flatMap((key) => compared.filter((r) => r.metric.key === key)),
    other: compared.filter((r) => !MAIN.includes(r.metric.key)),
    bare: shown.filter(isBare),
    spotlight,
    highest: end("best"),
    lowest: end("worst"),
  };
}

// ─── Weapons ─────────────────────────────────────────────

/** Under this many bullets an accuracy is grey and never compared. */
export const MIN_SHOTS = 20;
/** Bullets and players the others need with a weapon to be its yardstick; with fewer, its whole class is. */
const MIN_REST_SHOTS = 60;
const MIN_REST_PLAYERS = 3;

export interface WeaponRow extends WeaponMechanics {
  /** Share of bullets that hit, 0–100. */
  accuracy: number;
  small: boolean;
  /** The other players of the match with the same weapon, or with the same class of weapons. */
  rest: { accuracy: number; shots: number; by: "weapon" | "class" } | null;
  out: "best" | "worst" | null;
  /** Looks far from the others, but on too few bullets to say so. */
  unsure: boolean;
}

/** Off the others by this share of their accuracy, a weapon looks strong or weak. */
const LOOKS_OFF = 0.4;

/** The player's weapons, most used first, each next to everyone else's bullets from the same weapon. */
export function weaponRows(mine: WeaponMechanics[], others: WeaponMechanics[][]): WeaponRow[] {
  const restOf = (same: (w: WeaponMechanics) => boolean) => {
    const rows = others.map((ws) => ws.filter(same)).filter((ws) => ws.length > 0);
    const shots = rows.flat().reduce((s, w) => s + w.shots, 0);
    const hits = rows.flat().reduce((s, w) => s + w.hits, 0);
    return rows.length >= MIN_REST_PLAYERS && shots >= MIN_REST_SHOTS ? { accuracy: (hits / shots) * 100, shots } : null;
  };
  return [...mine]
    .filter((w) => w.shots > 0)
    .sort((a, b) => b.shots - a.shots)
    .map((w): WeaponRow => {
      const accuracy = (w.hits / w.shots) * 100;
      const cls = weaponClass(w.weapon);
      const same = restOf((x) => x.weapon === w.weapon);
      const like = same ?? (cls ? restOf((x) => weaponClass(x.weapon) === cls) : null);
      const rest = like && { ...like, by: same ? ("weapon" as const) : ("class" as const) };
      const small = w.shots < MIN_SHOTS;
      const z = rest && !small ? shareGap(accuracy / 100, w.shots, rest.accuracy / 100, rest.shots, BULLET_SPREAD) : 0;
      const out = z >= Z_STANDS_OUT ? "best" : z <= -Z_STANDS_OUT ? "worst" : null;
      const unsure = !small && !out && (!rest || Math.abs(accuracy - rest.accuracy) >= rest.accuracy * LOOKS_OFF);
      return { ...w, accuracy, small, rest, out, unsure };
    });
}

/** Rates a weapon has of its own: [part, tries]. */
const BY_WEAPON: Record<string, (w: WeaponMechanics) => [number, number]> = {
  moving_first: (w) => [w.firstShotsMoving, w.firstShots],
  first_bullet: (w) => [w.firstShotHits, w.firstShots],
  hs: (w) => [w.headHits, w.hits],
};

/** Which guns a rate comes from: the two used most, the worse one first. Empty with fewer than two that had enough tries. */
export function weaponSplit(key: string, weapons: WeaponMechanics[]): Array<{ weapon: string; part: number; tries: number; share: number }> {
  const read = BY_WEAPON[key];
  if (!read) return [];
  const known = weapons
    .map((w) => ({ weapon: w.weapon, part: read(w)[0], tries: read(w)[1] }))
    .filter((w) => w.tries >= SMALL_SAMPLE)
    .sort((a, b) => b.tries - a.tries)
    .slice(0, 2)
    .map(({ weapon, part, tries }) => ({ weapon, part, tries, share: (part / tries) * 100 }));
  const sign = METRIC_DIRECTION[key] === "lower" ? -1 : 1;
  return known.length < 2 ? [] : known.sort((a, b) => (a.share - b.share) * sign);
}

// ─── Moments ─────────────────────────────────────────────

export interface MechanicsMoment {
  situation: Situation;
  /** Its mechanical causes, in time order. */
  causes: Cause[];
}

/** The player's situations that hold a shooting, aim, duel or sound mistake, in time order. */
export function mechanicsMoments(situations: Situation[]): MechanicsMoment[] {
  return situations
    .map((situation) => ({
      situation,
      causes: [
        ...new Set(
          situation.findings
            .filter((f: FindingView) => CATEGORIES.has(f.category))
            .flatMap((f) => causeOf(f.type) ?? [])
        ),
      ],
    }))
    .filter((m) => m.causes.length > 0);
}
