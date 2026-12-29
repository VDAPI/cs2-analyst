import { NADE_VAR } from "@/components/team/play-map";
import { SIDE_VAR } from "@/components/studio/tones";
import { actionPoints } from "@/lib/canvas/board-draw";
import { tellingStep, type BoardColor, type BoardSide, type BoardStep, type XY } from "@/lib/team/board";
import { floorCut, layWays } from "@/lib/team/board-ways";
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

/** A tactic as a small map, zoomed to where it happens. Plain SVG from the server. */
export function BoardThumb({ map, steps, side, sites }: { map: string; steps: BoardStep[]; side: BoardSide | null; /** "A" and "B" in radar pixels. */ sites: Array<{ text: string; at: XY }> }) {
  const at = tellingStep(steps, side);
  const step = steps[at];
  const px = ([x, y]: XY): XY => [Math.round(x * 1024), Math.round(y * 1024)];
  const own = step.items.flatMap((i): XY[] => (i.kind === "player" && (!side || i.side === side) ? [[i.x, i.y]] : []));
  const acts = step.items.some((i) => i.kind !== "player");
  // A CT setup is where all five stand; five tokens alone say nothing close up.
  const crop = focusCrop(map, (acts ? [...actionPoints(steps, at), ...(side === "CT" ? own : [])] : []).map(px), ASPECT);
  const config = getMapConfig(map);
  // Marks keep their size on the card whatever the zoom.
  const u = crop.w / 260;
  const ways = layWays(step.items, { size: 1024, ui: u, cut: floorCut(config ?? null) });
  const line = { fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

  return (
    <svg viewBox={`${crop.x} ${crop.y} ${crop.w} ${crop.h}`} preserveAspectRatio="xMidYMid slice" className="block w-full bg-[var(--canvas)]" style={{ aspectRatio: ASPECT }} aria-hidden>
      {config && <image href={config.radarImage} width={1024} height={1024} />}
      {sites.map(({ text, at: [x, y] }) => (
        <text key={text} x={x} y={y} textAnchor="middle" dominantBaseline="central" fontSize={26 * u} className="fill-[var(--text-primary)] font-display font-bold" opacity={0.4}>
          {text}
        </text>
      ))}
      {step.items.map((i) => {
        if (i.kind !== "util") return null;
        const [x, y] = px([i.x, i.y]);
        const big = i.type === "SMOKE" || i.type === "MOLOTOV";
        return <circle key={i.id} cx={x} cy={y} r={(big ? 8 : 4.5) * u} fill={NADE_VAR[i.type]} fillOpacity={0.4} stroke={NADE_VAR[i.type]} strokeWidth={1.2 * u} />;
      })}
      {step.items.map((i) => {
        if (!("points" in i)) return null;
        const way = i.kind === "arrow" && i.by ? ways.get(i.by) : undefined;
        const pts = (way?.points ?? i.points).map(px);
        const [x2, y2] = pts[pts.length - 1];
        const [x1, y1] = [...pts].reverse().find(([x, y]) => Math.hypot(x - x2, y - y2) > 6 * u) ?? pts[0];
        const d = pts.map((p, k) => `${k === 0 || way?.cuts.has(k) ? "M" : "L"}${p}`).join("");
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
