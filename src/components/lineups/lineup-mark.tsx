import { GRENADE_PATH, GrenadeIcon, VERDICT_TOKEN } from "@/components/maps/utility-icons";
import type { GrenadeKind } from "@/lib/analysis/utility";
import type { ThrowVerdict } from "@/lib/analysis/utility-verdict";
import { cn } from "@/lib/utils/cn";

/** One throw: filled in the colour of what it gave, only an outline when nobody can tell. */
export function ThrowIcon({ type, verdict, className }: { type: GrenadeKind; verdict: ThrowVerdict; className?: string }) {
  if (verdict !== "none") return <GrenadeIcon type={type} verdict={verdict} className={className} />;
  return (
    <svg aria-hidden viewBox="-1 -1 26 26" fill="none" stroke={VERDICT_TOKEN.none} strokeWidth={2} strokeLinejoin="round" className={cn("h-4 w-4 shrink-0", className)}>
      <path d={GRENADE_PATH[type]} />
    </svg>
  );
}

/** The lineup's circle from the map, drawn next to its name: the grenade and its number. */
export function LineupMark({ type, no, dashed }: { type: GrenadeKind; no: number; dashed: boolean }) {
  return (
    <span className={cn("relative grid h-8 w-8 shrink-0 place-items-center rounded-full border bg-[var(--canvas)]", dashed ? "border-dashed border-[var(--text-secondary)]" : "border-[var(--border-hover)]")}>
      <GrenadeIcon type={type} className="absolute h-[26px] w-[26px] text-[var(--accent)]" />
      <b className="relative font-mono text-sm font-semibold leading-none tabular-nums [paint-order:stroke] [-webkit-text-stroke:3px_var(--canvas)]">{no}</b>
    </span>
  );
}
