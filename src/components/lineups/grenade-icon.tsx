import { Bomb, CircleDashed, Cloud, Flame, Zap } from "lucide-react";
import type { GrenadeKind } from "@/lib/analysis/utility";
import type { ThrowVerdict } from "@/lib/analysis/utility-verdict";
import type { MessageKey } from "@/lib/i18n/translate";
import { cn } from "@/lib/utils/cn";

const ICON = { SMOKE: Cloud, FLASH: Zap, HE: Bomb, MOLOTOV: Flame, DECOY: CircleDashed };

/** Filled, so the shape reads at 12 px. */
export function GrenadeIcon({ type, className, style }: { type: GrenadeKind; className?: string; style?: React.CSSProperties }) {
  const Icon = ICON[type];
  return <Icon aria-hidden className={cn("shrink-0 fill-current", className)} style={style} strokeWidth={1.5} />;
}

export const VERDICT_VAR: Record<ThrowVerdict, string> = {
  worked: "var(--good)",
  wasted: "var(--text-tertiary)",
  team: "var(--mistake)",
  none: "var(--smoke)",
};

export const VERDICT_KEY: Record<ThrowVerdict, MessageKey> = {
  worked: "lineups.worked",
  wasted: "lineups.wasted",
  team: "lineups.intoTeam",
  none: "lineups.unrated",
};
