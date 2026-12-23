/**
 * The mechanics screen: one player's shooting and aim metrics against pros
 * and teammates. Values, samples and units come from `playerMetrics`, norms
 * from `proNorm`; this only decides what is shown and where it sits on the
 * scale. A metric the analysis stops reporting just drops out of the table.
 *
 * Pure (no DB), covered by `npm run test:findings`.
 */
import { METRIC_DIRECTION, perMatchCount, COUNT_ROUNDS, verdictVs, type MetricDirection, type ProNorm } from "@/lib/norms/norms";
import { causeOf, type Cause } from "./causes";
import { playerMetrics, type AimSummary, type MechanicsSummary, type ReportMetric } from "./report";
import type { Situation } from "./situations";
import type { FindingView } from "./view";

/** Below this many tries a number is shown grey and never singled out. */
export const SMALL_SAMPLE = 10;

/** The main table, in reading order; every other metric goes under "other metrics". */
const MAIN = ["moving_first", "first_bullet", "spray", "hs", "crosshair", "strafe"];

/** Metrics that carry their cause's situations, so one cause isn't linked from three rows. */
const LINKS_CAUSE = new Set(["moving_first", "spray", "crosshair", "dry_peek", "noise", "jump", "reload"]);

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
  /** 0–100 on the row's scale (0 = far worse than pros), null without a scale. */
  pos: number | null;
}

export interface MechanicsRow {
  metric: Pick<ReportMetric, "key" | "unit" | "label" | "hint">;
  me: MechanicsCell;
  mates: MechanicsCell[];
  /** Pro median and middle half in this match's terms; null when nothing is known. */
  pro: { p25: number; p50: number; p75: number; measured: boolean; p50Pos: number } | null;
  /** Only against pro norms from enough matches (`canJudge`) and with enough tries. */
  verdict: "better" | "within" | "worse" | null;
  cause: Cause | null;
  /** Costly situations with that cause, in time order. */
  situations: Situation[];
}

export interface MechanicsView {
  main: MechanicsRow[];
  other: MechanicsRow[];
  /** Key of the first main row when it is outside the pro range on the worse side. */
  farthest: string | null;
  /** Every main number rests on too few tries. */
  allSmall: boolean;
}

/** The pro range always covers the same part of the scale, so it lines up down the table. */
export const PRO_BAND = { from: 36, to: 64 };
const EDGE = 4;

/** How far past the worse edge of the pro range, in range widths; 0 = inside or better. */
function gapOf(value: number, pro: { p25: number; p50: number; p75: number }, dir: MetricDirection) {
  // A range can collapse to one value (most pros at 0): measure in tenths of it instead.
  const width = pro.p75 - pro.p25 || Math.max(Math.abs(pro.p50) / 10, 1);
  const worse = dir === "lower" ? pro.p75 : pro.p25;
  return { t: (dir === "lower" ? worse - value : value - worse) / width, flat: pro.p75 === pro.p25 };
}

/** Where a value sits on a row's scale, 0–100: worse left, better right, squeezed outside the pro range. */
export function scalePos(value: number, pro: { p25: number; p50: number; p75: number }, dir: MetricDirection): number {
  const { from, to } = PRO_BAND;
  const { t, flat } = gapOf(value, pro, dir);
  if (flat && t === 0) return (from + to) / 2;
  const squeeze = (x: number) => 1 - Math.exp(-x / 1.6);
  if (t < 0) return from - (from - EDGE) * squeeze(-t);
  if (t > 1 || flat) return to + (100 - EDGE - to) * squeeze(flat ? t : t - 1);
  return from + (to - from) * t;
}

export function buildMechanicsView(
  players: MechanicsPlayer[],
  steamId: string,
  {
    rounds,
    normOf,
    judged,
    costly,
  }: {
    rounds: number;
    normOf: (key: string) => ProNorm | null;
    /** `canJudge`: enough matches in the pools to say "better / worse than pros". */
    judged: (key: string) => boolean;
    costly: Situation[];
  }
): MechanicsView {
  const order = [...players].sort((a, b) => Number(b.steamId === steamId) - Number(a.steamId === steamId));
  const metricsOf = order.map((p) => new Map(playerMetrics(p.mech, p.aim).map((m) => [m.key, m] as const)));
  const keys = [...new Map(metricsOf.flatMap((ms) => [...ms])).values()];

  const rows = keys.map((metric): MechanicsRow & { gap: number } => {
    const { key, unit } = metric;
    const count = unit === "";
    const dir = METRIC_DIRECTION[key];
    // Norms of counts are per COUNT_ROUNDS rounds; put them on this match's length.
    const norm = dir && (!count || perMatchCount(0, rounds) != null) ? normOf(key) : null;
    const k = count ? rounds / COUNT_ROUNDS : 1;
    const pro = norm && { p25: norm.p25 * k, p50: norm.p50 * k, p75: norm.p75 * k };
    const [me, ...mates] = order.map((p, i): MechanicsCell => {
      const m = metricsOf[i].get(key);
      const value = m?.value ?? null;
      return {
        steamId: p.steamId,
        value,
        samples: m?.samples ?? 0,
        part: unit === "%" ? PART[key]?.(p.mech, p.aim) ?? null : null,
        small: !count && (m?.samples ?? 0) < SMALL_SAMPLE,
        pos: value != null && pro ? scalePos(value, pro, dir) : null,
      };
    });
    // Missed first bullets have no moments of their own: a standing miss is not a "shot while moving".
    const cause = key === "first_bullet" ? null : causeOf(metric.type);
    return {
      metric: { key, unit, label: metric.label, hint: metric.hint },
      me,
      mates,
      pro: pro && { ...pro, measured: norm!.source === "pro", p50Pos: scalePos(pro.p50, pro, dir) },
      verdict: norm?.source === "pro" && judged(key) && !me.small ? verdictVs(me.value, pro!, dir) : null,
      cause,
      situations: cause && LINKS_CAUSE.has(key) ? costly.filter((s) => s.causes.includes(cause)) : [],
      gap: pro && me.value != null && !me.small ? -gapOf(me.value, pro, dir).t : 0,
    };
  });
  const shown = rows.filter((r) => [r.me, ...r.mates].some((c) => c.value != null));
  const main = MAIN.flatMap((key) => shown.filter((r) => r.metric.key === key));
  const worst = main.reduce<(typeof rows)[number] | null>((a, r) => (r.gap > (a?.gap ?? 0) ? r : a), null);
  if (worst) {
    main.splice(main.indexOf(worst), 1);
    main.unshift(worst);
    // The singled-out row always leads to its moments, even when another row usually carries them.
    if (worst.cause) {
      const cause = worst.cause;
      for (const r of main) if (r.cause === cause) r.situations = [];
      worst.situations = costly.filter((s) => s.causes.includes(cause));
    }
  }
  return {
    main,
    other: shown.filter((r) => !MAIN.includes(r.metric.key)),
    farthest: worst?.metric.key ?? null,
    allSmall: main.length > 0 && main.every((r) => r.me.small),
  };
}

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
