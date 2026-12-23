import { cn } from "@/lib/utils/cn";
import { getMapConfig } from "@/lib/utils/maps";
import { focusCrop, placeLabels, radarPoint, routeMark, splitByFloor, type LabelSide, type XY } from "@/lib/team/play-map";
import type { RadarCrop } from "@/lib/studio/radar-crop";
import { SIDE_VAR } from "@/components/studio/tones";
import type { Side } from "@/lib/studio/rounds";

/** Every position is a flat world point (`flatPoint`); the map does the conversion. */
export interface PlayMapPlayer {
  x: number;
  y: number;
  side: Side;
  name?: string;
  /** Written inside the dot: how many stand here, or a player's number. */
  badge?: string | number;
  state?: "alive" | "dead";
}

export interface PlayMapRoute {
  points: Array<readonly [number, number, ...number[]]>;
  side: Side;
  /** "×3": how many go this way. */
  badge?: string;
  /** Thin line without an arrow: one of many, not the main way. */
  faint?: boolean;
}

export type NadeType = "SMOKE" | "MOLOTOV" | "FLASH" | "HE";

export interface PlayMapNade {
  type: string;
  x: number;
  y: number;
  /** Throw spot, or several of them; each draws a dashed arc. */
  from?: { x: number; y: number } | Array<{ x: number; y: number }> | null;
  /** "8/11" inside the mark. */
  badge?: string;
  /** Dimmed: not the one being looked at. */
  dim?: boolean;
}

export interface PlayMapLine {
  from: readonly [number, number];
  to: readonly [number, number];
  /** Ours won the duel, or it was a mistake; neutral without one. */
  tone?: "good" | "mistake";
  /** A cross at the end: someone died there. */
  cross?: Side;
}

export interface PlayMapCallout {
  text: string;
  x: number;
  y: number;
}

export interface PlayMapProps {
  map: string;
  /** Describes the picture for screen readers; also the only text a screen reader gets. */
  label: string;
  players?: PlayMapPlayer[];
  routes?: PlayMapRoute[];
  nades?: PlayMapNade[];
  lines?: PlayMapLine[];
  /** Where the bomb went down. */
  bomb?: readonly [number, number] | null;
  callouts?: PlayMapCallout[];
  /** SVG in radar pixels between the map and everything else: context that must not cover a mark. */
  under?: React.ReactNode;
  /** `marks`: zoom to what is drawn (cells of a sheet); `map`: the whole map (default). */
  focus?: "marks" | "map";
  /** Width / height of the picture; default = the map's own shape. */
  aspect?: number;
  /** `sm` for a map narrower than about 360 px. */
  size?: "sm" | "md";
  className?: string;
}

export const NADE_VAR: Record<string, string> = {
  SMOKE: "var(--smoke)",
  MOLOTOV: "var(--molotov)",
  INCENDIARY: "var(--molotov)",
  FLASH: "var(--flash)",
  HE: "var(--he)",
};
/** Radar pixels of a grenade's mark; a smoke is drawn at about its real size on most maps. */
const NADE_R: Record<string, number> = { SMOKE: 28, MOLOTOV: 24, INCENDIARY: 24, FLASH: 12, HE: 14 };

/** Marks too small to carry their own number: it goes above them. */
const SMALL_NADE = new Set(["FLASH", "HE"]);

/**
 * A still picture of a play: routes with how many went, grenades from where
 * to where and in how many rounds, a CT setup, duels, the plant. Same look as
 * the studio's `MomentMap`, with the marks team screens need. Plain SVG and
 * HTML, so it renders on the server; pair it with `ReplayLink`.
 */
