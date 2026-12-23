import type { Side } from "@/lib/replay/types";
import { cn } from "@/lib/utils/cn";
import { sideFill } from "./styles";

/** The player's number, as on the map. */
export function PlayerToken({ slot, side, dead }: { slot: number; side: Side; dead?: boolean }) {
  return (
    <span className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-bold text-[var(--on-accent)]", sideFill[side], dead && "opacity-40")}>
      {slot}
    </span>
  );
}
