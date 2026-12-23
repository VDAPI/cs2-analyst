import { NADE_VAR } from "@/components/team/play-map";
import { SIDE_VAR } from "@/components/studio/tones";
import { actionPoints } from "@/lib/canvas/board-draw";
import type { BoardColor, BoardSide, BoardStep, XY } from "@/lib/team/board";
import { focusCrop } from "@/lib/team/play-map";
import { getMapConfig } from "@/lib/utils/maps";

const COLOR_VAR: Record<BoardColor, string> = {
  ct: "var(--ct-blue)",
  t: "var(--t-gold)",
  accent: "var(--accent)",
  lime: "var(--accent-2)",
  mistake: "var(--mistake)",
  white: "var(--text-primary)",
};
const ASPECT = 16 / 10;

/** The step that says the most about the tactic: the one with the most ways and grenades, the later one on a tie. */
export function tellingStep(steps: BoardStep[]): BoardStep {
  const weight = (s: BoardStep) => s.items.reduce((n, i) => n + (i.kind === "player" ? 0 : i.kind === "util" ? (i.by || i.from ? 2 : 1) : 2), 0);
  return steps.reduce((best, s) => (weight(s) >= weight(best) ? s : best));
}

/** A tactic as a small map, zoomed to where it happens. Plain SVG from the server. */
export function BoardThumb({ map, steps, side }: { map: string; steps: BoardStep[]; side: BoardSide | null }) {
  const step = tellingStep(steps);
  const px = ([x, y]: XY): XY => [Math.round(x * 1024), Math.round(y * 1024)];
  const crop = focusCrop(map, actionPoints(step).map(px), ASPECT);
  const config = getMapConfig(map);
  // Marks keep their size on the card whatever the zoom.
  const u = crop.w / 260;
  const line = { fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

  return (
    <svg viewBox={`${crop.x} ${crop.y} ${crop.w} ${crop.h}`} preserveAspectRatio="xMidYMid slice" className="block w-full bg-[var(--canvas)]" style={{ aspectRatio: ASPECT }} aria-hidden>
      {config && <image href={config.radarImage} width={1024} height={1024} />}
      {step.items.map((i) => {
        if (i.kind !== "util") return null;
        const [x, y] = px([i.x, i.y]);
        const big = i.type === "SMOKE" || i.type === "MOLOTOV";
        return <circle key={i.id} cx={x} cy={y} r={(big ? 8 : 4.5) * u} fill={NADE_VAR[i.type]} fillOpacity={0.4} stroke={NADE_VAR[i.type]} strokeWidth={1.2 * u} />;
      })}
      {step.items.map((i) => {
        if (!("points" in i)) return null;
        const pts = i.points.map(px);
        const [x2, y2] = pts[pts.length - 1];
        const [x1, y1] = [...pts].reverse().find(([x, y]) => Math.hypot(x - x2, y - y2) > 6 * u) ?? pts[0];
        const d = `M${pts.join("L")}`;
        const color = COLOR_VAR[i.color];
        return (
          <g key={i.id}>
            <path d={d} stroke="var(--canvas)" strokeWidth={4 * u} {...line} />
            <path d={d} stroke={color} strokeWidth={2 * u} strokeDasharray={i.kind === "arrow" && i.dashed ? `${5 * u} ${4 * u}` : undefined} {...line} />
            {i.kind === "arrow" && <path d="M4 0L-5 -4.5L-5 4.5Z" fill={color} transform={`translate(${x2} ${y2}) rotate(${((Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI).toFixed(0)}) scale(${u.toFixed(2)})`} />}
          </g>
        );
      })}
      {step.items.map((i) => {
        if (i.kind !== "player") return null;
        const [cx, cy] = px([i.x, i.y]);
        const rival = side != null && i.side !== side;
        return <circle key={i.id} cx={cx} cy={cy} r={(rival ? 3.6 : 4.6) * u} fill={rival ? "var(--canvas)" : SIDE_VAR[i.side]} stroke={rival ? SIDE_VAR[i.side] : "var(--canvas)"} strokeWidth={1.8 * u} />;
      })}
    </svg>
  );
}
