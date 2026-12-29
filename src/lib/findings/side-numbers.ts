/**
 * One player's numbers on CT and on T, each next to the other players of the
 * match on the same side: where the two halves of the game differ. The whole
 * match alone is `numbers.ts`.
 *
 * Pure (no DB), covered by `npm run test:findings`.
 */
import { COUNT_ROUNDS, METRIC_DIRECTION, parseSampleKey, type SampleMetrics } from "@/lib/norms/norms";
import type { ReportMetric } from "./report";
import { buildAxis, enough, MIN_PEERS, numberRow, peersOf, type AxisDot, type NumberMetric, type NumberRow, type Peer, type PlayerNumbers } from "./numbers";
import type { Side } from "@/lib/utils/sideSplit";

export const SIDES = ["CT", "T"] as const;

/** The player's number on one side of the map, or over the whole match when no side alone has enough tries. */
export interface SideLane {
  side: Side | null;
  value: number | null;
  samples: number;
  /** 0–100, better to the right, the same scale on both sides; null with too few tries. */
  me: number | null;
  others: Omit<AxisDot, "lift">[];
  /** The middle player of the others on this side; null when too few of them have enough tries. */
  median: { value: number; pos: number } | null;
  /** Place among the players of that side, coloured by `out`. */
  row: Pick<NumberRow, "standing" | "out"> | null;
}

export interface MetricBySide {
  metric: ReportMetric;
  /** The whole match; null when it can't be compared. */
  whole: NumberRow | null;
  /** CT, then T; or one for the whole match. */
  lanes: SideLane[];
}

/** The stored numbers of one player on one side, as report metrics. Counts go back from 24 rounds to the rounds played. */
export function sideMetrics(metrics: SampleMetrics, unitOf: (metric: string) => string | undefined): NumberMetric[] {
  return Object.entries(metrics).flatMap(([key, [value, samples]]): NumberMetric[] => {
    const { metric, situation } = parseSampleKey(key);
    const unit = unitOf(metric);
    if (situation !== "all" || unit == null) return [];
    return [{ key: metric, unit, samples, value: unit === "" ? Math.round((value * samples) / COUNT_ROUNDS) : value }];
  });
}

/** Every number of the match on CT and on T, or whole when that is all that can be compared; the rest, and a number equal for all ten, is left out. */
export function metricsBySide(
  metrics: ReportMetric[],
  others: PlayerNumbers[],
  bySide: Record<Side, { mine: NumberMetric[]; others: PlayerNumbers[] }>,
  options: Parameters<typeof numberRow>[2] = {}
): MetricBySide[] {
  return metrics.flatMap((metric): MetricBySide[] => {
    const direction = METRIC_DIRECTION[metric.key];
    if (!direction) return [];
    const whole = numberRow(metric, others, options);
    const raw = SIDES.map((side) => {
      const m = bySide[side].mine.find((x) => x.key === metric.key);
      const peers = peersOf(metric.key, bySide[side].others);
      return { side, m, peers: peers.length >= MIN_PEERS ? peers : [], mine: m && enough(m) ? m.value : null };
    });
    if (raw.every((r) => r.mine == null || r.peers.length === 0)) return whole ? [{ metric, whole, lanes: [wholeLane(whole)] }] : [];
    // Both sides on one scale, so the player's two dots can be compared.
    const all: Peer[] = raw.flatMap((r) => [...r.peers, ...(r.mine == null ? [] : [{ steamId: "", name: "", mate: false, value: r.mine, samples: 0 }])]);
    const pos = (value: number) => buildAxis(value, all, direction).me!;
    const lanes = raw.map(({ side, m, peers, mine }): SideLane => {
      const middle = peers.length > 0 ? buildAxis(null, peers, direction).median.value : null;
      const row = m && mine != null ? numberRow({ ...metric, value: m.value, samples: m.samples }, bySide[side].others) : null;
      return {
        side,
        value: m?.value ?? null,
        samples: m?.samples ?? 0,
        me: mine == null ? null : pos(mine),
        others: peers.map(({ steamId, name, mate, value }) => ({ steamId, name, mate, value, pos: pos(value) })),
        median: middle == null ? null : { value: middle, pos: pos(middle) },
        row: row && { standing: row.standing, out: row.out },
      };
    });
    return [{ metric, whole, lanes }];
  }).filter((r) => r.lanes.some((l) => l.others.some((o) => o.value !== (l.value ?? o.value))));
}

const wholeLane = ({ metric, axis, standing, out }: NumberRow): SideLane => ({
  side: null,
  value: metric.value,
  samples: metric.samples,
  me: axis.me,
  others: axis.others,
  median: axis.median,
  row: { standing, out },
});

/** What the player's side stands out in, the clearest first. */
export const sideOut = (rows: MetricBySide[], side: Side): Array<{ metric: ReportMetric; lane: SideLane }> =>
  rows.flatMap(({ metric, lanes }) => {
    const lane = lanes.find((l) => l.side === side);
    return lane?.row?.out ? [{ metric, lane }] : [];
  });
