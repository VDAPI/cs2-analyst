"use client";

import { useId } from "react";
import type { RadarConfig } from "@/lib/canvas/radar";
import { useT } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n/translate";
import { fmtClock, type ThrowTechnique } from "@/lib/analysis/utility";
import type { LineupItem } from "./types";

export const TECH_KEY: Record<ThrowTechnique, MessageKey> = {
  stand: "lineups.techStand",
  walk: "lineups.techWalk",
  run: "lineups.techRun",
  jump: "lineups.techJump",
};

/** "z wyskoku" is a jump on the spot; with a run-up it is another skill. */
export const wayKey = (technique: ThrowTechnique, onSpot: boolean): MessageKey => (technique === "jump" && !onSpot ? "lineups.techRunJump" : TECH_KEY[technique]);

/** World units across the picture, and a CS2 player's width. */
const VIEW_UNITS = 1000;
const PLAYER_UNITS = 32;
const ASPECT = 0.42;

/**
 * Close-up of the spot: where to stand (the dot is a player's real size),
 * which way to look, and the other throws of the group around it.
 */
export function StandTile({ item, config }: { item: LineupItem; config: RadarConfig }) {
  const t = useT();
  const id = useId();
  if (!item.way) return null;
  const { technique, pitch, yaw } = item.way;
  const w = VIEW_UNITS / config.scale;
  const h = w * ASPECT;
  const rad = (-yaw * Math.PI) / 180;
  const [x, y] = item.start;
  // The spot sits away from the middle, so the view direction gets the room.
  const cx = x + Math.cos(rad) * w * 0.22;
  const cy = y + Math.sin(rad) * h * 0.22;
  const r = Math.max(PLAYER_UNITS / 2 / config.scale, w * 0.014);
  const far = w * 0.62;
  const edge = (a: number) => `${x + Math.cos(rad + a) * far} ${y + Math.sin(rad + a) * far}`;
  const up = -Math.round(pitch);
  const upRad = (up * Math.PI) / 180;
  const color = item.side === "CT" ? "var(--ct-blue)" : item.side === "T" ? "var(--t-gold)" : "var(--text-primary)";
  return (
    <div className="min-w-0 overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--canvas)]">
      <div className="relative">
        <svg viewBox={`${cx - w / 2} ${cy - h / 2} ${w} ${h}`} className="block w-full" role="img" aria-label={t(item.setpos ? "lineups.standAt" : "lineups.thrownAt", { place: item.from ?? "?" })}>
          <defs>
            <radialGradient id={id} gradientUnits="userSpaceOnUse" cx={x} cy={y} r={far}>
              <stop offset="0" stopColor="var(--accent-hover)" stopOpacity={0.75} />
              <stop offset="1" stopColor="var(--accent-hover)" stopOpacity={0.04} />
            </radialGradient>
          </defs>
          <image href={config.radarImage} width={config.width} height={config.height} />
          <path d={`M${x} ${y}L${edge(-0.09)}L${edge(0.09)}Z`} fill={`url(#${id})`} />
          {item.throws.map((p, i) => (
            <circle key={i} cx={p.start[0]} cy={p.start[1]} r={r * 0.7} fill={color} opacity={0.4} />
          ))}
          <circle cx={x} cy={y} r={r} fill={color} stroke="var(--canvas)" strokeWidth={w * 0.005} />
        </svg>
        <p className="absolute left-0 top-0 rounded-br-lg bg-[var(--canvas)]/85 px-2.5 py-1 font-display text-[13px] font-semibold">
          {t(item.setpos ? "lineups.standAt" : "lineups.thrownAt", { place: item.from ?? "?" })}
        </p>
      </div>
      <dl className="grid auto-cols-fr grid-flow-col divide-x divide-[var(--border)] border-t border-[var(--border)] text-center text-[13px]">
        <Fact label={t("lineups.how")}>{t(wayKey(technique, item.setpos != null))}</Fact>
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
    </div>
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
