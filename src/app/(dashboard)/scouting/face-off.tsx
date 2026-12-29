"use client";

import { useT } from "@/lib/i18n/client";
import { quotedKd, type PlayerOnMap } from "@/lib/scouting/insights";
import { cn } from "@/lib/utils/cn";

const hasKd = (p: PlayerOnMap | undefined): p is PlayerOnMap => p !== undefined && p.matches !== null && quotedKd(p).kd > 0;

/** Both lineups on the map next to each other, best K/D first: the picture for a lobby nobody has demos of. */
export function FaceOff({ ours, theirs }: { ours: PlayerOnMap[]; theirs: PlayerOnMap[] }) {
  const t = useT();
  const sorted = (list: PlayerOnMap[]) => list.filter(hasKd).sort((a, b) => quotedKd(b).kd - quotedKd(a).kd);
  const [left, right] = [sorted(ours), sorted(theirs)];
  const top = Math.max(...[...left, ...right].map((p) => quotedKd(p).kd), 1);
  const cell = (p: PlayerOnMap | undefined, own: boolean) => {
    if (!p) return <div />;
    const { kd, overall } = quotedKd(p);
    return (
      <div className="min-w-0">
        <div className={cn("flex items-baseline gap-2 text-[13px]", !own && "flex-row-reverse")}>
          <span className="min-w-0 flex-1 truncate text-[var(--text-secondary)]" style={{ textAlign: own ? "left" : "right" }}>
            {p.player.nickname}
          </span>
          <span className="font-mono text-sm text-[var(--text-primary)]">
            {kd.toFixed(2)}
            {overall && "*"}
          </span>
        </div>
        <div className={cn("mt-1 flex h-2 overflow-hidden rounded-full bg-[var(--surface-3)]", own && "justify-end")} aria-hidden>
          <div className={cn("rounded-full", own ? "bg-[var(--accent)]" : p.tags.includes("danger") ? "bg-[var(--warning)]" : "bg-[var(--text-tertiary)]")} style={{ width: `${(kd / top) * 100}%` }} />
        </div>
      </div>
    );
  };
  return (
    <div className="space-y-3 px-3 py-3 sm:px-5">
      <div className="flex justify-between text-xs text-[var(--text-tertiary)]">
        <span>{t("scouting.us")}</span>
        <span>{t("scouting.them")}</span>
      </div>
      {Array.from({ length: Math.max(left.length, right.length) }, (_, i) => (
        <div key={i} className="grid grid-cols-2 gap-3">
          {cell(left[i], true)}
          {cell(right[i], false)}
        </div>
      ))}
      {[...left, ...right].some((p) => quotedKd(p).overall) && <p className="text-xs text-[var(--text-tertiary)]">* {t("scouting.allMaps")}</p>}
    </div>
  );
}
