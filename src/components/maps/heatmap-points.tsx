"use client";

import { X } from "lucide-react";
import { Panel, ReplayLink } from "@/components/studio";
import { Segmented, ToggleRow } from "@/components/tools/segmented";
import type { HeatEvent, HeatPoint } from "@/lib/analysis/duel-zones";
import { useT } from "@/lib/i18n/client";
import { weaponLabel } from "@/lib/utils/weapons";
import { LEAD_TICKS } from "./zone-detail";

export const POINTS_PANEL = "heatmapy.punkty";
export type PointType = "kills" | "deaths";

interface HeatmapPointsProps {
  type: PointType;
  onType: (type: PointType) => void;
  points: HeatPoint[];
  single: boolean;
  onSingle: (on: boolean) => void;
  picked: HeatEvent | null;
  onPick: (event: HeatEvent | null) => void;
  nameOf: (steamId: string) => string;
}

/** Density of kills or deaths: what is counted, how many, and the picked point with its way into the replay. */
export function HeatmapPoints({ type, onType, points, single, onSingle, picked, onPick, nameOf }: HeatmapPointsProps) {
  const t = useT();
  const headshots = points.filter((p) => p.event.hs).length;
  const label = t(type === "kills" ? "heatmaps.kills" : "heatmaps.deaths");
  return (
    <Panel id={POINTS_PANEL} title={t("heatmaps.points")} className="grow-0" summary={`${label} ${points.length}`}>
      <div className="space-y-3 px-3 py-3 sm:px-5">
        <Segmented<PointType>
          label={t("heatmaps.points")}
          value={type}
          onChange={onType}
          className="[&>button]:pointer-coarse:min-h-11"
          options={[
            { value: "kills", label: t("heatmaps.kills") },
            { value: "deaths", label: t("heatmaps.deaths") },
          ]}
        />
        <dl className="grid grid-cols-2 text-sm">
          <div>
            <dt className="text-[var(--text-secondary)]">{label}</dt>
            <dd className="font-mono text-2xl font-semibold tabular-nums">{points.length}</dd>
          </div>
          <div>
            <dt className="text-[var(--text-secondary)]">{t("heatmaps.headshots")}</dt>
            <dd className="font-mono text-2xl font-semibold tabular-nums">
              {headshots}
              {points.length > 0 && <span className="ml-2 text-sm font-normal text-[var(--text-tertiary)]">{Math.round((headshots / points.length) * 100)}%</span>}
            </dd>
          </div>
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
