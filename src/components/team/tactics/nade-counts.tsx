import { NADE_VAR } from "@/components/team/play-map";
import { UTILITY_TYPES, type BoardNade } from "@/lib/team/board";
import { cn } from "@/lib/utils/cn";
import { NADE_LABEL } from "./nades";

/** Grenades by kind: a dot in its colour and how many. */
export function NadeCounts({ nades, className }: { nades: BoardNade[]; className?: string }) {
  if (nades.length === 0) return null;
  return (
    <span className={cn("flex shrink-0 gap-2 font-mono text-[13px] font-semibold tabular-nums", className)}>
      {UTILITY_TYPES.map((type) => {
        const n = nades.filter((g) => g.type === type).length;
        return n > 0 ? (
          <span key={type} title={`${NADE_LABEL[type]} ${n}`} className="flex items-center gap-1">
            <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: NADE_VAR[type] }} />
            <span className="sr-only">{NADE_LABEL[type]}</span>
            {n}
          </span>
        ) : null;
      })}
    </span>
  );
}
