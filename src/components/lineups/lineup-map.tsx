"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { RadarConfig } from "@/lib/canvas/radar";
import type { RadarCrop } from "@/lib/studio/radar-crop";
import type { ThrowVerdict } from "@/lib/analysis/utility-verdict";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { GrenadeIcon, VERDICT_KEY, VERDICT_VAR } from "./grenade-icon";
import type { LineupItem, Px } from "./types";

interface Node {
  item: LineupItem;
  /** Landing, moved off its neighbours; the start stays exact. */
  x: number;
  y: number;
  r: number;
  from: Px;
  minor: boolean;
}

type Box = [number, number, number, number];

/** A tap this close to a circle picks it (px). */
const TAP_RANGE = 30;
/** More circles than this and only the picked one is named. */
const MAX_NAMED = 14;
const SEGMENTS_MAX = 10;
const VERDICTS: ThrowVerdict[] = ["worked", "wasted", "team", "none"];

const overlaps = (a: Box, b: Box) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

/** Push circles apart until none overlap. */
function spread(nodes: Node[], gap: number) {
  for (let pass = 0; pass < 120; pass++) {
    let moved = false;
    for (let i = 0; i < nodes.length; i++)
      for (let j = i + 1; j < nodes.length; j++) {
        const [a, b] = [nodes[i], nodes[j]];
        const dx = b.x - a.x;
        const dy = b.y - a.y || 0.1;
        const d = Math.hypot(dx, dy);
        const min = a.r + b.r + gap;
        if (d >= min) continue;
        const k = (min - d) / 2 / d;
        a.x -= dx * k;
        a.y -= dy * k;
        b.x += dx * k;
        b.y += dy * k;
        moved = true;
      }
    if (!moved) return;
  }
}

/** Where a name fits next to its circle without covering another circle or name. */
function placeLabel(n: { x: number; y: number; r: number }, text: string, size: number, w: number, h: number, taken: Box[], force: boolean): { x: number; y: number } | null {
  const tw = text.length * size * 0.6 + 8;
  const th = size + 5;
  const spots: Px[] = [
    [n.x, n.y + n.r + 3 + th / 2],
    [n.x, n.y - n.r - 3 - th / 2],
    [n.x + n.r + 4 + tw / 2, n.y],
    [n.x - n.r - 4 - tw / 2, n.y],
    [n.x + n.r + tw / 2, n.y + n.r + th / 2 - 2],
    [n.x - n.r - tw / 2, n.y + n.r + th / 2 - 2],
    [n.x + n.r + tw / 2, n.y - n.r - th / 2 + 2],
    [n.x - n.r - tw / 2, n.y - n.r - th / 2 + 2],
  ];
  const box = ([x, y]: Px): Box => [x - tw / 2, y - th / 2, x + tw / 2, y + th / 2];
  const inside = (b: Box) => b[0] >= 2 && b[1] >= 2 && b[2] <= w - 2 && b[3] <= h - 2;
  const spot = spots.find((s) => inside(box(s)) && !taken.some((t) => overlaps(t, box(s)))) ?? (force ? spots.find((s) => inside(box(s))) : undefined);
  if (!spot) return null;
  taken.push(box(spot));
  return { x: spot[0], y: spot[1] };
}

/** Thin at the hand, thick at the landing: which way it flies reads without an arrow. */
function beam([ax, ay]: Px, n: Node, w: number): string | null {
  const dx = n.x - ax;
  const dy = n.y - ay;
  const len = Math.hypot(dx, dy);
  if (len < n.r + 6) return null;
  const [ux, uy] = [dx / len, dy / len];
  const [ex, ey] = [n.x - ux * n.r, n.y - uy * n.r];
  const [cx, cy] = [(ax + ex) / 2 - dy * 0.07, (ay + ey) / 2 + dx * 0.07];
  const [px, py] = [-uy, ux];
  const p = (x: number, y: number) => `${x.toFixed(1)} ${y.toFixed(1)}`;
  return `M${p(ax - px * 0.6, ay - py * 0.6)}Q${p(cx - px * w * 0.5, cy - py * w * 0.5)} ${p(ex - px * w, ey - py * w)}L${p(ex + px * w, ey + py * w)}Q${p(cx + px * w * 0.5, cy + py * w * 0.5)} ${p(ax + px * 0.6, ay + py * 0.6)}Z`;
}

