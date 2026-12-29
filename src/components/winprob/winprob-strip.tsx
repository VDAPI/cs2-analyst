"use client";

import { useEffect, useMemo, useState } from "react";
import { roundChance } from "@/app/(dashboard)/replay/[matchId]/round-chance";
import { useReplayPlayer } from "@/stores/replay-player";
import { clockAt } from "@/lib/replay/clock";
import { useT } from "@/lib/i18n/client";
import { turningPoint, type RoundSeries } from "@/lib/winprob/series";

const W = 1000;
const H = 48;

/** The replay's state this strip needs, and how it jumps: the only place that knows the store. */
function useReplayAxis() {
  const loaded = useReplayPlayer((s) => s.round);
  const now = useReplayPlayer((s) => s.tick);
  const seek = useReplayPlayer((s) => s.seek);
  const from = loaded?.freezeEnd ?? 0;
  return {
    round: loaded?.number ?? null,
    from,
    to: loaded?.endTick ?? 0,
    now,
    seek,
    clock: (tick: number) => (loaded ? clockAt(loaded, tick) : ""),
  };
}

/** Seconds of lead-in when jumping to the turning point. */
const LEAD_IN_S = 3;

/**
 * How the round's balance moved (S14), aligned with the scrubber: CT's part
 * from the top in blue, T's from the bottom in gold. A shape, not numbers: the model
 * is not checked on CS2 yet. One event that clearly outweighs the rest is
 * marked as the turning point; tapping it plays that moment.
 */
export function WinProbStrip({ matchId }: { matchId: string }) {
  const t = useT();
  const { round, from, to, now, seek, clock } = useReplayAxis();
  const [data, setData] = useState<{ round: number; series: RoundSeries | null } | null>(null);

  useEffect(() => {
    if (round == null) return;
    let alive = true;
    void roundChance(matchId, round).then((series) => alive && setData({ round, series }));
    return () => {
      alive = false;
    };
  }, [matchId, round]);

  const series = data?.round === round ? data.series : null;
  const span = Math.max(1, to - from);
  const x = (tick: number) => ((tick - from) / span) * W;

  const path = useMemo(() => {
    if (!series || series.points.length === 0) return null;
    const px = (tick: number) => ((tick - from) / span) * W;
    // Flat before the round goes live and after it is decided.
    const pts = [
      { tick: from, ct: series.points[0].ct },
      ...series.points,
      { tick: to, ct: series.points[series.points.length - 1].ct },
    ].filter((p) => p.tick >= from && p.tick <= to);
    const line = pts.map((p, i) => `${i === 0 ? "M" : "L"}${px(p.tick).toFixed(1)},${(p.ct * H).toFixed(1)}`).join(" ");
    return { line, ct: `${line} L${W},0 L0,0 Z`, t: `${line} L${W},${H} L0,${H} Z` };
  }, [series, from, to, span]);

  const turn = useMemo(() => (series ? turningPoint(series.events) : null), [series]);

  // Nothing to say about a round without replay data; the replay itself already shows that.
  if (!series || !path || to <= from) return null;

  const tickRate = 64;
  const turnSide = turn && (turn.after > turn.before ? "CT" : "T");
  return (
    <div>
      {/* Phone on its side: the map needs the height more than the legend. */}
      <div className="flex min-h-6 flex-wrap items-center gap-x-3 text-xs text-[var(--text-tertiary)] [@media(max-height:520px)]:hidden">
        <span title={t("winprob.stripHint")}>{t("winprob.strip")}</span>
        <span className="flex items-center gap-1">
          <span className="h-2 w-2 rounded-sm bg-[var(--ct-blue)]" aria-hidden />
          CT
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2 w-2 rounded-sm bg-[var(--t-gold)]" aria-hidden />T
        </span>
        {turn && (
          <button
            type="button"
            onClick={() => seek(turn.tick - LEAD_IN_S * tickRate)}
            className="ml-auto min-h-6 whitespace-nowrap pointer-coarse:min-h-11 rounded-md px-1.5 font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-3)]"
          >
            {t("winprob.turningPoint", { side: turnSide ?? "" })}{" "}
            <span className="font-mono">{clock(turn.tick)}</span> ▸
          </button>
        )}
      </div>
      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          className="block h-9 w-full overflow-hidden rounded-md [@media(max-height:520px)]:h-6"
          role="img"
          aria-label={t("winprob.stripHint")}
        >
          <path d={path.ct} fill="var(--ct-blue)" fillOpacity={0.35} />
          <path d={path.t} fill="var(--t-gold)" fillOpacity={0.35} />
          <line x1={0} x2={W} y1={H / 2} y2={H / 2} stroke="var(--border)" strokeDasharray="4 6" vectorEffect="non-scaling-stroke" />
          <path d={path.line} fill="none" stroke="var(--text-primary)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
          {turn && (
            <line
              x1={x(turn.tick)}
              x2={x(turn.tick)}
              y1={0}
              y2={H}
              stroke={turnSide === "CT" ? "var(--ct-blue)" : "var(--t-gold)"}
              strokeWidth={3}
              vectorEffect="non-scaling-stroke"
            />
          )}
          <line x1={x(now)} x2={x(now)} y1={0} y2={H} stroke="var(--text-primary)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        </svg>
        {/* Without the legend above, the strip says itself what it is. */}
        <span
          aria-hidden
          className="pointer-events-none absolute left-1 top-1/2 hidden -translate-y-1/2 rounded bg-[var(--overlay)] px-1 text-xs leading-4 text-[var(--text-primary)] [@media(max-height:520px)]:block"
        >
          {t("winprob.strip")}
        </span>
      </div>
    </div>
  );
}
