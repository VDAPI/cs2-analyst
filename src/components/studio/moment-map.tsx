import { cn } from "@/lib/utils/cn";
import type { InsightTone, Side } from "@/lib/studio/rounds";
import type { RadarCrop } from "@/lib/studio/radar-crop";
import { FULL_RADAR } from "@/lib/studio/radar-crop";
import { SIDE_VAR, TONE_VAR } from "./tones";

/** Positions are pixels of the 1024 × 1024 radar file (`makeWorldToCanvas(config, 1024)`). */
export interface MomentPlayer {
  name?: string;
  x: number;
  y: number;
  side: Side;
  /** `unseen`: the viewer's team had no information about this enemy. */
  state?: "alive" | "dead" | "killer" | "unseen";
  /** Puts the name on the left, when the right side is taken. */
  nameLeft?: boolean;
}

export type MomentMark =
  | { kind: "distance"; from: [number, number]; to: [number, number]; label: string }
  /** `tone`: whose mistake it was; a good kill of ours is "good". */
  | { kind: "shot"; from: [number, number]; to: [number, number]; tone?: InsightTone }
  | { kind: "route"; points: [number, number][]; tone: InsightTone }
  | { kind: "zone"; at: [number, number]; radius: number; label?: string }
  | { kind: "label"; at: [number, number]; text: string };

export interface MomentCallout {
  text: string;
  x: number;
  y: number;
}

interface MomentMapProps {
  radarImage: string;
  crop?: RadarCrop;
  players: MomentPlayer[];
  marks?: MomentMark[];
  callouts?: MomentCallout[];
  /** Describes the picture for screen readers. */
  label: string;
  className?: string;
}

/**
 * One frozen moment on the radar. A preview, not the replay: nothing moves and
 * nothing on it is clickable; `ReplayLink` next to it opens the real thing.
 * Plain SVG and HTML, so it renders on the server and stays sharp at any size.
 */
export function MomentMap({ radarImage, crop = FULL_RADAR, players, marks = [], callouts = [], label, className }: MomentMapProps) {
  const at = (x: number, y: number): React.CSSProperties => ({
    left: `${(((x - crop.x) / crop.w) * 100).toFixed(2)}%`,
    top: `${(((y - crop.y) / crop.h) * 100).toFixed(2)}%`,
  });
  /** A close-up leaves out whatever is beyond its edge instead of drawing it over the header. */
  const inside = (p: { x: number; y: number }) => p.x >= crop.x && p.x <= crop.x + crop.w && p.y >= crop.y && p.y <= crop.y + crop.h;
  return (
    <div
      role="img"
      aria-label={label}
      className={cn("grid min-h-0 min-w-0 grow items-start justify-items-center overflow-hidden bg-[var(--canvas)] [--chrome:180px] [container-type:inline-size] lg:[--chrome:116px]", className)}
    >
      <div
        className="relative w-full"
        style={{ aspectRatio: `${crop.w} / ${crop.h}`, maxWidth: `calc((100dvh - var(--chrome)) * ${(crop.w / crop.h).toFixed(4)})` }}
      >
        <svg viewBox={`${crop.x} ${crop.y} ${crop.w} ${crop.h}`} className="absolute inset-0 h-full w-full" aria-hidden>
          <image href={radarImage} width={1024} height={1024} />
          <g fill="none">{marks.map((mark, i) => <MarkShape key={i} mark={mark} />)}</g>
        </svg>
        {callouts.filter(inside).map((c) => (
          <span
            key={c.text}
            style={at(c.x, c.y)}
            className="absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap text-xs font-medium uppercase leading-none tracking-[0.04em] text-[var(--text-primary)] opacity-80 [text-shadow:0_0_4px_var(--canvas)] sm:text-[13px]"
          >
            {c.text}
          </span>
        ))}
        {players.filter(inside).map((p, i) => (
          <PlayerDot key={i} player={p} style={at(p.x, p.y)} />
        ))}
        {marks.map((mark, i) => {
          const text = mark.kind === "label" ? mark.text : mark.kind === "distance" || mark.kind === "zone" ? mark.label : undefined;
          if (!text) return null;
          const [x, y] =
            mark.kind === "distance"
              ? [(mark.from[0] + mark.to[0]) / 2, (mark.from[1] + mark.to[1]) / 2]
              : mark.kind === "zone"
                ? [mark.at[0] - mark.radius * 0.71, mark.at[1] + mark.radius * 0.71]
                : (mark as Extract<MomentMark, { kind: "label" }>).at;
          return (
            <span
              key={`t${i}`}
              style={at(x, y)}
              className={cn(
                "absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded bg-[var(--canvas)] font-mono font-semibold leading-none tabular-nums",
                mark.kind === "zone"
                  ? "px-1 py-0.5 text-xs text-[var(--good)] sm:text-[13px]"
                  : "px-1.5 py-1 text-[13px] ring-1 ring-[var(--border-hover)] sm:text-sm"
              )}
            >
              {text}
            </span>
          );
        })}
      </div>
    </div>
  );
}

