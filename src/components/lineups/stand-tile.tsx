"use client";

import { useId } from "react";
import { GRENADE_PATH } from "@/components/maps/utility-icons";
import { fmtClock, type ThrowTechnique } from "@/lib/analysis/utility";
import type { RadarConfig } from "@/lib/canvas/radar";
import { useT } from "@/lib/i18n/client";
import type { MessageKey, TFunction } from "@/lib/i18n/translate";
import { cn } from "@/lib/utils/cn";
import type { LineupItem } from "./types";

export const TECH_KEY: Record<ThrowTechnique, MessageKey> = {
  stand: "lineups.techStand",
  walk: "lineups.techWalk",
  run: "lineups.techRun",
  jump: "lineups.techJump",
};

/** "z wyskoku" is a jump on the spot; with a run-up it is another skill. */
export const wayKey = (technique: ThrowTechnique, onSpot: boolean): MessageKey => (technique === "jump" && !onSpot ? "lineups.techRunJump" : TECH_KEY[technique]);

/** Degrees above the horizon; negative = down. */
const degrees = (pitch: number) => -Math.round(pitch) || 0;
/** "18° w górę". */
export const aimOf = (pitch: number, t: TFunction) => `${Math.abs(degrees(pitch))}° ${t(degrees(pitch) >= 0 ? "lineups.up" : "lineups.down")}`;

/** World units across the close-up of the start, the least across the throw, and a CS2 player's width. */
const VIEW_UNITS = 700;
const FLIGHT_UNITS = 1200;
const PLAYER_UNITS = 32;
const ASPECT = 0.8;

/**
 * Two pictures side by side, on a phone too: where to stand and look, and where
 * the grenade flies from there. Throws made in several ways have no spot to
 * stand on, so only their flight.
 */
export function LineupTiles({ item, config }: { item: LineupItem; config: RadarConfig }) {
  const t = useT();
  const up = item.way ? degrees(item.way.pitch) : 0;
  const upRad = (up * Math.PI) / 180;
  return (
    <div className="min-w-0 overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--canvas)]">
      <div className={cn("grid divide-x divide-[var(--border)]", item.way && "grid-cols-2")}>
        {item.way && <Stand item={item} yaw={item.way.yaw} config={config} />}
        <Flight item={item} config={config} aspect={item.way ? ASPECT : ASPECT / 2} />
      </div>
      {item.way && (
        <dl className="grid auto-cols-fr grid-flow-col divide-x divide-[var(--border)] border-t border-[var(--border)] text-center text-[13px]">
          <Fact label={t("lineups.how")}>{t(wayKey(item.way.technique, item.setpos != null))}</Fact>
          <Fact label={t("lineups.aim")}>
            <svg viewBox="0 0 32 26" className="h-5 w-6 shrink-0" fill="none" strokeLinecap="round" aria-hidden>
              <path d={up >= 0 ? "M5 22H29" : "M5 5H29"} stroke="var(--text-disabled)" strokeWidth={2} />
              <path d={`M5 ${up >= 0 ? 22 : 5}l${(22 * Math.cos(upRad)).toFixed(1)} ${(-22 * Math.sin(upRad)).toFixed(1)}`} stroke="var(--accent-hover)" strokeWidth={2.5} />
            </svg>
            <span className="font-mono">{Math.abs(up)}°</span> {t(up >= 0 ? "lineups.up" : "lineups.down")}
          </Fact>
          {item.clock && (
            <Fact label={t("lineups.when")}>
              <span className="font-mono">{item.clock.from === item.clock.to ? fmtClock(item.clock.from) : `${fmtClock(item.clock.from)}–${fmtClock(item.clock.to)}`}</span>
            </Fact>
          )}
        </dl>
      )}
    </div>
  );
}

const sideColor = (side: LineupItem["side"]) => (side === "CT" ? "var(--ct-blue)" : side === "T" ? "var(--t-gold)" : "var(--text-primary)");

/** A part of the radar, `w` of its pixels wide around a point, with a caption in the corner. */
function Tile({ config, x, y, w, aspect, caption, children }: { config: RadarConfig; x: number; y: number; w: number; aspect: number; caption: string; children: React.ReactNode }) {
  const h = w * aspect;
  return (
    <div className="relative min-w-0">
      <svg viewBox={`${x - w / 2} ${y - h / 2} ${w} ${h}`} className="block w-full" role="img" aria-label={caption}>
        <image href={config.radarImage} width={config.width} height={config.height} />
        {children}
      </svg>
      <p className="absolute left-0 top-0 max-w-full truncate rounded-br-lg bg-[var(--canvas)]/85 px-2 py-1 font-display text-[13px] font-semibold">{caption}</p>
    </div>
  );
}

