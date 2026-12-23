import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { TFunction } from "@/lib/i18n/translate";
import { clearlyBelow } from "@/lib/team/overview";
import type { Record2, TeamDashboard } from "@/lib/team/stats";
import { cn } from "@/lib/utils/cn";
import { mapThumbUrl } from "@/lib/utils/maps";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { SIDE_VAR } from "@/components/studio/tones";
import { ShareBar, shareText } from "./share";

/** Our maps: record, each side against our own average, pistols. A row opens the map's full analysis. */
export function MapPool({ t, teamId, d }: { t: TFunction; teamId: string; d: TeamDashboard }) {
  const side = (label: "CT" | "T", r: Record2, average: Record2) => (
    <span className="grid grid-cols-[22px_minmax(0,1fr)_40px] sm:grid-cols-[22px_minmax(0,1fr)_44px_48px] items-center gap-x-2">
      <span className="font-mono text-[13px] font-semibold" style={{ color: SIDE_VAR[label] }}>
        {label}
      </span>
      <ShareBar value={r} mark={d.maps.length > 1 ? average : undefined} color={SIDE_VAR[label]} />
      <span className={cn("text-right font-mono text-sm font-semibold tabular-nums", clearlyBelow(r, average) && "text-[var(--mistake)]")}>{shareText(r)}</span>
      <span className="hidden font-mono text-xs tabular-nums text-[var(--text-tertiary)] sm:block">
        {r.won}/{r.played}
      </span>
    </span>
  );
  return (
    <ul className="divide-y divide-[var(--border)]">
      {d.maps.map((m) => (
        <li key={m.map}>
          <Link
            href={`/team/${teamId}/map?map=${m.map}`}
            aria-label={t("teamOverview.openMap", { map: mapDisplayName(m.map) })}
            className="grid min-h-[68px] grid-cols-[40px_84px_minmax(0,1fr)_16px] items-center gap-x-3 px-3 py-2 transition-colors hover:bg-[var(--surface-2)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:grid-cols-[40px_96px_minmax(0,1fr)_72px_16px] sm:px-5"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={mapThumbUrl(m.map)} alt="" className="h-10 w-10 object-contain brightness-200" />
            <span className="min-w-0">
              <span className="block truncate font-display text-base font-semibold leading-tight">{mapDisplayName(m.map)}</span>
              <span className="font-mono text-sm font-semibold tabular-nums text-[var(--text-secondary)]">
                {m.wins}–{m.losses}
                {m.draws > 0 && `–${m.draws}`}
              </span>
            </span>
            <span className="grid min-w-0 gap-1.5">
              {side("CT", m.ct, d.ct)}
              {side("T", m.t, d.t)}
            </span>
            <span className="hidden text-right text-xs text-[var(--text-secondary)] sm:block">
              {t("teamOverview.pistols")}
              <span className="block font-mono text-sm font-semibold tabular-nums text-[var(--text-primary)]">
                {m.pistols.won}/{m.pistols.played}
              </span>
            </span>
            <ChevronRight className="h-4 w-4 text-[var(--text-tertiary)]" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** A single map has nothing to be compared with: only the way into its analysis. */
export function OnlyMap({ t, teamId, map }: { t: TFunction; teamId: string; map: string }) {
  return (
    <Link
      href={`/team/${teamId}/map?map=${map}`}
      className="flex min-h-12 items-center justify-between gap-3 border-t border-[var(--border)] px-3 text-sm font-semibold text-[var(--accent-hover)] transition-colors hover:bg-[var(--surface-2)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:px-5"
    >
      {t("teamOverview.analysisOf", { map: mapDisplayName(map) })}
      <ChevronRight className="h-4 w-4" aria-hidden />
    </Link>
  );
}