export function PlayMap({
  map,
  label,
  players = [],
  routes = [],
  nades = [],
  lines = [],
  bomb,
  callouts = [],
  under,
  focus = "map",
  aspect,
  size = "md",
  className,
}: PlayMapProps) {
  const at = radarPoint(map);
  const ways = routes.map((r) => ({ ...r, points: r.points.map((p) => at(p[0], p[1])) })).filter((r) => r.points.length > 1);
  const dots = players.map((p) => ({ ...p, at: at(p.x, p.y) }));
  const thrown = nades.map((n) => ({ ...n, at: at(n.x, n.y), from: [n.from ?? []].flat().map((f) => at(f.x, f.y)) }));
  const duels = lines.map((l) => ({ ...l, from: at(l.from[0], l.from[1]), to: at(l.to[0], l.to[1]) }));
  const plant = bomb ? at(bomb[0], bomb[1]) : null;
  const names = callouts.map((c) => ({ ...c, at: at(c.x, c.y) }));

  const marked: XY[] = [
    ...ways.filter((w) => !w.faint).flatMap((w) => w.points),
    ...dots.map((d) => d.at),
    ...thrown.map((n) => n.at),
    ...duels.flatMap((d) => [d.from, d.to]),
    ...(plant ? [plant] : []),
  ];
  const crop = focusCrop(map, focus === "marks" ? marked : [], aspect);

  // Labels are HTML at a fixed text size; assume the picture's usual width to know what they cover.
  const px = crop.w / (size === "sm" ? 340 : 620);
  const r = (size === "sm" ? 8 : 10) * px;
  const char = (size === "sm" ? 7.4 : 8) * px;
  const named = dots.filter((d) => d.name);
  const sides = placeLabels(
    named.map((d) => ({ at: d.at, w: d.name!.length * char, h: 14 * px, r })),
    crop,
    [...dots.filter((d) => !d.name).map((d) => ({ at: d.at, r })), ...thrown.filter((n) => n.badge).map((n) => ({ at: n.at, r: 14 * px })), ...(plant ? [{ at: plant, r }] : [])]
  );
  const sideOf = new Map(named.map((d, i) => [d, sides[i]]));
  const config = getMapConfig(map);

  return (
    <div role="img" aria-label={label} className={cn("grid min-w-0 place-items-center overflow-hidden bg-[var(--canvas)]", className)}>
      <div className="relative w-full" style={{ aspectRatio: `${crop.w} / ${crop.h}` }}>
        <svg viewBox={`${crop.x} ${crop.y} ${crop.w} ${crop.h}`} className="absolute inset-0 h-full w-full" aria-hidden>
          {config && <image href={config.radarImage} width={1024} height={1024} />}
          {under}
          <g fill="none">
            {thrown.map((n, i) => (
              <Nade key={`n${i}`} nade={n} />
            ))}
            {ways.map((w, i) => (
              <Way key={`w${i}`} parts={splitByFloor(map, w.points)} color={SIDE_VAR[w.side]} faint={w.faint} scale={px} />
            ))}
            {duels.map((d, i) => (
              <Duel key={`d${i}`} line={d} scale={px} />
            ))}
          </g>
        </svg>
        {names.map((c) => (
          <At key={c.text} crop={crop} at={c.at} className="whitespace-nowrap text-xs font-medium uppercase leading-none tracking-[0.04em] text-[var(--text-primary)] opacity-80 [text-shadow:0_0_4px_var(--canvas)]">
            {c.text}
          </At>
        ))}
        {thrown.map((n, i) =>
          n.badge ? (
            <At key={`nb${i}`} crop={crop} at={n.at} style={SMALL_NADE.has(n.type) ? { marginTop: -16 } : undefined} className={cn("whitespace-nowrap font-mono text-xs font-semibold leading-none tabular-nums text-[var(--text-primary)] [text-shadow:0_0_3px_var(--canvas),0_0_3px_var(--canvas),0_0_6px_var(--canvas)]", n.dim && "opacity-40", size === "md" && "sm:text-sm")}>
              {n.badge}
            </At>
          ) : null
        )}
        {plant && (
          <At crop={crop} at={plant} className="rounded-sm bg-[var(--t-gold)] px-1 py-0.5 font-mono text-xs font-bold leading-none text-[var(--on-accent)] shadow-[0_0_0_2px_var(--canvas)]">
            C4
          </At>
        )}
        {dots.map((d, i) => (
          <Dot key={`p${i}`} crop={crop} dot={d} side={sideOf.get(d)} size={size} />
        ))}
        {ways.map((w, i) =>
          w.badge ? (
            <At
              key={`wb${i}`}
              crop={crop}
              at={routeMark(splitByFloor(map, w.points).at(-1)!)}
              style={{ background: SIDE_VAR[w.side] }}
              className="grid h-6 min-w-6 place-items-center rounded-full px-1 font-mono text-xs font-bold leading-none text-[var(--on-accent)] shadow-[0_0_0_2px_var(--canvas)]"
            >
              {w.badge}
            </At>
          ) : null
        )}
      </div>
    </div>
  );
}

function At({ crop, at, className, style, children }: { crop: RadarCrop; at: XY; className?: string; style?: React.CSSProperties; children: React.ReactNode }) {
  return (
    <span
      style={{
        left: `${(((at[0] - crop.x) / crop.w) * 100).toFixed(2)}%`,
        top: `${(((at[1] - crop.y) / crop.h) * 100).toFixed(2)}%`,
        ...style,
      }}
      className={cn("absolute -translate-x-1/2 -translate-y-1/2", className)}
    >
      {children}
    </span>
  );
}

const line = { vectorEffect: "non-scaling-stroke" as const };