function MarkShape({ mark }: { mark: MomentMark }) {
  const line = { vectorEffect: "non-scaling-stroke" as const };
  switch (mark.kind) {
    case "distance":
      return <path d={`M${mark.from}L${mark.to}`} stroke="var(--text-primary)" strokeWidth={1.5} strokeDasharray="5 4" {...line} />;
    case "shot":
      return <path d={`M${mark.from}L${mark.to}`} stroke={TONE_VAR[mark.tone ?? "mistake"]} strokeWidth={2.5} {...line} />;
    case "route":
      return <Route points={mark.points} color={TONE_VAR[mark.tone]} />;
    case "zone":
      return (
        <circle
          cx={mark.at[0]}
          cy={mark.at[1]}
          r={mark.radius}
          fill="var(--good)"
          fillOpacity={0.07}
          stroke="var(--good)"
          strokeWidth={1.5}
          strokeDasharray="4 4"
          {...line}
        />
      );
    default:
      return null;
  }
}

/** Polyline with its own arrow head: SVG markers can't take the line's colour in every browser. */
function Route({ points, color }: { points: [number, number][]; color: string }) {
  if (points.length < 2) return null;
  const [x2, y2] = points[points.length - 1];
  const [x1, y1] = points[points.length - 2];
  const angle = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
  return (
    <>
      <path d={`M${points.join("L")}`} stroke={color} strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
      <path d="M6 0L-10 -8L-10 8Z" fill={color} transform={`translate(${x2} ${y2}) rotate(${angle.toFixed(1)})`} />
    </>
  );
}

function PlayerDot({ player, style }: { player: MomentPlayer; style: React.CSSProperties }) {
  const { state = "alive", side, name, nameLeft } = player;
  const label = name && (
    <span
      className={cn(
        "absolute whitespace-nowrap font-mono text-xs font-semibold leading-none [text-shadow:0_0_3px_var(--canvas),0_0_3px_var(--canvas),0_0_6px_var(--canvas)] sm:text-[13px]",
        state === "dead"
          ? "left-1/2 top-[calc(100%+4px)] -translate-x-1/2"
          : cn("top-1/2 -translate-y-1/2", nameLeft ? "right-[calc(100%+5px)]" : "left-[calc(100%+5px)]")
      )}
    >
      {name}
    </span>
  );
  if (state === "dead") {
    return (
      <span style={{ ...style, color: SIDE_VAR[side] }} className="absolute -translate-x-1/2 -translate-y-1/2">
        <svg viewBox="0 0 22 22" className="h-[18px] w-[18px] [filter:drop-shadow(0_0_2px_var(--canvas))] sm:h-[22px] sm:w-[22px]" aria-hidden>
          <path d="M4 4l14 14M18 4L4 18" stroke="currentColor" strokeWidth={4} strokeLinecap="round" />
        </svg>
        {label}
      </span>
    );
  }
  return (
    <span
      style={{ ...style, color: SIDE_VAR[side] }}
      className={cn(
        "absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full sm:h-3.5 sm:w-3.5",
        state === "unseen" ? "border-2 border-dashed border-current bg-[var(--canvas)]" : "bg-current",
        state === "killer"
          ? "shadow-[0_0_0_2px_var(--canvas),0_0_0_4px_var(--mistake)]"
          : "shadow-[0_0_0_2px_var(--canvas)]"
      )}
    >
      {label}
    </span>
  );
}