/** Where to stand (the dot is a player's real size), which way to look, and the other throws of the group around it. */
function Stand({ item, yaw, config }: { item: LineupItem; yaw: number; config: RadarConfig }) {
  const t = useT();
  const id = useId();
  const w = VIEW_UNITS / config.scale;
  const rad = (-yaw * Math.PI) / 180;
  const [x, y] = item.start;
  const r = Math.max(PLAYER_UNITS / 2 / config.scale, w * 0.022);
  const far = w * 0.62;
  const edge = (a: number) => `${x + Math.cos(rad + a) * far} ${y + Math.sin(rad + a) * far}`;
  const color = sideColor(item.side);
  // The spot sits away from the middle, so the view direction gets the room.
  return (
    <Tile config={config} x={x + Math.cos(rad) * w * 0.22} y={y + Math.sin(rad) * w * ASPECT * 0.22} w={w} aspect={ASPECT} caption={t(item.setpos ? "lineups.standAt" : "lineups.thrownAt", { place: item.from ?? "?" })}>
      <defs>
        <radialGradient id={id} gradientUnits="userSpaceOnUse" cx={x} cy={y} r={far}>
          <stop offset="0" stopColor="var(--accent-hover)" stopOpacity={0.75} />
          <stop offset="1" stopColor="var(--accent-hover)" stopOpacity={0.04} />
        </radialGradient>
      </defs>
      <path d={`M${x} ${y}L${edge(-0.09)}L${edge(0.09)}Z`} fill={`url(#${id})`} />
      {item.throws.map((p, i) => (
        <circle key={i} cx={p.start[0]} cy={p.start[1]} r={r * 0.7} fill={color} opacity={0.4} />
      ))}
      <circle cx={x} cy={y} r={r} fill={color} stroke="var(--canvas)" strokeWidth={w * 0.006} />
    </Tile>
  );
}

/** The whole way: from the hand (every hand, when the starts differ) to the landing. */
function Flight({ item, config, aspect }: { item: LineupItem; config: RadarConfig; aspect: number }) {
  const t = useT();
  const starts = item.way ? [item.start] : item.throws.map((p) => p.start);
  const [lx, ly] = item.land;
  const range = (k: 0 | 1) => {
    const all = [item.land[k], ...starts.map((s) => s[k])];
    return { mid: (Math.min(...all) + Math.max(...all)) / 2, size: Math.max(...all) - Math.min(...all) };
  };
  const [ax, ay] = [range(0), range(1)];
  // Room around for the marks, and for the caption above.
  const w = Math.max(FLIGHT_UNITS / config.scale, ax.size * 1.4, (ay.size * 1.75) / aspect);
  const r = w * (item.way ? 0.075 : 0.04);
  return (
    <Tile config={config} x={ax.mid} y={ay.mid - ay.size * 0.08} w={w} aspect={aspect} caption={t("lineups.landsAt", { place: item.to ?? "?" })}>
      {starts.map(([x, y], i) => {
        const len = Math.hypot(lx - x, ly - y) || 1;
        const [nx, ny] = [(-(ly - y) / len) * r * 0.45, ((lx - x) / len) * r * 0.45];
        return <path key={i} d={`M${x} ${y}L${lx + nx} ${ly + ny}L${lx - nx} ${ly - ny}Z`} fill="var(--accent-hover)" opacity={0.8} />;
      })}
      {starts.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={r * 0.45} fill={sideColor(item.side)} stroke="var(--canvas)" strokeWidth={w * 0.006} />
      ))}
      <circle cx={lx} cy={ly} r={r} fill="var(--canvas)" stroke="var(--accent-hover)" strokeWidth={r * 0.18} />
      <path transform={`translate(${lx - r * 0.65} ${ly - r * 0.65}) scale(${(r * 1.3) / 24})`} d={GRENADE_PATH[item.type]} fillRule="evenodd" fill="var(--accent-hover)" />
    </Tile>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col items-center gap-0.5 px-1 py-1.5">
      <dt className="text-xs text-[var(--text-tertiary)]">{label}</dt>
      <dd className="flex min-h-5 items-center justify-center gap-1 whitespace-nowrap font-semibold">{children}</dd>
    </div>
  );
}
