import type { Side } from "@/lib/utils/sideSplit";
import { cn } from "@/lib/utils/cn";

/** Small CT / T label in the side's fixed colour. */
export function SideTag({ side }: { side: Side }) {
  return (
    <span
      className={cn(
        "rounded px-1.5 text-xs font-semibold leading-[18px]",
        side === "CT" ? "bg-[var(--ct-blue-muted)] text-[var(--ct-blue)]" : "bg-[var(--t-gold-muted)] text-[var(--t-gold)]"
      )}
    >
      {side}
    </span>
  );
}