/** Ring of a circle: one arc per throw, coloured by what it gave. */
function Ring({ node, selected }: { node: Node; selected: boolean }) {
  const { throws } = node.item;
  const verdicts = VERDICTS.flatMap((v) => throws.filter((t) => t.verdict === v).map(() => v));
  const r = node.r - 1.5;
  const c = 2 * Math.PI * r;
  const n = verdicts.length;
  if (n === 0 || n > SEGMENTS_MAX) return <circle r={r} fill="none" stroke={selected ? "var(--accent-hover)" : "var(--smoke)"} strokeWidth={2} />;
  const gap = n > 1 ? 2.5 : 0;
  return verdicts.map((v, i) => (
    <circle key={i} r={r} fill="none" stroke={VERDICT_VAR[v]} strokeWidth={3} strokeDasharray={`${c / n - gap} ${c - c / n + gap}`} strokeDashoffset={-(c / n) * i} transform="rotate(-90)" />
  ));
}

/**
 * Every lineup of the list on the radar: where it lands, from where, and what
 * each throw gave. Clicking picks the nearest one, the same as its row.
 */
export function LineupMap({
  config,
  crop,
  items,
  minor = [],
  selected,
  onSelect,
  mark,
  label,
}: {
  config: RadarConfig;
  crop: RadarCrop;
  items: LineupItem[];
  /** Shown as small dots. */
  minor?: LineupItem[];
  selected: string | null;
  onSelect: (key: string) => void;
  /** Where the player's own grenade landed (practice after a mistake). */
  mark?: Px | null;
  label: string;
}) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const k = width / crop.w;
  const height = crop.h * k;
  const small = width < 480;
  const { nodes, labels } = useMemo(() => {
    const at = ([x, y]: Px): Px => [(x - crop.x) * k, (y - crop.y) * k];
    const node = (item: LineupItem, isMinor: boolean): Node => {
      const [x, y] = at(item.land);
      const on = item.key === selected;
      return { item, x, y, from: at(item.start), minor: isMinor && !on, r: isMinor && !on ? (small ? 7 : 9) : on ? (small ? 15 : 20) : small ? 12 : 16 };
    };
    const nodes = [...items.map((i) => node(i, false)), ...minor.map((i) => node(i, true))];
    if (width === 0) return { nodes, labels: [] };
    spread(nodes, small ? 2 : 4);
    for (const n of nodes) {
      n.x = Math.min(width - n.r - 2, Math.max(n.r + 2, n.x));
      n.y = Math.min(height - n.r - 2, Math.max(n.r + 2, n.y));
    }
    const taken: Box[] = nodes.map((n) => [n.x - n.r, n.y - n.r, n.x + n.r, n.y + n.r]);
    const labels: Array<{ key: string; text: string; x: number; y: number; on: boolean; size: number }> = [];
    const on = nodes.find((n) => n.item.key === selected);
    if (on) taken.push([on.from[0] - 7, on.from[1] - 7, on.from[0] + 7, on.from[1] + 7]);
    // Names stay off the picked flight path.
    if (on) for (let i = 1; i < 12; i++) {
      const [x, y] = [on.from[0] + ((on.x - on.from[0]) * i) / 12, on.from[1] + ((on.y - on.from[1]) * i) / 12];
      taken.push([x - 5, y - 5, x + 5, y + 5]);
    }
    const add = (key: string, n: { x: number; y: number; r: number }, text: string | null, size: number, isOn: boolean) => {
      const at = text && placeLabel(n, text, size, width, height, taken, isOn);
      if (at) labels.push({ key, text, x: at.x, y: at.y, on: isOn, size });
    };
    if (on) {
      add("on", on, on.item.to, small ? 14 : 16, true);
      if (on.item.from !== on.item.to) add("from", { x: on.from[0], y: on.from[1], r: 7 }, on.item.from, small ? 12 : 14, true);
    }
    if (items.length <= MAX_NAMED) for (const n of nodes) if (n !== on && !n.minor) add(n.item.key, n, n.item.to, small ? 12 : 13, false);
    return { nodes, labels };
  }, [items, minor, selected, crop, k, width, height, small]);

  const pick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const [x, y] = [e.clientX - rect.left, e.clientY - rect.top];
    let best: Node | null = null;
    let near = TAP_RANGE;
    for (const n of nodes) {
      const d = Math.max(0, Math.hypot(n.x - x, n.y - y) - n.r);
      if (d < near) {
        best = n;
        near = d;
      }
    }
    if (best) onSelect(best.item.key);
  };

  const on = nodes.find((n) => n.item.key === selected);
  const seen = new Set([...items, ...minor].flatMap((i) => i.throws.map((x) => x.verdict)));
  const floor = config.lower?.box;
  return (
    <div className="min-w-0 grow bg-[var(--canvas)]">
      <div className="grid justify-items-center [--chrome:280px] lg:sticky lg:top-0 lg:[--chrome:210px]">
      <div
        ref={box}
        role="img"
        aria-label={label}
        onClick={pick}
        className="relative w-full cursor-pointer overflow-hidden"
        style={{ aspectRatio: `${crop.w} / ${crop.h}`, maxWidth: `calc((100dvh - var(--chrome)) * ${(crop.w / crop.h).toFixed(4)})` }}
      >
        <svg viewBox={`${crop.x} ${crop.y} ${crop.w} ${crop.h}`} className="absolute inset-0 h-full w-full" aria-hidden>
          <image href={config.radarImage} width={config.width} height={config.height} />
        </svg>
        {floor && (
          <span className="absolute font-display text-xs font-semibold text-[var(--text-secondary)]" style={{ left: `${((floor.x + floor.w * 0.62 - crop.x) / crop.w) * 100}%`, top: `${((floor.y + 4 - crop.y) / crop.h) * 100}%` }}>
            ▼ {t("calloutMap.lower")}
          </span>
        )}
        {width > 0 && (
          <svg viewBox={`0 0 ${width} ${height}`} className="absolute inset-0 h-full w-full" aria-hidden>
            {[...nodes].sort((a, b) => Number(a === on) - Number(b === on)).map((n) => {
              const d = !n.minor && beam(n.from, n, n === on ? (small ? 4.5 : 6.5) : small ? 2.5 : 3.5);
              return d ? <path key={n.item.key} d={d} fill={n === on ? "var(--accent-hover)" : "var(--accent)"} opacity={n === on ? 0.95 : on ? 0.35 : 0.5} /> : null;
            })}
            {nodes.map((n) => !n.minor && n !== on && <circle key={n.item.key} cx={n.from[0]} cy={n.from[1]} r={small ? 3 : 4} fill="var(--text-tertiary)" stroke="var(--canvas)" strokeWidth={1.5} />)}
            {on && <circle cx={on.from[0]} cy={on.from[1]} r={small ? 6 : 7} fill={on.item.side === "CT" ? "var(--ct-blue)" : on.item.side === "T" ? "var(--t-gold)" : "var(--text-primary)"} stroke="var(--canvas)" strokeWidth={2.5} />}
            {nodes.map((n) => (
              <g key={n.item.key} transform={`translate(${n.x} ${n.y})`} opacity={n.minor ? 0.75 : 1}>
                {n === on && <circle r={n.r + 3} fill="none" stroke="var(--accent-hover)" strokeWidth={2} />}
                <circle r={n.r} fill={n === on ? "var(--accent-muted)" : "var(--canvas)"} />
                <circle r={n.r} fill="var(--canvas)" opacity={n === on ? 0.55 : 0} />
                {n.minor ? <circle r={n.r - 1} fill="none" stroke="var(--border-hover)" /> : <Ring node={n} selected={n === on} />}
              </g>
            ))}
            {mark && (
              <g transform={`translate(${(mark[0] - crop.x) * k} ${(mark[1] - crop.y) * k})`} stroke="var(--mistake)" strokeWidth={3.5} strokeLinecap="round">
                <path d="M-7 -7L7 7M7 -7L-7 7" />
              </g>
            )}
          </svg>
        )}
        {width > 0 &&
          nodes.map((n) => {
            const size = n.minor ? n.r * 1.25 : n.r;
            return <GrenadeIcon key={n.item.key} type={n.item.type} className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 text-[var(--text-primary)]" style={{ left: n.x, top: n.y, width: size, height: size, opacity: n.minor ? 0.7 : 1 }} />;
          })}
        {labels.map((l) => (
          <span
            key={l.key}
            className={cn(
              "pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded bg-[var(--canvas)]/75 px-1 font-display font-semibold leading-tight",
              l.on ? "text-[var(--text-primary)]" : "text-[var(--text-secondary)]"
            )}
            style={{ left: l.x, top: l.y, fontSize: l.size }}
          >
            {l.text}
          </span>
        ))}
      </div>
      {seen.size > 0 && (
        <ul className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 text-xs text-[var(--text-secondary)] sm:px-5">
          {VERDICTS.filter((v) => seen.has(v)).map((v) => (
            <li key={v} className="flex items-center gap-1.5">
              {v === "none" ? <GrenadeIcon type="SMOKE" className="h-3.5 w-3.5 text-[var(--smoke)]" /> : <span aria-hidden className="h-2 w-2 rounded-full" style={{ backgroundColor: VERDICT_VAR[v] }} />}
              {t(VERDICT_KEY[v])}
            </li>
          ))}
        </ul>
      )}
      </div>
    </div>
  );
}