/** Polyline with its own arrow head: SVG markers can't take the line's colour in every browser. */
function Way({ parts, color, faint, scale }: { parts: XY[][]; color: string; faint?: boolean; scale: number }) {
  const last = parts[parts.length - 1];
  const [x2, y2] = last[last.length - 1];
  const [x1, y1] = last[last.length - 2] ?? [x2, y2];
  const angle = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
  const d = parts.map((p) => `M${p.join("L")}`).join("");
  return (
    <g opacity={faint ? 0.35 : 1}>
      {!faint && <path d={d} stroke="var(--canvas)" strokeWidth={5} strokeLinejoin="round" {...line} />}
      <path d={d} stroke={color} strokeWidth={faint ? 1.5 : 2.5} strokeLinejoin="round" {...line} />
      {!faint && (
        <path d="M6 0L-8 -7L-8 7Z" fill={color} transform={`translate(${x2} ${y2}) rotate(${angle.toFixed(1)}) scale(${scale.toFixed(2)})`} />
      )}
    </g>
  );
}

function Nade({ nade }: { nade: { type: string; at: XY; from: XY[]; dim?: boolean } }) {
  const color = NADE_VAR[nade.type] ?? "var(--smoke)";
  const [x, y] = nade.at;
  // The arc bows to one side, so two grenades from one spot stay apart from the straight routes.
  const arc = (f: XY) => `M${f}Q${((f[0] + x) / 2 + (y - f[1]) * 0.12).toFixed(1)} ${((f[1] + y) / 2 - (x - f[0]) * 0.12).toFixed(1)} ${x} ${y}`;
  return (
    <g opacity={nade.dim ? 0.3 : 1}>
      {nade.from.map((f, i) => (
        <g key={i}>
          <path d={arc(f)} stroke={color} strokeWidth={1.5} strokeDasharray="5 4" {...line} />
          <circle cx={f[0]} cy={f[1]} r={5} fill={color} />
        </g>
      ))}
      <circle cx={x} cy={y} r={NADE_R[nade.type] ?? 14} fill={color} fillOpacity={0.35} stroke={color} strokeWidth={1.5} {...line} />
    </g>
  );
}

function Duel({ line: d, scale }: { line: { from: XY; to: XY; tone?: "good" | "mistake"; cross?: Side }; scale: number }) {
  const color = d.tone ? `var(--${d.tone})` : "var(--text-secondary)";
  return (
    <>
      <path d={`M${d.from}L${d.to}`} stroke={color} strokeWidth={1.5} {...line} />
      {d.cross && (
        <path
          d="M-6 -6L6 6M6 -6L-6 6"
          stroke={SIDE_VAR[d.cross]}
          strokeWidth={3}
          strokeLinecap="round"
          transform={`translate(${d.to[0]} ${d.to[1]}) scale(${scale.toFixed(2)})`}
          {...line}
        />
      )}
    </>
  );
}

const SIDE_CLASS: Record<LabelSide, string> = {
  right: "left-[calc(100%+5px)] top-1/2 -translate-y-1/2",
  left: "right-[calc(100%+5px)] top-1/2 -translate-y-1/2",
  bottom: "left-1/2 top-[calc(100%+4px)] -translate-x-1/2",
  top: "bottom-[calc(100%+4px)] left-1/2 -translate-x-1/2",
};

function Dot({ crop, dot, side = "right", size }: { crop: RadarCrop; dot: PlayMapPlayer & { at: XY }; side?: LabelSide; size: "sm" | "md" }) {
  const name = dot.name && (
    <span className={cn("absolute whitespace-nowrap font-mono text-xs font-semibold leading-none text-[var(--text-primary)] [text-shadow:0_0_3px_var(--canvas),0_0_3px_var(--canvas),0_0_6px_var(--canvas)]", size === "md" && "sm:text-[13px]", SIDE_CLASS[side])}>
      {dot.name}
    </span>
  );
  if (dot.state === "dead") {
    return (
      <At crop={crop} at={dot.at} style={{ color: SIDE_VAR[dot.side] }}>
        <svg viewBox="0 0 22 22" className="h-4 w-4 [filter:drop-shadow(0_0_2px_var(--canvas))] sm:h-[18px] sm:w-[18px]" aria-hidden>
          <path d="M4 4l14 14M18 4L4 18" stroke="currentColor" strokeWidth={4} strokeLinecap="round" />
        </svg>
        {name}
      </At>
    );
  }
  return (
    <At
      crop={crop}
      at={dot.at}
      style={{ background: SIDE_VAR[dot.side] }}
      className={cn(
        "grid place-items-center rounded-full font-mono text-xs font-bold leading-none text-[var(--on-accent)] shadow-[0_0_0_2px_var(--canvas)]",
        dot.badge != null ? "h-5 min-w-5 px-0.5" : size === "sm" ? "h-3 w-3" : "h-3 w-3 sm:h-3.5 sm:w-3.5"
      )}
    >
      {dot.badge}
      {name}
    </At>
  );
}
