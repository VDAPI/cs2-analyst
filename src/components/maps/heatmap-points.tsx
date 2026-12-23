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

/** "R5 nick → nick AWP ▶ ✕": the picked point. */
export function PickedPoint({ event, type, nameOf, onClose, className }: { event: HeatEvent; type: PointType; nameOf: (steamId: string) => string; onClose: () => void; className?: string }) {
  const t = useT();
  return (
    <div role="status" className={cn("flex min-w-0 items-center gap-2 text-sm", className)}>
      <span className="shrink-0 font-mono font-semibold tabular-nums">R{event.round}</span>
      <span className="flex min-w-0 flex-1 gap-1">
        <span className="truncate">{nameOf(event.by.id)}</span>
        <span className="text-[var(--text-tertiary)]">→</span>
        <span className="truncate">{nameOf(event.victim.id)}</span>
        <span className="shrink-0 text-[var(--text-secondary)]">
          {weaponLabel(event.weapon)}
          {event.hs && " HS"}
        </span>
      </span>
      <ReplayLink
        size="icon"
        target={{ matchId: event.match, round: event.round, tick: Math.max(1, event.tick - LEAD_TICKS), player: type === "kills" ? event.by.id : event.victim.id }}
      />
      <button
        type="button"
        onClick={onClose}
        aria-label={t("heatmaps.close")}
        className="grid h-9 w-9 shrink-0 place-items-center rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none pointer-coarse:h-11 pointer-coarse:w-11"
      >
        <X className="h-4 w-4" aria-hidden />
      </button>
    </div>
  );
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
      {picked ? (
        // One column: it is over the map, where the tap was.
        <PickedPoint event={picked} type={type} nameOf={nameOf} onClose={() => onPick(null)} className="hidden min-h-14 border-t border-[var(--border)] px-5 py-1.5 @[60rem]/studio:flex" />
      ) : (
        <p className="flex min-h-14 items-center border-t border-[var(--border)] px-3 text-sm text-[var(--text-tertiary)] sm:px-5">{t("heatmaps.tapPoint")}</p>
      )}
    </Panel>
  );
}
