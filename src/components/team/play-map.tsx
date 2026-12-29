import { Fragment } from "react";
import { cn } from "@/lib/utils/cn";
import { getMapConfig } from "@/lib/utils/maps";
import { alongRoute, cleanRoute, focusCrop, layoutLabels, leaderOf, mapCrop, radarPoint, routePath, splitByFloor, type LabelAsk, type XY } from "@/lib/team/play-map";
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

/** A place with a few words written on it: "Outside 8:5". */
export interface PlayMapSpot {
  x: number;
  y: number;
  text: string;
  active?: boolean;
  color?: string;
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
  spots?: PlayMapSpot[];
  /** SVG in radar pixels between the map and everything else: context that must not cover a mark. */
  under?: React.ReactNode;
  /** `marks`: zoom to what is drawn (cells of a sheet); `map`: the whole map. Default (`mapCrop`): the whole map, zoomed only where two floors share the picture. */
  focus?: "marks" | "map";
  /** Width / height of the picture with `focus="marks"`; default = the map's own shape. */
  aspect?: number;
  /** The part of the radar shown, when something drawn on top must line up with it. */
  crop?: RadarCrop;
  /** Not used any more: labels follow the picture's real width. */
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

/** Marks too small to carry their own number: it goes next to them. */
const SMALL_NADE = new Set(["FLASH", "HE"]);

/**
 * Labels are HTML at a fixed text size, so where they fit depends on how wide
 * the picture is: laid out once per range, at its narrowest, and the
 * container's own width picks one. Static class names for Tailwind.
 */
const WIDTHS = [
  { width: 200, className: "@[240px]/map:hidden" },
  { width: 240, className: "hidden @[240px]/map:block @[300px]/map:hidden" },
  { width: 300, className: "hidden @[300px]/map:block @[390px]/map:hidden" },
  { width: 390, className: "hidden @[390px]/map:block @[520px]/map:hidden" },
  { width: 520, className: "hidden @[520px]/map:block" },
];
/** Geist Mono at 12 px, plus the shadow around it. */
const CHAR = 7.3;
/** Geist capitals at 12 px with their tracking. */
const CAPS = 9;
const textBox = (text: string, on = false) => ({ w: text.length * CHAR + (on ? 0 : 2), h: 13 });

const SHADOW = "[text-shadow:0_0_3px_var(--canvas),0_0_3px_var(--canvas),0_0_6px_var(--canvas)]";
/** Dots closer than this (screen pixels) leave a reader guessing whose name is whose. */
const CROWD = 24;
const ROUTE_BADGE = 22;
/** Where along a route its "×3" may sit: past the stretch every lane shares and before the crowd at the site. */
const BADGE_AT = [0.62, 0.5, 0.74, 0.38, 0.86, 0.25];

/** Points of a route a label would rather not cover. */
const ROUTE_STEPS = Array.from({ length: 15 }, (_, i) => i / 14);

/**
 * A still picture of a play: routes with how many went, grenades from where
 * to where and in how many rounds, a CT setup, duels, the plant. Same look as
 * the studio's `MomentMap`, with the marks team screens need. Plain SVG and
 * HTML, so it renders on the server; pair it with `ReplayLink`.
 */
export function PlayMap({ map, label, players = [], routes = [], nades = [], lines = [], bomb, callouts = [], spots = [], under, focus, aspect, crop: given, className }: PlayMapProps) {
  const at = radarPoint(map);
  const ways = routes
    .filter((r) => r.points.length > 1)
    .map((r) => ({ ...r, parts: splitByFloor(map, r.points.map((p) => at(p[0], p[1]))).map((p) => (p.length > 1 ? cleanRoute(p) : p)) }));
  const dots = players.map((p) => ({ ...p, at: at(p.x, p.y) }));
  const thrown = nades.map((n) => ({ ...n, at: at(n.x, n.y), from: [n.from ?? []].flat().map((f) => at(f.x, f.y)) }));
  const duels = lines.map((l) => ({ ...l, from: at(l.from[0], l.from[1]), to: at(l.to[0], l.to[1]) }));
  const plant = bomb ? at(bomb[0], bomb[1]) : null;

  const marked: XY[] = [
    ...ways.filter((w) => !w.faint).flatMap((w) => w.parts.flat()),
    ...dots.map((d) => d.at),
    ...thrown.map((n) => n.at),
    ...duels.flatMap((d) => [d.from, d.to]),
    ...spots.map((s) => at(s.x, s.y)),
    ...(plant ? [plant] : []),
  ];
  const crop = given ?? (focus === "marks" ? focusCrop(map, marked, aspect) : focus === "map" ? focusCrop(map, []) : mapCrop(map, marked));
  const config = getMapConfig(map);

  /** Every text on the picture, the most important first: who has no room left out is not drawn. */
  const labels = (width: number) => {
    const k = width / crop.w;
    const texts: Array<LabelAsk & { node: React.ReactNode }> = [];
    for (const s of [...spots].sort((a, b) => Number(!!b.active) - Number(!!a.active))) {
      texts.push({
        at: at(s.x, s.y),
        near: true,
        w: s.text.length * CHAR + 12,
        h: 20,
        r: 4,
        node: (
          <span
            style={{ borderColor: s.active ? "var(--text-primary)" : (s.color ?? "var(--border-hover)") }}
            className={cn("block rounded-full border bg-[color-mix(in_srgb,var(--canvas)_85%,transparent)] px-[5px] py-[3px] font-mono text-xs leading-none tabular-nums", s.active ? "font-semibold text-[var(--text-primary)]" : "text-[var(--text-secondary)]")}
          >
            {s.text}
          </span>
        ),
      });
    }
    for (const w of ways) {
      if (!w.badge) continue;
      const line = w.parts.reduce((a, b) => (b.length >= a.length ? b : a));
      const [first, ...or] = BADGE_AT.map((share) => alongRoute(line, share));
      texts.push({
        at: first,
        or,
        on: true,
        w: ROUTE_BADGE,
        h: ROUTE_BADGE,
        r: 0,
        node: (
          <span style={{ background: SIDE_VAR[w.side] }} className="grid h-[22px] min-w-[22px] place-items-center rounded-full px-1 font-mono text-xs font-bold leading-none text-[var(--on-accent)] shadow-[0_0_0_2px_var(--canvas)]">
            {w.badge}
          </span>
        ),
      });
    }
    const crowded = (d: (typeof dots)[number]) => dots.some((o) => o !== d && Math.hypot(o.at[0] - d.at[0], o.at[1] - d.at[1]) * k < CROWD);
    for (const d of dots) {
      if (d.name) texts.push({ at: d.at, far: crowded(d), r: d.badge != null ? 11 : 8, ...textBox(d.name), node: <span className={cn("font-mono text-xs font-semibold leading-none text-[var(--text-primary)]", SHADOW)}>{d.name}</span> });
    }
    for (const n of thrown) {
      if (!n.badge) continue;
      const r = (NADE_R[n.type] ?? 14) * k;
      const box = textBox(n.badge, true);
      texts.push({
        at: n.at,
        r,
        ...box,
        on: !SMALL_NADE.has(n.type) || r * 2 > box.w,
        node: <span className={cn("font-mono text-xs font-semibold leading-none tabular-nums text-[var(--text-primary)]", SHADOW, n.dim && "opacity-60")}>{n.badge}</span>,
      });
    }
    for (const c of callouts) {
      const [x, y] = at(c.x, c.y);
      if (x < crop.x || y < crop.y || x > crop.x + crop.w || y > crop.y + crop.h) continue;
      texts.push({ at: [x, y], on: true, r: 0, w: c.text.length * CAPS, h: 13, node: <span className="text-xs font-medium uppercase leading-none tracking-[0.04em] text-[var(--text-primary)] opacity-80 [text-shadow:0_0_4px_var(--canvas)]">{c.text}</span> });
    }
    const taken = [...dots.filter((d) => !d.name).map((d) => ({ at: d.at, r: 8 })), ...(plant ? [{ at: plant, r: 12 }] : []), ...duels.flatMap((d) => [...(d.cross ? [{ at: d.to, r: 7 }] : []), { at: d.from, r: 3 }]), ...ways.filter((w) => !w.faint).flatMap((w) => w.parts.flatMap((p) => ROUTE_STEPS.map((x) => ({ at: alongRoute(p, x), r: 3 }))))];
    return layoutLabels(texts, crop, width, taken).flatMap((spot, i) => (spot ? [{ ...spot, node: texts[i].node, leader: texts[i].far != null ? leaderOf(spot, texts[i]) : null }] : []));
  };

  return (
    <div role="img" aria-label={label} className={cn("grid min-w-0 place-items-center overflow-hidden bg-[var(--canvas)]", className)}>
      <div className="relative w-full @container/map" style={{ aspectRatio: `${crop.w} / ${crop.h}` }}>
        <svg viewBox={`${crop.x} ${crop.y} ${crop.w} ${crop.h}`} className="absolute inset-0 h-full w-full" aria-hidden>
          {config && <image href={config.radarImage} width={1024} height={1024} />}
          {under}
          <g fill="none">
            {thrown.map((n, i) => (
              <Nade key={`n${i}`} nade={n} />
            ))}
            {[...ways].sort((a, b) => Number(!!b.faint) - Number(!!a.faint)).map((w, i) => (
              <Way key={`w${i}`} parts={w.parts} color={SIDE_VAR[w.side]} faint={w.faint} />
            ))}
            {duels.map((d, i) => (
              <path key={`d${i}`} d={`M${d.from}L${d.to}`} stroke={d.tone ? `var(--${d.tone})` : "var(--text-secondary)"} strokeWidth={1.5} {...line} />
            ))}
          </g>
        </svg>
        {ways.map((w, i) => (w.faint ? null : <Arrow key={`a${i}`} crop={crop} points={w.parts[w.parts.length - 1]} color={SIDE_VAR[w.side]} />))}
        {duels.map((d, i) => (d.cross ? <Cross key={`c${i}`} crop={crop} at={d.to} side={d.cross} /> : null))}
        {plant && (
          <At crop={crop} at={plant} className="rounded-sm bg-[var(--t-gold)] px-1 py-0.5 font-mono text-xs font-bold leading-none text-[var(--on-accent)] shadow-[0_0_0_2px_var(--canvas)]">
            C4
          </At>
        )}
        {spots.map((s, i) => (
          <At key={`s${i}`} crop={crop} at={at(s.x, s.y)} style={{ background: s.color ?? "var(--text-secondary)" }} className="h-2 w-2 rounded-full shadow-[0_0_0_2px_var(--canvas)]">
            {null}
          </At>
        ))}
        {dots.map((d, i) =>
          d.state === "dead" ? (
            <Cross key={`p${i}`} crop={crop} at={d.at} side={d.side} />
          ) : (
            <At
              key={`p${i}`}
              crop={crop}
              at={d.at}
              style={{ background: SIDE_VAR[d.side] }}
              className={cn(
                "grid place-items-center rounded-full font-mono text-xs font-bold leading-none text-[var(--on-accent)] shadow-[0_0_0_2px_var(--canvas)]",
                d.badge != null ? "h-5 min-w-5 px-0.5" : "h-3 w-3 @[390px]/map:h-3.5 @[390px]/map:w-3.5"
              )}
            >
              {d.badge}
            </At>
          )
        )}
        {WIDTHS.map(({ width, className }) => (
          <div key={width} className={className}>
            {labels(width).map((l, i) => (
              <Fragment key={i}>
                {/* Whose name it is when the dots stand shoulder to shoulder. */}
                {l.leader && <At crop={crop} at={l.at} offset={l.leader.from} style={{ width: l.leader.length, transform: `rotate(${l.leader.angle}deg)` }} className="h-px origin-left translate-x-0 translate-y-0 bg-[var(--text-primary)] opacity-70 shadow-[0_0_0_1px_var(--canvas)]">{null}</At>}
              <At crop={crop} at={l.at} offset={[l.dx, l.dy]} className="whitespace-nowrap">
                {l.node}
              </At>
              </Fragment>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function At({ crop, at, offset, className, style, children }: { crop: RadarCrop; at: XY; /** Screen pixels from the point. */ offset?: XY; className?: string; style?: React.CSSProperties; children: React.ReactNode }) {
  return (
    <span
      style={{
        left: `${(((at[0] - crop.x) / crop.w) * 100).toFixed(2)}%`,
        top: `${(((at[1] - crop.y) / crop.h) * 100).toFixed(2)}%`,
        ...(offset ? { marginLeft: offset[0], marginTop: offset[1] } : {}),
        ...style,
      }}
      className={cn("absolute -translate-x-1/2 -translate-y-1/2", className)}
    >
      {children}
    </span>
  );
}

const line = { vectorEffect: "non-scaling-stroke" as const };

function Way({ parts, color, faint }: { parts: XY[][]; color: string; faint?: boolean }) {
  const d = parts.map(routePath).join("");
  return (
    <g opacity={faint ? 0.35 : 1}>
      {!faint && <path d={d} stroke="var(--canvas)" strokeWidth={5} strokeLinejoin="round" {...line} />}
      <path d={d} stroke={color} strokeWidth={faint ? 1.5 : 2.5} strokeLinejoin="round" {...line} />
    </g>
  );
}

/** Heads and crosses are HTML: the same size on a phone and on a wide screen, whatever the zoom. */
function Arrow({ crop, points, color }: { crop: RadarCrop; points: XY[]; color: string }) {
  const [x2, y2] = points[points.length - 1];
  const [x1, y1] = points[points.length - 2] ?? [x2, y2 - 1];
  return (
    <At crop={crop} at={[x2, y2]} style={{ color }}>
      <svg viewBox="-9 -9 18 18" className="h-[18px] w-[18px] [filter:drop-shadow(0_0_1px_var(--canvas))]" style={{ transform: `rotate(${((Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI).toFixed(0)}deg)` }} aria-hidden>
        <path d="M8 0L-6 -7L-6 7Z" fill="currentColor" />
      </svg>
    </At>
  );
}

function Cross({ crop, at, side }: { crop: RadarCrop; at: XY; side: Side }) {
  return (
    <At crop={crop} at={at} style={{ color: SIDE_VAR[side] }}>
      <svg viewBox="0 0 22 22" className="h-3.5 w-3.5 [filter:drop-shadow(0_0_2px_var(--canvas))] @[390px]/map:h-4 @[390px]/map:w-4" aria-hidden>
        <path d="M4 4l14 14M18 4L4 18" stroke="currentColor" strokeWidth={4} strokeLinecap="round" />
      </svg>
    </At>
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
      {/* The radar draws round things of its own (the silos of Nuke): a dark ring and a full edge tell a grenade from them. */}
      <circle cx={x} cy={y} r={NADE_R[nade.type] ?? 14} stroke="var(--canvas)" strokeWidth={5} {...line} />
      <circle cx={x} cy={y} r={NADE_R[nade.type] ?? 14} fill={color} fillOpacity={nade.type === "SMOKE" ? 0.5 : 0.4} stroke={color} strokeWidth={2.5} {...line} />
    </g>
  );
}
