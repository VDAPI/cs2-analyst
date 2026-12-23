import { Bomb, Clock, ShieldCheck, Skull } from "lucide-react";
import type { MessageKey } from "@/lib/i18n/format";

/** How a round was won. */
export const REASONS = {
  ELIMINATION: { Icon: Skull, label: "replay2d.player.reason.elimination" },
  BOMB_EXPLODED: { Icon: Bomb, label: "replay2d.player.reason.exploded" },
  BOMB_DEFUSED: { Icon: ShieldCheck, label: "replay2d.player.reason.defused" },
  TIME_RAN_OUT: { Icon: Clock, label: "replay2d.player.reason.time" },
} as const satisfies Record<string, { Icon: typeof Bomb; label: MessageKey }>;

export const reasonOf = (reason: string) => REASONS[reason as keyof typeof REASONS] ?? REASONS.ELIMINATION;
