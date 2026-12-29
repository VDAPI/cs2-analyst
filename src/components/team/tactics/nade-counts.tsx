import { NADE_VAR } from "@/components/team/play-map";
import { UTILITY_TYPES, type BoardNade, type BoardUtility } from "@/lib/team/board";
import { cn } from "@/lib/utils/cn";
import { NADE_LABEL, NADE_MARK } from "./nades";

/** A grenade the way every tactics screen writes it: its letter in its colour. */
export const NadeMark = ({ type, className }: { type: BoardUtility; className?: string }) => (
  <b aria-hidden className={cn("font-mono", className)} style={{ color: NADE_VAR[type] }}>
    {NADE_MARK[type]}
  </b>
);

/** Grenades by kind: the letter and how many. */
export function NadeCounts({ nades, className }: { nades: BoardNade[]; className?: string }) {
  if (nades.length === 0) return null;
  return (
    <span className={cn("flex shrink-0 gap-2 font-mono text-[13px] font-semibold tabular-nums", className)}>
      {UTILITY_TYPES.map((type) => {
        const n = nades.filter((g) => g.type === type).length;
        return n > 0 ? (
          <span key={type} title={`${NADE_LABEL[type]} ${n}`} className="flex items-baseline gap-0.5">
            <NadeMark type={type} />
            <span className="sr-only">{NADE_LABEL[type]}</span>
            {n}
          </span>
        ) : null;
      })}
    </span>
  );
}
