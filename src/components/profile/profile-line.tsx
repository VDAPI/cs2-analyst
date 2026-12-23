import { axisRange } from "@/lib/progress/axis";
import { formatProgressValue } from "@/lib/progress/format";
import type { PublicFormMetric } from "@/lib/progress/public-profile";
import { formatDate } from "@/lib/utils/formatters";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { cn } from "@/lib/utils/cn";

const H = 36;
const PAD = 6;

/** A metric over the last matches, oldest → newest. Drawn on the server: only the line reaches the browser. */
export function ProfileLine({
  metric,
  label,
  width,
  best = false,
  className,
}: {
  metric: PublicFormMetric;
  label: string;
  /** About how wide it is drawn, so lines of different widths keep one height. */
  width: number;
  best?: boolean;
  className?: string;
}) {
  const values = metric.points.flatMap((p) => (p.value == null ? [] : [p.value]));
  if (values.length < 2) return null;
  const [lo, hi] = axisRange(values);
  const step = (width - 2 * PAD) / (metric.points.length - 1);
  // Up = better, as on every chart of the app.
  const y = (v: number) => {
    const up = hi > lo ? (v - lo) / (hi - lo) : 0.5;
    return PAD + (metric.direction === "lower" ? up : 1 - up) * (H - 2 * PAD);
  };
  const dots = metric.points.flatMap((p, i) => (p.value == null ? [] : [{ x: PAD + i * step, y: y(p.value), p, v: p.value }]));
  const last = dots[dots.length - 1];
  const color = best ? "var(--accent-2)" : "var(--accent)";
  return (
    <svg viewBox={`0 0 ${width} ${H}`} className={cn("block h-auto w-full overflow-visible", className)} role="img" aria-label={label}>
      <polyline
        points={dots.map((d) => `${d.x.toFixed(1)},${d.y.toFixed(1)}`).join(" ")}
        fill="none"
        stroke={color}
        strokeWidth={2}
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
      <circle cx={last.x} cy={last.y} r={3.5} fill={color} />
      {dots.map((d) => (
        <circle key={d.x} cx={d.x} cy={d.y} r={step / 2} fill="transparent">
          <title>
            {[formatProgressValue(metric, d.v), d.p.map && mapDisplayName(d.p.map), formatDate(d.p.date)].filter(Boolean).join(" · ")}
          </title>
        </circle>
      ))}
    </svg>
  );
}
