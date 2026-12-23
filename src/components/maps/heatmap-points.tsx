"use client";

import { X } from "lucide-react";
import { Panel, ReplayLink } from "@/components/studio";
import { Segmented, ToggleRow } from "@/components/tools/segmented";
import type { HeatEvent, HeatPoint } from "@/lib/analysis/duel-zones";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { weaponLabel } from "@/lib/utils/weapons";
import { LEAD_TICKS } from "./zone-detail";

export const POINTS_PANEL = "heatmapy.punkty";
export type PointType = "kills" | "deaths";

interface PointTypesProps {
  type: PointType;
  onType: (type: PointType) => void;
  counts: Record<PointType, number>;
  className?: string;
}

/** "Zabójstwa 83 | Śmierci 75": what the points are. */
export function PointTypes({ type, onType, counts, className }: PointTypesProps) {
  const t = useT();
  return (
    <Segmented<PointType>
      label={t("heatmaps.points")}
      value={type}
      onChange={onType}
      className={cn("[&>button]:pointer-coarse:min-h-11", className)}
      options={(["kills", "deaths"] as const).map((value) => ({
        value,
        label: (
          <>
            {t(value === "kills" ? "heatmaps.kills" : "heatmaps.deaths")} <span className="font-mono tabular-nums">{counts[value]}</span>
          </>
        ),
      }))}
    />
  );
}

interface HeatmapPointsProps extends Omit<PointTypesProps, "className"> {
  points: HeatPoint[];
  single: boolean;
  onSingle: (on: boolean) => void;
  picked: HeatEvent | null;
  onPick: (event: HeatEvent | null) => void;
  nameOf: (steamId: string) => string;
}

/** Density of kills or deaths: what is counted, how many, and the picked point with its way into the replay. */
export function HeatmapPoints({ type, onType, counts, points, single, onSingle, picked, onPick, nameOf }: HeatmapPointsProps) {
  const t = useT();
  const headshots = points.filter((p) => p.event.hs).length;
  const label = t(type === "kills" ? "heatmaps.kills" : "heatmaps.deaths");
  return (
    <Panel id={POINTS_PANEL} title={t("heatmaps.points")} className="grow-0" summary={`${label} ${points.length}`}>
      <div className="space-y-3 px-3 py-3 sm:px-5">
        {/* One column: the same switch is over the map. */}
        <PointTypes type={type} onType={onType} counts={counts} className="hidden @[60rem]/studio:flex" />
        <dl className="flex items-baseline justify-between text-sm">
          <dt className="text-[var(--text-secondary)]">{t("heatmaps.headshots")}</dt>
          <dd className="font-mono text-base font-semibold tabular-nums">
            {headshots}
            {points.length > 0 && <span className="ml-2 text-sm font-normal text-[var(--text-tertiary)]">{Math.round((headshots / points.length) * 100)}%</span>}
          </dd>
        </dl>
        <ToggleRow label={t("heatmaps.single")} checked={single} onChange={onSingle} />
      </div>
      <div className="flex min-h-14 items-center gap-3 border-t border-[var(--border)] px-3 py-1.5 text-sm sm:px-5">
        {picked ? (
          <>
            <span className="font-mono font-semibold tabular-nums">R{picked.round}</span>
            <span className="min-w-0 flex-1 truncate">
              {nameOf(picked.by.id)} <span className="text-[var(--text-tertiary)]">→</span> {nameOf(picked.victim.id)}{" "}
              <span className="text-[var(--text-tertiary)]">{weaponLabel(picked.weapon)}{picked.hs && " HS"}</span>
            </span>
            <button
              type="button"
              onClick={() => onPick(null)}
              aria-label={t("heatmaps.close")}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-md text-[var(--text-tertiary)] hover:text-[var(--text-primary)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11 pointer-coarse:w-11"
            >
              <X className="h-4 w-4" />
            </button>
            <ReplayLink
              size="icon"
              target={{ matchId: picked.match, round: picked.round, tick: Math.max(1, picked.tick - LEAD_TICKS), player: type === "kills" ? picked.by.id : picked.victim.id }}
            />
          </>
        ) : (
          <p className="text-[var(--text-tertiary)]">{t("heatmaps.tapPoint")}</p>
        )}
      </div>
    </Panel>
  );
}
